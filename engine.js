/* Skive A engine, part 4 of 4: the message handler (EA.engine) and the merged Engine facade that app.js and charts.js use.
   Load it last: stats.js, ingest.js, analyze.js, insights.js, recipes.js, semantics.js, book.js, pages.js, opening.js, everyday.js, compose.js, engine.js.
   Protocol (tests/CONTRACTS.md):
     page -> worker  {type:"load", id, file|buffer|text, name, config}  {type:"reparse", id, config}
                     {type:"analyze", id, sheet, config}                 {type:"query", id, query}
                     {type:"relate", id, text|buffer, name} or {type:"relate", id, clear:true}   (second edition: a table placed beside this one)
     worker -> page  {type:"progress", id, step, done?, total?}  {type:"report", id, report}  {type:"result", id, result}
                     {type:"error", id, code, message}   codes: empty, header_only, binary, no_xlsx, protected, too_large, failed
   The worker keeps the file (or the buffer or pasted text) for the job, so "reparse" can read it again with config.read overrides. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var I=EA.ingest;

function newJob(){return {id:null,name:"",file:null,bytes:null,text:null,format:null,encoding:null,arranged:null,original:null,sheets:[],X:null,d1904:false,tables:{},table:null,si:0,config:{},report:null,related:[]}}
var job=newJob();

/* progress at most every 250 ms unless forced, so long loops send a heartbeat without flooding the page */
function poster(post,id){
  var last=Date.now();
  return function(step,done,total,force){
    var now=Date.now();if(!force&&now-last<250)return;last=now;
    var m={type:"progress",step:step};if(id!=null)m.id=id;if(done!=null){m.done=done;m.total=total}post(m);
  };
}
function bytesOf(b){
  if(b==null)return null;if(b instanceof Uint8Array)return b;if(typeof ArrayBuffer!=="undefined"&&b instanceof ArrayBuffer)return new Uint8Array(b);
  if(ArrayBuffer.isView&&ArrayBuffer.isView(b))return new Uint8Array(b.buffer,b.byteOffset,b.byteLength);
  if(b&&typeof b.byteLength==="number")return new Uint8Array(b);return null;
}
/* a File in the worker reads synchronously; on the main thread (fallback) it reads as a promise */
function readFile(file){
  if(typeof FileReaderSync!=="undefined")return new FileReaderSync().readAsArrayBuffer(file);
  if(file&&typeof file.arrayBuffer==="function")return file.arrayBuffer();
  throw {code:"failed",message:"The file could not be read."};
}
function looksBinary(text){var probe=text.slice(0,4000),ctl=0;for(var i=0;i<probe.length;i++){var c=probe.charCodeAt(i);if(c<9||(c>13&&c<32)||c===0xFFFD)ctl++}return ctl>probe.length*.02+2}
function extOf(name){var m=/\.([a-z0-9]+)$/i.exec(name||"");return m?m[1].toLowerCase():""}

/* ---------------- loading ---------------- */
function load(msg,P,getXLSX){
  job=newJob();job.id=msg.id;job.name=msg.name||"";job.config=msg.config||{};
  P("read",null,null,true);
  if(msg.text!=null&&!msg.file&&!msg.buffer){job.text=String(msg.text);job.encoding=null;return openText(job.text,null,P,getXLSX)}
  var src=msg.file?readFile(msg.file):msg.buffer;
  return Promise.resolve(src).then(function(buf){
    var u=bytesOf(buf);
    if(!u||!u.length)throw {code:"empty"};
    var cap=msg.maxBytes||(msg.config&&msg.config.maxBytes);if(cap&&u.length>cap)throw {code:"too_large",message:"The file is larger than this device can read."};
    if(msg.file)job.file=msg.file;else job.bytes=u;
    var zip=u[0]===0x50&&u[1]===0x4B,ole=u[0]===0xD0&&u[1]===0xCF&&u[2]===0x11;
    if(zip||ole)return openBook(u,zip?(/^(ods|xlsb|xlsm|numbers)$/.test(extOf(job.name))?extOf(job.name):"xlsx"):"xls",P,getXLSX);
    var d=I.decode(u);job.encoding=d.encoding;
    return openText(d.text,u,P,getXLSX);
  });
}
function openText(text,u,P,getXLSX){
  var f=I.sniffFormat(text);
  if(f==="xml"||f==="html")return openBook(u||text,f,P,getXLSX);
  if(f==="json"){var jr=I.parseJSONTable(text);if(jr){job.format="json";job.sheets=[{name:"",rows:jr,cells:jr.length*(jr[0]?jr[0].length:0)}];return}}
  if(looksBinary(text))throw {code:"binary"};
  job.format=job.file||job.bytes?(extOf(job.name)==="tsv"?"tsv":"csv"):"paste";
  job.sheets=[{name:"",text:text,cells:null}];
}
function openBook(data,kind,P,getXLSX){
  P("excel",null,null,true);
  return Promise.resolve(getXLSX&&getXLSX()).then(function(X){
    if(!X||!X.read)throw {code:"no_xlsx",message:kind==="html"||kind==="xml"?"This file is a web page or XML export saved as a spreadsheet. Open it in Excel and save it as .xlsx or .csv.":"Excel files could not be opened in this view."};
    var opts={type:typeof data==="string"?"string":"array",cellDates:false,cellNF:true,cellText:false};
    if(kind==="html")opts.raw=true; /* keep the cell text, so dates and numbers are read by our own rules */
    var wb;
    try{wb=X.read(data,opts)}catch(e){var m=String(e&&e.message||e);if(/password|encrypt/i.test(m))throw {code:"protected",message:"This workbook is protected with a password."};throw {code:"failed",message:m}}
    job.X=X;job.format=kind;job.d1904=!!(wb.Workbook&&wb.Workbook.WBProps&&wb.Workbook.WBProps.date1904);
    job.sheets=wb.SheetNames.map(function(nm){var ws=wb.Sheets[nm],e=I.sheetExtent(X,ws);return {name:nm,ws:ws,extent:e,cells:e.cells}}).filter(function(s){return s.cells>0});
  });
}

/* ---------------- building and analyzing ---------------- */
/* second edition: the tabs as they will be read. A tab that holds several tables becomes one entry per table, and tabs that repeat the
   same columns gain one entry that reads them together, first in the list. The tabs themselves stay available, so either can be undone
   by choosing another entry. Large sheets are left as they are. */
var SMALL=60000;
function arrange(cfg){
  var R=cfg.read||{},key=String(R.delimiter||"");if(!EA.book||cfg.book===false||job.arranged===key)return;
  if(job.arranged!=null&&job.original){job.sheets=job.original;job.tables={}}
  job.arranged=key;job.original=job.sheets;
  var out=[],changed=false;
  job.sheets.forEach(function(sh){
    var rows=null,rg=null;
    try{
      if(sh.ws){if(sh.cells<=SMALL)rows=I.sheetRows(job.X,sh.ws,job.d1904,{extent:sh.extent,html:job.format==="html"})}
      else if(sh.rows){if(sh.rows.length<=5000&&job.format!=="json")rows=sh.rows}
      else if(sh.text!=null&&sh.text.length<3e6&&/\n[\s,;\t|"]*\r?\n[^\n]*[^\s,;\t|"]/.test(sh.text)||sh.text!=null&&sh.text.length<2e5&&/([,;\t|])\1/.test(sh.text))rows=I.parseDelimited(sh.text,R.delimiter||null,{name:job.name});
      if(rows)rg=I.regions(rows)}catch(e){rg=null}
    if(!rg||rg.length<2||rg.length>12){if(rows)sh.grid=rows;out.push(sh);return}
    changed=true;var names={};
    rg.forEach(function(r,k){var nm=(sh.name?sh.name+": ":"")+(r.title||(r.head?r.head+" table":"table "+(k+1)));if(nm.length>60)nm=nm.slice(0,59)+"\u2026";if(names[nm])nm+=" ("+(k+1)+")";names[nm]=1;
      out.push({name:nm,rows:r.rows,grid:r.rows,cells:r.cells,extent:{nums:r.nums,r0:0,r1:r.rows.length-1},part:k+1,parts:rg.length,tab:sh.name||""})});
  });
  /* tabs with the same columns */
  if(out.length>1&&out.length<=40&&out.reduce(function(a,x){return a+(x.cells||0)},0)<=200000){
    var tabs=out.map(function(sh){var t=null;try{if(sh.grid)t=I.toTable(sh.grid,{read:{}})}catch(e){}return {name:sh.name,table:t}}),g=I.sameColumns(tabs);
    g.reverse().forEach(function(ix){var st=I.stackRows(tabs,ix),cells=0,nums=0;ix.forEach(function(i){cells+=out[i].cells||0;nums+=out[i].extent&&out[i].extent.nums||0});
      var whole=ix.length===out.length?"All "+ix.length+" tabs together":ix.length+" tabs together: "+st.names.slice(0,3).join(", ")+(ix.length>3?" and "+(ix.length-3)+" more":"");
      changed=true;out.unshift({name:whole,rows:st.rows,cells:cells+st.rows.length,extent:{nums:nums+ix.length,r0:0,r1:st.rows.length-1},joined:{names:st.names,column:st.column}});
    });
  }
  out.forEach(function(sh){delete sh.grid});
  if(changed){job.sheets=out;job.tables={}}
}
function sheetIndex(want){
  if(typeof want==="number"&&job.sheets[want])return want;
  if(typeof want==="string"){for(var i=0;i<job.sheets.length;i++)if(job.sheets[i].name===want)return i}
  /* usable content first: numeric and date cells, with the raw cell count only as a tie-break, so a text-only README or
     instructions tab never wins over the data (R5) */
  var best=0,bc=-1;job.sheets.forEach(function(s,i){var c=s.cells!=null?s.cells:1,nu=s.extent&&s.extent.nums||0,sc=nu*10+c;if(sc>bc){bc=sc;best=i}});return best;
}
function readKey(cfg){var R=cfg.read||{},o={};Object.keys(R).sort().forEach(function(k){if(k!=="sheet")o[k]=R[k]});return JSON.stringify(o)+"|"+(cfg.rowLimit||"")}
function sheetText(sh){
  if(sh.text!=null)return sh.text;
  var u=job.bytes||(job.file?bytesOf(readFile(job.file)):null);
  if(u&&typeof u.then==="function")throw {code:"failed",message:"The file must be loaded again."};
  if(!u)throw {code:"empty"};
  var d=I.decode(u);job.encoding=d.encoding;return d.text;
}
/* the first 20 source rows as the file has them (before the header is chosen), for the header-row stepper.
   preview[i] is source row i+1 (a CSV line or an Excel row); blank or skipped lines are []. At most 8 cells of 40 characters each. */
function previewOf(rows){
  var out=[],src=rows.src||null;
  for(var i=0;i<rows.length;i++){var r=src?src[i]:i+1;if(r>20)break;if(r<1)continue;
    while(out.length<r-1)out.push([]);
    out[r-1]=(rows[i]||[]).slice(0,8).map(function(v){v=v==null?"":String(v);return v.length>40?v.slice(0,39)+"\u2026":v})}
  return out;
}
function build(si,cfg,P){
  var sh=job.sheets[si],R=cfg.read||{},rows,limit=cfg.rowLimit>0?cfg.rowLimit:0;
  if(sh.ws)rows=I.sheetRows(job.X,sh.ws,job.d1904,{extent:sh.extent,html:job.format==="html"});
  else if(sh.rows)rows=sh.rows;
  else{
    var text=sheetText(sh);
    rows=I.parseDelimited(text,R.delimiter||null,{name:job.name,maxRows:limit?limit+500:0,progress:function(d,t){P("parse",d,t)}});
    if(job.bytes||(job.file&&typeof FileReaderSync!=="undefined"))sh.text=null; /* read again from the file on reparse; the decoded text is not kept */
    sh.cells=null;
  }
  var preview=previewOf(rows);
  /* second edition: labels that differ only in capitals are kept as written until the reader combines them */
  if(EA.book&&cfg.book!==false&&R.labels==null)R=Object.assign({},R,{labels:"exact"});
  var t=I.buildTable(rows,{read:R,name:job.name,rowLimit:limit,progress:P});
  if(t.read)t.read.preview=preview;
  if(t.headerOnly)throw {code:"header_only",message:"Found the column names but no rows under them."};
  if(t.empty||!t.n||!t.cols.length)throw {code:"empty"};
  if(job.encoding==="windows-1252")t.notes.unshift({level:"info",text:"The file is not UTF-8 text, so it was read as Windows-1252 (Western European)."});
  if(sh.joined){t.read.tabs=sh.joined;t.notes.unshift({level:"info",text:sh.joined.names.length+" tabs with the same columns ("+sh.joined.names.slice(0,6).join(", ")+(sh.joined.names.length>6?" and more":"")+") were read together. The tab each row came from is in the column \u201c"+sh.joined.column+"\u201d. Choose a single tab under Sheet to read it alone."})}
  if(sh.parts){var others=job.sheets.filter(function(x){return x!==sh&&x.parts&&x.tab===sh.tab}).map(function(x){return "\u201c"+x.name+"\u201d"});
    t.read.region={part:sh.part,parts:sh.parts,others:others.slice(0,8)};t.notes.unshift({level:"info",text:(sh.tab?"The tab \u201c"+sh.tab+"\u201d":"The file")+" holds "+sh.parts+" separate tables, read one at a time. This is \u201c"+sh.name+"\u201d; "+(others.length===1?"the other is ":"the others are ")+others.slice(0,5).join(", ")+", under Sheet."})}
  t.readKey=readKey(cfg);
  return t;
}
function decorate(rep,t,si){
  var sh=job.sheets[si];
  rep.sheet=si;
  rep.sheets=job.sheets.map(function(s,i){var tb=job.tables[i];return {name:s.name,rows:tb?tb.n:s.extent?Math.max(0,s.extent.r1-s.extent.r0):s.rows?Math.max(0,s.rows.length-1):0,cells:s.cells}});
  rep.name=job.name;rep.headers=t.headers;rep.sampleRows=t.sampleRows;
  var rd={encoding:job.encoding,format:job.format,sheet:sh&&sh.name?sh.name:null,sheets:job.sheets.map(function(s){return {name:s.name,cells:s.cells}})};
  for(var k in t.read)if(Object.prototype.hasOwnProperty.call(t.read,k))rd[k]=t.read[k];
  rep.read=rd;
  return rep;
}
function run(msg,P,force){
  if(!job.sheets.length)throw {code:"empty"};
  var cfg=msg.config||job.config||{};job.config=cfg;arrange(cfg);
  var R=cfg.read||{},want=msg.sheet!=null?msg.sheet:R.sheet!=null?R.sheet:null,si=sheetIndex(want);if(want==null)si=firstSheet(si,cfg);
  var t=job.tables[si],key=readKey(cfg);
  if(force||!t||t.readKey!==key){t=build(si,cfg,P);job.tables[si]=t}
  P("stats",null,null,true);
  t.related=relatedFor(si,cfg,P);
  /* the name on the tab often says what bare headers leave out ("Percent full" over columns named for reservoirs) */
  var sh0=job.sheets[si];if(t.read)t.read.tab=EA.book&&sh0&&!sh0.joined?(sh0.tab||sh0.name||null):null;
  var rep=EA.analyze.analyze(t,cfg);
  decorate(rep,t,si);
  if(job.related.length)rep.related=job.related.map(function(r){return {name:r.name,rows:r.n,columns:r.cols.length}});
  job.table=t;job.si=si;job.report=rep;
  return {type:"report",report:rep};
}
/* second edition: tables the reader placed beside this one (a second file or pasted table), and the other small sheets of a
   workbook. They are never joined here; the book only inspects the keys they share. */
/* Which tab opens when nobody has chosen one. Size decides unless a tab of comparable size holds figures that matter more:
   takings before a rota, bookings before a price list. Every tab stays one click away under Sheet. */
function firstSheet(si,cfg){
  if(!EA.book||!EA.book.opening||cfg.book===false||job.sheets.length<2||job.sheets.length>12||job.sheets[si].joined)return si;
  if(job.first&&job.first.sheets===job.sheets&&job.first.key===job.arranged)return job.first.at;
  var O=EA.book.opening,size=function(s){return (s.extent&&s.extent.nums||0)*10+(s.cells||1)},top=size(job.sheets[si]),all=0,best=si,bw=-Infinity;job.sheets.forEach(function(s){all+=s.cells||0});
  if(all<=120000){var ws=job.sheets.map(function(sh,i){
      if(sh.joined||size(sh)<.2*top||(sh.cells!=null&&sh.cells>60000))return null;
      try{var tb=job.tables[i];if(!tb){tb=build(i,{read:{}},function(){});tb.readKey=null;job.tables[i]=tb}
        var x=O.otherTab({cols:[],N:0,read:{tab:null}},{name:sh.name,tab:sh.tab||sh.name,cols:tb.cols,n:tb.n,read:tb.read}),mm=x&&O.main(x);
        return mm?mm.s+5*Math.min(1,size(sh)/top)-.75*i:null}catch(e){return null}});
    bw=ws[si]==null?-Infinity:ws[si]+4;ws.forEach(function(w,i){if(w!=null&&w>bw){bw=w;best=i}})}
  job.first={sheets:job.sheets,key:job.arranged,at:best};return best}
function relatedFor(si,cfg,P){
  if(!EA.book)return null;
  var out=job.related.slice();
  var me=job.sheets[si];
  if(job.sheets.length>1&&job.sheets.length<=12)job.sheets.forEach(function(sh,i){
    if(i===si||(sh.cells!=null&&sh.cells>60000))return;
    /* the same rows read another way are not a second table */
    if(sh.joined&&sh.joined.names.indexOf(me.name)>=0||me.joined&&me.joined.names.indexOf(sh.name)>=0)return;
    try{var tb=job.tables[i];if(!tb){tb=build(i,{read:{}},function(){});tb.readKey=null;job.tables[i]=tb}if(tb&&tb.cols&&tb.n)out.push({name:sh.name||("sheet "+(i+1)),cols:tb.cols,n:tb.n,read:tb.read,tab:sh.joined?null:(sh.tab||sh.name||null),joined:!!sh.joined,at:i})}catch(e){}
  });
  return out.length?out:null;
}
function relate(msg,P){
  if(!job.sheets.length)throw {code:"empty",message:"Load a file first."};
  if(msg.clear){job.related=[];return run({config:msg.config||job.config},P,false)}
  var text=msg.text!=null?String(msg.text):null;
  if(text==null&&msg.buffer){var d=I.decode(bytesOf(msg.buffer));text=d.text}
  if(text==null)throw {code:"empty"};
  var rows=I.parseDelimited(text,null,{name:msg.name||""}),t=I.buildTable(rows,{read:{},name:msg.name||""});
  if(t.empty||!t.n||!t.cols.length)throw {code:"empty",message:"The second table has no rows."};
  job.related=job.related.filter(function(r){return r.name!==(msg.name||"the second table")}).concat([{name:msg.name||"the second table",cols:t.cols,n:t.n,read:t.read,placed:true}]).slice(-3);
  return run({config:msg.config||job.config},P,false);
}
/* F7: the page sends a validated query; it runs here on the rows, and only the computed table goes back */
function query(msg){
  if(!job.table||!job.report)throw {code:"empty",message:"Load a file first."};
  var Q=EA.insights;if(!Q||typeof Q.runQuery!=="function")throw {code:"failed",message:"Questions are not available in this view."};
  var t=job.table,T=null,tc=job.report.time&&job.report.time.column;
  if(tc&&EA.time&&typeof EA.time.model==="function"){var c=t.cols.filter(function(x){return x.name===tc})[0];if(c)try{T=EA.time.model(c,null)}catch(e){T=null}}
  /* P2: the active filter from the last analyze applies to questions too, and the result says what base it used */
  var cfg=job.config||{},mask=null,base={rows:t.n,of:t.n,filter:null};
  if(Array.isArray(cfg.filter)&&cfg.filter.length&&EA.analyze&&typeof EA.analyze.buildFilter==="function"){
    var fl=EA.analyze.buildFilter(t.cols,cfg.filter,t.n);if(fl&&fl.info&&fl.info.some(function(f){return f.applied})){mask=fl.mask;var nn=0;for(var i=0;i<t.n;i++)if(mask[i])nn++;base={rows:nn,of:t.n,filter:fl.info.filter(function(f){return f.applied})}}}
  if(T&&mask){var c2=t.cols.filter(function(x){return x.name===tc})[0];if(c2)try{T=EA.time.model(c2,mask)}catch(e){}}
  /* what each column means in the report on screen decides how a question may combine it */
  var means={},o={means:means};(job.report.profile||[]).forEach(function(c){if(c.means)means[c.name]=c.means});if(mask)o.rowsMask=mask;
  if(EA.semantics&&Object.keys(means).some(function(k){return !means[k].adds}))try{var ax=EA.semantics.timeAxis(t.cols);if(ax)o.when=ax.t}catch(e){}
  var res=Q.runQuery(t,T,msg.query,o);res.base=base;
  return {type:"result",result:res};
}

/* msg: see the protocol above. post receives progress and results. getXLSX returns SheetJS (or a promise of it) on demand. */
function handle(msg,post,getXLSX){
  msg=msg||{};var id=msg.id,P=poster(post,id);
  function out(m){if(id!=null)m.id=id;post(m)}
  return Promise.resolve().then(function(){
    if(msg.type==="load")return Promise.resolve(load(msg,P,getXLSX)).then(function(){return run(msg,P,true)});
    if(msg.type==="reparse")return run(msg,P,true);
    if(msg.type==="analyze")return run(msg,P,false);
    if(msg.type==="relate")return relate(msg,P);
    if(msg.type==="query")return query(msg);
    if(msg.type==="ping")return {type:"pong"};
    throw {code:"failed",message:"Unknown message type: "+msg.type};
  }).then(function(r){if(r)out(r)}).catch(function(e){
    if(e&&!e.code&&typeof console!=="undefined"&&console.warn)console.warn("Skive A: engine error",e);
    out({type:"error",code:e&&e.code||"failed",message:e&&e.message||String(e||"")});
  });
}
/* for tests and diagnostics: what the current job holds (no rows) */
function jobInfo(){return {id:job.id,name:job.name,format:job.format,encoding:job.encoding,sheets:job.sheets.map(function(s){return {name:s.name,cells:s.cells}}),hasTable:!!job.table,keepsText:job.sheets.some(function(s){return s.text!=null}),keepsFile:!!(job.file||job.bytes)}}

/* files:true tells the page it may post File objects (read here with FileReaderSync, or file.arrayBuffer() on the main thread) */
EA.engine={handle:handle,jobInfo:jobInfo,files:true};

/* The merged Engine facade: every export of stats, ingest, analyze and engine under one object, as the single
   stats.js used to return. app.js and charts.js read it as window.Engine (E.fmt, E.pct, E.nice, E.niceStep, E.handle). */
var Engine={};
[EA.stats,EA.ingest,EA.analyze,EA.engine].forEach(function(ns){if(ns)for(var k in ns)if(Object.prototype.hasOwnProperty.call(ns,k))Engine[k]=ns[k]});
Object.defineProperty(Engine,"EA",{value:EA,enumerable:false});
EA.Engine=Engine;root.Engine=Engine;
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
