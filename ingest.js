/* Skive A engine, part 2 of 4: reading files (EA.ingest). Needs stats.js.
   Decoding, format sniffing, delimited text, number and date grammar, header/total/footer detection,
   wide-to-long reshaping, column typing, Excel sheets, and the "how we read your file" record (table.read).
   Every guess is recorded in table.read so the page can show it and the user can correct it (config.read). */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var DAY=EA.stats.DAY;
var NOW=Date.now(),THIS_YEAR=new Date(NOW).getUTCFullYear(),CUR_YY=THIS_YEAR%100;
function num(n){return Number(n).toLocaleString("en-US",{maximumFractionDigits:2})}
function plural(n,one,many){return n===1?one:many}
function q(s){return "\u201c"+s+"\u201d"}
function clip(s,n){s=String(s).replace(/\s+/g," ").trim();return s.length>n?s.slice(0,n-1)+"\u2026":s}

/* ================= decoding ================= */
/* count invalid UTF-8 sequences (not U+FFFD characters that are validly encoded) */
function badUtf8(u){
  var bad=0,i=0,n=u.length,c,k,j;
  while(i<n){c=u[i];if(c<0x80){i++;continue}
    k=c>=0xF5?-1:c>=0xF0?3:c>=0xE0?2:c>=0xC2?1:-1;
    if(k<0){bad++;i++;continue}
    for(j=1;j<=k;j++)if(i+j>=n||(u[i+j]&0xC0)!==0x80)break;
    if(j>k)i+=k+1;else{bad++;i++}}
  return bad;
}
/* UTF-16 without a byte-order mark shows up as a zero byte in every other position */
function utf16Guess(u){
  var n=Math.min(u.length,4000)&~1;if(n<4)return null;
  var ze=0,zo=0;for(var i=0;i<n;i+=2){if(u[i]===0)ze++;if(u[i+1]===0)zo++}
  var h=n/2;if(zo/h>.3&&ze/h<.05)return "utf-16le";if(ze/h>.3&&zo/h<.05)return "utf-16be";return null;
}
/* bytes -> {text, encoding}. UTF-8 is tried strictly; Windows-1252 is used only when many bytes are not UTF-8. */
function decode(buf){
  var u=buf instanceof Uint8Array?buf:new Uint8Array(buf),enc=null,t;
  if(u[0]===0xFF&&u[1]===0xFE)enc="utf-16le";else if(u[0]===0xFE&&u[1]===0xFF)enc="utf-16be";
  else if(!(u[0]===0xEF&&u[1]===0xBB&&u[2]===0xBF))enc=utf16Guess(u);
  if(enc){t=new TextDecoder(enc).decode(u);if(t.charCodeAt(0)===0xFEFF)t=t.slice(1);return {text:t,encoding:enc}}
  try{t=new TextDecoder("utf-8",{fatal:true}).decode(u);return {text:t,encoding:"utf-8"}}catch(e){}
  var bad=badUtf8(u);
  if(bad>20||bad>u.length*.001){try{return {text:new TextDecoder("windows-1252").decode(u),encoding:"windows-1252"}}catch(e){}}
  return {text:new TextDecoder("utf-8").decode(u),encoding:"utf-8",invalid:bad};
}
function decodeText(buf){return decode(buf).text}
/* what the decoded head of a non-zip, non-OLE file really is */
function sniffFormat(text){
  var h=text.slice(0,2048).replace(/^[\ufeff\s]+/,"").toLowerCase();
  if(/^<\?xml/.test(h)){var big=text.slice(0,16384).toLowerCase();
    if(/urn:schemas-microsoft-com:office:spreadsheet|urn:oasis:names:tc:opendocument/.test(big))return "xml";
    if(/<html|<table/.test(big))return "html";return "text"}
  if(/^(<!doctype html|<html|<table|<head|<body|<meta)/.test(h))return "html";
  if(/^[\[{]/.test(h))return "json";
  return "text";
}
/* a JSON array of records (or of arrays), or an object holding one -> rows of strings */
function jsonCell(v){if(v==null)return "";if(typeof v==="boolean")return v?"Yes":"No";if(typeof v==="number")return isFinite(v)?String(v):"";if(typeof v==="string")return v;try{return JSON.stringify(v).slice(0,200)}catch(e){return ""}}
function parseJSONTable(text){
  var o;try{o=JSON.parse(text)}catch(e){return null}
  var arr=null,k;
  if(Array.isArray(o))arr=o;else if(o&&typeof o==="object"){for(k in o)if(Array.isArray(o[k])&&o[k].length&&o[k][0]&&typeof o[k][0]==="object"){arr=o[k];break}}
  if(!arr||!arr.length)return null;
  var rows;
  if(Array.isArray(arr[0]))rows=arr.map(function(r){return Array.isArray(r)?r.map(jsonCell):[jsonCell(r)]});
  else{
    if(!arr[0]||typeof arr[0]!=="object")return null;
    /* R14: one level of nested objects becomes dotted columns (address.city); arrays and deeper nesting stay as text */
    var keys=[],seen={};
    function isObj(v){return v&&typeof v==="object"&&!Array.isArray(v)}
    for(var i=0;i<arr.length&&keys.length<500;i++){var r=arr[i];if(r&&typeof r==="object")for(k in r){if(isObj(r[k])){for(var k2 in r[k]){var dk=k+"."+k2;if(!seen[dk]){seen[dk]=1;keys.push(dk)}}}else if(!seen[k]){seen[k]=1;keys.push(k)}}}
    function get(r,key){if(!r||typeof r!=="object")return null;if(key in r&&!isObj(r[key]))return r[key];var d=key.indexOf(".");if(d<0)return null;var a=r[key.slice(0,d)];return isObj(a)?a[key.slice(d+1)]:null}
    rows=[keys].concat(arr.map(function(r){return keys.map(function(key){return jsonCell(get(r,key))})}));
  }
  rows.src=rows.map(function(_,i){return i+1});rows.delimiter=null;rows.quoteRepairs=[];
  return rows;
}

/* ================= delimited text ================= */
var DELIMS=[",",";","\t","|"];
var SEP_LINE=/^sep=(.)[ \t]*(\r\n|\n|\r)/i;
/* the quote-aware tokenizer. Returns rows; rows.src[i] is the 1-based line where row i starts.
   A quote that never closes, or that spans more than two line breaks and is followed by something other than a
   delimiter or a line break, is a stray quote mark: it is read as text and its row is listed in rows.quoteRepairs. */
function tokenize(text,i,delim,opts){
  opts=opts||{};
  var rows=[],src=[],rep=[],row=[],n=text.length,dc=delim.charCodeAt(0),line=opts.line0||1,rowLine=line,ch,start,field,k;
  var max=opts.maxRows||0,prog=opts.progress,nextTick=50000;
  while(i<n){
    ch=text.charCodeAt(i);
    if(ch===32){k=i+1;while(k<n&&text.charCodeAt(k)===32)k++;if(text.charCodeAt(k)===34){i=k;ch=34}} /* comma-space files: skip spaces before an opening quote */
    if(ch===34){
      var q0=i,j=i+1,close=-1,qq;
      for(;;){qq=text.indexOf('"',j);if(qq<0)break;if(text.charCodeAt(qq+1)===34){j=qq+2;continue}close=qq;break}
      var ok=close>=0,nl=0;
      if(ok){
        var a1=text.indexOf("\n",q0),a2=text.indexOf("\r",q0);
        if((a1>=0&&a1<close)||(a2>=0&&a2<close)){
          for(k=q0+1;k<close;k++){ch=text.charCodeAt(k);if(ch===10)nl++;else if(ch===13&&text.charCodeAt(k+1)!==10)nl++}
          if(nl>2){k=close+1;while(k<n&&text.charCodeAt(k)===32)k++;ch=k<n?text.charCodeAt(k):-1;if(!(ch===-1||ch===dc||ch===10||ch===13))ok=false}
        }
      }
      if(ok){
        field=text.slice(q0+1,close);if(field.indexOf('""')>=0)field=field.replace(/""/g,'"');
        i=close+1;line+=nl;
        if(i<n){ch=text.charCodeAt(i);if(ch!==dc&&ch!==10&&ch!==13){start=i;while(i<n){ch=text.charCodeAt(i);if(ch===dc||ch===10||ch===13)break;i++}var tail=text.slice(start,i);if(tail.trim())field+=tail}}
      }else{
        rep.push(rowLine);start=q0;i=q0+1;
        while(i<n){ch=text.charCodeAt(i);if(ch===dc||ch===10||ch===13)break;i++}
        field=text.slice(start,i);
      }
      row.push(field);
    }else{
      start=i;while(i<n){ch=text.charCodeAt(i);if(ch===dc||ch===10||ch===13)break;i++}
      row.push(text.slice(start,i));
    }
    if(i>=n)break;
    ch=text.charCodeAt(i);
    if(ch===dc){i++;if(i>=n)row.push("");continue}
    if(ch===13&&text.charCodeAt(i+1)===10)i++;
    i++;rows.push(row);src.push(rowLine);row=[];line++;rowLine=line;
    if(max&&rows.length>=max){rows.truncated=true;break}
    if(prog&&rows.length>=nextTick){nextTick+=50000;prog(i,n)}
  }
  if(row.length){rows.push(row);src.push(rowLine)}
  rows.src=src;rows.quoteRepairs=rep;
  return rows;
}
function mode(arr){var c={},best=0,bv=0;for(var i=0;i<arr.length;i++){var v=arr[i];c[v]=(c[v]||0)+1;if(c[v]>best||(c[v]===best&&v>bv)){best=c[v];bv=v}}return {value:bv,count:best}}
/* delimiter by trial parsing: the candidate whose rows most often have the modal field count (>=2) wins,
   with a bonus when the header row has that count too. A sep= line and a .tsv/.tab name are strong priors. */
function sniffDialect(text,name){
  var s0=text.charCodeAt(0)===0xFEFF?1:0,sep=SEP_LINE.exec(text.slice(s0,s0+16));
  if(sep)return {delimiter:sep[1],confidence:"proven",reason:"sep line",sepLine:true,scores:{}};
  var head=text.slice(s0,65536),lines=head.split(/\r\n|\n|\r/).filter(function(l){return l.trim()!==""}).slice(0,50);
  if(head.length<text.length-s0&&lines.length>1)lines.pop();
  if(/\.(tsv|tab)$/i.test(name||"")&&head.indexOf("\t")>=0)return {delimiter:"\t",confidence:"proven",reason:"file name",scores:{}};
  if(lines.length>=2&&lines.every(function(l){return l.indexOf("\t")>=0}))return {delimiter:"\t",confidence:"high",reason:"tab in every line",scores:{}};
  /* R15: one pasted column of formatted numbers (Sales / 1,234 / 12,500): every comma sits inside a digit group and the
     header has none, so it is one column, not two */
  if(lines.length>=3&&lines[0].indexOf(",")<0&&!/[;\t|]/.test(lines.join(""))){var allC=0,grpC=0;lines.forEach(function(l){allC+=(l.match(/,/g)||[]).length;grpC+=(l.match(/\d,\d{3}(?!\d)/g)||[]).length});
    if(allC>0&&grpC===allC)return {delimiter:null,confidence:"high",reason:"one column with digit grouping",scores:{}}}
  var res=[],semiLines=lines.filter(function(l){return l.indexOf(";")>=0}).length;
  DELIMS.forEach(function(d,order){
    var rows=tokenize(head,0,d,{maxRows:60}).filter(function(r){return r.length>1||(r[0]&&r[0].trim()!=="")}).slice(0,50);
    if(head.length<text.length-s0&&rows.length>1)rows.pop();
    if(!rows.length)return;
    var counts=rows.map(function(r){return r.length}),md=mode(counts);
    if(md.value<2){res.push({d:d,score:0,modal:md.value,order:order});return}
    var score=md.count/rows.length+(counts[0]===md.value?.25:0);
    if(d===","&&semiLines>=lines.length*.8){var all=(head.match(/,/g)||[]).length,dig=(head.match(/\d,\d/g)||[]).length;if(all&&dig/all>=.5)score*=.5}
    res.push({d:d,score:score,modal:md.value,order:order});
  });
  res.sort(function(a,b){return b.score-a.score||b.modal-a.modal||a.order-b.order});
  var scores={};res.forEach(function(r){scores[r.d]=+r.score.toFixed(3)});
  if(!res.length||res[0].score<=0)return {delimiter:",",confidence:"default",reason:"one column",scores:scores};
  var margin=res[0].score-(res[1]?res[1].score:0);
  return {delimiter:res[0].d,confidence:margin>=.2?"high":"low",reason:"trial parse",scores:scores};
}
function sniffDelim(text,name){return sniffDialect(text,name).delimiter}
/* text -> rows. opts: {name, maxRows, progress(done,total)}. rows carry .delimiter, .src, .quoteRepairs, .dialect */
function parseDelimited(text,delim,opts){
  if(delim&&typeof delim==="object"){opts=delim;delim=null}
  opts=opts||{};text=String(text||"");
  var i=text.charCodeAt(0)===0xFEFF?1:0,info=null,line0=1;
  if(!delim){info=sniffDialect(text,opts.name);delim=info.delimiter}
  var single=delim==null;if(single)delim="\u0000";
  else info={delimiter:delim,confidence:"proven",reason:"chosen",scores:{}};
  var sep=SEP_LINE.exec(text.slice(i,i+16));if(sep){i+=sep[0].length;line0=2;info.sepLine=true}
  var rows=tokenize(text,i,delim,{maxRows:opts.maxRows,progress:opts.progress,line0:line0});
  rows.delimiter=single?null:delim;rows.dialect=info;
  return rows;
}

/* ================= numbers ================= */
var MISSING=/^(na|n\/a|nan|null|none|nil|-+|\u2014|\u2013|\?+|#n\/a|#div\/0!|#value!|#ref!|#null!|#name\?|#num!|missing|tbd|\.)$/i;
function isMissing(s){if(s==null||s==="")return true;var c=s.charCodeAt(0);if(c>=48&&c<=57)return false;return s.length<9&&MISSING.test(s.trim())}
var LONE_DASH=/^\s*[-\u2013\u2014]\s*$/;
var CUR=/[$\u20ac\u00a3\u00a5\u20b9]/;
var CUR_SYM={"US$":"$","USD":"$","$":"$","A$":"A$","AU$":"A$","AUD":"A$","C$":"C$","CA$":"C$","CAD":"C$","NZ$":"NZ$","NZD":"NZ$","HK$":"HK$","HKD":"HK$","S$":"S$","SGD":"S$",
  "R$":"R$","BRL":"R$","MX$":"MX$","MXN":"MX$","\u20ac":"\u20ac","EUR":"\u20ac","\u00a3":"\u00a3","GBP":"\u00a3","\u00a5":"\u00a5","JPY":"\u00a5","CNY":"\u00a5","RMB":"\u00a5",
  "\u20b9":"\u20b9","INR":"\u20b9","Rs.":"\u20b9","Rs":"\u20b9","\u20a9":"\u20a9","KRW":"\u20a9","\u20bd":"\u20bd","RUB":"\u20bd","\u20ba":"\u20ba","TRY":"\u20ba","\u20aa":"\u20aa","ILS":"\u20aa",
  "\u0e3f":"\u0e3f","THB":"\u0e3f","\u20b1":"\u20b1","PHP":"\u20b1","\u20ab":"\u20ab","\u00a2":"\u00a2"};
var CUR_WORDS=["CHF","SEK","NOK","DKK","PLN","ZAR","CZK","HUF","IDR","MYR","kr.","kr","Kr","z\u0142","K\u010d","Ft","lei"];
var CUR_TOKENS=Object.keys(CUR_SYM).concat(CUR_WORDS).sort(function(a,b){return b.length-a.length});
function reEsc(s){return s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}
var CUR_ALT=CUR_TOKENS.map(reEsc).join("|");
var CUR_PRE=new RegExp("^("+CUR_ALT+")\\s*(?=[\\d.,(\\-\\u2212+])"),CUR_SUF=new RegExp("([\\d.)]|\\s)("+CUR_ALT+")$");
function symOf(tok){if(CUR_SYM[tok])return CUR_SYM[tok];return tok.replace(/\.$/,"")+" "}
var SCALE={k:1e3,K:1e3,M:1e6,MM:1e6,B:1e9,bn:1e9,Bn:1e9,BN:1e9};
var RE_SCALE=/^(.*\d)\s?(k|K|MM|M|bn|Bn|BN|B)$/;
var RE_UNIT=/^(.*\d)\s*([A-Za-z\u00b5\u00b0][A-Za-z0-9\u00b2\u00b3\/.]{0,9}|["\u2033\u201d']|\u00b0[CF])$/;
var RE_CRDR=/^(.*[\d)])\s*(cr|dr)\.?$/i,RE_TMINUS=/^(.*\d)\s*[-\u2212]$/;
var FAST_DOT=/^-?\d+(\.\d+)?$/,FAST_INT=/^-?\d+$/;
var GRP_DOT=/^\d{1,3}([,\u00a0\u202f\u2009 '\u2019]\d{3})+(\.\d+)?$/,GRP_DOT_STRIP=/[,\u00a0\u202f\u2009 '\u2019]/g,LAKH=/^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/;
var GRP_COM=/^\d{1,3}([.\u00a0\u202f\u2009 '\u2019]\d{3})+(,\d+)?$/,GRP_COM_STRIP=/[.\u00a0\u202f\u2009 '\u2019]/g;
function numBody(t,dec,o){
  if(dec===","){
    if(/^\d+(,\d*)?$|^,\d+$/.test(t)){if(t.indexOf(",")>=0)o.sep=true;return parseFloat(t.replace(",","."))}
    if(GRP_COM.test(t)){o.sep=true;return parseFloat(t.replace(GRP_COM_STRIP,"").replace(",","."))}
    if(/^\d+(,\d+)?e[+-]?\d+$/i.test(t))return parseFloat(t.replace(",","."));
    return NaN;
  }
  if(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)){if(t.indexOf(".")>=0)o.sep=true;return parseFloat(t)}
  if(GRP_DOT.test(t)){o.sep=true;return parseFloat(t.replace(GRP_DOT_STRIP,""))}
  if(LAKH.test(t)){o.sep=true;return parseFloat(t.replace(/,/g,""))}
  return NaN;
}
var SCR={};
/* the number grammar. Returns the signed base value or NaN, and fills o with what was seen:
   o.cur (currency token), o.pct, o.suf (K/M/B multiplier, not applied), o.unit, o.cr (-1 credit, +1 debit, not applied),
   o.zero (an accounting dash), o.fn (footnote marker), o.sep (decimal or grouping separator present).
   dec is the decimal mark: "." or ",". */
var DAY_MONTH=/^\d{1,2}(?:st|nd|rd|th)?[ \-\/.]?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?$/i;
function readNum(s,dec,o){
  o=o||SCR;o.cur=null;o.pct=false;o.suf=1;o.unit=null;o.cr=0;o.zero=false;o.fn=false;o.sep=false;
  var c=s.charCodeAt(0),L=s.length;
  if((c>=48&&c<=57)||(c===45&&L>1)){ /* plain numbers without a regex: digits, one optional decimal point (not under a decimal comma) */
    var k=c===45?1:0,dot=-1,ok=true,ch2;
    for(;k<L;k++){ch2=s.charCodeAt(k);if(ch2>=48&&ch2<=57)continue;if(ch2===46&&dot<0&&dec!==","){dot=k;continue}ok=false;break}
    if(ok&&dot!==L-1&&!(c===45&&dot===1)){if(dot>0)o.sep=true;return +s}
  }
  var t=s.trim(),m,guard,changed,neg=false;if(!t)return NaN;
  if(DAY_MONTH.test(t))return NaN;
  if(t.indexOf("[")>=0){var t2=t.replace(/\[(\d{1,3}|[a-z]|note \d+)\]/gi,"").trim();if(t2!==t){o.fn=true;t=t2}}
  for(guard=0,changed=true;changed&&guard<5;guard++){changed=false;
    if(t.charAt(0)==="("&&t.charAt(t.length-1)===")"){neg=!neg;t=t.slice(1,-1).trim();changed=true}
    c=t.charAt(0);
    if(c==="-"||c==="\u2212"||c==="\u2013"){neg=!neg;t=t.slice(1).trim();changed=true}else if(c==="+"){t=t.slice(1).trim();changed=true}
    if(!o.cur&&(m=CUR_PRE.exec(t))){o.cur=m[1];t=t.slice(m[0].length);changed=true}
  }
  for(guard=0,changed=true;changed&&guard<5;guard++){changed=false;
    if(t.charAt(t.length-1)==="%"){o.pct=true;t=t.slice(0,-1).trim();changed=true}
    if(!o.cur&&(m=CUR_SUF.exec(t))){o.cur=m[2];t=t.slice(0,t.length-m[2].length).trim();changed=true}
    if(!o.cr&&(m=RE_CRDR.exec(t))){o.cr=/c/i.test(m[2])?-1:1;t=m[1].trim();changed=true}
    if((m=RE_TMINUS.exec(t))){neg=!neg;t=m[1].trim();changed=true}
    if(t.charAt(0)==="("&&t.charAt(t.length-1)===")"){neg=!neg;t=t.slice(1,-1).trim();changed=true}
    c=t.charAt(0);if(c==="-"||c==="\u2212"){neg=!neg;t=t.slice(1).trim();changed=true}
  }
  if(o.cur&&(t===""||LONE_DASH.test(t))){o.zero=true;return 0}
  var v=numBody(t,dec,o);
  if(v!==v){
    if((m=RE_SCALE.exec(t))){v=numBody(m[1].trim(),dec,o);if(v===v)o.suf=SCALE[m[2]]}
    if(v!==v&&(m=RE_UNIT.exec(t))&&!/^e[+-]?\d/i.test(m[2])){v=numBody(m[1].trim(),dec,o);if(v===v)o.unit=m[2]}
  }
  if(v!==v||!isFinite(v))return NaN;
  return neg?-v:v;
}
/* one value on its own: returns a number or NaN. Suffixes, units and CR/DR are column-level choices, so they are NaN here.
   flags.cur, flags.pct and flags.sym are counted when given. eu: the decimal mark is a comma. */
function parseNum(s,flags,eu){
  var v=readNum(String(s),eu?",":".",SCR);
  if(v!==v||SCR.suf!==1||SCR.unit||SCR.cr)return NaN;
  if(flags){if(SCR.cur){flags.cur++;var sy=symOf(SCR.cur);flags.sym[sy]=(flags.sym[sy]||0)+1}if(SCR.pct)flags.pct++}
  return v;
}
/* which way does one written number prove the decimal mark? "eu", "us" or null when it could be either */
function numStyleOf(s){
  var t=String(s).replace(/[^\d.,]/g,""),nc=t.split(",").length-1,nd=t.split(".").length-1;if(!nc&&!nd)return null;
  var lc=t.lastIndexOf(","),ld=t.lastIndexOf("."),after=t.length-1-Math.max(lc,ld),lead0=/^0[.,]/.test(t);
  if(nc&&nd)return lc>ld?"eu":"us";
  if(nc)return nc>1?"us":(after!==3||lead0)?"eu":null;
  return nd>1?"eu":(after!==3||lead0)?"us":null;
}
function numStyle(list){var eu=0,us=0;for(var i=0;i<list.length;i++){var k=numStyleOf(list[i]);if(k==="eu")eu++;else if(k==="us")us++}return eu>0&&eu>us*3?"eu":"us"}
/* only cells that read as a number one way or the other count as proof (not versions, dates or IPs) */
var PS={};
function proofOf(s){var st=numStyleOf(s);if(!st)return null;return (readNum(s,st==="eu"?",":".",PS)===readNum(s,st==="eu"?",":".",PS))?st:null}

/* ================= durations ================= */
var RE_CLOCK=/^(\d{1,3}):([0-5]\d)(?::([0-5]\d)(?:[.,]\d+)?)?$/,RE_AMPM=/^(\d{1,2})(?::([0-5]\d))?(?::([0-5]\d))?\s*([ap])\.?\s?m\.?$/i;
var RE_DUR=/^(?:(\d+(?:[.,]\d+)?)\s*d(?:ays?)?\s*)?(?:(\d+(?:[.,]\d+)?)\s*h(?:ours?|rs?)?\s*)?(?:(\d+(?:[.,]\d+)?)\s*m(?:in(?:ute)?s?)?\s*)?(?:(\d+(?:[.,]\d+)?)\s*s(?:ec(?:ond)?s?)?)?$/i;
function fnum(x){return x?parseFloat(String(x).replace(",",".")):0}
/* "1:02:03", "2:31", "1h 20m", "2m 31s", "90 min" -> seconds. o.kind: "clock" (h:mm:ss), "clock2" (two parts), "ampm", "unit" */
function parseDuration(s,o){
  o=o||{};var t=String(s).trim(),m;
  if((m=RE_CLOCK.exec(t))){o.h=+m[1];if(m[3]!=null){o.kind="clock";return o.h*3600+(+m[2])*60+(+m[3])}o.kind="clock2";return o.h*3600+(+m[2])*60}
  if((m=RE_AMPM.exec(t))&&(m[2]!=null)){var h=+m[1]%12+(/p/i.test(m[4])?12:0);o.kind="ampm";o.h=h;return h*3600+(+m[2])*60+(m[3]?+m[3]:0)}
  if(t&&/[a-z]/i.test(t)&&(m=RE_DUR.exec(t))&&(m[1]||m[2]||m[3]||m[4])){
    var parts=(m[1]?1:0)+(m[2]?1:0)+(m[3]?1:0)+(m[4]?1:0);
    if(parts===1&&m[3]&&/^\d+(?:[.,]\d+)?\s*m$/i.test(t))return NaN; /* a bare "5m" may be meters or millions */
    o.kind="unit";return fnum(m[1])*86400+fnum(m[2])*3600+fnum(m[3])*60+fnum(m[4]);
  }
  return NaN;
}
function durationText(sec){
  if(sec==null||sec!==sec)return "";var neg=sec<0?"-":"";sec=Math.round(Math.abs(sec));
  var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;
  return neg+(h?h+"h "+m+"m"+(s?" "+s+"s":""):m?m+"m"+(s?" "+s+"s":""):s+"s");
}

/* ================= dates ================= */
var MON={};
[["jan","january","januar","j\u00e4nner","janvier","janv","enero","ene","janeiro","gennaio","gen","januari"],
 ["feb","february","februar","f\u00e9vrier","fevrier","f\u00e9vr","fevr","febrero","fevereiro","fev","febbraio","februari"],
 ["mar","march","m\u00e4rz","maerz","marz","mars","marzo","mar\u00e7o","marco","maart","mrt"],
 ["apr","april","avril","avr","abril","abr","aprile"],
 ["may","mai","mayo","maio","maggio","mag","mei"],
 ["jun","june","juni","juin","junio","junho","giugno","giu"],
 ["jul","july","juli","juillet","juil","julio","julho","luglio","lug"],
 ["aug","august","ao\u00fbt","aout","agosto","ago","augustus"],
 ["sep","sept","september","septembre","septiembre","setiembre","setembro","set","settembre"],
 ["oct","october","oktober","okt","octobre","octubre","outubro","out","ottobre","ott"],
 ["nov","november","novembre","noviembre","novembro"],
 ["dec","december","dezember","dez","d\u00e9cembre","decembre","d\u00e9c","diciembre","dic","dezembro","dicembre"]].forEach(function(l,i){l.forEach(function(w){MON[w]=i})});
var NFD=typeof "".normalize==="function";
function monthOf(w){if(!w)return -1;var k=String(w).toLowerCase().replace(/\.$/,""),v=MON[k];if(v!=null)return v;if(NFD){v=MON[k.normalize("NFD").replace(/[\u0300-\u036f]/g,"")];if(v!=null)return v}return -1}
function yy(y,len){return len===2||y<100?(y<=CUR_YY+1?2000+y:1900+y):y}
function utc(y,m,d,hh,mm,ss){
  if(y<100)y=yy(y,2);
  if(y<1900||y>2100||m<0||m>11||d<1||d>31)return NaN;
  var t=Date.UTC(y,m,d,hh||0,mm||0,ss||0);if(new Date(t).getUTCMonth()!==m)return NaN;return t;
}
var RE_TIME=/^(?:at\s+|um\s+|\u00e0\s+)?(\d{1,2})[:h.](\d{2})(?::(\d{2}))?(?:[.,]\d+)?\s*(?:([ap])\.?\s?m\.?)?/i;
function clock(rest){if(!rest)return 0;var m=RE_TIME.exec(String(rest).trim());if(!m)return 0;var h=+m[1];if(m[4]){h=h%12+(/p/i.test(m[4])?12:0)}if(h>23||+m[2]>59)return 0;return (h*3600+(+m[2])*60+(m[3]?+m[3]:0))*1000}
function plusT(t,ms){return t!==t?t:t+ms}
var RE_ISO=/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[T ](\d{1,2}):(\d{2})(?::\d{2})?.*)?$/,
    RE_YMD=/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})(?:\s.*)?$/,
    RE_NUM=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})(?:[ T,]+(.*))?$/,
    RE_DMY=/^(\d{1,2})(?:st|nd|rd|th|er|e|\u00ba|\.)?(?:\s+de(?=\s))?[\s\-\/.]*([A-Za-z\u00c0-\u024f]{3,10})\.?(?:\s+de(?=\s))?,?[\s\-\/]+(\d{4}|\d{2})(?:,?\s+(.*))?$/i,
    RE_MDY=/^([A-Za-z\u00c0-\u024f]{3,10})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:,?\s+(.*))?$/i,
    RE_MY=/^([A-Za-z\u00c0-\u024f]{3,10})\.?(?:[\s\-]+(\d{4})|(?:-|\s*['\u2019])(\d{2}))$/i,
    RE_YQ=/^(\d{4})[\s\-]?Q([1-4])$/i,RE_QY=/^Q([1-4])[\s\-]+(\d{4})$/i;
var RE_WD=/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lun|mer|jeu|ven|sam|dim|lunes|martes|mi\u00e9rcoles|miercoles|jueves|viernes|s\u00e1bado|sabado|domingo)\.?,?\s+/i;
function parseDate1(t,dmy,ymd){
  var m,c=t.charCodeAt(0),mo;
  if(c>=48&&c<=57){
    if((m=RE_ISO.exec(t)))return utc(+m[1],+m[2]-1,m[3]?+m[3]:1,m[4]?+m[4]:0,m[5]?+m[5]:0);
    if((m=RE_NUM.exec(t))){var ms=clock(m[4]);
      if(ymd&&m[1].length===2&&m[3].length===2)return plusT(utc(yy(+m[1],2),+m[2]-1,+m[3]),ms);
      var y=yy(+m[3],m[3].length);
      return plusT(dmy?utc(y,+m[2]-1,+m[1]):utc(y,+m[1]-1,+m[2]),ms)}
    if((m=RE_YMD.exec(t)))return utc(+m[1],+m[2]-1,+m[3]);
    if((m=RE_DMY.exec(t))&&(mo=monthOf(m[2]))>=0)return plusT(utc(yy(+m[3],m[3].length),mo,+m[1]),clock(m[4]));
    if((m=RE_YQ.exec(t)))return utc(+m[1],(+m[2]-1)*3,1);
    return NaN;
  }
  if((m=RE_MDY.exec(t))&&(mo=monthOf(m[1]))>=0)return plusT(utc(+m[3],mo,+m[2]),clock(m[4]));
  if((m=RE_MY.exec(t))&&(mo=monthOf(m[1]))>=0)return m[2]?utc(+m[2],mo,1):utc(yy(+m[3],2),mo,1);
  if((m=RE_QY.exec(t)))return utc(+m[2],(+m[1]-1)*3,1);
  return NaN;
}
/* text -> UTC ms or NaN. order: "mdy" (default), "dmy" (true also means day first) or "ymd" for two-digit-year-first forms */
function parseDate(s,order){
  var dmy=order===true||order==="dmy",ymd=order==="ymd",t=String(s).trim();if(!t)return NaN;
  var v=parseDate1(t,dmy,ymd),w;
  if(v!==v&&(w=RE_WD.exec(t)))v=parseDate1(t.slice(w[0].length).trim(),dmy,ymd);
  return v;
}
var DATE_NAME=/date|time|day|created|updated|modified|period|datum|fecha|data|jour|when|timestamp|unix|epoch/i;
function validYMD8(s){var y=+s.slice(0,4),m=+s.slice(4,6),d=+s.slice(6,8);return utc(y,m-1,d)===utc(y,m-1,d)&&y>=1900}
/* dates written as numbers: YYYYMMDD (always when every value is valid), and only under a date-like name
   Excel serials 20000-80000 and 10- or 13-digit epoch times */
function numDateKind(smp,named){
  var n8=0,ser=0,e10=0,e13=0,sn=smp.length,i,t;if(!sn)return null;
  for(i=0;i<sn;i++){t=smp[i].trim();
    if(/^\d{8}$/.test(t)){if(validYMD8(t))n8++}
    else if(/^\d{5}(\.\d+)?$/.test(t)){var v=+t;if(v>=20000&&v<=80000)ser++}
    else if(/^\d{10}$/.test(t))e10++;else if(/^\d{13}$/.test(t))e13++}
  if(n8===sn)return "ymd8";
  if(!named)return null;
  if(n8>=sn*.9)return "ymd8";if(ser>=sn*.9)return "serial";if(e10>=sn*.9)return "epoch";if(e13>=sn*.9)return "epochms";
  return null;
}
function numDateValue(t,kind){
  t=t.trim();var v;
  if(kind==="ymd8"){if(!/^\d{8}$/.test(t))return NaN;return utc(+t.slice(0,4),+t.slice(4,6)-1,+t.slice(6,8))}
  if(!/^\d+(\.\d+)?$/.test(t))return NaN;v=+t;
  if(kind==="serial"){if(v<20000||v>80000)return NaN;return Math.round((v-25569)*DAY/1000)*1000}
  if(kind==="epoch")v*=1000;
  var y=new Date(v).getUTCFullYear();return y>=1980&&y<=2100?v:NaN;
}

/* ================= table cleaning ================= */
function filled(r){var c=0;for(var i=0;i<r.length;i++){var v=r[i];if(v!=null&&String(v).trim()!=="")c++}return c}
function cellStr(v){return v==null?"":String(v).trim()}
var KS={};
/* a loose look at one cell before the decimal mark is known: "blank", "num", "date" or "text" */
function kindOf(s){
  s=cellStr(s);if(!s)return "blank";
  if(readNum(s,".",KS)===readNum(s,".",KS)||readNum(s,",",KS)===readNum(s,",",KS))return "num";
  if(isMissing(s))return "blank";
  if(parseDuration(s)===parseDuration(s))return /:/.test(s)?"date":"num";
  if(parseDate(s)===parseDate(s)||parseDate(s,true)===parseDate(s,true)||RE_CLOCK.test(s))return "date";
  return "text";
}
var TOTAL_RE=/^(grand\s+)?(sub)?totals?\b|\b(sub)?totals?:?$|^total\s+(for\s+)?|^sum\b|^overall\b|^gesamt|^summe\b|^insgesamt/i;
var SUMMARY_RE=/^(averages?|avg|mean|median|max(?:imum)?|min(?:imum)?|highest|lowest|best|worst|peak|count|mittelwert|durchschnitt|promedio|moyenne|media)\b\.?:?\s*(?:$|\(|per\b|of\b|for\b|value|week|month|day|year)/i;
var FOOT_RE=/^(source|sources|notes?|\*|\u2020|accrual basis|cash basis|prepared|printed|generated|quelle|anmerkung|hinweis|fuente|nota|kontostand|saldo|closing balance|ending balance|opening balance)/i;
/* balance lines in bank exports: the first or last row, not a transaction (R8, R12) */
var DERIVED_RE=/^(net\s+(income|profit|loss|operating\s+income|other\s+income|revenue|sales)|gross\s+(profit|margin)|operating\s+(income|profit)|ebitda|ebit)\b/i;
var BAL_RE=/^(beginning|opening|starting|ending|closing)\s+balance\b|^balance\s+(brought|carried)\s+forward|^(kontostand|anfangssaldo|endsaldo|saldo)\b/i;
/* numeric header names are real names when they are years over non-year data, or a 1..k scale next to a text cell */
function numericNames(row,below){
  var nums=[],cols=[],text=0;
  for(var j=0;j<row.length;j++){var s=cellStr(row[j]);if(!s)continue;if(/^\d+$/.test(s)){nums.push(+s);cols.push(j)}else if(kindOf(s)==="text")text++}
  /* "Region, 2025": one year over figures that are not years names them just as two do */
  if(nums.length<2&&!(EA.book&&nums.length===1&&text>0&&nums[0]>=1900&&nums[0]<=2100))return {};
  var distinct=new Set(nums).size===nums.length,out={};
  if(distinct&&nums.every(function(v){return v>=1900&&v<=2100})){
    var yearBody=0,tot=0;below.forEach(function(r){cols.forEach(function(j){var s=cellStr(r[j]);if(!s)return;tot++;if(/^\d{4}$/.test(s)&&+s>=1900&&+s<=2100)yearBody++})});
    if(!tot||yearBody/tot<.5)cols.forEach(function(j){out[j]=true});return out;
  }
  if(distinct&&text>0&&nums.length>=3){var s2=nums.slice().sort(function(a,b){return a-b});if((s2[0]===1||s2[0]===0)&&s2[s2.length-1]-s2[0]===s2.length-1)cols.forEach(function(j){out[j]=true})}
  return out;
}
/* score the first 15 non-blank rows as the header; the winner has full width, unique text cells and type contrast with the rows below */
function pickHeader(body,W){
  var best=null,lim=Math.max(1,Math.min(15,body.length-1)),K=body.slice(0,lim+30).map(function(r){return r.map(kindOf)});
  var need=Math.min(3,body.length-1);
  function kd(r,j){var row=K[r];return row&&j<row.length?row[j]:"blank"}
  for(var i=0,fullAbove=false;i<lim;i++){
    var row=body[i],below=body.slice(i+1,i+31),fh=filled(row);if(!fh)continue;
    var width=Math.max(W,row.length),numCols=[],numBody={},j,tw;
    for(j=0;j<width;j++){var f=0,nd=0,nn=0;for(var r=0;r<below.length;r++){var k=kd(i+1+r,j);if(k!=="blank"){f++;if(k==="num"||k==="date")nd++;if(k==="num")nn++}}
      if(f>=need&&f>0&&nd/f>=.8){numCols.push(j);if(nn/f>=.8)numBody[j]=1}}
    var names=fullAbove?{}:numericNames(row,below),vals={},uniq=0,text=0,contrast=0,bodyLike=0;
    for(j=0;j<row.length;j++){var s0=cellStr(row[j]);if(s0&&numBody[j]&&kd(i,j)==="date"&&periodOf(s0))names[j]=true /* "Jan 2025" over numbers is a column name */
      /* "2025 sales", "2 bed", "90 day": a number with a word of its own, over figures that do not carry the word, names the column */
      else if(EA.book&&!fullAbove&&s0&&numBody[j]&&kd(i,j)==="num"&&(tw=/^\d[\d.,]*\s*-?\s*([a-z][a-z .&\/-]*[a-z])\s*(?:\([^)]*\))?$/i.exec(s0))&&!below.some(function(r){return cellStr(r[j]).toLowerCase().slice(-tw[1].length)===tw[1].toLowerCase()}))names[j]=true}
    for(j=0;j<row.length;j++){var s=cellStr(row[j]);if(!s)continue;if(!vals[s.toLowerCase()]){vals[s.toLowerCase()]=1;uniq++}var kk=kd(i,j);if(kk==="text"||names[j])text++}
    numCols.forEach(function(j){var s=cellStr(row[j]);if(!s)return;var kk=kd(i,j);if(kk==="text"||names[j])contrast++;else if(kk==="num")bodyLike++});
    var score=(fh>=.8*W?2:0)+uniq/fh+text/fh+(numCols.length?3*contrast/numCols.length-bodyLike/numCols.length:0)-2*Math.max(0,W-fh)/W-.02*i;
    if(!best||score>best.score+1e-9)best={i:i,score:score,contrast:contrast,numCols:numCols,names:names,text:text,fh:fh};
    if(fh>=.8*W)fullAbove=true; /* numeric names (years, 1..k) count only on the first full-width row */
  }
  return best||{i:0,contrast:0,numCols:[],names:{},text:0,fh:0};
}
function allText(row,minFilled){var f=0;for(var j=0;j<row.length;j++){var k=kindOf(row[j]);if(k==="blank")continue;if(k!=="text")return false;f++}return f>=(minFilled||2)}
function hasDupes(row){var seen={},d=false;row.forEach(function(v){var s=cellStr(v).toLowerCase();if(!s)return;if(seen[s])d=true;seen[s]=1});return d}
function combineHeads(up,low){
  var n=Math.max(up.length,low.length),out=[],carry="";
  for(var j=0;j<n;j++){var a=cellStr(up[j]),b=cellStr(low[j]);
    if(a)carry=a;else if(b&&carry&&j>0&&cellStr(low[j-1]))a=carry; /* a group label written once over several columns */
    out.push(a&&b?(a.toLowerCase()===b.toLowerCase()?a:EA.book&&periodOf(a)&&!periodOf(b)?b+" "+a:a+" "+b):(a||b))}
  return out;
}
/* rows (array of arrays of strings, with optional rows.src line numbers) -> {headers, raw, n, notes, dupes, read...}
   opts: {read: config.read overrides, delimiter, rowLimit} */
/* An account told line by line: what was there, what came in, what went out, what was left. The closing line follows from the others in every
   column, so it is not a total of them and not a footer. */
var OPEN_LINE=/^(the )?(opening|beginning|starting|start|brought forward|b\/?f(wd)?|previous)\b|\b(brought forward|b\/f|bfwd|b\/fwd|at (the )?(start|beginning))\b/i,
  CLOSE_LINE=/^(the )?(closing|ending|end|carried forward|c\/?f(wd)?|final|current|new)\b|\b(carried forward|c\/f|cfwd|c\/fwd|at (the )?end|left( over)?|remaining|on hand|in stock)\b/i,
  NOT_MOVE=/\b(total|totals|sub-?totals?|net|surplus|deficit|movement|change|difference)\b/i,
  CAME_IN=/\b(in|received|receipts?|bought|purchas\w*|add(?:ed|itions?)?|born|births?|new|join\w*|hired|starters|deposits?|income|credits?|delivered|deliver(?:y|ies)|made|produced|opened|arriv\w*|returned|returns|gain\w*|earned|wages|salary|subscriptions?|subs|donations?|raffle|takings|fees|interest received|admitted|enrolled|raised|contributions?)\b/i,
  WENT_OUT=/\b(out|issued|sold|sales|died|deaths?|used|usage|spent|spend(?:ing)?|withdraw\w*|leavers|leaving|lost|loss(?:es)?|wast\w*|brok\w*|closed|paid|payments?|debits?|shipped|dispatched|expens\w*|costs?|resolved|removed|gone|expired|written off|culled|discharged|hire|rent|insurance|repairs?|bills?|fees paid|interest charged|drawings|repaid|repayments?|cancelled)\b/i;
function waysOf(name){if(/^\W*(less|minus|deduct)\b/i.test(name))return -1;if(/^\W*(add|plus)\b/i.test(name))return 1;var a=CAME_IN.test(name),b=WENT_OUT.test(name);return a&&!b?1:b&&!a?-1:0}
/* one set of signs that carries the opening figure to the closing one in every column; when several would do, the words decide */
function signsFor(open,close,lines,names,dps){
  var k=lines.length,fit=[],m=open.length,c;if(!k||k>10)return null;
  for(var b=0;b<(1<<k);b++){var ok=true;for(c=0;c<m&&ok;c++){var s=open[c];for(var x=0;x<k;x++)s+=(b>>x&1?-1:1)*lines[x][c];if(Math.abs(s-close[c])>.51*Math.pow(10,-dps[c])*(dps[c]?Math.sqrt(k+2):1)+1e-9)ok=false}if(ok)fit.push(b);if(fit.length>64)return null}
  if(!fit.length)return null;
  var best=null,tie=false,signed=lines.some(function(l){return l.some(function(v){return v<0})});
  fit.forEach(function(b){var w=0,bad=0;for(var x=0;x<k;x++){if(lines[x].every(function(v){return !v}))continue;var sg=b>>x&1?-1:1,y=waysOf(names[x]),neg=lines[x].every(function(v){return v<=0});if(neg&&sg<0)bad++;if(!y||neg)continue;if(y===sg)w++;else bad++}
    var sc=w-2*bad;if(!best||sc>best.sc){best={b:b,sc:sc,bad:bad};tie=false}else if(sc===best.sc)tie=true});
  if(signed&&fit.indexOf(0)>=0)best={b:0,sc:0,bad:0},tie=false;
  if(tie||best.bad&&(m<3||fit.length>1))return null;
  return names.map(function(n,x){return best.b>>x&1?-1:1})}
function moveLines(data,kinds,colDec,head){
  var lc=-1,nc=[],j,i,rowsN=[],seen={},o={};if(data.length<3||data.length>24)return null;
  for(j=0;j<kinds.length;j++){if(kinds[j]==="date")return null;if(kinds[j]==="text"){if(lc>=0)return null;lc=j}else if(kinds[j]==="num")nc.push(j)}
  if(lc<0||!nc.length)return null;
  for(i=0;i<data.length;i++){var nm=cellStr(data[i][lc]),v=nc.map(function(c){var s=cellStr(data[i][c]);if(!s||isMissing(s))return NaN;var x=readNum(s,colDec[c],o);return x===x?x*(o.suf||1):NaN});if(!nm||v.every(function(x){return x!==x}))continue;if(seen[nm.toLowerCase()])return null;seen[nm.toLowerCase()]=1;rowsN.push({i:i,name:nm,v:v})}
  if(rowsN.length<3||rowsN.length>16)return null;
  var a=[0,1].filter(function(x){return OPEN_LINE.test(rowsN[x].name)})[0],z=[rowsN.length-1,rowsN.length-2].filter(function(x){return x>a+1&&CLOSE_LINE.test(rowsN[x].name)&&!OPEN_LINE.test(rowsN[x].name)})[0];
  /* "Balance per bank" to "Balance per cash book", "Entitlement" to "Remaining": the first line is what there was and the last what there is */
  var n1=rowsN[0].name,n2=rowsN[rowsN.length-1].name;if(a==null||z==null){if(/\bbalance\b/i.test(n1)&&/\bbalance\b/i.test(n2)||/\b(entitlement|allowance)\b/i.test(n1)&&/\b(left|remaining|remainder|balance|available)\b/i.test(n2)){a=0;z=rowsN.length-1}else return null}
  var use=nc.map(function(c,k){return k}).filter(function(k){return rowsN[a].v[k]===rowsN[a].v[k]&&rowsN[z].v[k]===rowsN[z].v[k]&&!/%|\b(rate|change|difference|variance|average)\b/i.test(cellStr((head||[])[nc[k]]))});if(!use.length)return null;
  var dps=use.map(function(k){var d=0;rowsN.forEach(function(r){var m=/[.,](\d{1,2})\D*$/.exec(cellStr(data[r.i][nc[k]]));if(m&&r.v[k]%1)d=Math.max(d,m[1].length)});return d}),pick=function(r){return use.map(function(k){return r.v[k]===r.v[k]?r.v[k]:0})};
  var mid=rowsN.slice(a+1,z),sets=[mid.filter(function(r){return !NOT_MOVE.test(r.name)}),mid.filter(function(r){return /\btotals?\b/i.test(r.name)&&!/\b(net|surplus|deficit|movement)\b/i.test(r.name)})];
  for(var q9=0;q9<sets.length;q9++){var s=sets[q9];if(!s.length)continue;var sg=signsFor(pick(rowsN[a]),pick(rowsN[z]),s.map(pick),s.map(function(r){return r.name}),dps);
    if(sg)return {open:rowsN[a].i,close:rowsN[z].i,moves:s.map(function(r,x){return {i:r.i,s:sg[x]}}),label:lc,cols:use.map(function(k){return nc[k]})}}
  return null}
/* what stands over the names of the lines when it is only a unit: "kg", "in litres", "%" */
var CORNER_UNIT=/^(?:in |all in )?\(?(%|per ?cent|kg|kilos?|tonnes?|km|miles|litres?|liters?|kwh|mwh|gwh|hours|hrs|minutes|mins|m3|m\u00b3)\)?$/i,
  CORNER_MONEY=/^(?:in |all in )?\(?(?:(?:US|A|NZ|C|HK|S)?[\u00a3$\u20ac\u00a5]|GBP|USD|EUR|CHF|AUD|CAD)\s*['\u2019]?\s*(?:m|mn|mill?ions?|bn|billions?|k|0{3}s?|thousands?)?\)?\.?$/i;
function toTable(rows,opts){
  opts=opts||{};var R=opts.read||{},notes=[],skipped=[],i,j;
  var src=rows.src||null,delim=opts.delimiter!==undefined?opts.delimiter:rows.delimiter;
  var keepSet={},dropSet={};(R.keep||[]).forEach(function(r){keepSet[r]=1});(R.drop||[]).forEach(function(r){dropSet[r]=1});
  var body=[],bsrc=[],emptyRows=0;
  for(i=0;i<rows.length;i++){var r0=rows[i];if(r0&&filled(r0)){
      if(r0.every(function(v){return /^[\s:\-|]*$/.test(v==null?"":String(v))}))continue; /* markdown separator line */
      body.push(r0);bsrc.push(src?src[i]:i+1)}else emptyRows++}
  var read={headerRow:0,skipped:skipped,choices:[],quoteRepairs:(rows.quoteRepairs||[]).length};
  if(!body.length)return {headers:[],raw:[],n:0,notes:notes,empty:true,read:read};
  var widths=[];for(i=0;i<Math.min(body.length,200);i++)widths.push(filled(body[i]));
  var W=Math.max(1,mode(widths).value);
  /* header row */
  var h,hasHeader=true,hp=null,hs=[];
  if(R.headerRow===0){h=0;hasHeader=false}
  else if(R.headerRow!=null&&bsrc.indexOf(R.headerRow)>=0)h=bsrc.indexOf(R.headerRow);
  else{
    hp=pickHeader(body,W);h=hp.i;
    var head0=body[h],numHead=0;for(j=0;j<head0.length;j++){var hs0=cellStr(head0[j]);if(hs0&&!hp.names[j]&&kindOf(hs0)!=="text")numHead++}
    if(hp.contrast===0&&numHead>=Math.max(1,filled(head0)*.6)&&body.length>h+1){hasHeader=false;h=0;while(h<hp.i&&filled(body[h])<.8*W)h++} /* data starts at the first full-width row */
  }
  for(i=0;i<h;i++)skipped.push({row:bsrc[i],kind:"title",text:clip(body[i].filter(function(v){return cellStr(v)}).join(" \u00b7 "),120),values:[]});
  if(h>0)notes.push({level:"info",text:h+" title or note "+plural(h,"row","rows")+" above the header "+plural(h,"was","were")+" skipped."});
  var head=hasHeader?body[h].slice():[],dataStart=hasHeader?h+1:h,headRows=[h];
  if(hasHeader&&R.headerRow==null){
    var nx=body[h+1],pv=h>0?body[h-1]:null;
    var numCols=hp?hp.numCols:[];
    if(nx&&body.length>h+2&&allText(nx,2)&&(numCols.length?numCols.filter(function(j){return kindOf(nx[j])==="text"}).length>=numCols.length*.5:false)&&(hasDupes(head)||hasDupes(nx)||filled(head)<filled(nx))){
      head=combineHeads(head,nx);dataStart=h+2;headRows=[h,h+1];
    }else if(pv&&(allText(pv,2)||EA.book&&filled(pv)>=2&&pv.every(function(v){return kindOf(v)==="blank"||kindOf(v)==="text"||periodOf(cellStr(v))}))&&hasDupes(head)){
      head=combineHeads(pv,head);headRows=[h-1,h];skipped.pop();if(h-1===0)notes.pop();
    }
  }
  if(hasHeader)read.headerRow=bsrc[h];
  if(hp){
    read.choices.push({key:"headerRow",value:read.headerRow,alternatives:bsrc.slice(0,Math.min(6,body.length)).filter(function(x){return x!==read.headerRow}).concat(hasHeader?[0]:[]),
      confidence:!hasHeader?"low":hp.contrast>0||(hp.text===hp.fh&&h===0)?"high":"low"});
  }
  if(headRows.length>1)notes.push({level:"info",text:"The header spans two rows, so names like "+q(head.filter(function(x,j){return cellStr(x)&&cellStr(x).indexOf(" ")>0})[0]||head[0])+" combine them."});
  if(!hasHeader&&R.headerRow!==0)notes.push({level:"warn",text:"No header row was found, so columns are named Column 1, Column 2 and so on."});
  var data=body.slice(dataStart),dsrc=bsrc.slice(dataStart);
  if(hasHeader&&!data.length)return {headers:head.map(cellStr),raw:[],n:0,notes:notes,empty:true,headerOnly:true,read:read};
  if(opts.rowLimit&&data.length>opts.rowLimit){data=data.slice(0,opts.rowLimit);dsrc=dsrc.slice(0,opts.rowLimit);notes.push({level:"warn",text:"Only the first "+num(opts.rowLimit)+" rows were read."})}
  var ncol=head.length;for(i=0;i<data.length;i++)if(data[i].length>ncol)ncol=data[i].length;
  /* column kinds and the file's decimal mark, from an even sample of the data */
  var sstep=Math.max(1,Math.floor(data.length/200)),kinds=[],proofs=[],EU=0,US=0;
  for(j=0;j<ncol;j++){var f=0,nn=0,dd=0,eu=0,us=0;
    for(i=0;i<data.length;i+=sstep){var s=cellStr(data[i][j]);if(!s)continue;var k=kindOf(s);if(k==="blank")continue;f++;if(k==="num"){nn++;var p=proofOf(s);if(p==="eu")eu++;else if(p==="us")us++}else if(k==="date")dd++}
    kinds.push(f>=1&&nn/f>=.8?"num":f>=1&&dd/f>=.8?"date":f?"text":"blank");proofs.push({eu:eu,us:us});EU+=eu;US+=us}
  var dec,decConf;
  if(R.decimal===","||R.decimal==="."){dec=R.decimal;decConf="proven"}
  else{dec=(delim===";"&&US===0)||(EU>0&&US===0)?",":".";decConf=(EU>0)!==(US>0)?"proven":(EU>0&&US>0)?"proven":delim===";"?"inferred":"default"}
  if(EA.book&&!R.decimal&&delim===";"&&US===0&&EU===0){var th9=0,cur9=0,small9=0,big9=0;
    for(j=0;j<ncol;j++){if(kinds[j]!=="num")continue;var hc9=/[$\u20ac\u00a3\u00a5\u20b9]|\b(gbp|eur|usd|chf|aud|cad)\b/i.test(cellStr(head[j]));
      for(i=0;i<data.length;i+=sstep){var s9=cellStr(data[i][j]);if(!s9)continue;
        if(/^\D*[1-9]\d{0,2}(,\d{3})+\D*$/.test(s9)){th9++;if(hc9||/[$\u20ac\u00a3\u00a5\u20b9]/.test(s9)||/,\d{3},/.test(s9))cur9++}else if(/^\D*\d{1,3}\D*$/.test(s9))small9++;else if(/^\D*\d{4,}\D*$/.test(s9))big9++}}
    /* three digits after every comma: money never has them as decimals, and beside plain numbers under a thousand they are thousands */
    if(th9>=2&&(cur9>0||small9>0&&!big9)){dec=".";decConf="inferred"}}
  var colDec=proofs.map(function(p){if(R.decimal)return dec;var same=dec===","?p.eu:p.us,other=dec===","?p.us:p.eu;return other>=3&&other>same?(dec===","?".":","):dec});
  read.decimal=dec;read.decimalConfidence=decConf;
  if(EU||US||delim===";")read.choices.push({key:"decimal",value:dec,alternatives:[dec===","?".":","],confidence:decConf});
  var typed=[];for(j=0;j<ncol;j++)if(kinds[j]==="num"||kinds[j]==="date")typed.push(j);
  var NO=[];
  function rowNums(r){var out=[];for(var j2=0;j2<typed.length;j2++){var c=typed[j2];if(kinds[c]!=="num")continue;var s=cellStr(r[c]);if(!s)continue;var v=readNum(s,colDec[c],NO);if(v===v)out.push(v*(NO.suf||1))}return out}
  /* the figures of a row by column position */
  function cellsOf(r){var o={};for(var j2=0;j2<typed.length;j2++){var c=typed[j2];if(kinds[c]!=="num")continue;var s=cellStr(r[c]);if(!s)continue;var v=readNum(s,colDec[c],NO);if(v===v)o[c]=v*(NO.suf||1)}return o}
  function fits(s,j2){if(kinds[j2]==="num"){var v=readNum(s,colDec[j2],NO);return v===v||isMissing(s)}if(kinds[j2]==="date"){var k=kindOf(s);return k==="date"||k==="blank"||/^\d{5,13}$/.test(s)}return true}
  function labelOf(r){var seen=0;for(var j2=0;j2<r.length&&seen<2;j2++){var s=cellStr(r[j2]);if(!s)continue;seen++;if(kinds[j2]!=="num"&&TOTAL_RE.test(s)&&kindOf(s)==="text")return {col:j2,text:s}}return null}
  var drop=new Uint8Array(data.length),removed=[],acc8=EA.book&&hasHeader?moveLines(data,kinds,colDec,head):null,moves9=R.wide!=="keep"&&R.lines!=="keep"?acc8:null,moveSet={};
  /* told to read every line as a row, its first and last lines are rows as well */
  if(acc8&&!moves9){moveSet[acc8.open]=moveSet[acc8.close]=1}
  if(moves9){moveSet[moves9.open]=moveSet[moves9.close]=1;moves9.moves.forEach(function(x){moveSet[x.i]=1})}
  function remove(ix,kind,text,values){if(keepSet[dsrc[ix]]||moveSet[ix]&&kind!=="user")return false;drop[ix]=1;var e={row:dsrc[ix],kind:kind,text:clip(text,120),values:values||[]};skipped.push(e);removed.push(e);return true}
  var dsrc9=dsrc.slice();
  /* footers, from the bottom */
  for(var fb=data.length-1,guard=0;fb>=0&&guard<10;fb--,guard++){
    var fr=data[fb],ff=filled(fr),first="";for(j=0;j<fr.length;j++){if(cellStr(fr[j])){first=cellStr(fr[j]);break}}
    if(labelOf(fr))break;
    var fails=0;typed.forEach(function(c){var s=cellStr(fr[c]);if(s&&!fits(s,c))fails++});
    var isNote=/^(notes?|\*|\u2020|anmerkung|hinweis|nota)/i.test(first);
    if(FOOT_RE.test(first)||(ff<=1&&W>=3&&data.length>3)||(typed.length>=2&&fails>=Math.max(1,typed.length*.5))){if(!remove(fb,isNote?"note":"footer",fr.filter(function(v){return cellStr(v)}).join(" \u00b7 ")))break}
    else break;
  }
  /* total and subtotal rows anywhere: a total label, and blank sibling labels or numbers that add up */
  var dimCols=[];for(j=0;j<ncol;j++)if(kinds[j]==="text")dimCols.push(j);
  var cands=[];for(i=0;i<data.length;i++){if(drop[i])continue;var lb=labelOf(data[i]);if(lb)cands.push({i:i,lb:lb})}
  /* a last row whose numbers are exactly the sum of every row above it is a total, whatever its label says ("All services") */
  (function(){var last=-1,above=0,r,c;for(r=data.length-1;r>=0;r--)if(!drop[r]){last=r;break}
    if(last<0||cands.some(function(x){return x.i===last}))return;for(r=0;r<last;r++)if(!drop[r])above++;if(above<3)return;
    var hit=0,miss=0,RATEISH=/%|\brate\b|\bavg\b|average|\bmean\b|\bper\b|\/|ratio|price|margin|score|rating|percent|\bpct\b/i;
    for(c=0;c<ncol;c++){if(kinds[c]!=="num")continue;var s=cellStr(data[last][c]);if(!s||/%/.test(s)||(hasHeader&&RATEISH.test(cellStr(head[c]))))continue;
      var v=readNum(s,colDec[c],NO);if(v!==v)continue;v*=NO.suf||1;var sum=0,any=false;
      for(r=0;r<last;r++){if(drop[r]||EA.book&&cands.some(function(x){return x.i===r}))continue;var t=cellStr(data[r][c]);if(!t)continue;var w=readNum(t,colDec[c],NO);if(w===w){sum+=w*(NO.suf||1);any=true}}
      if(any&&sum!==0&&Math.abs(v-sum)<=1e-9*Math.max(1,Math.abs(sum)))hit++;else miss++}
    if(!hit||miss)return;var tc=-1;for(c=0;c<ncol;c++)if(kinds[c]!=="num"&&cellStr(data[last][c])){tc=c;break}
    if(tc<0)return;/* "Profit" under takings and costs written as minus numbers is what is left, not one more total */if(EA.book&&(PROFITISH.test(cellStr(data[last][tc]))||EARNS.test(cellStr(data[last][tc]))&&data.some(function(d,r9){return r9<last&&!drop[r9]&&PROFITISH.test(cellStr(d[tc]))})))return;cands.push({i:last,lb:{col:tc,text:cellStr(data[last][tc])},struct:true})})();
  /* the same at the top: a first row that holds the sum of every row below it ("All regions", "UK") is their total */
  if(EA.book)(function(){var top=-1,r,c,below=0;for(r=0;r<data.length;r++)if(!drop[r]){top=r;break}
    if(top<0||cands.some(function(x){return x.i===top}))return;for(r=top+1;r<data.length;r++)if(!drop[r]&&!cands.some(function(x){return x.i===r}))below++;if(below<2)return;
    var hit=0,miss=0,tc=-1;for(c=0;c<ncol;c++)if(kinds[c]!=="num"&&cellStr(data[top][c])){tc=c;break}if(tc<0)return;var says=/^(all|every|whole|entire|combined|overall|everything|everyone|uk|gb|usa?|eu|world|national|group|company|both)\b/i.test(cellStr(data[top][tc]));
    for(c=0;c<ncol;c++){if(kinds[c]!=="num")continue;var s=cellStr(data[top][c]);if(!s||/%/.test(s)||(hasHeader&&/%|\brate\b|\bavg\b|average|\bmean\b|\bper\b|\/|ratio|price|margin|score|rating|percent|\bpct\b/i.test(cellStr(head[c]).replace(/_/g," "))))continue;
      var v=readNum(s,colDec[c],NO);if(v!==v)continue;v*=NO.suf||1;var sum=0,any=false;for(r=top+1;r<data.length;r++){if(drop[r]||cands.some(function(x){return x.i===r}))continue;var t=cellStr(data[r][c]);if(!t)continue;var w=readNum(t,colDec[c],NO);if(w===w){sum+=w*(NO.suf||1);any=true}}
      if(any&&sum!==0&&Math.abs(v-sum)<=1e-9*Math.max(1,Math.abs(sum)))hit++;else miss++}
    if(miss||!hit||!(says||hit>=2&&below>=3)||PROFITISH.test(cellStr(data[top][tc])))return;
    /* sales are what the costs and the profit under them come to: that is a statement, not a total standing on top of its parts */
    if(!says&&(EARNS.test(cellStr(data[top][tc]))||data.some(function(d,r9){return r9>top&&!drop[r9]&&PROFITISH.test(cellStr(d[tc]))})))return;cands.unshift({i:top,lb:{col:tc,text:cellStr(data[top][tc])},struct:true})})();
  /* the same word again and again, alone beside its figures, each time holding the sum of the rows since the last one ("Week", "Page", "Block"): a subtotal, whatever it is called */
  if(EA.book)(function(){var by={},r,c;for(r=0;r<data.length;r++){if(drop[r]||cands.some(function(x){return x.i===r}))continue;var tc=-1,more=false,k=0;
      for(c=0;c<data[r].length;c++){var s=cellStr(data[r][c]);if(!s)continue;if(kinds[c]==="num"){k++;continue}if(tc>=0)more=true;tc=c}
      if(more||tc<0||!k)continue;var ky=tc+"|"+cellStr(data[r][tc]).toLowerCase();(by[ky]=by[ky]||[]).push({i:r,c:tc,t:cellStr(data[r][tc])})}
    Object.keys(by).forEach(function(ky){var g=by[ky],from=0,most=0;if(g.length<2)return;
      var ok=g.every(function(x){var hit=0,miss=0,n9=0;for(r=from;r<x.i;r++)if(!drop[r])n9++;most=Math.max(most,n9);if(!n9)return false;
        for(c=0;c<ncol;c++){if(kinds[c]!=="num")continue;var s=cellStr(data[x.i][c]);if(!s)continue;var v=readNum(s,colDec[c],NO);if(v!==v)continue;v*=NO.suf||1;var sum=0;
          for(r=from;r<x.i;r++){if(drop[r])continue;var t=cellStr(data[r][c]),w=t?readNum(t,colDec[c],NO):NaN;if(w===w)sum+=w*(NO.suf||1)}
          if(v&&Math.abs(v-sum)<=.011*Math.sqrt(n9+1))hit++;else miss++}
        from=x.i+1;return hit>0&&!miss});
      if(ok&&most>=2)g.forEach(function(x){cands.push({i:x.i,lb:{col:x.c,text:x.t},struct:true})})});
    cands.sort(function(a,b){return a.i-b.i})})();
  /* summary lines under the table ("Average", "Median", "Highest"): the figures restate the rows above and are not one more row */
  for(var sb=data.length-1,sg=0;sb>=3&&sg<8;sb--,sg++){
    if(drop[sb])continue;var sr0=data[sb],sl=-1;for(j=0;j<sr0.length;j++)if(cellStr(sr0[j])){sl=j;break}
    if(sl<0||kinds[sl]==="num")break;var sm0=SUMMARY_RE.exec(cellStr(sr0[sl]));if(!sm0){if(labelOf(sr0))continue;break}
    var what=/^(av|mean|mittel|promedio|moyenne|media)/i.test(sm0[1])?"mean":/^med/i.test(sm0[1])?"median":/^(max|high|best|top|peak)/i.test(sm0[1])?"max":/^(min|low|worst)/i.test(sm0[1])?"min":"count",good=0,seen0=0;
    for(j=0;j<ncol;j++){if(kinds[j]!=="num")continue;var c0=cellStr(sr0[j]);if(!c0)continue;var v0=readNum(c0,colDec[j],NO);if(v0!==v0)continue;seen0++;var pool0=[];
      for(var r0=0;r0<sb;r0++){if(drop[r0]||labelOf(data[r0])||SUMMARY_RE.test(cellStr(data[r0][sl])))continue;var w0=readNum(cellStr(data[r0][j]),colDec[j],NO);if(w0===w0)pool0.push(w0)}
      if(!pool0.length)continue;pool0.sort(function(a,b){return a-b});var t0=0;pool0.forEach(function(x){t0+=x});var mid0=pool0.length>>1,
        want0=what==="mean"?t0/pool0.length:what==="median"?(pool0.length%2?pool0[mid0]:(pool0[mid0-1]+pool0[mid0])/2):what==="max"?pool0[pool0.length-1]:what==="min"?pool0[0]:pool0.length;
      if(Math.abs(v0-want0)<=Math.max(.51,Math.abs(want0)*.02))good++}
    var sib0=dimCols.filter(function(c){return c!==sl}).every(function(c){var x=cellStr(sr0[c]);return !x||isMissing(x)});
    if((seen0&&good>=.5*seen0)||(!seen0&&sib0)){if(!remove(sb,"summary",cellStr(sr0[sl]),rowNums(sr0)))break}else break;
  }
  if(cands.length){
    var numCols2=[];for(j=0;j<ncol;j++)if(kinds[j]==="num")numCols2.push(j);
    var isCand=new Uint8Array(data.length);cands.forEach(function(c){isCand[c.i]=1});
    /* a label column with one value throughout (Currency code: USD) says nothing about whether a row is a total */
    var constCol={};dimCols.forEach(function(c){var v0=null,same=true;for(var r=0;r<data.length&&same;r++){if(isCand[r])continue;var s=cellStr(data[r][c]);if(!s)continue;if(v0==null)v0=s;else if(s!==v0)same=false}if(same)constCol[c]=1});
    var NONADD=/%|\brate\b|\bctr\b|\bavg\b|average|\bmean\b|\bcp[acmv]\b|\bper\b|\/|ratio|price|margin|\broas\b|score|rating|percent|\bpct\b|balance|\bbal\b/i,nonAdd={};
    numCols2.forEach(function(c){var hn=hasHeader?cellStr(head[c]):"",pc=0,nn=0;for(var r=0;r<data.length&&nn<50;r++){var s=cellStr(data[r][c]);if(!s)continue;nn++;if(/%/.test(s))pc++}
      if(NONADD.test(hn)||(nn&&pc>=nn*.5))nonAdd[c]=1});
    var prefix=numCols2.map(function(){return new Float64Array(data.length+1)});
    numCols2.forEach(function(c,ci){var P=prefix[ci];for(var r=0;r<data.length;r++){var v=NaN;if(!isCand[r]&&!drop[r]){var s=cellStr(data[r][c]);if(s){v=readNum(s,colDec[c],NO);if(v===v)v*=NO.suf||1}}P[r+1]=P[r]+(v===v?v:0)}});
    var prev=-1,lastSub=cands.length?cands[cands.length-1].i:-1;
    cands.forEach(function(cd){
      var r=data[cd.i],sibBlank=false,sibs=dimCols.filter(function(c){return c!==cd.lb.col&&!constCol[c]});
      /* "--" and "n/a" in a sibling label count as blank (R1) */
      if(sibs.length)sibBlank=sibs.every(function(c){var s=cellStr(r[c]);return !s||isMissing(s)});
      /* rates, percents and averages never add up, so they neither confirm nor contradict a total (R1) */
      function arith(from,to){var match=0,bad=0;if(to==null)to=cd.i;numCols2.forEach(function(c,ci){if(nonAdd[c])return;var s=cellStr(r[c]);if(!s||/%/.test(s))return;var v=readNum(s,colDec[c],NO);if(v!==v)return;v*=NO.suf||1;var sum=prefix[ci][to]-prefix[ci][from];var tol=Math.max(Math.abs(sum)*.005,1);if(Math.abs(v-sum)<=tol)match++;else if(Math.abs(v-sum)>Math.abs(sum)*.05)bad++});return match>0&&bad===0}
      var run9=arith(prev+1),ok=run9||arith(0),up9=false,plainTotal=/^(grand\s+)?totals?\s*:?$|^sum\s*:?$|^overall\s*:?$/i.test(cd.lb.text.trim()),lastRow=true;for(var q3=cd.i+1;q3<data.length;q3++)if(!drop[q3]&&!isCand[q3]){lastRow=false;break}
      if(EA.book&&!ok){var nx9=data.length,first9=true,lo9=0,hi9=0,q4;cands.forEach(function(x){if(x.i>cd.i&&x.i<nx9)nx9=x.i});for(q4=0;q4<data.length;q4++){if(drop[q4]||isCand[q4])continue;if(q4<cd.i)first9=false;else if(q4>cd.i){hi9++;if(q4<nx9)lo9++}}
        /* the rows under it, up to the next total or to the end; for a line called only "Total", every other row */
        if(lo9>=2&&arith(cd.i+1,nx9)||hi9>=2&&arith(cd.i+1,data.length)||plainTotal&&arith(0,data.length))ok=up9=true;
        else if(plainTotal&&first9&&hi9>=2){up9=true;lastRow=true}}
      /* "Total" alone under the last row is a total even when it does not agree with the rows above: it is left out and the gap is reported */
      if(!ok&&(plainTotal&&lastRow||sibBlank&&lastRow)){var off=[];numCols2.forEach(function(c,ci){if(nonAdd[c])return;var s=cellStr(r[c]);if(!s||/%/.test(s))return;var v=readNum(s,colDec[c],NO);if(v!==v)return;v*=NO.suf||1;var sum=up9?prefix[ci][data.length]-prefix[ci][0]:prefix[ci][cd.i]-prefix[ci][0],tol=Math.max(Math.abs(sum)*.005,1);if(sum&&Math.abs(v-sum)>tol)off.push({j:c,says:v,adds:sum,under:up9})});if(off.length&&off.length<=numCols2.length)cd.off=off}
      if(sibBlank||ok||(plainTotal&&lastRow)){
        var kind=/sub/i.test(cd.lb.text)?"subtotal":/^grand/i.test(cd.lb.text)||cd.i===lastSub?"total":"subtotal";
        var vals=rowNums(r);
        if(remove(cd.i,kind,cd.lb.text,vals)){if(run9)cd.run=[prev+1,cd.i];else if(up9&&lo9>=2&&nx9<=data.length&&arith(cd.i+1,nx9))cd.run=[cd.i+1,nx9];prev=cd.i;removed[removed.length-1].by=cellsOf(r);removed[removed.length-1].at=cd.i;if(cd.off)removed[removed.length-1].off=cd.off;if(cd.struct)removed[removed.length-1].struct=true;read.choices.push({key:"skip:"+dsrc[cd.i],value:kind,alternatives:["keep"],confidence:ok?"high":"low"})}
      }
    });
  }
  /* "Total income" under its lines and "Total expenses" under theirs: each subtotal names the lines it adds up, and that name is kept beside them */
  if(EA.book&&hasHeader&&R.heads!=="keep")(function(){var g=cands.filter(function(c){return c.run&&drop[c.i]}).map(function(c){var m=/^(?:sub)?totals?\s+(?:for\s+|of\s+|in\s+)?(.+?)[:.]?$/i.exec(c.lb.text.trim())||/^(.+?)\s+(?:sub)?totals?[:.]?$/i.exec(c.lb.text.trim());return m&&!/^(grand|sub|overall|the|all)$/i.test(m[1])?{n:m[1].charAt(0).toUpperCase()+m[1].slice(1),a:c.run[0],b:c.run[1]}:null}).filter(Boolean);
    if(g.length<2||g.length>12||new Set(g.map(function(x){return x.n.toLowerCase()})).size<g.length)return;
    var of9=new Array(data.length).fill(""),live=0,held=0,r;g.forEach(function(x){for(r=x.a;r<x.b;r++)if(!drop[r])of9[r]=x.n});for(r=0;r<data.length;r++)if(!drop[r]){live++;if(of9[r])held++}
    if(live<3||held<.6*live)return;
    /* a column that already says it ("North", above "North total") needs no second one */
    if(dimCols.some(function(c){return g.every(function(x){for(var r2=x.a;r2<x.b;r2++){if(drop[r2])continue;var s=cellStr(data[r2][c]).toLowerCase();if(s&&s!==x.n.toLowerCase())return false}return true})}))return;
    var nm="Section";while(head.map(cellStr).some(function(x){return x.toLowerCase()===nm.toLowerCase()}))nm+=" 2";while(head.length<ncol)head.push("");head.push(nm);
    for(r=0;r<data.length;r++){data[r]=data[r].slice();while(data[r].length<ncol)data[r].push("");data[r].push(of9[r]||cellStr(data[r][cands[0].lb.col]))}
    ncol++;kinds.push("text");colDec.push(dec);dimCols.push(ncol-1);read.heads=g.length;read.headsCol=nm;read.choices.push({key:"heads",value:"section",alternatives:["keep"],confidence:"high"});
    notes.push({level:"info",text:"The subtotals name the rows they add up ("+g.map(function(x){return x.n}).slice(0,4).join(", ")+(g.length>4?" and more":"")+"), so that name is kept beside each row in a column called "+q(nm)+"."})})();
  /* statement layouts (R7): a section heading ("Income") with a matching "Total Income" row below. The section becomes a
     Section column, its heading row is left out, and derived lines (Net Income, Gross Profit, EBITDA) are removed like totals. */
  if(W>=3&&hasHeader){var secs=[];
    for(i=0;i<data.length;i++){if(drop[i]||filled(data[i])!==1)continue;var sr=data[i],sc=-1;for(j=0;j<sr.length;j++)if(cellStr(sr[j])){sc=j;break}var st=cellStr(sr[sc]);
      if(kindOf(st)!=="text"||kinds[sc]==="num")continue;var tre=new RegExp("^total\\s+"+st.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"$","i");
      for(var e3=i+1;e3<data.length;e3++){var lb3=labelOf(data[e3]);if(lb3&&tre.test(lb3.text)){secs.push({h:i,e:e3,name:st});break}}}
    if(secs.length){var secOf=new Array(data.length).fill("");
      secs.forEach(function(x){for(var r=x.h+1;r<x.e;r++)secOf[r]=x.name;remove(x.h,"group",x.name)});
      for(i=0;i<data.length;i++){if(drop[i])continue;for(j=0;j<data[i].length;j++){var dt=cellStr(data[i][j]);if(!dt)continue;if(kinds[j]!=="num"&&DERIVED_RE.test(dt))remove(i,"total",dt,rowNums(data[i]));break}}
      var secName="Section";while(head.map(cellStr).indexOf(secName)>=0)secName+=" 2";
      while(head.length<ncol)head.push("");head.push(secName);for(i=0;i<data.length;i++){data[i]=data[i].slice();while(data[i].length<ncol)data[i].push("");data[i].push(secOf[i])}
      ncol++;kinds.push("text");dimCols.push(ncol-1);
      notes.push({level:"warn",text:"This looks like a financial statement. Its sections ("+secs.map(function(x){return x.name}).join(", ")+") are kept apart in a \u201c"+secName+"\u201d column, and derived lines such as net income were left out. Totals across sections add income and expenses together, so filter to one section to compare lines."})}}
  /* rows inside the table with one filled cell (R3): "Page 2 of 4" markers are notes; a group header above rows whose
     same column is blank (a report grouped by owner) is filled down into its rows and left out */
  if(W>=3){var grp=0;for(i=0;i<data.length;i++){if(drop[i])continue;var gr=data[i];if(filled(gr)>1)continue;var gc=-1;for(j=0;j<gr.length;j++)if(cellStr(gr[j])){gc=j;break}if(gc<0)continue;var gt=cellStr(gr[gc]);
    if(/^page\s+\d+(\s*(of|\/)\s*\d+)?$/i.test(gt)){remove(i,"note",gt);continue}
    if(kindOf(gt)!=="text"||kinds[gc]==="num"||kinds[gc]==="date")continue;
    var e2=i+1,run=0;while(e2<data.length&&!drop[e2]&&filled(data[e2])>1&&!cellStr(data[e2][gc])){run++;e2++}
    if(run<1)continue;
    if(remove(i,"group",gt)){grp++;for(var g2=i+1;g2<e2;g2++){data[g2]=data[g2].slice();while(data[g2].length<=gc)data[g2].push("");data[g2][gc]=gt}}}
    if(grp)notes.push({level:"info",text:grp+" group heading "+plural(grp,"row was","rows were")+" filled down into the rows below "+plural(grp,"it","them")+" and left out as rows."})}
  if(EA.book&&hasHeader)layoutLabels();
  /* a line that holds nothing but a name, above rows that carry figures, heads those rows; a label written once and left blank below stands for the rows under it */
  function layoutLabels(){
    var live=[],k1;for(i=0;i<data.length;i++)if(!drop[i])live.push(i);if(live.length<4)return;
    var gcol=-1,heads=[],ok=true;for(k1=0;k1<live.length&&ok;k1++){var r1=data[live[k1]];if(filled(r1)!==1)continue;var c1=-1;for(j=0;j<r1.length;j++)if(cellStr(r1[j])){c1=j;break}
      if(kindOf(r1[c1])!=="text"||kinds[c1]!=="text"){continue}if(gcol<0)gcol=c1;if(c1!==gcol)ok=false;else heads.push(k1)}
    if(ok&&R.heads!=="keep"&&heads.length>=2&&heads[0]===0&&heads.length<=.45*live.length&&heads.every(function(h9,q9){var nx9=heads[q9+1]==null?live.length:heads[q9+1];return nx9-h9>=2&&filled(data[live[h9+1]])>=2&&cellStr(data[live[h9+1]][gcol])})){
      var nm9="Section";while(head.map(cellStr).some(function(x){return x.toLowerCase()===nm9.toLowerCase()}))nm9+=" 2";
      while(head.length<ncol)head.push("");head.push(nm9);var cur="",names9=heads.map(function(h9){return cellStr(data[live[h9]][gcol])});
      live.forEach(function(ix,k9){if(heads.indexOf(k9)>=0)cur=cellStr(data[ix][gcol]);var d9=data[ix].slice();while(d9.length<ncol)d9.push("");d9.push(cur);data[ix]=d9});
      heads.forEach(function(h9){remove(live[h9],"group",names9[heads.indexOf(h9)])});
      ncol++;kinds.push("text");colDec.push(dec);dimCols.push(ncol-1);read.heads=heads.length;read.headsCol=nm9;read.choices.push({key:"heads",value:"section",alternatives:["keep"],confidence:"high"});
      notes.push({level:"info",text:heads.length+" rows hold only a name ("+names9.slice(0,3).map(q).join(", ")+(names9.length>3?" and more":"")+"). Each was read as the heading of the rows below it and moved into a column called "+q(nm9)+"."});return}
    if(R.fill==="none")return;
    var outer=null,done9=[];
    for(j=0;j<ncol;j++){
      var any9=live.some(function(ix){return cellStr(data[ix][j])});if(!any9)continue;
      if(kinds[j]!=="text"&&kinds[j]!=="date"||/\b(notes?|comments?|remarks?|reason|description|details)\b/i.test(cellStr(head[j])))break;
      var blanks=0,bad9=false,seen9={},own9="",n9=0,need9=true;
      if(!cellStr(data[live[0]][j]))break;
      live.forEach(function(ix,k9){var s9=cellStr(data[ix][j]),o9=outer?outer[k9]:"";if(s9){var ky=o9+"\u0001"+s9.toLowerCase();if(seen9[ky])bad9=true;seen9[ky]=1;n9++;own9=o9}
        else{blanks++;if(filled(data[ix])<2||outer&&o9!==own9)bad9=true}});
      if(bad9||n9<2||blanks<.3*live.length)break;
      /* something to the right must tell the rows of one block apart */
      var tells=false;for(var j3=j+1;j3<ncol&&!tells;j3++){if(kinds[j3]!=="text"&&kinds[j3]!=="date")continue;var full9=0;live.forEach(function(ix){if(cellStr(data[ix][j3]))full9++});if(full9>=.5*live.length)tells=true}
      if(!tells)break;
      var last9="",fl=[];live.forEach(function(ix){var s9=cellStr(data[ix][j]);if(s9)last9=s9;else{data[ix]=data[ix].slice();while(data[ix].length<=j)data[ix].push("");data[ix][j]=last9}fl.push(last9)});
      outer=fl;done9.push({name:cellStr(head[j])||"Column "+(j+1),n:blanks})}
    if(done9.length){read.fill=done9.length;read.choices.push({key:"fill",value:"down",alternatives:["none"],confidence:"high"});
      notes.push({level:"info",text:done9.map(function(x){return q(x.name)}).join(" and ")+(done9.length===1?" is":" are")+" written once and left blank on the rows below ("+done9.map(function(x){return x.n}).join(" and ")+" blank cells). Each blank was read as the label above it."})}
  }
  /* opening and closing balance lines at either end of a bank export (R8, R12) */
  [0,1,data.length-2,data.length-1].forEach(function(ix,k,arr){if(ix<0||ix>=data.length||drop[ix]||arr.indexOf(ix)!==k)return;var r=data[ix];
    for(var j2=0;j2<r.length;j2++){var s=cellStr(r[j2]);if(s&&kinds[j2]==="text"&&BAL_RE.test(s)){remove(ix,"note",r.filter(function(v){return cellStr(v)}).join(" \u00b7 "));break}}});
  /* repeated header rows */
  if(hasHeader){var key=head.map(cellStr).join("\u0001").replace(/\u0001+$/,""),h0=cellStr(head[0]),hc=0;
    for(j=0;j<head.length;j++)if(cellStr(head[j]))hc=j;
    for(i=0;i<data.length;i++){if(drop[i])continue;var rr=data[i];if(cellStr(rr[0])!==h0||cellStr(rr[hc])!==cellStr(head[hc]))continue;if(rr.map(cellStr).join("\u0001").replace(/\u0001+$/,"")===key)remove(i,"repeat-header",rr.filter(function(v){return cellStr(v)}).join(" \u00b7 "))}}
  /* rows the user asked to leave out */
  if(R.drop)for(i=0;i<data.length;i++)if(!drop[i]&&dropSet[dsrc[i]]){drop[i]=1;var ue={row:dsrc[i],kind:"user",text:clip(data[i].filter(function(v){return cellStr(v)}).join(" \u00b7 "),120),values:[]};skipped.push(ue)}
  /* notes for removed rows */
  var tots=removed.filter(function(e){return e.kind==="total"||e.kind==="subtotal"}),foots=removed.filter(function(e){return e.kind==="footer"||e.kind==="note"}),reps=removed.filter(function(e){return e.kind==="repeat-header"});
  if(tots.length&&tots.length<=3)tots.forEach(function(e){if(e.off)return;notes.push({level:"info",text:"Removed row "+e.row+": "+e.text+(e.values.length?", "+e.values.slice(0,3).map(num).join(", "):"")+". "+(e.struct?"It is a total: it equals the sum of the rows above it":"It is a "+(e.kind==="subtotal"?"subtotal":"total"))+", so counting it would double the figures."})});
  else if(tots.length)notes.push({level:"info",text:"Removed "+tots.length+" total and subtotal rows (rows "+tots.slice(0,6).map(function(e){return e.row}).join(", ")+(tots.length>6?" and more":"")+") so they are not counted twice."});
  var sums=removed.filter(function(e){return e.kind==="summary"});
  if(sums.length)notes.push({level:"info",text:"Left out "+sums.length+" summary "+plural(sums.length,"line","lines")+" under the table ("+sums.map(function(e){return e.text+", row "+e.row}).reverse().join("; ")+"). "+plural(sums.length,"It restates","They restate")+" the rows above."});
  if(foots.length)notes.push({level:"info",text:"Left out "+plural(foots.length,"a note","notes")+" below the table ("+plural(foots.length,"row ","rows ")+foots.map(function(e){return e.row}).reverse().join(", ")+": "+q(clip(foots[foots.length-1].text,60))+(foots.length>1?" and more":"")+")."});
  if(reps.length)notes.push({level:"info",text:reps.length+" repeated header "+plural(reps.length,"row","rows")+" inside the data "+plural(reps.length,"was","were")+" left out."});
  if(read.quoteRepairs){var qr=rows.quoteRepairs;notes.push({level:"warn",text:qr.length+" stray quote "+plural(qr.length,"mark","marks")+" on "+plural(qr.length,"row ","rows ")+qr.slice(0,5).join(", ")+(qr.length>5?" and more":"")+(qr.length===1?" was":" were")+" read as text."})}
  if(removed.length||R.drop){var d2=[],s2=[];for(i=0;i<data.length;i++)if(!drop[i]){d2.push(data[i]);s2.push(dsrc[i])}data=d2;dsrc=s2}
  /* columns */
  var keep=[],headers=[],seen={},emptyCols=0,renamed=0;
  for(j=0;j<ncol;j++){
    var any=false;for(i=0;i<data.length;i++){var v=data[i][j];if(v!=null&&v!==""&&String(v).trim()!==""){any=true;break}}
    if(!any){if(j<head.length&&cellStr(head[j])!==""||j<W)emptyCols++;continue}
    var nm=hasHeader&&head[j]!=null?String(head[j]).replace(/\s+/g," ").trim():"";
    if(!nm){nm="Column "+(j+1);if(hasHeader)renamed++}
    if(seen[nm.toLowerCase()]){var k2=2;while(seen[(nm+" ("+k2+")").toLowerCase()])k2++;nm=nm+" ("+k2+")";renamed++}
    seen[nm.toLowerCase()]=1;keep.push(j);headers.push(nm);
  }
  if(emptyCols)notes.push({level:"info",text:emptyCols+" empty "+(emptyCols===1?"column was":"columns were")+" left out."});
  if(renamed)notes.push({level:"info",text:renamed+" blank or repeated column "+(renamed===1?"name was":"names were")+" given a new name."});
  if(emptyRows>0&&rows.length>0&&emptyRows<rows.length)notes.push({level:"info",text:emptyRows.toLocaleString("en-US")+" blank "+(emptyRows===1?"row was":"rows were")+" skipped."});
  var raw=keep.map(function(){return new Array(data.length)}),dupes=0,set=new Set();
  for(i=0;i<data.length;i++){var row=data[i],sig="";
    for(j=0;j<keep.length;j++){var x=row[keep[j]];x=x==null?"":String(x).trim();raw[j][i]=x;sig+=x+"\u0001"}
    if(set.has(sig))dupes++;else set.add(sig)}
  var adds={},means={},mism=[];removed.forEach(function(e){if(!e.off)return;e.off.forEach(function(o){var k=keep.indexOf(o.j);if(k<0)return;
      /* an average or a count at the foot is not a wrong total */
      var vs=[];for(var r=0;r<data.length;r++){var w=readNum(raw[k][r],colDec[o.j],NO);if(w===w)vs.push(w*(NO.suf||1))}var mean=vs.length?o.adds/vs.length:NaN;if(!vs.length||Math.abs(o.says-mean)<=Math.max(.51,.004*Math.abs(mean))||Math.max.apply(null,vs)===o.says||vs.length===o.says)return;
      mism.push(o.under?{column:headers[k],label:e.text,row:e.row,says:o.says,adds:o.adds,under:true}:{column:headers[k],label:e.text,row:e.row,says:o.says,adds:o.adds})});delete e.off});
  if(mism.length){read.mismatch=mism;notes.push({level:"warn",text:"Row "+mism[0].row+" ("+mism[0].label+") says "+num(mism[0].says)+" for "+q(mism[0].column)+", but the rows "+(mism[0].under?"below":"above")+" it add up to "+num(mism[0].adds)+". The row is left out and the rows are used as written; the sheet does not explain the difference of "+num(Math.abs(mism[0].says-mism[0].adds))+"."+(mism.length>1?" "+(mism.length-1)+" more "+plural(mism.length-1,"column differs","columns differ")+" the same way.":"")})}
  removed.forEach(function(e){if(!e.by)return;keep.forEach(function(j,k){var v=e.by[j];if(v==null)return;var sum=0,n=0;for(var r=0;r<data.length;r++){if(e.kind==="subtotal")break;var w=readNum(raw[k][r],colDec[j],NO);if(w===w){sum+=w*(NO.suf||1);n++}}
      if(n<2)return;if(Math.abs(v-sum)<=Math.max(.011*Math.sqrt(n),1e-6*Math.abs(sum))&&sum!==0)adds[headers[k]]=e.text;else if(Math.abs(v-sum/n)<=Math.max(.006,.004*Math.abs(sum/n)))means[headers[k]]=e.text});delete e.by;delete e.at});
  read.adds=adds;read.means=means;
  if(moves9){var rowAt=function(i9){return dsrc9[i9]};read.moves={open:rowAt(moves9.open),close:rowAt(moves9.close),lines:moves9.moves.map(function(x){return {row:rowAt(x.i),sign:x.s}}),label:headers[keep.indexOf(moves9.label)],columns:moves9.cols.map(function(c){return headers[keep.indexOf(c)]})}}
  read.colDec=keep.map(function(j){return colDec[j]});read.titleText=skipped.filter(function(e){return e.kind==="title"}).map(function(e){return e.text}).join(" ");
  read.titleLines=skipped.filter(function(e){return e.kind==="title"}).map(function(e){return e.text});
  return {headers:headers,raw:raw,n:data.length,notes:notes,dupes:dupes,src:dsrc,read:read};
}

/* ================= wide (period-per-column) tables ================= */
var TOTAL_COL=/^(grand\s+)?total$|^ytd$|^fy(\s*total)?$|^full\s+year$|^sum$|^annual$|^year\s+total$/i;
/* a column header read as a period: {kind, y, m (month 0-11), q (1-4)} or null */
function headUnit(h){var s=String(h).trim();if(EA.book&&s.indexOf("_")>=0)s=s.replace(/(\d)_+(?=\d)/g,"$1-").replace(/_+/g," ").trim();var m=/^(.*?\S)\s*\(([^)]{1,12})\)\s*$/.exec(s);if(m)return {bare:m[1],unit:m[2].trim()};
  m=/^((?:19|20)\d{2}|Q[1-4](?:\s+(?:19|20)\d{2})?|[A-Za-z]{3,9}(?:\s+(?:19|20)?\d{2})?)\s+(t|tonnes?|tons?|kg|kwh|mwh|gwh|litres?|\u00a3|\$|\u20ac|\u00a3000|hrs?|hours|m3|m\u00b3|units|ha)$/i.exec(s);
  return m&&(/^(\d|Q)/i.test(m[1])||monthOf(m[1].split(/\s+/)[0])>=0)?{bare:m[1],unit:m[2]}:null}
function periodOf(h){
  var s=String(h).trim(),m,mo,hu;if(EA.book&&s.indexOf("_")>=0)s=s.replace(/(\d)_+(?=\d)/g,"$1-").replace(/_+/g," ").trim();hu=headUnit(s);
  if(hu)s=hu.bare;                                                        /* "1 Oct (kWh)": the bracket is the unit of every such column */
  s=s.replace(/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*[ ,.]+(?=\d)/i,"");
  if(/^(19|20)\d{2}$/.test(s))return {kind:"year",y:+s};
  if(EA.book&&(m=/^['\u2018\u2019\u02bc\u0060](\d{2})$/.exec(s)))return {kind:"year",y:yy(+m[1],2)};
  if((m=/^FY\s?'?(\d{2}|\d{4})$/i.exec(s)))return {kind:"year",y:m[1].length===2?2000+(+m[1]):+m[1],fy:true};
  if((m=/^Q([1-4])$/i.exec(s)))return EA.book&&EA.noQuarters?null:{kind:"quarter",q:+m[1]};
  if((m=/^Q([1-4])[\s\-']*(\d{4}|\d{2})$/i.exec(s)))return {kind:"quarter",q:+m[1],y:m[2].length===2?2000+(+m[2]):+m[2]};
  if((m=/^(\d{4})[\s\-]?Q([1-4])$/i.exec(s)))return {kind:"quarter",q:+m[2],y:+m[1]};
  if((mo=monthOf(s))>=0)return {kind:"month",m:mo};
  if((m=RE_MY.exec(s))&&(mo=monthOf(m[1]))>=0)return {kind:"month",m:mo,y:m[2]?+m[2]:yy(+m[3],2)};
  if((m=/^(\d{4})-(\d{1,2})$/.exec(s))&&+m[2]>=1&&+m[2]<=12)return {kind:"month",m:+m[2]-1,y:+m[1]};
  /* a full ISO date over a numeric column names the day the figures were taken (second edition) */
  if((m=/^((?:19|20)\d{2})-(\d{2})-(\d{2})$/.exec(s))&&+m[2]>=1&&+m[2]<=12&&+m[3]>=1&&+m[3]<=31){var dt=Date.UTC(+m[1],+m[2]-1,+m[3]);if(new Date(dt).getUTCDate()===+m[3])return {kind:"day",y:+m[1],m:+m[2]-1,d:+m[3],t:dt}}
  /* "1 Oct", "Oct 1", "4 July 2025": one day, with or without its year */
  if((m=/^(\d{1,2})(?:st|nd|rd|th)?[ \-\/]([A-Za-z]{3,9})\.?(?:[ \-\/,]+((?:19|20)\d{2}|\d{2}))?$/.exec(s))&&(mo=monthOf(m[2]))>=0&&+m[1]>=1&&+m[1]<=31)return dayP(+m[1],mo,m[3]);
  if((m=/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? ((?:19|20)\d{2}))?$/.exec(s))&&(mo=monthOf(m[1]))>=0&&+m[2]>=1&&+m[2]<=31)return dayP(+m[2],mo,m[3]);
  function dayP(d,mo2,y){var o={kind:"day",m:mo2,d:d};if(y){o.y=y.length===2?yy(+y,2):+y;o.t=Date.UTC(o.y,mo2,d)}return o}
  return null;
}
/* "Units on hand at each date" -> "Units on hand": a short title line without its trailing time phrase, or "" */
function captionName(lines){
  if(!lines||!lines.length)return "";
  var s=String(lines[lines.length-1]).replace(/\s+/g," ").trim().replace(/[:.]+$/,"");
  var c=s.replace(/\s*[,(\u2013\u2014-]?\s*\b(at|by|per|for|on|in|as of|across)\s+(each\s+|every\s+|the\s+)?(count\s+)?(dates?|days?|weeks?|months?|periods?|quarters?|years?)\)?$/i,"").trim();
  if(EA.book){var c1=c.replace(/\s+by\s+[a-z][a-z &-]{1,24}(?:,?\s*(?:19|20)\d\d)?$/i,"").replace(/[\s,]+(?:in\s+)?(?:19|20)\d\d(?:\s*[-\u2013\/]\s*(?:19|20)?\d\d)?$/,"").trim();if(/[A-Za-z]{3}/.test(c1))c=c1}
  if(!c||c.length>48||c.split(" ").length>6||!/[A-Za-z]/.test(c)||/\u00b7/.test(c))return "";
  return c;
}
function isNumCol(raw,dec){var f=0,k=0,o={};for(var i=0;i<raw.length;i++){var s=raw[i];if(!s||isMissing(s))continue;f++;var v=readNum(s,dec,o);if(v===v)k++}return f>0&&k/f>=.8}
function iso(t){return new Date(t).toISOString().slice(0,10)}
/* whole numbers that name a row: "Flat 1, 2, 3…", a meter or job number. The header says so, or the numbers simply count up beside the names. */
function numbersThatName(name,raw){
  if(MEASURE_HINT.test(name))return false;
  var vals=[],u=new Set(),o={},i;for(i=0;i<raw.length;i++){var s=raw[i];if(!s||isMissing(s))continue;if(!/^\s*\d+\s*$/.test(s))return false;var v=+s;vals.push(v);u.add(v)}
  if(vals.length<3||u.size<vals.length*.95)return false;
  if(/\b(no|nr|num|number|id|code|ref|#)\.?$/i.test(String(name).trim())||ID_HINT.test(name)&&!ID_VETO.test(name))return true;
  var lo=Math.min.apply(null,vals),hi=Math.max.apply(null,vals),up=true;for(i=1;i<vals.length;i++)if(vals[i]<=vals[i-1]){up=false;break}
  return up&&hi-lo<3*vals.length&&lo<=1000;
}
/* A column of days written without a year ("12 May", "13 May"): dates all the same. The year comes from a title, the file's name or today, and
   is said to be assumed; days that run past December go on into the next year. */
function yearless(t,name){
  for(var j=0;j<t.headers.length;j++){var raw=t.raw[j],n=0,k=0,i,s,m;for(i=0;i<raw.length;i++){s=raw[i];if(!s||isMissing(s))continue;n++;if(DAY_MONTH.test(s.trim()))k++}
    if(k<3||k<.9*n)continue;
    var y=/(?:^|\D)((?:19|20)\d{2})(?:\D|$)/.exec(name+" "+(t.read.titleText||"")),year=y?+y[1]:THIS_YEAR,prev=-1,yr=year,out=raw.slice(),wraps=0;
    for(i=0;i<raw.length;i++){s=raw[i]&&raw[i].trim();if(!s||!DAY_MONTH.test(s))continue;m=/^(\d{1,2})(?:st|nd|rd|th)?[ \-\/.]?([A-Za-z]+)/.exec(s);var mo=monthOf(m[2]),k2=mo*32+ +m[1];if(prev>=0&&k2<prev-180){yr++;wraps++}else if(prev>=0&&k2>prev+180&&yr>year)yr--;prev=k2;
      out[i]=mo>=0?new Date(Date.UTC(yr,mo,+m[1])).toISOString().slice(0,10):raw[i]}
    if(wraps>3)continue;t.raw[j]=out;t.read.noYear=(t.read.noYear||[]).concat([t.headers[j]]);if(y&&(t.read.titleText||"").indexOf(y[1])>=0)t.read.yearSaid=true;
    t.notes.push(y?{level:"info",text:q(t.headers[j])+" has days without a year; "+year+" was taken from the title or the file\u2019s name."}:{level:"warn",text:q(t.headers[j])+" has days without a year, so "+year+" was assumed. The order of the days does not depend on it."})}
}
/* columns named for numbered periods ("Week 1", "Round 2", "2025-W07"), for days of the week or for seasons: an order without a calendar date */
var STEP=/^(week|wk|w|day|month|mo|term|semester|period|session|sprint|round|rd|season|year|yr|half|test|exam|quiz|attempt|lap|game|match|visit|lesson|class)\.?\s*#?\s*(\d{1,3})$/i,STEP_WORD={wk:"week",w:"week",mo:"month",rd:"round",yr:"year"},
  STEP_WEEK=/^((?:19|20)\d{2})[ \-\/]?(?:W|WK|week)[ \-]?(\d{1,2})$/i,STEP_DAY=/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\.?$/i,STEP_SEASON=/^(spring|summer|autumn|fall|winter)$/i;
function stepOf(h){
  var s=String(h).replace(/_+/g," ").replace(/\s+/g," ").trim(),m;
  if((m=STEP.exec(s))){var w=STEP_WORD[m[1].toLowerCase()]||m[1].toLowerCase();return {kind:"step "+w,step:w,n:+m[2],one:m[1].length===1,text:w+" "+(+m[2])}}
  if((m=STEP_WEEK.exec(s))&&+m[2]>=1&&+m[2]<=53)return {kind:"step week",step:"week",n:+m[1]*100+(+m[2]),text:s};
  if(STEP_DAY.test(s))return {kind:"step weekday",step:"day",n:null,text:s};
  if(STEP_SEASON.test(s))return {kind:"step season",step:"season",n:null,text:s};
  return null;
}
/* three or more of them, and nothing on the sheet that already says what the columns hold or adds them up */
function stepsAcross(t,R){
  if(!EA.book)return false;var by={},j,p,total=false;for(j=0;j<t.headers.length;j++){if(periodOf(t.headers[j]))return false;if(TOTAL_COL.test(t.headers[j])||/^(sum|total|totals|overall|average|avg|mean)$/i.test(String(t.headers[j]).trim()))total=true;if((p=stepOf(t.headers[j])))(by[p.kind]=by[p.kind]||[]).push(p)}
  var k=Object.keys(by).sort(function(a,b){return by[b].length-by[a].length})[0];if(!k||by[k].length<3)return false;
  var g=by[k],seen={};if(g.some(function(x){var key=x.n==null?x.text.toLowerCase():x.n;if(seen[key])return true;seen[key]=1;return false}))return false;
  /* "W1" to "W4" could be codes: only a run that starts at one and leaves nothing out is read as weeks */
  if(g[0].one&&!(seen[1]&&seen[g.length]))return false;
  if(R.wide==="long")return true;
  /* "Dish (portions served)" says what they hold; "Month 0" onward is how long after joining, which has a page of its own */
  if(seen[0]||t.headers.some(function(h){return !stepOf(h)&&(/\([^)]{3,40}\)/.test(h)||/\b(cohort|joined|signed[ -]?up|acquired|vintage)\b/i.test(String(h).replace(/_/g," ")))}))return false;
  return !total&&!(t.read.titleLines||[]).length&&!(t.read.skipped||[]).some(function(e){return /^(note|title|caption|text)$/.test(e.kind)});
}
/* detects ≥3 numeric period columns; melts to (labels…, Period, Value) when ≥80% of numeric columns are periods (or when asked) */
function yearsOnly(raw){var n=0,k=0;for(var i=0;i<raw.length;i++){var s=String(raw[i]==null?"":raw[i]).trim();if(!s||isMissing(s))continue;n++;if(/^(1[789]|20)\d{2}$/.test(s))k++}return n>=3&&k===n}
function wideCheck(t,R,ctx){
  var dec=t.read.decimal||".",nums=[],per=[],totals=[],labels=[],j;
  var steps=R.wide!=="keep"&&stepsAcross(t,R),when=function(h){return periodOf(h)||(steps?stepOf(h):null)};
  var wide0={detected:false,applied:false,periods:[]},np=0,nday=0,pj;for(j=0;j<t.headers.length;j++)if((pj=when(t.headers[j]))){np++;if(pj.kind==="day")nday++}
  if(np<3&&!(nday>=2&&nday===np))return wide0;
  for(j=0;j<t.headers.length;j++){
    var isN=isNumCol(t.raw[j],t.read.colDec?t.read.colDec[j]:dec),p=when(t.headers[j]);
    if(isN){if(p)per.push({j:j,p:p});else if(TOTAL_COL.test(t.headers[j]))totals.push(j);else if(numbersThatName(t.headers[j],t.raw[j])||yearsOnly(t.raw[j])||EA.book&&/^(the )?((legal|safe|upper) )?(limit|max|maximum)$/i.test(String(t.headers[j]).trim()))labels.push(j);else nums.push(j)}
    else labels.push(j);
  }
  /* a column that is the sum of all the period columns in every row is their total, whatever it is called */
  if(EA.book&&per.length>=3)nums=nums.concat(labels.filter(function(j){return /^(the |whole |full )?(year|season|period)$/i.test(t.headers[j])})).filter(function(j){var ok=0,k=0;for(var r=0;r<t.n;r++){var tv=readNum(t.raw[j][r]||"",dec,{});if(tv!==tv)continue;var sm=0,c=0;per.forEach(function(x){var w=readNum(t.raw[x.j][r]||"",dec,{});if(w===w){sm+=w;c++}});if(c<2)continue;k++;if(Math.abs(sm-tv)<=.051*Math.sqrt(per.length))ok++}
    if(k>=2&&ok===k){totals.push(j);labels=labels.filter(function(x){return x!==j});return false}return labels.indexOf(j)<0});
  var wide={detected:false,applied:false,periods:[]},days2=per.length===2&&per.every(function(x){return x.p.kind==="day"})&&!nums.length&&!(EA.book&&t.read.lines&&t.read.lines.net);
  if(per.length<3&&!days2)return wide;
  var byKind={};per.forEach(function(x){(byKind[x.p.kind]=byKind[x.p.kind]||[]).push(x)});
  var kind=Object.keys(byKind).sort(function(a,b){return byKind[b].length-byKind[a].length})[0],use=byKind[kind];
  if(use.length<3&&!days2)return wide;
  per.filter(function(x){return x.p.kind!==kind}).forEach(function(x){nums.push(x.j)});
  if(kind==="year"&&use.some(function(x){return x.p.fy})&&use.some(function(x){return !x.p.fy})){/* "FY" next to plain years is a total */}
  /* a column that adds the periods up already says what they come to */
  if(steps&&totals.length&&R.wide!=="long")return wide;
  wide.detected=true;wide.periods=use.map(function(x){return t.headers[x.j]});
  var share=use.length/(use.length+nums.length),want=R.wide==="keep"?false:R.wide==="long"?true:share>=.8||use.length>=5&&share>=.7;
  if(!want)return wide;
  /* a year for month or quarter names written without one */
  var stepK=/^step /.test(kind)?use[0].p.step:null,needYear=!stepK&&use.some(function(x){return x.p.y==null}),year=null,yearNote=null;
  if(needYear){var m=/(?:^|\D)((?:19|20)\d{2})(?:\D|$)/.exec((ctx.name||"")+" "+(t.read.titleText||""));
    if(m)year=+m[1];else{year=THIS_YEAR;yearNote="The "+(kind==="month"?"month":kind==="day"?"date":"quarter")+" columns have no year, so "+year+" was assumed."}}
  var pts=use.map(function(x,i8){var p=x.p,y=p.y!=null?p.y:year;
    if(stepK)return {j:x.j,t:p.n!=null?p.n:i8,p:p};
    var tt=kind==="day"?(p.t!=null?p.t:Date.UTC(y,p.m,p.d)):kind==="year"?Date.UTC(y,0,1):kind==="quarter"?Date.UTC(y,(p.q-1)*3,1):Date.UTC(y,p.m,1);
    /* month names without years that wrap (Jul..Jun) belong to consecutive years */
    return {j:x.j,t:tt,p:p}});
  var seq9=pts;if(EA.book&&needYear&&kind!=="year"){var up8=0,dn8=0,pv8=null;pts.forEach(function(x){if(x.p.y!=null)return;var k8=kind==="day"?x.p.m*32+x.p.d:kind==="month"?x.p.m:x.p.q;if(pv8!=null){if(k8>pv8)up8++;else if(k8<pv8)dn8++}pv8=k8});if(dn8>up8)seq9=pts.slice().reverse()}
  if(needYear&&kind!=="year"){var yr=year,prevM=-1;seq9.forEach(function(x){if(x.p.y!=null)return;var k2=kind==="day"?x.p.m*32+x.p.d:kind==="month"?x.p.m:x.p.q;if(prevM>=0&&k2<=prevM)yr++;prevM=k2;x.t=kind==="day"?Date.UTC(yr,x.p.m,x.p.d):kind==="month"?Date.UTC(yr,x.p.m,1):Date.UTC(yr,(x.p.q-1)*3,1)});
    /* months with no year are named without one: the year is only a guess that keeps them in order */
    wide.noYear=true;if(m&&(t.read.titleText||"").indexOf(m[1])>=0)wide.yearSaid=true}
  if(EA.book&&t.read.lines)t.read.lines.order=pts.slice().sort(function(a,b){return a.t-b.t}).map(function(x){return t.headers[x.j]}),t.read.lines.every=stepK||kind;
  if(EA.book)pts=pts.map(function(x,i9){x.o=i9;return x}).sort(function(a,b){return a.t-b.t||a.o-b.o});
  function stamp(p){return stepK?p.p.text:iso(p.t)}
  if(stepK)wide.axis={labels:pts.map(stamp),unit:stepK};
  if(EA.book&&R.wide!=="long"){var turned=turnMeasures(t,labels,use,pts,totals,dec,stepK||kind,wide,yearNote,stepK?stamp:null);if(turned)return turned}
  var n=t.n,labNames=labels.map(function(j){return t.headers[j]}),newRaw=labels.map(function(){return []}),P=[],V=[],src=[];
  for(var i=0;i<n;i++)for(var k=0;k<pts.length;k++){var v=t.raw[pts[k].j][i];if(!v||isMissing(v))continue;
    for(var l=0;l<labels.length;l++)newRaw[l].push(t.raw[labels[l]][i]);P.push(stamp(pts[k]));V.push(v);src.push(t.src?t.src[i]:i+1)}
  var pname=stepK?stepK.charAt(0).toUpperCase()+stepK.slice(1):kind==="day"?"Date":"Period",vname="Value",used={};labNames.forEach(function(x){used[x.toLowerCase()]=1});if(used[pname.toLowerCase()])pname=pname+" (from columns)";
  /* the title line nearest the header says what the figures are ("Units on hand at each date"); it names the melted column */
  var cap=captionName(t.read.titleLines);if(cap&&!used[cap.toLowerCase()]&&cap.toLowerCase()!==pname.toLowerCase()){vname=cap;wide.caption=cap}
  /* a unit written in every period header belongs to the figures */
  /* "\u00a3m" over the line names is the unit of every figure beside them */
  if(EA.book&&labels.length===1){var uh=/^(?:in |all )?((?:US|A|NZ|C|HK|S)?[\u00a3$\u20ac\u00a5]|GBP|USD|EUR|CHF|AUD|CAD)\s*['\u2019]?\s*(m|mn|mill?ions?|bn|billions?|k|0{3}s?|thousands?)?\.?$/i.exec(String(t.headers[labels[0]]).trim());if(!uh&&(uh=CORNER_UNIT.exec(String(t.headers[labels[0]]).trim()))){vname=/^[a-z]{4,}$/i.test(uh[1])&&!/^(per ?cent|kilos?)$/i.test(uh[1])?uh[1].charAt(0).toUpperCase()+uh[1].slice(1).toLowerCase():vname+" ("+uh[1]+")";labNames[0]="Line";wide.unit=uh[1];used={line:1};uh=null}if(uh){vname=vname+" ("+uh[1]+(uh[2]?(/^[mbk0]/i.test(uh[2])&&uh[2].length<=3?uh[2]:" "+uh[2]):"")+")";labNames[0]="Line";wide.unit=uh[0];used={line:1}}}
  var hus=use.map(function(x){var u=headUnit(t.headers[x.j]);return u?u.unit:""});if(hus[0]&&hus.every(function(u){return u===hus[0]})){vname=vname+" ("+hus[0]+")";wide.unit=hus[0]}
  if(used[vname.toLowerCase()])vname="Value (from columns)";
  var keep=EA.book?nums.filter(function(j){return nums.length<=3&&!used[t.headers[j].toLowerCase()]&&t.headers[j].toLowerCase()!==vname.toLowerCase()}):[],kept=keep.map(function(){return []});
  if(keep.length)for(var i9=0;i9<n;i9++)for(var k9=0;k9<pts.length;k9++){var v9=t.raw[pts[k9].j][i9];if(!v9||isMissing(v9))continue;keep.forEach(function(j,q9){kept[q9].push(t.raw[j][i9])})}
  var dropped=nums.filter(function(j){return keep.indexOf(j)<0}).concat(totals).map(function(j){return t.headers[j]}),keepNames=keep.map(function(j){return t.headers[j]}),keepDec=keep.map(function(j){return t.read.colDec?t.read.colDec[j]:dec});
  totals.forEach(function(j){var ok=0,k2=0;for(var r=0;r<n;r++){var tv=readNum(t.raw[j][r]||"",dec,{});if(tv!==tv)continue;var sm=0;use.forEach(function(x){var w=readNum(t.raw[x.j][r]||"",dec,{});if(w===w)sm+=w});k2++;if(Math.abs(sm-tv)<=.051*Math.sqrt(use.length))ok++}if(k2>=1&&ok>=.9*k2)wide.adds=t.headers[j]});
  var vdec=t.read.colDec?t.read.colDec[use[0].j]:dec;
  t.headers=labNames.concat([pname,vname]).concat(keepNames);t.raw=newRaw.concat([P,V]).concat(kept);t.n=P.length;t.src=src;
  t.read.colDec=labels.map(function(j){return t.read.colDec?t.read.colDec[j]:dec}).concat([dec,vdec]).concat(keepDec);
  wide.applied=true;if(keepNames.length)wide.kept=keepNames;wide.kind=stepK||kind;wide.columns={period:pname,value:vname};
  var first=wide.periods[0],last=wide.periods[wide.periods.length-1];
  t.notes.push({level:"info",text:"The "+use.length+" "+(stepK?stepK:kind==="day"?"date":kind==="month"?"month":kind==="quarter"?"quarter":"year")+" columns ("+first+" to "+last+") were read as one time series: each row now has a "+pname+" and a "+vname+"."});
  if(dropped.length)t.notes.push({level:"info",text:(dropped.length===1?"The column ":"The columns ")+dropped.map(q).join(", ")+(dropped.length===1?" was":" were")+" left out of the time series"+(totals.length?" (totals are recalculated from the periods)":"")+"."});
  if(yearNote)t.notes.push({level:"warn",text:yearNote});
  var sig=new Set(),dupes=0;for(i=0;i<t.n;i++){var s="";for(var c=0;c<t.raw.length;c++)s+=t.raw[c][i]+"\u0001";if(sig.has(s))dupes++;else sig.add(s)}t.dupes=dupes;
  return wide;
}

/* "Visitors", "Orders" and "Revenue (\u00a3)" down the side and months across: each row is a measure of its own, so it becomes a column.
   Different measures are never piled into one "Value". */
var MEASURE_HEAD=/^(measures?|metrics?|kpis?|indicators?|statistics?|variables?|figures?|column 1|)$/i;
/* one row per month per measure ("Visits", "Orders", "Returns" down one column, the figure beside it): each measure gets a column of its own */
var CAST_HEAD=/^(measures?|metrics?|kpis?|indicators?|statistics?|variables?|parameters?|measurements?|analytes?)( name)?$/i;
function castMeasures(t,R){
  if(R.wide==="keep"||t.n<4)return null;var mc=-1,uc=-1,j,i,dec=t.read.decimal||".",num=[];
  for(j=0;j<t.headers.length;j++){var h=String(t.headers[j]).trim();if(CAST_HEAD.test(h)){if(mc>=0)return null;mc=j}else if(/^(units?|uom|unit of measure)$/i.test(h))uc=j}
  if(mc<0)return null;for(j=0;j<t.headers.length;j++)if(j!==mc&&j!==uc&&isNumCol(t.raw[j],t.read.colDec?t.read.colDec[j]:dec)&&!yearsOnly(t.raw[j])&&!periodOf(t.headers[j]))num.push(j);
  if(num.length!==1)return null;var vc=num[0],rest=[];for(j=0;j<t.headers.length;j++)if(j!==mc&&j!==uc&&j!==vc)rest.push(j);if(!rest.length)return null;
  var names=[],at={},keys=[],kat={},cell={},units={};
  for(i=0;i<t.n;i++){var nm=String(t.raw[mc][i]||"").trim(),k=rest.map(function(x){return t.raw[x][i]}).join("\u0001");if(!nm)return null;if(at[nm]==null){at[nm]=names.length;names.push(nm)}if(kat[k]==null){kat[k]=keys.length;keys.push(i)}
    var ck=kat[k]+"|"+at[nm];if(cell[ck]!=null)return null;cell[ck]=t.raw[vc][i];var u=uc>=0?String(t.raw[uc][i]||"").trim():"";if(units[nm]==null)units[nm]=u;else if(units[nm]!==u)units[nm]=""}
  if(names.length<2||names.length>12||keys.length<3||t.n<.6*names.length*keys.length)return null;
  var heads=rest.map(function(x){return t.headers[x]}),used={};heads.forEach(function(h){used[h.toLowerCase()]=1});var cols=names.map(function(nm){var u=units[nm],h=nm+(u&&!/^(no\.?|number|count|#|each|-)$/i.test(u)&&nm.toLowerCase().indexOf(u.toLowerCase())<0?" ("+u+")":""),b=h,q2=2;while(used[h.toLowerCase()])h=b+" ("+(q2++)+")";used[h.toLowerCase()]=1;return h});
  var cd=t.read.colDec,raw=rest.map(function(x){return keys.map(function(r){return t.raw[x][r]})}).concat(names.map(function(nm,m){return keys.map(function(_,k){var v=cell[k+"|"+m];return v==null||isMissing(v)?"":v})}));
  t.notes.push({level:"info",text:"The column "+q(t.headers[mc])+" names a different measure on each row ("+names.slice(0,3).map(q).join(", ")+(names.length>3?" and "+(names.length-3)+" more":"")+"), so each measure was given a column of its own."});
  t.src=t.src?keys.map(function(r){return t.src[r]}):keys.map(function(r){return r+1});t.headers=heads.concat(cols);t.raw=raw;t.n=keys.length;t.dupes=0;if(cd)t.read.colDec=rest.map(function(x){return cd[x]}).concat(names.map(function(){return cd[vc]}));
  return {detected:true,applied:true,turned:true,cast:true,periods:names,kind:"measure",columns:{period:"",value:""}}}
/* what was asked down the side, who answered across the top ("Price", "Crew on the day", "Deposit" against three firms): each column is one thing to choose, so it becomes a row.
   One line must be a price and another plainly not money; columns that name a period, an aim, a result or a measure are left as they are */
var NOT_OPTION=/\b(totals?|sum|average|avg|mean|median|min|max|minimum|maximum|budget|actuals?|plan|planned|targets?|aim|aimed|goal|forecast|got|results?|before|after|start|end|opening|closing|this|last|previous|current|now|then|old|new|units?|qty|quantity|no|number|count|prices?|costs?|amounts?|value|rate|share|notes?|comments?|remarks?|low|high|normal|reference|range|from|to|yes|scores?|points?|change|difference|diff|variance|weight|hours|days?|date|weeks?|months?|years?|men|women|boys|girls|males?|females?|adults?|child|children|all|both|each|per|in|out|paid|due|sold|left|stock|spent|used|first|second|third|rough|final|region|type|category|status|unit)\b/i,
  PRICE_LINE=/\b(prices?|costs?|quote[ds]?|to pay|all in|hire|fee|rent|premium|per month|a head|deposit)\b/i,PLAIN_LINE=/\b(minutes?|mins?|hours?|days?|weeks?|miles?|km|metres?|years?|crew|people|staff|seats?|seat|sleeps|capacity|rooms?|beds?|parks?|parking|guarantee|warranty|distance|weight|size|speed|range|battery)\b|\?\s*$/i;
function turnOptions(t,R){
  if(R.wide==="keep"||t.n<3||t.n>24||t.headers.length<3||t.headers.length>9)return null;
  var L=t.raw[0],seen={},i,cols=[],j,dec=t.read.decimal||".",price=0,plain=0,most=0,cur=/(NZ\$|AU?\$|US\$|C\$|HK\$|S\$|[\u00a3$\u20ac\u00a5]|\b(?:GBP|USD|EUR|CHF|AUD|NZD|CAD|SEK|NOK|DKK)\b)/.exec(String(t.headers[0]||""));
  for(i=0;i<t.n;i++){var s=String(L[i]||"").trim();if(!/[a-z]{2}/i.test(s)||seen[s.toLowerCase()])return null;seen[s.toLowerCase()]=1}
  for(j=1;j<t.headers.length;j++){var h=String(t.headers[j]||"").trim();if(!h||/^column \d+$/i.test(h)){if(t.raw[j].some(function(x){return x}))return null;continue}
    if(!/^[A-Za-z]/.test(h)||h.length>32||periodOf(h)||stepOf(h)||NOT_OPTION.test(h.replace(/_/g," "))||MEASURE_HINT.test(h)||QUANTITY_NAME.test(h)||/[(%\u00a3$\u20ac\u00a5]/.test(h))return null;cols.push(j)}
  if(cols.length<3)return null;
  var kinds=L.map(function(l,r){var n=0,w=0,p=0,m=0;cols.forEach(function(c){var x=String(t.raw[c][r]||"").trim();if(!x)return;if(/%$/.test(x))p++;else if(readNum(x,dec,{})===readNum(x,dec,{}))n++;else w++;if(/[\u00a3$\u20ac\u00a5]/.test(x))m++});if(n>=2)most++;
    var is=n>=2&&!p&&PRICE_LINE.test(l)?"price":p||w&&w>=n||PLAIN_LINE.test(l)&&!m&&!/[\u00a3$\u20ac\u00a5]/.test(l)?"plain":"";if(is==="price")price++;if(is==="plain")plain++;return is});
  if(!price||!plain||most<2)return null;
  var used={option:1},names=L.map(function(l,r){var n=String(l).trim(),b,q2=2;if(kinds[r]==="price"&&cur&&!/%|\bper ?cent\b|[\u00a3$\u20ac\u00a5]|\([^)]*\)\s*$/i.test(n))n+=" ("+cur[1]+")";b=n;while(used[n.toLowerCase()])n=b+" ("+(q2++)+")";used[n.toLowerCase()]=1;return n}),who=cols.map(function(c){return String(t.headers[c]).trim()}),dc=t.read.colDec?t.read.colDec[cols[0]]:dec,hr=t.read.headerRow||1;
  t.notes.push({level:"info",text:"Each column is one thing to choose ("+who.slice(0,3).map(q).join(", ")+(who.length>3?" and "+(who.length-3)+" more":"")+") and each line says something different about it, so the table was turned: one row for each and one column per line."});
  t.raw=[who].concat(L.map(function(_,r){return cols.map(function(c){var v=t.raw[c][r];return v&&!isMissing(v)?v:""})}));t.headers=["Option"].concat(names);t.n=who.length;t.src=who.map(function(){return hr});t.read.colDec=t.headers.map(function(_,k){return k?dc:"."});t.dupes=0;
  return {detected:true,applied:true,turned:true,cast:true,options:true,periods:names,kind:"measure",columns:{period:"",value:""}}}
function turnMeasures(t,labels,use,pts,totals,dec,kind,wide,yearNote,stamp){
  var uc=labels.filter(function(j){return /^(units?|uom|unit of measure)$/i.test(t.headers[j])})[0],lab=labels.filter(function(j){return j!==uc});if(lab.length!==1||t.n<2||t.n>30)return null;
  var L=t.raw[lab[0]],seen={},units={},i,k,nu=0,head=String(t.headers[lab[0]]).trim();
  for(i=0;i<t.n;i++){var s=String(L[i]||"").trim();if(!s||seen[s.toLowerCase()])return null;seen[s.toLowerCase()]=1;
    var u=uc!=null?String(t.raw[uc][i]||"").trim():"",m=/\(([^()]{1,12})\)\s*$/.exec(s);if(!u&&m)u=m[1];
    if(!u){var pcs=0,cur="",n9=0;pts.forEach(function(p){var c=String(t.raw[p.j][i]||"").trim();if(!c)return;n9++;if(/%$/.test(c))pcs++;var y=/^[-(]?([\u00a3$\u20ac\u00a5])/.exec(c);if(y)cur=y[1]});if(n9&&pcs>=.6*n9)u="%";else if(cur)u=cur}
    if(!units[u]){units[u]=1;nu++}}
  var named=MEASURE_HEAD.test(head)&&!/^(column 1|)$/i.test(head);
  if(!named&&nu<2)return null;
  var pname=stamp?kind.charAt(0).toUpperCase()+kind.slice(1):kind==="day"?"Date":kind==="year"?"Year":"Period",names=[],raw=[pts.map(function(p){return stamp?stamp(p):iso(p.t)})],used={};used[pname.toLowerCase()]=1;
  for(i=0;i<t.n;i++){var nm=String(L[i]).trim();if(uc!=null){var u2=String(t.raw[uc][i]||"").trim();if(u2&&!/^(no\.?|number|count|#|each|-)$/i.test(u2)&&nm.toLowerCase().indexOf(u2.toLowerCase())<0)nm+=" ("+u2+")"}
    var base=nm,q2=2;while(used[nm.toLowerCase()])nm=base+" ("+(q2++)+")";used[nm.toLowerCase()]=1;names.push(nm);raw.push(pts.map(function(p){var v=t.raw[p.j][i];return v&&!isMissing(v)?v:""}))}
  var o={};totals.forEach(function(j){for(i=0;i<t.n;i++){var tv=readNum(t.raw[j][i]||"",dec,o);if(tv!==tv)continue;var sm=0,c=0;use.forEach(function(x){var w=readNum(t.raw[x.j][i]||"",dec,{});if(w===w){sm+=w;c++}});if(c>1&&Math.abs(sm-tv)<=.051*Math.sqrt(c)){if(!t.read.adds)t.read.adds={};t.read.adds[names[i]]=t.headers[j]}}});
  var dc=t.read.colDec?t.read.colDec[use[0].j]:dec,hr=t.read.headerRow||1;
  t.notes.push({level:"info",text:"Each row holds a measure of its own ("+names.slice(0,3).map(q).join(", ")+(names.length>3?" and "+(names.length-3)+" more":"")+"), so the table was turned: one row per "+(kind==="day"&&!stamp?"date":kind)+" and one column per measure."});
  if(totals.length)t.notes.push({level:"info",text:"The column "+q(t.headers[totals[0]])+" was left out (totals are worked out from the periods)."});
  if(yearNote)t.notes.push({level:"warn",text:yearNote});
  t.headers=[pname].concat(names);t.raw=raw;t.n=pts.length;t.src=pts.map(function(){return hr});t.read.colDec=t.headers.map(function(h,ix){return ix?dc:"."});t.dupes=0;
  wide.applied=true;wide.turned=true;wide.kind=kind;wide.columns={period:pname,value:""};return wide;
}
/* ================= date order for the whole file ================= */
/* proof first (a day part above 12), then dotted dates or a decimal comma mean day first, then first-of-month patterns,
   then the order whose dates are most evenly spaced; month first when nothing settles it */
function cvOfGaps(ts){var d=Array.from(new Set(ts)).sort(function(a,b){return a-b});if(d.length<6)return NaN;var g=[];for(var i=1;i<d.length;i++)g.push(d[i]-d[i-1]);var m=g.reduce(function(a,b){return a+b},0)/g.length;if(!m)return NaN;var v=0;g.forEach(function(x){v+=(x-m)*(x-m)});return Math.sqrt(v/g.length)/m}
/* where the money on the sheet is in pounds, euros, rand, rupees and so on, dates are written with the day first; a bare "$" settles nothing */
var DAY_FIRST=/(?:\u00a3|\u20ac|\u20b9|(?:^|[^A-Za-z])(?:A|AU|NZ)\$|\b(?:GBP|EUR|AUD|NZD|ZAR|INR|CHF|SEK|NOK|DKK|PLN|CZK|HUF)\b)/;
function moneyDayFirst(raw,heads){
  var hit=null,m,us=false;(heads||[]).forEach(function(h){var s=String(h||"");if(m=DAY_FIRST.exec(s))hit=hit||m[0].replace(/^[^A-Za-z\u00a3\u20ac\u20b9]/,"");if(/US\$|\bUSD\b/.test(s))us=true});
  for(var j=0;j<raw.length&&!us;j++)for(var i=0,k=0;i<raw[j].length&&k<40;i++){var s=raw[j][i];if(!s)continue;k++;if(s.length>24)continue;if(/US\$|\bUSD\b|^\$/.test(s)){us=true;break}if(!hit&&(m=DAY_FIRST.exec(s))&&/\d/.test(s))hit=m[0].replace(/^[^A-Za-z\u00a3\u20ac\u20b9]/,"")}
  return us?null:hit}
function decideDateOrder(raw,dec,R,heads){
  if(R&&(R.dateOrder==="dmy"||R.dateOrder==="mdy"||R.dateOrder==="ymd"))return {value:R.dateOrder,confidence:"proven",user:true,cols:[]};
  var D=0,M=0,dotted=0,cols=[],j,i;
  for(j=0;j<raw.length;j++){var a=raw[j],n=0,hit=0,step=Math.max(1,Math.floor(a.length/2000)),fp={},sp={},nf=0,ns=0,pairs=[],d=0,mm=0;
    for(i=0;i<a.length;i+=step){var s=a[i];if(!s)continue;n++;var m=RE_NUM.exec(s.trim());if(!m)continue;hit++;var x=+m[1],y=+m[2];if(x>12)d++;if(y>12)mm++;if(s.indexOf(".")>=0&&s.indexOf(".")<4)dotted++;
      if(!fp[x]){fp[x]=1;nf++}if(!sp[y]){sp[y]=1;ns++}if(pairs.length<400)pairs.push(m)}
    if(!n||hit/n<.5)continue;
    /* scan every value for proof, as a late day above 12 settles the column */
    if(!d&&!mm)for(i=0;i<a.length;i++){var m2=a[i]&&RE_NUM.exec(a[i].trim());if(m2){if(+m2[1]>12)d++;if(+m2[2]>12)mm++;if(d||mm)break}}
    D+=d?1:0;M+=mm?1:0;cols.push({j:j,d:d,m:mm,nf:nf,ns:ns,pairs:pairs});
  }
  if(!cols.length)return {value:null,confidence:null,cols:[]};
  if(D&&!M)return {value:"dmy",confidence:"proven",reason:"day above 12",cols:cols};
  if(M&&!D)return {value:"mdy",confidence:"proven",reason:"day above 12",cols:cols};
  if(D&&M)return {value:D>=M?"dmy":"mdy",confidence:"proven",reason:"mixed",cols:cols};
  if(dotted)return {value:"dmy",confidence:"inferred",reason:"dotted",cols:cols};
  if(dec===",")return {value:"dmy",confidence:"inferred",reason:"decimal comma",cols:cols};
  var c0=cols[0];
  /* one number never changes: when it is a 1, the dates are the first of each month. In the second edition any other number says nothing by itself:
     04 in "03/04, 05/04, 07/04" is as likely to be April as the 4th */
  var only=c0.pairs.length?(c0.nf===1?+c0.pairs[0][1]:c0.ns===1?+c0.pairs[0][2]:0):0,first=!EA.book||only===1;
  if(first&&c0.nf===1&&c0.ns>1)return {value:"dmy",confidence:"inferred",reason:"first of month",cols:cols};
  if(first&&c0.ns===1&&c0.nf>1)return {value:"mdy",confidence:"inferred",reason:"first of month",cols:cols};
  if(EA.book){
    /* rows are nearly always kept in date order: when one reading runs in order and the other jumps back and forth, that settles it */
    var ts9=c0.pairs.map(function(m){var y=yy(+m[3],m[3].length);return [utc(y,+m[2]-1,+m[1]),utc(y,+m[1]-1,+m[2])]}),back=function(k){var up=0,dn=0,seen={},nd=0;ts9.forEach(function(p,i){if(!seen[p[k]]){seen[p[k]]=1;nd++}if(!i)return;var d=p[k]-ts9[i-1][k];if(d<0)up++;else if(d>0)dn++});return {inv:Math.min(up,dn),n:nd}},bd=back(0),bm=back(1);
    if(Math.min(bd.n,bm.n)>=5){if(bd.inv*4<=bm.inv&&bm.inv>0)return {value:"dmy",confidence:"inferred",reason:"sorted",cols:cols};if(bm.inv*4<=bd.inv&&bd.inv>0)return {value:"mdy",confidence:"inferred",reason:"sorted",cols:cols}}
    var place=moneyDayFirst(raw,heads);if(place)return {value:"dmy",confidence:"inferred",reason:"money",sign:place,cols:cols}}
  var tm=[],td=[];c0.pairs.forEach(function(m){var y=yy(+m[3],m[3].length);tm.push(utc(y,+m[1]-1,+m[2]));td.push(utc(y,+m[2]-1,+m[1]))});
  var cm=cvOfGaps(tm.filter(function(v){return v===v})),cd=cvOfGaps(td.filter(function(v){return v===v}));
  if(cm===cm&&cd===cd){if(cd<cm*.6)return {value:"dmy",confidence:"inferred",reason:"spacing",cols:cols};if(cm<cd*.6)return {value:"mdy",confidence:"inferred",reason:"spacing",cols:cols}}
  return {value:"mdy",confidence:"default",cols:cols};
}

/* ================= type inference ================= */
var NB="(?:^|[^A-Za-z0-9\\u00c0-\\u024f])",NE="(?:$|[^A-Za-z0-9\\u00c0-\\u024f])";
var ID_HINT=new RegExp(NB+"(id|ids|no\\.?|nr\\.?|number|num|#|code|key|zip|zipcode|postal|postcode|phone|mobile|cell|tel|fax|account|acct|konto|kontonummer|nummer|num\u00e9ro|numero|c\u00f3digo|codigo|sku|upc|ean|isbn|po|invoice|ticket|uuid|guid|ref|reference|serial|row|order\\s*(id|no\\.?|number|#)|customer\\s*(id|no\\.?|number))"+NE,"i");
var ID_VETO=/^\s*(number|num|no\.?|#)\s+of\b|\b(total|amount|amt|balance|qty|quantity|value|sum|revenue|sales|price|cost|count|units|spend|paid|due|fee|tax|profit|margin|budget|score|rate|average|avg|mean|hours|days|age|weight|betrag|menge|preis|umsatz|montant|prix)\b/i;
/* a header that names a unit or a reading holds a quantity (a seven-digit odometer is not a phone number) */
var QUANTITY_NAME=/\b(met(?:er|re)s?|kilomet(?:er|re)s?|km|miles?|mileage|odometer|kg|kilos?|grams?|tonnes?|tons?|lit(?:er|re)s?|gallons?|kwh|mwh|steps|pages|copies|words|bytes|seconds|secs|minutes|mins|readings?|counter|lifetime|cumulative|running|to date|population|visitors|impressions|downloads|plays|streams)\b/i;
/* Things that get numbered. "Bench 21", "Hive 3", "Vat 2": a singular name of a thing over whole numbers says which one, not how many. */
var NUMBERED=/(^|[\s_])(bench|hive|vat|silo|press|machine|van|truck|lorry|bus|coach|car|boat|train|tram|bike|pen|tank|pond|plot|tree|bay|berth|dock|room|ward|bed|flat|apartment|apt|house|unit|floor|storey|door|gate|lane|court|pitch|table|desk|seat|row|shelf|rack|bin|slot|locker|block|section|zone|district|region|area|site|store|shop|branch|depot|station|stop|platform|route|line|track|well|plate|sample|specimen|batch|lot|set|kit|group|team|squad|cohort|class|form|grade|level|stage|phase|step|round|heat|race|match|game|fixture|lap|leg|question|item|chapter|volume no|issue|page|sheet|box|case|crate|pallet|container|trap|net|nest|cage|kennel|stall|stable|field|paddock|parcel|quadrat|transect|gauge|meter|pump|boiler|kiln|oven|furnace|loom|lathe|shift|crew|patient|subject|participant|respondent|client|customer|member|student|pupil|employee|driver|rider|player|animal|cow|horse|dog|cat|bird|job|task|project|visit|session|trip|voyage|flight|sailing|run|trial|replicate|repeat|version|priority|rank|position|place|size|sz|type|category|code|bib|bay no|channel|sector|cell|node|port|rack no|circuit|breaker|valve|sensor|logger|probe|camera|unit no|dept|department|cost cent(?:er|re)|account|fund|payment|instal(?:l)?ment|pmt|entry|record|seq|sequence|index|idx|order|po|invoice|ticket|receipt|cheque|check no|voucher|folio|ledger no)$/i;
var MARK_HEAD=/^\s*(quiz|test|exam|mid-?\s?term|final|homework|hw|assignment|project|lab|essay|paper|presentation|coursework|participation)( ?(exam|test|project|paper))?( ?#?\d{1,2})?\s*$/i;
/* columns of years a thing was planted, built, joined */
var YEARISH=/(^|[\s_])(since|planted|built|opened|founded|established|est|made|born|birth|vintage|joined|started|installed|registered|constructed|published|released|acquired|purchased|commissioned|model year|season|year|yr|from|to|until|date)$/i;
var CLOCKISH=/(^|[\s_])(dep|dept?s?|departs?|departure|departed|arr|arrives?|arrival|arrived|time|start|starts|started|begin|end|ends|finish|finished|from|to|open|opens|close|closes|sched|scheduled|due|slot|at|when|hhmm|clock)(\s*time)?$/i;
/* a header that gives its scale: "Temper 1-5", "How was it? (0-10)", "Score /20" */
var MARKSCALE=/\b(0|1)\s?(?:-|\u2013|to)\s?(3|4|5|6|7|9|10|20|100)\b|\/\s?(5|10|20|25|50|100)\)?\s*$|\bout of (5|10|20|25|50|100)\b/i;
/* is a whole-number column a label? v: the numbers, raw: as written. Returns the reason, or null. */
function labelReason(name,v,raw,info){
  if(periodOf(name)||MARKSCALE.test(name))return null;                       /* a column named for a year or a month holds figures; "1-5" in a header is a mark out of five */
  var nm=String(name).trim().replace(/([a-z])([A-Z])/g,"$1 $2"),bare=nm.replace(/\s*\([^)]*\)\s*$/,"").replace(/[.:]+$/,""),n=v.length,lo=info.lo,hi=info.hi,k=info.distinct,i;
  if(n<3||lo<0)return null;
  var words=bare.toLowerCase().replace(/_/g," ").split(/\s+/),last=words[words.length-1],units=/\(|[%\u20ac\u00a3$\u00a5]/.test(nm);
  /* times of day written 0715, 1430 */
  if(!units&&CLOCKISH.test(bare)&&hi<=2400&&k>=2&&v.every(function(x){return x%100<60})&&(v.some(function(x){return x>=100}))&&(n>=14||raw.some(function(s){return /^0\d{3}$/.test(String(s==null?"":s).trim())})))return "times of day written as numbers";   /* three in five numbers would pass by luck: it takes many rows, or a leading nought */
  if(!units&&YEARISH.test(bare)&&lo>=1700&&hi<=2100)return "years";
  if(!units&&lo>=1800&&hi<=2100&&hi-lo<=150&&k>=2&&!/s$/i.test(last)&&!MEASURE_HINT.test(nm)&&!QUANTITY_NAME.test(nm)&&n>=5&&hi-lo<.12*lo)return "years";
  if(units||MEASURE_HINT.test(nm)&&!/\b(rank|size|age group)\b/i.test(nm)||QUANTITY_NAME.test(nm))return null;
  if(/^(qty|pax|guests|covers|children|people|adults|persons?|staff|head|heads)$/i.test(bare))return null;
  if(EA.book&&last==="level"&&/\b(re-?order|order|min(?:imum)?|max(?:imum)?|par|safety|target|stock|trigger|alert|water|noise|sound|light|oxygen|sugar|glucose|fuel|tank|confidence|co2)\b/i.test(bare))return null;
  var many=words.length>1&&/^(no|number|num|count|total|avg|average|mean|max|min|per|cost|price)$/.test(words[0])&&words[1]==="of";if(many)return null;
  var rising=true,ups=0;for(i=1;i<n;i++){if(v[i]>v[i-1])ups++;else rising=false}
  /* a run of numbers that simply counts the rows: 2084, 2085, 2086 */
  if((k===n&&n>=6&&ups>=.95*(n-1)||EA.book&&k<n&&n>=12&&k>=.95*n&&ups>=.94*(n-1)&&(lo>=100||/^(tag|lot|entry|item|line)$/.test(last)))&&hi-lo<=1.6*n&&lo>=1&&!/s$/i.test(last))return "numbers that count the rows";
  if(/^(week|wk|wk no|week no|week number)$/i.test(bare)&&lo>=1&&hi<=53)return "week numbers";
  if(/^(month|mo|mth|month no)$/i.test(bare)&&lo>=1&&hi<=12)return "month numbers";
  if(/^(quarter|qtr)$/i.test(bare)&&lo>=1&&hi<=4)return "quarter numbers";
  if(/^(period|term|round|day|day no|round no|period no)$/i.test(bare)&&lo>=1&&hi<=400&&k<=n&&(hi-lo+1)<=1.5*k)return last+" numbers";
  if(EA.book&&/^(payment|pmt|receipt|voucher|donation|deposit|refund|charge|bill)$/i.test(bare)&&!rising&&!(k===n&&hi-lo<=1.6*n)&&!(lo<=1&&hi<=1.5*k))return null;
  if(NUMBERED.test(bare)&&lo>0&&!(EA.book&&(/^\d/.test(bare)||info.twin))){
    /* a level, a size or a stage can be measured; a squad or a class can be counted: those need a short list of values, or no other word */
    if(/^(level|size|sz|stage|phase|grade|place|version|position)$/.test(last)?k<=12:/^(squad|team|group|crew|class|cohort|set|crowd)$/.test(last)?words.length===1&&k<=40:true)return "numbers that say which "+last;
  }
  /* an animal by its tag, a family by its card: one of them, over whole numbers of one width */
  if(EA.book&&!info.twin&&words.length===1&&lo>=100&&String(lo).length===String(hi).length&&k>=3&&/^(family|household|ewe|ram|tup|sheep|lamb|goat|nanny|billy|pig|sow|boar|gilt|hen|heifer|bull|steer|calf|bullock|mare|pony|foal|donkey|llama|alpaca|deer|hind|stag|hound|puppy|kitten|queen|colony|resident|tenant|donor|worker|operator|supplier|vendor|agent|cabin|cottage|caravan|chalet|pod|mooring|allotment|grave)$/i.test(bare))return "numbers that say which "+last;
  return null;
}
var CODE_HINT=/zip|postal|postcode|phone|mobile|\bfax\b/i;
var MEASURE_HINT=new RegExp(NB+"(price|rate|score|rating|age|days|amount|total|revenue|sales|qty|quantity|units|count|value|cost|hours|points|rank|wins|losses|draws|goals|visits|clicks|views|sessions|spend|profit|margin|budget|balance|weight|height|width|length|preis|menge|betrag|umsatz|kosten|anzahl|gewicht|wert|werte|montant|prix|quantit\u00e9|cantidad|importe|precio|valor|quantidade|prezzo|importo)(e?s)?"+NE+"|\u6570\u91cf|\u91d1\u989d|\u4ef7\u683c|\u9500\u552e","i");
var FRAC_NAME=/rate|percent|pct|share|margin|conversion/i;
var DUR_NAME=/duration|length|elapsed|time\s+(spent|on|worked)|talk|handle|wait|runtime|run\s*time|lap|aht|hours|hrs|worked|overtime|pace|split|tenure/i;
var DUR_MMSS=/min|aht|handle|talk|call|wait|lap|pace|split|session/i;
var TIME_NAME=/start|end|time|clock|arrival|departure|open|close|hour|shift|check.?in|check.?out|begin|finish|from|until/i;
var UNIT_TAIL=/[\s_(](kwh|mwh|wh|kw|mw|gj|therms?|m3|m2|km|miles?|mi|mm|cm|kg|g|lb|lbs|tonnes?|t|l|litres?|liters?|ml|gal|hrs?|hours|mins?|secs?|usd|eur|gbp|chf|sek|nok|dkk|pln|inr|zar|aud|cad|nzd|pcs|%)\)?$/i;
function idCol(col,reason){col.type="id";col.code=true;col.reason=reason;delete col.values;delete col.ints;return col}
function risesWithRow(vals){var up=0,k=0,prev=NaN;for(var i=0;i<vals.length;i++){var v=vals[i];if(v!==v)continue;if(prev===prev){k++;if(v>prev)up++}prev=v}return k>0&&up/k>=.95}
/* a column of strings -> a typed column. opts: {dec, dateOrder:{value,confidence}, role, fileDec} (all optional) */
function inferColumn(name,raw,opts){
  opts=opts||{};
  var n=raw.length,i,s,missing=0,idx=[],col={name:name,n:n},role=opts.role;
  for(i=0;i<n;i++){if(isMissing(raw[i]))missing++;else idx.push(i)}
  col.missing=missing;var m=idx.length;col.present=m;
  if(!m){col.type="empty";col.reason="no values";return col}
  var step=Math.max(1,Math.floor(m/300)),smp=[];
  for(i=0;i<m;i+=step)smp.push(raw[idx[i]]);
  var sn=smp.length,dec=opts.dec;
  if(!dec){var eu=0,us=0;smp.forEach(function(x){var p=proofOf(x);if(p==="eu")eu++;else if(p==="us")us++});dec=eu>0&&eu>us*3?",":"."}
  if(role==="id")return idCol(toCategory(col,raw,idx,true),"marked as an ID");
  if(role==="category"){var cc=toCategory(col,raw,idx,true);cc.reason="marked as a category";return cc}
  var named=DATE_NAME.test(name)||role==="date";
  if(role!=="measure"&&!UNIT_TAIL.test(name)){var dk=numDateKind(smp,named);if(dk){var nd=numDates(col,raw,idx,dk);if(nd)return nd}}
  if(role!=="date"&&role!=="measure"){var du=durations(col,raw,idx,smp,name);if(du)return du}
  var o={},snum=0,sdate=0;
  for(i=0;i<sn;i++){s=smp[i];var v=readNum(s,dec,o);if(v===v)snum++;else if(parseDate(s)===parseDate(s)||parseDate(s,true)===parseDate(s,true))sdate++}
  if(role==="date"||(snum/sn<.8&&sdate/sn>=.8)){var dt=dates(col,raw,idx,opts.dateOrder);if(dt)return dt}
  /* a word or two in place of a number ("Undetermined", "n/d", "not weighed") leaves the rest a number column */
  if(!role&&snum/sn>=.4&&snum/sn<.9){var wd=new Map(),nn2=0,k3=0;for(i=0;i<m;i++){s=raw[idx[i]];var v3=readNum(s,dec,o);if(v3===v3){nn2++;if(/[.,]\d/.test(s))k3++;continue}var w3=s.toLowerCase().trim();wd.set(w3,(wd.get(w3)||0)+1)}
    var worded=true;wd.forEach(function(c3,w3){if(!/[a-z]/.test(w3)||/\d/.test(w3)||w3.length>24)worded=false});
    if(worded&&wd.size<=2&&nn2>=5&&(k3||!ID_HINT.test(name))){var raw2=raw.slice(),said=[];wd.forEach(function(c3,w3){said.push([w3,c3])});for(i=0;i<m;i++){s=raw[idx[i]];if(readNum(s,dec,o)!==readNum(s,dec,o))raw2[idx[i]]=""}
      var ix2=idx.filter(function(j2){return raw2[j2]!==""}),c4={name:name,n:n,missing:n-ix2.length,present:ix2.length},nm2=numbers(c4,raw2,ix2,dec,name,role,opts);
      if(nm2&&/^(number|currency|percent)$/.test(nm2.type)){nm2.words=said;nm2.readNotes=(nm2.readNotes||[]).concat(["says "+said.map(function(x){return "\u201c"+x[0]+"\u201d in "+x[1]+" "+plural(x[1],"row","rows")}).join(" and ")+", which "+(said.length===1&&said[0][1]===1?"is":"are")+" kept as no figure rather than nought"]);return nm2}}}
  if(role==="measure"||snum/sn>=.8){var nm=numbers(col,raw,idx,dec,name,role,opts);if(nm)return nm}
  return toCategory(col,raw,idx,false);
}
function numDates(col,raw,idx,kind){
  var n=raw.length,m=idx.length,dv=new Float64Array(n).fill(NaN),ok=0;
  for(var i=0;i<m;i++){var t=numDateValue(raw[idx[i]],kind);if(t===t){dv[idx[i]]=t;ok++}}
  if(ok/m<.9)return null;
  col.type="date";col.values=dv;col.unreadable=m-ok;col.present=ok;col.dateEncoding=kind;
  col.reason={ymd8:"dates written as YYYYMMDD",serial:"Excel date serial numbers",epoch:"Unix times in seconds",epochms:"Unix times in milliseconds"}[kind];
  col.confidence=kind==="ymd8"?"high":"low";
  return col;
}
function durations(col,raw,idx,smp,name){
  var o={},k=0,unit=0,ampm=0,big=0,three=0,i,sn=smp.length;
  for(i=0;i<sn;i++){var v=parseDuration(smp[i],o);if(v===v){k++;if(o.kind==="unit")unit++;else if(o.kind==="ampm")ampm++;else{if(o.kind==="clock")three++;if(o.h>=24)big++}}}
  if(!sn||k/sn<.8)return null;
  var durName=DUR_NAME.test(name),race=EA.book&&!durName&&!unit&&!ampm&&/^\s*(race |run |running |finish(?:ing)? |chip |gun |net |total |swim |bike |ride |journey |travel |cook(?:ing)? |prep |best )?times?\s*$/i.test(String(name))?raceTimes(smp,three,k):null;
  if(race)durName=true;
  var asTime=!unit&&!durName&&!big&&(ampm>0||TIME_NAME.test(name)||three<k);
  if(asTime){var c=toCategory(col,raw,idx,true);c.type="time";c.reason="clock times";return c}
  var mmss=race==="mmss"||!unit&&!three&&!/hour|hrs|\bh\b|worked|shift|timesheet|overtime/i.test(name)&&DUR_MMSS.test(name);
  var n=raw.length,m=idx.length,vals=new Float64Array(n).fill(NaN),ok=0,ints=true;
  for(i=0;i<m;i++){var x=parseDuration(raw[idx[i]],o);if(x===x){if(mmss&&o.kind==="clock2")x/=60;vals[idx[i]]=x;ok++;if(x!==Math.floor(x))ints=false}}
  if(ok/m<.9)return null;
  col.type="duration";col.values=vals;col.unreadable=m-ok;col.present=ok;col.ints=ints;col.unit="s";col.level=true;col.reason=unit?"durations like 1h 20m":"durations like 0:02:31";
  return col;
}
/* under "Time": 0:26:10, 1:01:12 (all well under six hours, with seconds) or 26:10, 58:40 (past what a clock can show) are how long it took */
function raceTimes(smp,three,k){
  var o={},n=0,hi=0,sec=0,over=0;smp.forEach(function(s){var v=parseDuration(s,o);if(v!==v)return;n++;var h=Math.floor(v/3600);if(o.kind==="clock"){hi=Math.max(hi,h);if(Math.round(v)%60)sec++}else if(o.h>=24)over++});
  if(n>=3&&three===k&&hi<6&&sec>=.5*n)return "hms";
  if(n>=3&&!three&&over>=.25*n)return "mmss";return null}
var YY2=/(^|\D)\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2}(?!\d)|[A-Za-z]{3,}\.?[\s\-]+\d{1,2},?[\s\-]+\x27?\d{2}(?!\d)|\d{1,2}[\s\-]+[A-Za-z]{3,}\.?[\s\-]+\x27?\d{2}(?!\d)|\x27\d{2}(?!\d)/;
function dates(col,raw,idx,order){
  var n=raw.length,m=idx.length,i,mm,df=false,mf=false,hasNum=false;
  for(i=0;i<m;i++){mm=RE_NUM.exec(raw[idx[i]].trim());if(mm){hasNum=true;if(+mm[1]>12)df=true;if(+mm[2]>12)mf=true;if(df&&mf)break}}
  var ord,conf;
  if(order&&order.user){ord=order.value;conf="proven"}
  else if(df&&!mf){ord="dmy";conf="proven"}else if(mf&&!df){ord="mdy";conf="proven"}
  else if(order&&order.value){ord=order.value;conf=order.confidence}else{ord="mdy";conf="default"}
  var dv=new Float64Array(n).fill(NaN),dok=0,future=0,lim=NOW+2*DAY;
  /* only dates written with a two-digit year can have been read in the wrong century, so only those count (R9) */
  for(i=0;i<m;i++){var t=parseDate(raw[idx[i]],ord);if(t===t){dv[idx[i]]=t;dok++;if(t>lim&&YY2.test(String(raw[idx[i]]).trim()))future++}}
  if(dok/m<.9)return null;
  col.type="date";col.values=dv;col.unreadable=m-dok;col.present=dok;
  col.dateOrder=hasNum?ord:null;col.dateOrderConfidence=hasNum?conf:null;
  col.dayFirst=hasNum&&ord==="dmy"&&(df&&!mf);
  col.ambiguous=hasNum&&conf==="default";
  if(future>dok*.1)col.future=future;
  col.reason=hasNum?(ord==="dmy"?"dates, day first":"dates, month first"):"dates";
  col.confidence=hasNum&&conf!=="proven"?"low":"high";
  return col;
}
function numbers(col,raw,idx,dec,name,role,opts){
  var n=raw.length,m=idx.length,vals=new Float64Array(n).fill(NaN),fl=new Uint8Array(n),mult=null,o={},i,j,v,s;
  var ok=0,pct=0,cur=0,suf=0,crN=0,zero=0,fn=0,sep=0,units={},syms={},unitN=0,signs=null;
  for(i=0;i<m;i++){j=idx[i];s=raw[j];v=readNum(s,dec,o);if(v!==v)continue;
    vals[j]=v;ok++;var f=0;
    if(o.pct){pct++;f|=1}if(o.cur){cur++;var sy=symOf(o.cur);syms[sy]=(syms[sy]||0)+1;f|=2;if(EA.book){if(!signs)signs=new Array(n).fill("");signs[j]=/^kr$/i.test(sy.trim())?"kr":sy.trim()}}
    if(o.suf!==1){suf++;f|=4;if(!mult)mult=new Float64Array(n);mult[j]=o.suf}
    if(o.unit){unitN++;f|=8;var u=o.unit.toLowerCase();units[u]=(units[u]||0)+1}
    if(o.cr){crN++;f|=o.cr<0?16:32}
    if(o.zero)zero++;if(o.fn)fn++;if(o.sep)sep++;
    fl[j]=f}
  if(!ok)return null;
  var notes=[],bad=0;
  /* K/M/B suffixes count only when at least half the column carries one */
  if(suf){if(suf>=ok*.5){for(i=0;i<m;i++){j=idx[i];if(fl[j]&4)vals[j]*=mult[j]}notes.push("uses K/M/B suffixes, read as thousands, millions and billions")}else{for(i=0;i<m;i++){j=idx[i];if(fl[j]&4){vals[j]=NaN;bad++}}}}
  /* a unit shared by at least 80% of the column */
  var unit=null;if(unitN){var top=null,tc=0;for(var uk in units)if(units[uk]>tc){tc=units[uk];top=uk}
    if(tc>=m*.8){unit=top;for(i=0;i<m;i++){j=idx[i];if((fl[j]&8)&&raw[j].toLowerCase().indexOf(top)<0){vals[j]=NaN;bad++}}}
    else for(i=0;i<m;i++){j=idx[i];if(fl[j]&8){vals[j]=NaN;bad++}}}
  if(crN){for(i=0;i<m;i++){j=idx[i];if(fl[j]&16)vals[j]=-Math.abs(vals[j]);else if(fl[j]&32)vals[j]=Math.abs(vals[j])}notes.push("marks credits with CR, read as negative amounts")}
  ok-=bad;
  /* a lone dash in an otherwise numeric column is zero */
  var dashes=0;for(i=0;i<n;i++){s=raw[i];if(s&&LONE_DASH.test(s)){vals[i]=0;dashes++}}
  if(dashes){col.missing-=dashes;col.present+=dashes;m+=dashes;ok+=dashes}
  if(ok/m<.9)return null;
  var type=pct>=ok*.5?"percent":cur>=ok*.5?"currency":"number";
  if(type==="percent"){var bareMax=0,hasBare=false;for(i=0;i<n;i++){v=vals[i];if(v===v&&!(fl[i]&1)&&!(raw[i]&&LONE_DASH.test(raw[i]))){hasBare=true;if(Math.abs(v)>bareMax)bareMax=Math.abs(v)}}
    if(hasBare&&bareMax<=1){for(i=0;i<n;i++)if(vals[i]===vals[i]&&!(fl[i]&1))vals[i]=+(vals[i]*100).toPrecision(12);notes.push("mixes percents with bare fractions such as 0.12, which were read as 12%")}}
  if(type==="number"&&FRAC_NAME.test(name)&&role!=="measure"){var lo=Infinity,hi=-Infinity,mid=false;for(i=0;i<n;i++){v=vals[i];if(v===v){if(v<lo)lo=v;if(v>hi)hi=v;if(v>0&&v<1)mid=true}}
    if(lo>=0&&hi<=1&&mid){for(i=0;i<n;i++)if(vals[i]===vals[i])vals[i]=+(vals[i]*100).toPrecision(12);type="percent";col.converted="fraction";notes.push("holds fractions, so they are shown as percents (0.25 is 25%)")}}
  var ints=true;for(i=0;i<n;i++){v=vals[i];if(v===v&&v!==Math.floor(v)){ints=false;break}}
  col.values=vals;col.unreadable=m-ok;col.present=ok;col.ints=ints;col.type=type;
  if(dec===","&&sep)col.numFormat="eu";
  if(opts.fileDec&&dec!==opts.fileDec)col.decimalException=dec;
  if(type==="currency"){var bs="$",bc=0,many=[];for(var k in syms){if(syms[k]>bc){bc=syms[k];bs=k}if(syms[k]>=Math.max(1,cur*.05))many.push(k.trim())}col.sym=bs;
    /* R13: two or more currencies in one column are added together; say so */
    if(many.length>=2)col.mixedCurrency=many;
    /* second edition: the signs are kept row by row (buildTable gives them a column), and the figures are plain numbers until they are told apart */
    var said=[];if(signs)signs.forEach(function(x){if(x&&said.indexOf(x)<0)said.push(x)});
    if(said.length>=2){col.signs=signs;col.signSet=said;col.type=type="number";delete col.sym;delete col.mixedCurrency}}
  if(unit){col.unit=unit==="\u2033"||unit==="\u201d"||unit==='"'?"in":unit}
  if(zero)notes.push("has "+zero+" accounting "+plural(zero,"dash","dashes")+" ($ -), read as zero");
  if(dashes)notes.push("has "+dashes+" lone "+plural(dashes,"dash","dashes")+", read as zero");
  if(fn)notes.push("has "+fn+" footnote "+plural(fn,"marker","markers")+" such as [1], which "+plural(fn,"was","were")+" removed");
  if(notes.length)col.readNotes=notes;
  col.reason=type==="currency"?"amounts in "+col.sym.trim():type==="percent"?"percents":unit?"numbers in "+col.unit:"numbers";
  col.confidence=ok/m>=.98?"high":"low";
  /* codes that look like numbers */
  if(ints&&type==="number"&&role!=="measure"&&!unit){
    var lead0=0,w7=0,width=-1,same=true,u=new Set(),lo2=Infinity,hi2=-Infinity,hasDec=false;
    for(i=0;i<m;i++){j=idx[i];s=raw[j].trim();if(/^0\d+$/.test(s))lead0++;if(/^\d{7,}$/.test(s)){w7++;if(width<0)width=s.length;else if(s.length!==width)same=false}else same=false;if(/[.,]\d/.test(s))hasDec=true}
    for(i=0;i<n;i++){v=vals[i];if(v===v){u.add(v);if(v<lo2)lo2=v;if(v>hi2)hi2=v}}
    col.distinct=u.size;
    if(/^(year|yr|fy|fiscal[\s_]?year|jahr|a\u00f1o|ann\u00e9e)$/i.test(name.trim())&&lo2>=1900&&hi2<=2100){var yc=toCategory(col,raw,idx,true);yc.reason="years";return yc}
    if(lead0>=m*.05)return idCol(col,"leading zeros, so it is a code");
    var quantity=MEASURE_HINT.test(name)||QUANTITY_NAME.test(name);
    if(w7===m&&same&&!quantity)return idCol(col,"fixed-width "+width+"-digit numbers, so it is a code");
    /* "NO" over 0, 1, 1, 3 counts something: an identifier is never nought, and rarely repeats */
    var idName=!(EA.book&&/^\s*no\s+(?!in\b|on\b)[a-z]{3,}/i.test(name))&&ID_HINT.test(name.replace(/([a-z])([A-Z])/g,"$1 $2"))&&!MARKSCALE.test(name)&&!ID_VETO.test(name)&&!/(?:^|[\s_])no[-_ ]?shows?(?:$|[\s_])/i.test(name)&&!/[\u20ac\u00a3$\u00a5]|\((?:[^)]{1,6})\)\s*$/.test(name)&&!UNIT_TAIL.test(name)&&!(lo2===0&&u.size<.7*ok);
    if(idName)return idCol(col,"the name looks like an ID");
    var vals2=[];for(i=0;i<n;i++)if(vals[i]===vals[i])vals2.push(vals[i]);
    var lab=labelReason(name,vals2,raw,{lo:lo2,hi:hi2,distinct:u.size,twin:opts.twin});
    if(lab){if(u.size===ok&&ok>=6&&lab!=="years"&&!/^times/.test(lab))return idCol(col,lab);var lc=toCategory(col,raw,idx,true);lc.reason=lab;lc.numbered=true;return lc}
    if(ok>=10&&u.size===ok&&hi2-lo2+1===u.size&&!hasDec&&!MEASURE_HINT.test(name)&&!/^[\d\s.]+$/.test(name)&&(lo2<=1||ID_HINT.test(name))&&risesWithRow(vals))return idCol(col,"unique numbers that count up row by row");
    if(EA.book&&role!=="measure"&&ok>=6&&u.size===ok&&hi2-lo2+1===u.size&&(lo2===0||lo2===1)&&!hasDec&&!MEASURE_HINT.test(name)&&!periodOf(name)&&!/^[\d\s.]+$/.test(name)&&!/(^|\s)(week|wk|day|month|year|period|quarter|hour|round|lap|stage|session|season|term|cycle|sprint|phase|step|level|dose|visit|trial|attempt|epoch|generation)s?($|\s)/i.test(name))return idCol(col,"every number from "+lo2+" to "+hi2+" once, so it numbers the rows");
  }
  return col;
}
/* second edition (read.labels "exact"): labels that differ only in capitals are combined only when the sheet gives good
   reason: one spelling clearly dominates (at least 20 rows, the others under 5% of the group), or the reader said so
   (read.merge names those columns; read.split names columns to keep exactly as written). Otherwise each spelling stays its
   own label and col.variants lists the forms so the page can ask. col.spell lists what was combined, dominant form first. */
var LABELS={exact:false,merge:{},split:{}};
function toCategory(col,raw,idx,forced){
  var n=raw.length,m=idx.length,map=new Map(),labels=[],counts=[],codes=new Int32Array(n).fill(-1),merged=0,variants=new Map(),len=0,digits=0,i;
  var exact=LABELS.exact,auto=null,groups=null;
  if(exact){groups=new Map();
    for(i=0;i<m;i++){var s0=raw[idx[i]].replace(/\s+/g," "),nk0=s0.toLowerCase(),g0=groups.get(nk0);if(!g0){g0=new Map();groups.set(nk0,g0)}g0.set(s0,(g0.get(s0)||0)+1)}
    auto=new Map();var kept=[],comb=[],byReader=!!LABELS.merge[col.name],never=!!LABELS.split[col.name];
    groups.forEach(function(g,nk){if(g.size<2)return;var forms=[];g.forEach(function(c,f){forms.push([f,c])});forms.sort(function(a,b){return b[1]-a[1]});
      var tot=0;forms.forEach(function(f){tot+=f[1]});var dom=forms[0][1],clear=dom>=20&&(tot-dom)<=Math.max(1,.05*tot);
      if(!never&&(byReader||clear)){auto.set(nk,forms[0][0]);if(comb.length<12)comb.push(forms.slice(0,6).map(function(f){return f[0]}))}
      else if(kept.length<12)kept.push(forms.slice(0,6).map(function(f){return f[0]}))});
    if(comb.length){col.spell=comb;col.spellBy=byReader?"reader":"rule"}if(kept.length)col.variants=kept}
  for(i=0;i<m;i++){var s=raw[idx[i]],nk=s.toLowerCase().replace(/\s+/g," "),k=exact&&!auto.has(nk)?s.replace(/\s+/g," "):nk,c=map.get(k);
    if(c===undefined){c=labels.length;map.set(k,c);labels.push(exact&&auto.has(nk)?auto.get(nk):s.replace(/\s+/g," "));counts.push(0);variants.set(k,s);
      /* a label is matched with its spaces folded, but a line break someone typed is kept so the cell can be shown as written */
      if(/[\r\n]/.test(s)){(col.asWritten||(col.asWritten={}))[c]=s.replace(/\r\n?/g,"\n")}}
    else if(merged<1e9&&variants.get(k)!==s&&labels[c]!==s.replace(/\s+/g," ")){merged++}
    counts[c]++;codes[idx[i]]=c;len+=s.length;if(/\d/.test(s))digits++}
  var k2=labels.length,ratio=k2/m,avg=len/m;
  delete col.values;delete col.ints;col.unreadable=0;col.present=m;col.distinct=k2;col.merged=merged;
  if(!forced){
    if(ratio>=.95&&m>=10&&avg<=40&&((ID_HINT.test(col.name)&&!ID_VETO.test(col.name))||digits/m>=.8)){col.type="id";col.reason="unique labels, so it is an identifier";return col}
    if(!(k2<=2000&&(ratio<=.5||k2<=12||(m<=60&&avg<=40)))){col.type=avg>40||ratio>.5?"text":"category";if(col.type==="text"){col.avgLen=avg;col.reason="free text";return col}}
  }
  col.type="category";col.codes=codes;col.labels=labels;col.counts=counts;col.reason=col.reason||"labels";
  if(forced&&labels.every(function(l){return /^-?\d+(\.\d+)?$/.test(l)})){var order=labels.map(function(_,i){return i}).sort(function(a,b){return +labels[a]-+labels[b]});col.ordered=order}
  return col;
}

/* ================= more than one table on a sheet, one table over several sheets, and lines that restate other lines ================= */
/* does a row head a table: names over columns that hold numbers or dates further down? */
function headsTable(rows,i,end){
  var r=rows[i],cols=[],seen={},j;if(!r)return null;
  for(j=0;j<r.length;j++){var s=cellStr(r[j]);if(!s)continue;var k=kindOf(s);if(k!=="text"&&!periodOf(s))return null;var lo=s.toLowerCase();if(seen[lo])return null;seen[lo]=1;cols.push(j)}
  if(cols.length<2)return null;
  var n=0,typed=0,last=i;for(var q2=i+1;q2<end;q2++){if(!filled(rows[q2]))break;last=q2;n++}
  if(n<2)return null;
  cols.forEach(function(c){var f=0,nd=0;for(var q3=i+1;q3<=last&&q3<=i+40;q3++){var v=cellStr(rows[q3]&&rows[q3][c]);if(!v)continue;var k2=kindOf(v);if(k2==="blank")continue;f++;if(k2!=="text")nd++}if(f>=2&&nd/f>=.8)typed++});
  return typed?{cols:cols,rows:n}:null;
}
/* Tables one under another (each with a header of its own after a blank row) or side by side (a blank column between, and labels of its own on the
   right). Returns one entry per table, or null when the sheet holds only one. Row numbers stay those of the sheet. */
function regions(rows){
  var N=rows.length,src=rows.src||null,W=0,i,j;if(N<6||N>20000)return null;for(i=0;i<N;i++)if(rows[i]&&rows[i].length>W)W=rows[i].length;if(W<2||W>80)return null;
  function cut(rs,ss){                                                 /* one column band: split by header rows that follow a blank row */
    var heads=[],b=true;for(var a=0;a<rs.length;a++){if(!filled(rs[a])){b=true;continue}
      if(b){for(var up=a;up<Math.min(a+3,rs.length)&&filled(rs[up]);up++){var h=headsTable(rs,up,rs.length);if(h){heads.push({at:up,from:a,h:h});break}if(filled(rs[up])>2)break}}b=false}
    var out=[];heads.forEach(function(x){var nm=x.h.cols.map(function(c){return cellStr(rs[x.at][c]).toLowerCase()}),pv=out[out.length-1];
      if(pv){var same=nm.filter(function(v){return pv.names.indexOf(v)>=0}).length;if(same>=.6*Math.max(nm.length,pv.names.length)||same&&nm.length<=2)return}      /* the same columns again: one table with its header repeated */
      out.push({at:x.at,from:x.from,names:nm})});
    /* a lone title line above a later table belongs to it */
    return out.map(function(x,k){var a0=k?x.from:0,z=k+1<out.length?out[k+1].from:rs.length;
      if(k){for(var t=a0-1,g=0;t>=0&&g<4;t--,g++){if(!filled(rs[t]))continue;if(filled(rs[t])===1&&kindOf(cellStr(rs[t].filter(function(v){return cellStr(v)})[0]))==="text"&&(t===0||!filled(rs[t-1])))a0=t;break}}
      return {a:a0,z:z,at:x.at,head:cellStr(rs[x.at].filter(function(v){return cellStr(v)})[0])}}).map(function(x,k,all){if(k+1<all.length&&all[k+1].a<x.z)x.z=all[k+1].a;
      var r2=rs.slice(x.a,x.z),s2=ss.slice(x.a,x.z),ti="";for(var u2=x.at-1;u2>=x.a;u2--)if(filled(rs[u2])===1){ti=cellStr(rs[u2].filter(function(v){return cellStr(v)})[0]);break}
      return {rows:r2,src:s2,head:x.head,title:ti.length>1&&ti.length<=48?ti.replace(/[:.\s]+$/,""):""}})}
  var ss=[];for(i=0;i<N;i++)ss.push(src?src[i]:i+1);
  /* side by side */
  var fillC=new Array(W).fill(0);for(i=0;i<N;i++)for(j=0;j<(rows[i]||[]).length;j++)if(cellStr(rows[i][j]))fillC[j]++;
  var bands=[],s0=-1;for(j=0;j<=W;j++){if(j<W&&fillC[j]){if(s0<0)s0=j}else if(s0>=0){bands.push([s0,j]);s0=-1}}
  if(bands.length>=2){var parts=bands.map(function(b){var rs=rows.map(function(r){return (r||[]).slice(b[0],b[1])}),h=null,at=-1;for(var a=0;a<Math.min(8,N)&&!h;a++){h=headsTable(rs,a,N);at=a}
        var lab=h&&h.cols.length&&(function(){var c=h.cols[0],t2=0,f=0;for(var a2=at+1;a2<N&&a2<=at+40;a2++){var v=cellStr(rs[a2]&&rs[a2][c]);if(!v)continue;f++;if(kindOf(v)!=="num")t2++}return f>=2&&t2/f>=.8})();
        var last=-1;for(a=0;a<N;a++)if(filled(rs[a]))last=a;return {rs:rs,h:h,at:at,lab:lab,last:last,n:h?h.rows:0}});
    if(parts.every(function(x){return x.h&&x.lab})&&(parts.some(function(x){return x.n!==parts[0].n||x.at!==parts[0].at})||twice9(parts))){
      var all=[];parts.forEach(function(x){var c=cut(x.rs,ss);(c.length?c:[{rows:x.rs,src:ss,head:cellStr(x.rs[x.at][x.h.cols[0]])}]).forEach(function(y){all.push(y)})});return pack(all)}}
  var c0=cut(rows,ss);return c0.length>=2?pack(c0):null;
  /* "Oct" and "Nov" on the left, "Oct \u00a3" and "Nov \u00a3" on the right */
  function twice9(ps){if(!EA.book)return false;var seen={},hit=0;ps.forEach(function(x,k){var own={};x.h.cols.slice(1).forEach(function(c){var h=cellStr(x.rs[x.at][c]).toLowerCase().replace(/\([^)]*\)|[\u00a3$\u20ac\u00a5%]/g," ").replace(/\s+/g," ").trim();if(!h||own[h])return;own[h]=1;if(seen[h]!=null&&seen[h]!==k)hit++;seen[h]=k})});return hit>0}
  function pack(a){return a.map(function(x){while(x.rows.length&&!filled(x.rows[x.rows.length-1])){x.rows.pop();x.src.pop()}
    /* columns that belong only to the other table are dropped */
    var w=0;x.rows.forEach(function(r){for(var c=r.length-1;c>=w;c--)if(cellStr(r[c])){w=c+1;break}});var r2=x.rows.map(function(r){return r.slice(0,w)}),nums=0,cells=0;r2.forEach(function(r){r.forEach(function(v){var s=cellStr(v);if(!s)return;cells++;if(kindOf(s)!=="text")nums++})});
    r2.src=x.src;r2.delimiter=rows.delimiter;r2.quoteRepairs=[];r2.dialect=rows.dialect;return {rows:r2,head:x.head,title:x.title||"",cells:cells,nums:nums}})}
}
/* tabs that repeat the same columns ("House 1", "House 2"; "Jan", "Feb") are one table cut into pieces. Returns groups of tab numbers.
   Tabs that sum up the others, or hold another version of the same rows, are not added to them. */
var NOT_A_PART=/^(all|totals?|summary|combined|overall|overview|consolidated|template|example|blank|index|read ?me|notes?)\b|\b(draft|old|copy|backup|archive|version|v\d+|original|previous|superseded)\b/i;
var MEASURED_TAB=/%|\b(percent(age)?|rate|share|average|entries|counts?|sales|revenue|income|costs?|spend(ing)?|budget|actuals?|target|forecast|plan|orders|units|quantity|hours|prices?|volume|attendance|grades?|scores?|margin|profit|visits|visitors|deaths|births|stock|headcount)\b/i;
function sameColumns(tabs){
  var by={},out=[];
  tabs.forEach(function(t,i){if(!t||!t.table||t.table.empty||!t.table.n||t.table.headers.length<2||NOT_A_PART.test(String(t.name)))return;
    var k=t.table.headers.map(function(h){return h.toLowerCase().replace(/\s+/g," ").trim()}).join("\u0001");(by[k]=by[k]||[]).push(i)});
  Object.keys(by).forEach(function(k){var g=by[k];if(g.length<2)return;
    if(g.some(function(i){return MEASURED_TAB.test(String(tabs[i].name))}))return;
    var sets=g.map(function(i){var t=tabs[i].table,o=new Set();for(var r=0;r<t.n;r++){var s="";for(var c=0;c<t.raw.length;c++)s+=t.raw[c][r]+"\u0001";o.add(s)}return o});
    for(var a=0;a<g.length;a++)for(var b=a+1;b<g.length;b++){var hit=0;sets[a].forEach(function(s){if(sets[b].has(s))hit++});if(hit>.3*Math.min(sets[a].size,sets[b].size))return}
    out.push(g)});
  return out;
}
/* the rows of several such tabs under one header, with the tab's name in front */
function stackRows(tabs,g){
  var names=g.map(function(i){return String(tabs[i].name).trim()}),t0=tabs[g[0]].table,m=/^(.*?[A-Za-z])[\s_\-#.]*(\d+|[A-Z])$/,pre=names.map(function(n){var x=m.exec(n);return x?x[1].trim():null}),col=pre[0]&&pre.every(function(p){return p===pre[0]})?pre[0]:
    names.every(function(n){return monthOf(n)>=0})?"Month":names.every(function(n){return /^(19|20)\d{2}$/.test(n)})?"Year":"Tab";
  if(t0.headers.some(function(h){return h.toLowerCase()===col.toLowerCase()}))col="Tab";
  var rows=[[col].concat(t0.headers)],src=[1],k=1;g.forEach(function(i,x){var t=tabs[i].table;for(var r=0;r<t.n;r++){rows.push([names[x]].concat(t.raw.map(function(c){return c[r]})));src.push(++k)}});
  rows.src=src;rows.delimiter=null;rows.quoteRepairs=[];return {rows:rows,column:col,names:names};
}
/* Lines that restate other lines. "Net sales" under the sales, "Gross profit" after the costs: each is checked against every number column, and
   the agreement has to be more than luck. Returns the lines with what each one is made of, or null. */
var RESTATES=/\b(total|totals|subtotal|net|gross|profit|loss|surplus|deficit|result|balance|left|overall|sum|margin|ebitda?|operating|income|expenses|costs?)\b/i;
/* what a line that takes others away is called; anything else ("Interest" = income less salary) only happens to fit */
var LEFTOVER=/\b(net|gross|profit|loss|surplus|deficit|result|balance|left|leaves|remaining|remainder|difference|margin|ebit(da)?|ebt|pbt|pat|noi|operating|contribution|earnings|take[- ]?home|carried|saved|savings|available|closing|retained|reserves|cash ?flow|movement|change|income|total|variance|equity|bottom line|after|before|p ?& ?l|still|to go|outstanding|owed|owing|unpaid|unspent|shortfall|taxable|gap|due|payable|to pay|kept)\b/i,OFWHICH=/^\W*(of which|including|incl\.?|thereof|o\/w)\b/i,
  PROFITISH=/\b(net|profit|loss|surplus|deficit|ebit(da)?|ebt|pbt|pat|noi|earnings|contribution|bottom line)\b/i,EARNS=/\b(sales|revenue|income|turnover|takings|receipts|fees|grants?|donations?|subscriptions|money in|funds in)\b/i,SPENDS=/\b(costs?|expens\w*|overheads?|wages|salar\w+|payroll|staff|rent|admin\w*|marketing|materials|purchases|depreciation|interest|tax|utilities|insurance|spend(ing)?|money out|repairs|travel|postage|cogs)\b/i;
function lineSums(t){
  var n=t.n,lab=-1,nums=[],i,j,k,dec=t.read.decimal||".";if(n<(EA.book?3:4)||n>150)return null;
  for(j=0;j<t.headers.length;j++){if(isNumCol(t.raw[j],t.read.colDec?t.read.colDec[j]:dec)){if(!/%|\brate\b|\bavg\b|average|\bper\b|margin|\bpct\b|percent|\bid\b|\bno\.?$|\bcode\b/i.test(t.headers[j]))nums.push(j)}else if(lab<0){var u=new Set(),f=0;t.raw[j].forEach(function(s){if(s){f++;u.add(s.toLowerCase())}});if(f>=.9*n&&u.size>=.9*f)lab=j}}
  if(lab<0||!nums.length)return null;
  var o={},V=[],dp=nums.map(function(j2){var d=0;t.raw[j2].forEach(function(s){var m=/[.,](\d{1,4})\D*$/.exec(s||"");if(m&&readNum(s,t.read.colDec?t.read.colDec[j2]:dec,o)%1)d=Math.max(d,m[1].length)});return d});
  for(i=0;i<n;i++)V.push(nums.map(function(j2){var s=t.raw[j2][i];if(!s||isMissing(s))return 0;var v=readNum(s,t.read.colDec?t.read.colDec[j2]:dec,o);return v===v?v*(o.suf||1):NaN}));
  if(V.some(function(r){return r.some(function(x){return x!==x})}))return null;
  /* a sum that leaves a column blank says nothing about it: gross pay has no hours of its own */
  var BL=V.map(function(_,r){return nums.map(function(j2){var s=t.raw[j2][r];return EA.book&&(!s||isMissing(s))})}),mute=function(r,c){return BL[r][c]&&!BL[r].every(Boolean)},
    bareSum=function(r,parts){return EA.book&&parts.length>=3&&BL[r].some(Boolean)&&!BL[r].every(Boolean)&&parts.every(function(p){return p.s>0})&&nums.every(function(_,c){return !BL[r][c]||parts.filter(function(p){return !BL[p.i][c]}).length>=.6*parts.length})};
  var names=t.raw[lab],secs9=null,sj=EA.book?t.headers.indexOf("Section"):-1;if(sj>=0&&sj!==lab){secs9={};t.raw[sj].forEach(function(s,i2){(secs9[s]=secs9[s]||[]).push(i2)})}
  var CAPS=/^[^a-z]*[A-Z]{2}[^a-z]*$/,nCaps=0;names.forEach(function(s){if(CAPS.test(s||""))nCaps++});function capsLine(r){return nCaps<=.5*n&&CAPS.test(names[r]||"")&&String(names[r]).replace(/[^A-Z]/g,"").length>=4}
  var kind=new Array(n).fill(null),free=[],subs=[];                                                /* free: lines not yet summed up; subs: sums not yet used */
  function evid(r,parts){var ev=0,any=0;for(var c=0;c<nums.length;c++){if(mute(r,c))continue;var s=0,big=0;parts.forEach(function(p){s+=p.s*V[p.i][c];big=Math.max(big,Math.abs(V[p.i][c]))});var g=Math.pow(10,-dp[c]),tol=.51*g*(dp[c]?Math.sqrt(parts.length):1);
      if(Math.abs(s-V[r][c])>tol)return null;if(V[r][c]||big){any++;ev+=Math.log((Math.max(big,Math.abs(V[r][c]))/g+1)/(2*tol/g+1))}}return {any:any,ev:ev}}
  function agrees(r,parts,tries){if(EA.book&&parts.some(function(p){return p.s<0})&&!LEFTOVER.test(names[r]))return false;
    if(EA.book&&EARNS.test(names[r])&&!PROFITISH.test(names[r])&&parts.some(function(p){return PROFITISH.test(names[p.i])}))return false;var ev=0,any=0;for(var c=0;c<nums.length;c++){if(mute(r,c))continue;var s=0,big=0;parts.forEach(function(p){s+=p.s*V[p.i][c];big=Math.max(big,Math.abs(V[p.i][c]))});var g=Math.pow(10,-dp[c]),tol=.51*g*(dp[c]?Math.sqrt(parts.length):1)+(dp[c]===0&&big>=200?1.01:0);
      if(Math.abs(s-V[r][c])>tol)return false;if(V[r][c]||big){any++;ev+=Math.log((Math.max(big,Math.abs(V[r][c]))/g+1)/(2*tol/g+1))}}
    /* a line whose name does not say it sums anything up needs three number columns to agree: evenly spaced figures add up by themselves */
    var says=RESTATES.test(names[r])||EA.book&&(LEFTOVER.test(names[r])||capsLine(r)||parts.every(function(p){return OFWHICH.test(names[p.i])}));
    if(!says&&bareSum(r,parts))return any>=1&&ev>Math.log(tries*1000);
    return any>=(says?1:3)&&ev>Math.log(tries*(says?40:5000))}
  for(i=0;i<n;i++){
    var found=null,a,tries=1;
    /* the run of plain lines just above, added up */
    for(a=free.length-2;a>=0&&!found;a--){tries++;var run=free.slice(a);if(run[run.length-1]!==i-1&&subs.indexOf(i-1)<0)break;var ps=run.map(function(x){return {i:x,s:1}});if(agrees(i,ps,tries))found=ps}
    /* the last sum, plus or less the lines since, or the lines since with their own signs */
    if(!found&&subs.length){var d=subs[subs.length-1],since=free.filter(function(x){return x>d});
      [1,-1].forEach(function(sg){if(found||!since.length)return;tries++;var p2=[{i:d,s:1}].concat(since.map(function(x){return {i:x,s:sg}}));if(agrees(i,p2,tries))found=p2});
      if(!found&&since.length>=2&&since.length<=6){for(var bits=1;bits<(1<<since.length)-1&&!found;bits++){tries++;var p3=[{i:d,s:1}].concat(since.map(function(x,k2){return {i:x,s:bits>>k2&1?-1:1}}));if(agrees(i,p3,tries))found=p3}}
      if(EA.book&&!found&&LEFTOVER.test(names[i])){for(var f0=free.length-1;f0>=0&&!found;f0--){if(free[f0]>d)continue;tries++;var p12=[{i:free[f0],s:1},{i:d,s:-1}];if(agrees(i,p12,tries))found=p12}
        if(!found&&free.length&&free.length<=3){tries++;var p13=free.concat(subs).sort(function(x,y){return x-y}).map(function(x){return {i:x,s:1}});if(p13.length>=3&&agrees(i,p13,tries))found=p13}}
      /* two sums set against each other */
      for(var x1=subs.length-1;x1>=0&&!found;x1--)for(var x2=x1-1;x2>=0&&!found;x2--)[[1,-1],[1,1],[-1,1]].forEach(function(sg){if(found)return;tries++;var p4=[{i:subs[x2],s:sg[0]},{i:subs[x1],s:sg[1]}];if(agrees(i,p4,tries))found=p4});
      if(!found&&subs.length>=3){tries++;var p5=subs.map(function(x){return {i:x,s:1}});if(agrees(i,p5,tries))found=p5}}
    if(!found&&!subs.length&&free.length>=2&&free.length<=6){var fr=free.slice();for(var b2=1;b2<(1<<fr.length)-1&&!found;b2++){tries++;var p6=fr.map(function(x,k3){return {i:x,s:b2>>k3&1?-1:1}});if(p6[0].s>0&&agrees(i,p6,tries))found=p6}}
    /* sections set against each other: "Net" under all the income and all the costs */
    if(!found&&secs9&&LEFTOVER.test(names[i])){var sk=Object.keys(secs9).filter(function(k){return secs9[k].some(function(x){return x!==i})});if(sk.length>=2&&sk.length<=6)for(var b3=1;b3<(1<<sk.length)-1&&!found;b3++){tries++;var p7=[];sk.forEach(function(k,k5){secs9[k].forEach(function(x){if(x!==i)p7.push({i:x,s:b3>>k5&1?-1:1})})});if(p7[0].s>0&&p7.every(function(p){return free.indexOf(p.i)>=0})&&agrees(i,p7,tries))found=p7}}
    if(found&&found.length>=2){kind[i]=found;found.forEach(function(p){var q1=free.indexOf(p.i);if(q1>=0)free.splice(q1,1);var q2=subs.indexOf(p.i);if(q2>=0)subs.splice(q2,1)});subs.push(i)}
    else free.push(i)}
  var sums=[];kind.forEach(function(x,k4){if(x)sums.push(k4)});
  /* the other way up: a line that holds the sum of the lines right under it ("Income", then "Salary" and "Interest") */
  if(EA.book){var kd=new Array(n).fill(null),fr9=[],sb9=[],weak9=[],wev=0,wany=0,wtr=1;for(i=n-1;i>=0;i--){var got=null,tr=1,e9;
      for(e9=2;e9<=fr9.length&&!got;e9++){var rn=fr9.slice(fr9.length-e9);if(rn[rn.length-1]!==i+1||rn.some(function(x,k6){return k6&&x!==rn[k6-1]-1}))break;tr++;var pu=rn.map(function(x){return {i:x,s:1}}).reverse();if(agrees(i,pu,tr))got=pu;else{var w9=evid(i,pu);if(w9&&w9.any){got=pu;weak9.push(i);wev+=w9.ev;wany+=w9.any;wtr+=tr}}}
      if(got){kd[i]=got;got.forEach(function(p){fr9.splice(fr9.indexOf(p.i),1)});sb9.unshift(i)}else fr9.push(i)}
    /* headings that are not called totals: each is a small coincidence, but not all of them at once, least of all when every line is a heading or stands under one, or when the sheet's own total only fits without them */
    if(weak9.length){var under=0;sb9.forEach(function(s){under+=1+kd[s].length});var whole9=under===n&&sb9.length>=2,fits9=(t.read.mismatch||[]).length&&t.read.mismatch.every(function(m){var c=nums.indexOf(t.headers.indexOf(m.column));if(c<0)return false;var s=0;V.forEach(function(v,x){if(sb9.indexOf(x)<0)s+=v[c]});return Math.abs(s-m.says)<=.51*Math.pow(10,-dp[c])*Math.sqrt(n)});
      if(!(fits9||whole9&&wev>Math.log(wtr*300)||wany>=3&&wev>Math.log(wtr*5000))){weak9.forEach(function(s){kd[s]=null});sb9=sb9.filter(function(s){return weak9.indexOf(s)<0})}}
    if(sb9.length&&sb9.length>=sums.length){var tops=[];for(i=0;i<n;i++)if(!sb9.some(function(s){return kd[s].some(function(p){return p.i===i})}))tops.push(i);
      /* what is left of those sums, wherever it stands */
      for(k=tops.length-1;k>=0;k--){var r9=tops[k];if(kd[r9]||!LEFTOVER.test(names[r9]))continue;var ot=tops.filter(function(x){return x!==r9});if(ot.length<2||ot.length>7)continue;var hit9=null,tr2=1;
        for(var b4=1;b4<(1<<ot.length)-1&&!hit9;b4++){tr2++;var p8=ot.map(function(x,k7){return {i:x,s:b4>>k7&1?-1:1}});if(agrees(r9,p8,tr2))hit9=p8}
        if(hit9){kd[r9]=hit9;sb9.push(r9);break}}
      if(sb9.length>sums.length||!sums.length){kind=kd;sums=sb9}}}
  /* a statement is told by its names as well as by its order: what was earned, what was spent, and what is called profit */
  var short9=null;if(EA.book&&n<=60){var isP=[],isI=[],isC=[];for(i=0;i<n;i++){var nm7=String(names[i]);if(PROFITISH.test(nm7)&&!/\b(before|per|margin %)\b.*%|%/.test(nm7)&&!/^\W*net (sales|revenue|turnover|wages|pay|assets|worth)\b/i.test(nm7))isP.push(i);else if(EARNS.test(nm7)&&!/\b(cost|expens\w*|tax|paid|payable)\b/i.test(nm7))isI.push(i);else isC.push(i)}
    var spent=isC.filter(function(x){return SPENDS.test(names[x])}).length,has9=function(){return sums.some(function(x){return kind[x].some(function(p){return p.s<0})||PROFITISH.test(names[x])})};
    if(isP.length&&isI.length&&spent){
      if(!has9()){var plainC=isC.filter(function(x){return !kind[x]}),plainI=isI.filter(function(x){return !kind[x]});[-1,1].forEach(function(sg){if(short9||has9())return;isP.forEach(function(r){if(kind[r]||has9())return;var p9=plainI.map(function(x){return {i:x,s:1}}).concat(plainC.map(function(x){return {i:x,s:sg}}));if(p9.length>=2&&agrees(r,p9,2)){kind[r]=p9;sums.push(r)}})});
        if(has9())isP.forEach(function(r){if(kind[r])return;var sg=plainC.some(function(x){return V[x].some(function(v){return v<0})})?1:-1,hit7=null;if(plainC.length<=10)for(var b7=1;b7<(1<<plainC.length)-1&&!hit7;b7++){var p10=plainI.map(function(x){return {i:x,s:1}}).concat(plainC.filter(function(x,k9){return b7>>k9&1}).map(function(x){return {i:x,s:sg}}));if(agrees(r,p10,2))hit7=p10}kind[r]=hit7||[];sums.unshift(r)})}
      /* a line called profit that its own lines do not come to: it is used as written, and the gap is said */
      var loose=isP.filter(function(r){return !kind[r]});if(loose.length){var z9=loose[loose.length-1],before=sums.filter(function(x){return x<z9&&kind[x].length}),s9=before.length?before[before.length-1]:-1,add9=nums.map(function(){return 0}),any9=0;
        for(i=s9<0?0:s9;i<z9;i++){if(i===s9){V[i].forEach(function(v,c9){add9[c9]+=v});any9++;continue}if(kind[i]||isP.indexOf(i)>=0||sums.some(function(x){return x>i&&kind[x].some(function(p){return p.i===i})}))continue;var g9=isI.indexOf(i)>=0?1:-1;V[i].forEach(function(v,c9){add9[c9]+=g9<0&&v>0?-v:v});any9++}
        loose.forEach(function(r){kind[r]=[]});sums=sums.filter(function(x){return loose.indexOf(x)<0}).concat(loose);
        if(any9>=2)short9={line:z9,adds:add9}}}}
  if(!sums.length)return null;
  /* three lines are a statement only when they say so: what was earned, what it cost, and what is called profit */
  if(n===3&&!(sums.length===1&&(PROFITISH.test(names[sums[0]])||/\b(left|balance|remaining|difference|saved|savings|shortfall|cash ?flow|still|to go|outstanding|owed|owing|unpaid|unspent|gap|taxable|take[- ]?home)\b/i.test(names[sums[0]])&&kind[sums[0]].some(function(p){return p.s<0}))))return null;
  return {short:short9,label:lab,nums:nums,lines:V.map(function(v,i2){var o8={label:t.raw[lab][i2],v:v,row:t.src?t.src[i2]:i2+1,parts:kind[i2]};if(BL[i2].some(Boolean)&&!BL[i2].every(Boolean))o8.blank=BL[i2];return o8}),sums:sums,net:sums.some(function(x){return EA.book&&!kind[x].length||kind[x].some(function(p){return p.s<0||EA.book&&LEFTOVER.test(names[x])&&V[p.i].some(function(v){return v<0})})})};
}
/* take the lines that restate others out of the rows, so nothing is counted twice; a statement (sums that subtract) is kept whole beside them */
function applyLineSums(t,R){
  if(R.lines==="keep")return null;var L=lineSums(t);if(!L)return null;
  var out=L.sums.filter(function(i){return !(R.keep||[]).some(function(r){return r===L.lines[i].row})});if(!out.length)return null;
  var gone={};out.forEach(function(i){gone[i]=1;t.read.skipped.push({row:L.lines[i].row,kind:"subtotal",text:clip(L.lines[i].label,120),values:L.lines[i].v.slice(0,3)});t.read.choices.push({key:"skip:"+L.lines[i].row,value:"subtotal",alternatives:["keep"],confidence:"high"})});
  var keepIx=[];for(var i=0;i<t.n;i++)if(!gone[i])keepIx.push(i);if(keepIx.length<2)return null;
  /* sums that only add up, with no line for what is left: each names its own lines */
  if(EA.book&&!L.net&&L.sums.length>=2&&t.headers.indexOf("Section")<0){var par={},leaf=function(i,nm8){L.lines[i].parts.forEach(function(p){if(L.lines[p.i].parts)leaf(p.i,nm8);else par[p.i]=nm8})},used={};L.sums.forEach(function(s){L.lines[s].parts.forEach(function(p){used[p.i]=1})});
    var tp=L.sums.filter(function(s){return !used[s]});if(tp.length>=2){tp.forEach(function(s){var x=String(L.lines[s].label).trim(),m8=/^(?:sub)?totals?\s+(?:for\s+|of\s+)?(.+)$/i.exec(x)||/^(.+?)\s+(?:sub)?totals?$/i.exec(x);x=m8?m8[1]:x;leaf(s,x.charAt(0).toUpperCase()+x.slice(1))});
      t.headers.push("Section");t.raw.push(t.raw[L.label].map(function(s,i){return par[i]||s}));if(t.read.colDec)t.read.colDec.push(t.read.decimal||".");t.read.parts=tp.length}}
  t.raw=t.raw.map(function(c){return keepIx.map(function(r){return c[r]})});if(t.src)t.src=keepIx.map(function(r){return t.src[r]});t.n=keepIx.length;
  var nm=out.map(function(i){return L.lines[i].label});
  if(L.short&&L.nums.length){var c7=L.nums.length-1,v7=L.lines[L.short.line].v[c7],a7=L.short.adds[c7];t.notes.push({level:"warn",text:"Row "+L.lines[L.short.line].row+" ("+L.lines[L.short.line].label+") says "+num(v7)+(L.nums.length>1?" for "+q(t.headers[L.nums[c7]]):"")+", but the lines above it come to "+num(a7)+". It is used as written; the sheet does not explain the difference of "+num(Math.abs(Math.round((v7-a7)*100)/100))+"."})}
  else t.notes.push({level:"info",text:(out.length===1?"The line "+q(nm[0])+" (row "+L.lines[out[0]].row+") restates":out.length+" lines ("+nm.slice(0,5).map(q).join(", ")+(nm.length>5?" and more":"")+") restate")+" other lines on the sheet, checked in every number column. "+(out.length===1?"It is":"They are")+" not counted again."});
  if(EA.book&&t.read.mismatch){var still=t.read.mismatch.filter(function(m){var j=t.headers.indexOf(m.column);if(j<0)return true;var o9={},s9=0,d9=t.read.colDec?t.read.colDec[j]:t.read.decimal||".";t.raw[j].forEach(function(x){var v=x&&!isMissing(x)?readNum(x,d9,o9):NaN;if(v===v)s9+=v*(o9.suf||1)});if(Math.abs(s9-m.says)>.011*Math.sqrt(t.n+1))return true;(t.read.adds=t.read.adds||{})[m.column]=m.label;return false});
    if(still.length<t.read.mismatch.length){t.notes=t.notes.filter(function(x){return !/^Row \d+ \(.*\) says .* but the rows (above|below) it add up to /.test(x.text)});if(still.length)t.read.mismatch=still;else delete t.read.mismatch}}
  var S0={columns:L.nums.map(function(j){return t.headers[j]}),label:t.headers[L.label],lines:L.lines,sums:L.sums,net:L.net};if(L.short)S0.short=L.short;
  t.read.lines=S0;return S0;
}

/* two numbers typed into one cell ("128/82", "3-1", "7/10"): each becomes a column of its own. Ranges ("18-24"), dates, codes and times are left alone. */
var PAIR_CELL=/^\s*(\d{1,4}(?:\.\d+)?)\s*([\/\-\u2013])\s*(\d{1,4}(?:\.\d+)?)\s*$/,PAIR_SCORE=/\b(score|scores|result|goals|sets|ft|ht|full time|half time|final)\b/i,PAIR_CODE=/\b(id|no|nr|number|code|ref|reference|flat|unit|room|sku|part|plot|lot|phone|tel|version|section|chapter|clause|seat|bay|aisle|postcode|zip|range|band|age|ages|size|date|day|month|period|season|year|fraction|ratio|odds)\b/i;
function splitPairs(t,R){
  for(var j=0,made=0;j<t.raw.length&&made<3;j++){
    var h=String(t.headers[j]),a=t.raw[j],n=0,hit=0,sep=null,x=[],y=[],rise=0,fall=0,mx=0,my=0,seen={},nd=0,ys={},ny=0,i;if(R.roles&&R.roles[h]||R.pairs===false)continue;
    for(i=0;i<a.length;i++){x.push("");y.push("");var s=a[i];if(s==null||isMissing(s))continue;n++;var m=PAIR_CELL.exec(s);if(!m){if(n>20&&hit<.5*n)break;continue}var c=m[2]==="\u2013"?"-":m[2];if(sep==null)sep=c;if(c!==sep)continue;hit++;x[i]=m[1];y[i]=m[3];
      var u=+m[1],v=+m[3];if(u<v)rise++;else if(u>v)fall++;mx=Math.max(mx,u);my=Math.max(my,v);if(!ys[v]){ys[v]=1;ny++}if(!seen[u+"|"+v]){seen[u+"|"+v]=1;nd++}}
    if(n<4||hit<.9*n||x.length!==a.length)continue;
    var words=/\(([^()\/\-]+)[\/\-\u2013]([^()\/\-]+)\)/.exec(h)||/^\s*([A-Za-z][A-Za-z .]*?)\s*[\/\-\u2013]\s*([A-Za-z][A-Za-z .]*?)\s*$/.exec(h),n1,n2,sides=null,score=PAIR_SCORE.test(h),code=PAIR_CODE.test(h)&&!words;
    if(code)continue;
    /* two columns that name sides from one list make the pair a score */
    var sets=t.raw.map(function(c2,k){if(k===j)return null;var o={},z=0;for(var r=0;r<c2.length;r++){var w=c2[r];if(!w||/^[\d.,\-\/:]+$/.test(w))continue;if(!o[w]){o[w]=1;z++}}return z>=3&&z<=60?{o:o,z:z,k:k}:null}).filter(Boolean);
    sets.some(function(p,q1){return sets.slice(q1+1).some(function(r){var c3=0;Object.keys(p.o).forEach(function(w){if(r.o[w])c3++});if(c3>=.6*Math.max(p.z,r.z)){sides=[p.k,r.k];return true}return false})});
    if(sep==="/"&&ny===1&&hit>=4&&my>1&&mx<=my){/* "7/10", "8/10": one mark out of the same number */
      n1=h+" (out of "+my+")";t.headers[j]=t.headers.indexOf(n1)<0?n1:h;t.raw[j]=x;made++;t.notes.push({level:"info",text:q(h)+" gives every figure out of "+my+" (such as "+a.filter(Boolean)[0]+"). The first number is used."});continue}
    if(sep==="-"&&!(score||sides||words)&&!(rise&&fall&&nd<.9*hit&&mx<=200&&my<=200))continue;
    if(sep==="-"&&rise>=.95*hit&&!score&&!sides)continue;
    if(sep==="/"&&!words&&!score&&!sides&&mx<=31&&my<=31)continue; /* could be a day and a month */
    if(words){n1=words[1].trim();n2=words[2].trim();var stem=/\(/.test(h)?h.replace(/\s*\([^)]*\)\s*/," ").trim():"";if(stem){n1=stem+" "+n1;n2=stem+" "+n2}}
    else if(sides){n1=t.headers[sides[0]]+" "+h.toLowerCase();n2=t.headers[sides[1]]+" "+h.toLowerCase()}
    else if(sep==="/"&&rise+hit-rise-fall>=.95*hit&&rise>0){n1=h;n2=h+", out of"}
    else{n1=h+", first";n2=h+", second"}
    if(t.headers.indexOf(n1)>=0&&n1!==h||t.headers.indexOf(n2)>=0)continue;
    t.headers.splice(j,1,n1,n2);t.raw.splice(j,1,x,y);if(t.read&&t.read.colDec)t.read.colDec.splice(j,1,t.read.colDec[j],t.read.colDec[j]);
    (t.pairs||(t.pairs={}))[n1]={at:1,of:h,sep:sep,kind:score||sides?"score":"reading",named:!!words};t.pairs[n2]={at:2,of:h,sep:sep,kind:score||sides?"score":"reading",named:!!words};made++;
    t.notes.push({level:"info",text:q(h)+" holds two numbers in each cell (such as "+a.filter(Boolean)[0]+"), so it is read as two columns, "+q(n1)+" and "+q(n2)+"."});j++}
}
/* ================= building the table ================= */
var ROLE_OF={number:"measure",currency:"measure",percent:"measure",duration:"measure",category:"category",date:"date",id:"id"};
/* "Reason, Number": how many of each. "Number" that counts up row by row, or that stands beside other figures, a street or a player, only numbers something */
function countsBeside(t,j){
  var v=t.raw[j],xs=[],i,k,seen={},names=false;for(i=0;i<v.length;i++){var s=cellStr(v[i]).trim();if(!s)continue;if(!/^\d{1,3}(,\d{3})+$|^\d{1,6}$/.test(s))return false;xs.push(+s.replace(/,/g,""))}
  if(xs.length<3)return false;if(risesWithRow(xs)&&!(/^\s*number\s*$/i.test(t.headers[j])&&Math.max.apply(null,xs)-Math.min.apply(null,xs)>1.8*xs.length))return false;xs.forEach(function(x){seen[x]=1});var u=Object.keys(seen).length,top=Math.max.apply(null,xs),low=Math.min.apply(null,xs);if(u===xs.length&&low===1&&top===xs.length)return false;
  if(t.headers.some(function(h){return /\b(street|road|address|post ?code|zip|phone|mobile|player|shirt|squad|bus|room|house|page|lot|bib)\b/i.test(String(h).replace(/_/g," "))}))return false;
  for(k=0;k<t.headers.length;k++){if(k===j)continue;var num=0,txt=0,lab={},n9=0;for(i=0;i<t.raw[k].length;i++){var c=cellStr(t.raw[k][i]).trim();if(!c)continue;if(periodOf(c))continue;if(/^[^A-Za-z]*\d[\d.,\s%]*$/.test(c))num++;else{txt++;lab[c.toLowerCase()]=1}}
    if(num>txt)return false;n9=Object.keys(lab).length;if((k<j||j===0)&&txt>=.9*xs.length&&n9>=2)names=true}
  return names}
/* such an account is turned on its side: one column per line, one row per period (or one row, when there is a single column of figures) */
function turnMoves(t){
  var M=t.read.moves,lab=t.headers.indexOf(M.label),at={},i;if(lab<0)return null;(t.src||[]).forEach(function(s,k){at[s]=k});
  var order=[M.open].concat(M.lines.map(function(l){return l.row})).concat([M.close]).sort(function(a,b){return a-b}),ix=order.map(function(r){return at[r]});if(ix.some(function(x){return x==null}))return null;
  var cols=M.columns.map(function(n){return t.headers.indexOf(n)}).filter(function(x){return x>=0});if(!cols.length)return null;
  var P=cols.map(function(j){return periodOf(t.headers[j])||stepOf(t.headers[j])}),kind=P.every(Boolean)&&P.every(function(p){return p.kind===P[0].kind})?P[0].kind:null,
    first=kind==="month"?"Month":kind==="quarter"?"Quarter":kind==="year"?"Year":kind==="day"?"Date":kind?P[0].step.charAt(0).toUpperCase()+P[0].step.slice(1):"Column";
  if(kind&&P[0].n!=null||kind==="year"||kind&&P[0].y!=null){var key=function(p){return p.t!=null?p.t:p.kind==="year"?p.y:p.y!=null?p.y*400+(p.m!=null?p.m*31:p.q*93)+(p.d||0):p.n},od=cols.map(function(j,k){return {j:j,k:key(P[k])}});if(od.every(function(x){return x.k!=null&&x.k===x.k})){od.sort(function(a,b){return a.k-b.k});cols=od.map(function(x){return x.j})}}
  var one=cols.length===1?/\(([^()]{1,12})\)\s*$/.exec(t.headers[cols[0]])||(/^(?:[\u00a3$\u20ac\u00a5](?:\s?(?:000s?|k|m|bn))?|000s?|kg|g|t|tonnes?|litres?|l|m3|units|kwh|mwh|hours|hrs)$/i.test(t.headers[cols[0]].trim())?[0,t.headers[cols[0]].trim()]:null):null,used={};used[first.toLowerCase()]=1;
  var names=ix.map(function(r){var n=String(t.raw[lab][r]).trim(),b,q2=2;if(one&&!/\(.*\)\s*$/.test(n))n+=" ("+one[1]+")";b=n;while(used[n.toLowerCase()])n=b+" ("+(q2++)+")";used[n.toLowerCase()]=1;return n}),dc=t.read.colDec?t.read.colDec[cols[0]]:t.read.decimal||".",heads=cols.map(function(j){var u=headUnit(t.headers[j]);return u&&kind?u.bare:t.headers[j]});
  var raw=ix.map(function(r){return cols.map(function(j){return t.raw[j][r]})}),hr=t.read.headerRow||1,label=cols.length>1||kind;
  t.notes.push({level:"info",text:q(names[0])+" and the lines under it lead to "+q(names[names.length-1])+(cols.length>1?" in every column":"")+", so they were read as one account: "+(cols.length>1?"one row per "+(kind?first.toLowerCase():"column")+" and ":"")+"one column per line."});
  M.names={open:names[order.indexOf(M.open)],close:names[order.indexOf(M.close)],moves:M.lines.map(function(l){return {name:names[order.indexOf(l.row)],sign:l.sign}})};
  t.headers=(label?[first]:[]).concat(names);t.raw=(label?[heads]:[]).concat(raw);t.n=cols.length;t.src=cols.map(function(){return hr});t.read.colDec=t.headers.map(function(h,k){return label&&!k?".":dc});t.dupes=0;
  return {detected:true,applied:true,turned:true,moves:true,periods:names,kind:kind,columns:{period:label?first:null,value:""}}}
/* headers that end in the same word and start with different ones: "North field" and "South field". A pair that says where from and where to is a pair of labels */
/* three or more columns of figures of one size, each headed by a proper name of two or three words, none of which says what is measured: the names of places or things */
function placeHeads(t){
  var c=[];t.headers.forEach(function(h,j){var s=String(h||"").trim(),w=s.split(/\s+/);if(w.length<2||w.length>3||!w.every(function(x){return /^[A-Z][a-z'\u2019\-]+$/.test(x)})||MEASURE_HINT.test(s)||QUANTITY_NAME.test(s)||ID_HINT.test(s)||periodOf(s))return;
    var v=[];t.raw[j].forEach(function(x){if(!x||isMissing(x))return;var y=readNum(x,t.read.colDec?t.read.colDec[j]:t.read.decimal||".",{});v.push(y)});if(v.length<3||v.some(function(y){return y!==y||y<0}))return;v.sort(function(a,b){return a-b});c.push({j:j,m:v[v.length>>1]})});
  return c.filter(function(x){return c.filter(function(y){return y!==x&&y.m>0&&x.m>0&&y.m/x.m<=8&&x.m/y.m<=8}).length>=2}).map(function(x){return x.j})}
function twinHeads(H){var by={},out={};H.forEach(function(h,j){var w=String(h||"").replace(/_+/g," ").replace(/\s*\([^)]*\)\s*$/,"").trim().toLowerCase().split(/\s+/);if(w.length<2||w.length>4||/^(from|to|start|end|starting|ending|old|new|origin|destination|first|last|home|away|pick-?up|drop-?off|arrival|departure|previous|next|current)$/.test(w[0]))return;var k=w[w.length-1];(by[k]=by[k]||{})[w.slice(0,-1).join(" ")]=j});
  Object.keys(by).forEach(function(k){var a=Object.keys(by[k]);if(a.length>=2)a.forEach(function(p){out[by[k][p]]=true})});return out}
/* "\u00a3000" or "kg" over the names of the lines is the unit of every figure beside them, not what the lines are */
function cornerUnit(t){
  var h=String(t.headers[0]||"").trim();if(t.headers.length<2||!(CORNER_MONEY.test(h)||CORNER_UNIT.test(h)))return;
  var words=0,seen=0,figs=0;t.raw[0].forEach(function(s){if(!s)return;seen++;if(kindOf(s)==="text")words++});if(!seen||words<.8*seen)return;
  for(var j=1;j<t.raw.length;j++){var n=0,k=0;t.raw[j].forEach(function(s){if(!s||isMissing(s))return;n++;if(kindOf(s)==="num")k++});if(n&&k>=.8*n)figs++}
  if(!figs)return;var nm="Line";if(t.headers.some(function(x){return /^line$/i.test(x)}))nm="Item";
  t.read.corner=h.replace(/^(?:in |all in )/i,"").replace(/^\(|\)?\.?$/g,"");if(t.read.lines&&t.read.lines.label===t.headers[0])t.read.lines.label=nm;t.headers[0]=nm;
  if(/^(%|per ?cent)$/i.test(t.read.corner))for(j=1;j<t.headers.length;j++)if(!/[%)]\s*$/.test(t.headers[j]))t.headers[j]=t.headers[j]+" (%)"}
/* rows -> typed table. opts: {read (config.read), name, delimiter, rowLimit, progress(step,done,total)} */
function buildTable(rows,opts){
  opts=opts||{};var R=opts.read||{},prog=opts.progress;
  LABELS={exact:R.labels==="exact",merge:{},split:{}};(Array.isArray(R.merge)?R.merge:[]).forEach(function(nm){LABELS.merge[nm]=1;LABELS.merge[String(nm).replace(/_+/g," ").trim()]=1});(Array.isArray(R.split)?R.split:[]).forEach(function(nm){LABELS.split[nm]=1;LABELS.split[String(nm).replace(/_+/g," ").trim()]=1});
  var t=toTable(rows,{read:R,delimiter:opts.delimiter!==undefined?opts.delimiter:rows.delimiter,rowLimit:opts.rowLimit});
  var read=t.read;
  read.delimiter=opts.delimiter!==undefined?opts.delimiter:rows.delimiter!==undefined?rows.delimiter:null;
  if(rows.dialect&&rows.dialect.confidence&&read.delimiter)read.choices.unshift({key:"delimiter",value:read.delimiter,alternatives:DELIMS.filter(function(d){return d!==read.delimiter}),confidence:rows.dialect.confidence});
  if(t.empty){read.columns=[];read.wide={detected:false,applied:false,periods:[]};read.dateOrder={value:null,confidence:null};return t}
  EA.noQuarters=read.noQuarters=!!EA.book&&t.headers.some(function(h){return /^Q([5-9]|\d\d)$/i.test(String(h).trim())});
  var acc9=read.moves?turnMoves(t):null;if(!acc9)delete read.moves;
  /* rivals across the top are turned before any line is taken for the sum of others: what each one comes to is the line that matters */
  var opt9=EA.book&&!acc9?turnOptions(t,R):null;
  if(!acc9&&!opt9)applyLineSums(t,R);
  yearless(t,opts.name||"");
  read.wide=acc9||opt9||wideCheck(t,R,{name:opts.name||""});
  if(read.wide.detected)read.choices.push({key:"wide",value:read.wide.applied?"long":"keep",alternatives:[read.wide.applied?"keep":"long"],confidence:read.wide.applied?"high":"low"});
  if(EA.book&&!read.wide.applied){var cast9=castMeasures(t,R);if(cast9)read.wide=cast9}
  if(EA.book&&!read.wide.applied)cornerUnit(t);
  if(EA.book&&R.pairs!==false){splitPairs(t,R);if(t.pairs)read.pairs=Object.keys(t.pairs).length/2}
  var DO=decideDateOrder(t.raw,read.decimal,R,(t.headers||[]).concat([read.titleText||""]));
  read.dateOrder={value:DO.value,confidence:DO.confidence};if(DO.user)read.dateOrder.user=true;
  if(DO.value)read.choices.push({key:"dateOrder",value:DO.value,alternatives:DO.value==="dmy"?["mdy"]:["dmy"],confidence:DO.confidence});
  var roles=R.roles||{},cols=[],columns=[],seen={},ncol=t.headers.length,t0=Date.now(),kept=[],twins=EA.book?twinHeads(t.headers):{};if(EA.book)placeHeads(t).forEach(function(j9){twins[j9]=true});
  if(prog)prog("types",0,ncol,true);
  for(var j=0;j<ncol;j++){
    var h=t.headers[j],role=roles[h];
    if(role==="ignore"){columns.push({name:h,role:"ignore",type:"ignored",unit:null,code:false,reason:"left out by you",confidence:"high",user:true});continue}
    kept.push(j);
    var hs9=EA.book&&h.indexOf("_")>=0?h.replace(/_+/g," ").trim():h,c=inferColumn(hs9,t.raw[j],{dec:read.colDec?read.colDec[j]:read.decimal,fileDec:read.decimal,dateOrder:DO.value?DO:null,role:role,twin:!!twins[j]||!!read.corner});
    if(EA.book&&!role&&c.type==="id"&&(j>0&&/^\s*(number|no\.?|nr\.?|num\.?|#)\s*$/i.test(h)||/^\s*(number|how many)\s*$/i.test(h))&&countsBeside(t,j))c=inferColumn(h,t.raw[j],{dec:read.colDec?read.colDec[j]:read.decimal,fileDec:read.decimal,dateOrder:null,role:"measure"}),c.tally=true;
    /* "Project" between "Quiz 1", "Midterm" and "Final" is a mark, not the number of a project */
    if(EA.book&&!role&&c.type!=="number"&&c.type!=="date"&&MARK_HEAD.test(h)&&t.headers.filter(function(x){return MARK_HEAD.test(x)}).length>=4){var mk9=inferColumn(hs9,t.raw[j],{dec:read.colDec?read.colDec[j]:read.decimal,fileDec:read.decimal,dateOrder:null,role:"measure"});if(mk9.type==="number"&&mk9.values)c=mk9}
    if(hs9!==h&&c.name===hs9)c.name=h;
    if(EA.book&&t.n<=40&&/^(number|currency|percent)$/.test(c.type))c.typed=t.raw[j];
    c.srcName=h;if(t.pairs&&t.pairs[h]){var p9=t.pairs[h];c.pair=p9.at;c.pairKind=p9.kind;c.pairNamed=p9.named;if(!(p9.kind==="score"&&!/, (first|second)$/.test(h))){c.pairOf=p9.of;c.pairSep=p9.sep}}
    if((c.type==="id"||c.type==="text")&&!c.keys)c.keys=t.raw[j]; /* second edition: identifiers keep their strings (positions, meters, joins) */
    if(c.type==="date"&&c.dateOrder&&DO.confidence!=="proven"&&!c.keys)c.keys=t.raw[j]; /* dates whose day/month order is not proved keep their text, to be shown as written */
    if(c.unit&&!/\(.*\)\s*$/.test(h)&&c.type!=="duration"){var nn=h+" ("+c.unit+")";if(!seen[nn.toLowerCase()]&&t.headers.indexOf(nn)<0){c.name=nn;t.notes.push({level:"info",text:q(h)+" values carry the unit "+c.unit+", so the column is now "+q(nn)+"."})}}
    seen[c.name.toLowerCase()]=1;
    if(c.readNotes)c.readNotes.forEach(function(x){t.notes.push({level:"info",text:q(c.name)+" "+x+"."})});
    if(c.decimalException===".")t.notes.push({level:"info",text:q(c.name)+" writes numbers with a decimal "+(c.decimalException===","?"comma":"point")+", unlike the rest of the file, and was read that way."});
    if(c.type==="date"&&c.dateOrder&&c.dateOrderConfidence==="inferred"&&!c.dayFirst){
      var why={dotted:"the dates are written with dots","decimal comma":"the file writes numbers with a decimal comma","first of month":"that way every date falls on the first of a month",spacing:"that way the dates are evenly spaced",sorted:"that way the rows run in date order",money:"amounts on the sheet are in "+DO.sign+", and dates there are usually written that way"}[DO.reason]||"of the file's other settings";
      t.notes.push({level:"info",text:"Dates in "+q(c.name)+" were read as "+(c.dateOrder==="dmy"?"day/month/year":"month/day/year")+", because "+why+". Change it if that is wrong."})}
    if(c.dateEncoding)t.notes.push({level:"info",text:"\u201c"+c.name+"\u201d holds "+c.reason+", read as dates."});
    if(c.future)t.notes.push({level:"warn",text:c.future+" "+plural(c.future,"date","dates")+" in "+q(c.name)+" "+plural(c.future,"is","are")+" in the future. Check that two-digit years were read correctly."});
    if(c.mixedCurrency)t.notes.push({level:"warn",text:q(c.name)+" holds amounts in "+c.mixedCurrency.length+" currencies ("+c.mixedCurrency.join(", ")+"). They were added together as if they were one currency."});
    if(c.type!=="empty")columns.push({name:c.name,role:ROLE_OF[c.type]||"ignore",type:c.type,unit:c.unit||null,code:!!c.code,reason:c.reason||"",confidence:c.confidence||"high",level:!!c.level});
    if(role&&role!=="ignore")columns[columns.length-1].user=true;
    cols.push(c);
    if(prog&&Date.now()-t0>100)prog("types",j+1,ncol);
  }
  if(EA.book)signColumn(t,cols,columns);
  t.cols=cols;t.headers=cols.map(function(c){return c.name});
  /* R13: a currency column (Currency: usd, eur) with two or more values means amounts in different currencies are added together */
  cols.forEach(function(c){if(c.type!=="category"||!c.labels||c.labels.length<2||c.labels.length>12||!/^(currency|ccy|curr|currency code|waehrung|w\u00e4hrung|devise|moneda|valuta)$/i.test(String(c.name).trim()))return;
    if(!c.labels.every(function(l){return /^[A-Za-z]{3}$/.test(String(l).trim())}))return;
    var tot=0;c.counts.forEach(function(x){tot+=x});var big=c.labels.filter(function(l,i){return c.counts[i]>=tot*.05});
    if(big.length>=2&&cols.some(function(m){return m.type==="number"||m.type==="currency"}))t.notes.push({level:"warn",text:"Amounts are in "+big.length+" currencies ("+big.join(", ")+") and were added together. Filter "+q(c.name)+" to one currency for totals that mean something."})});
  read.columns=columns;
  t.sampleRows=sampleRows(t,kept);t.raw=null;delete read.colDec;delete read.titleText;
  return t;
}
/* amounts in one column with different signs in front: the sign of each row becomes a column of its own, so that every page can keep the currencies
   apart. A column that already names the currency of each row is used as it is. */
function signColumn(t,cols,columns){
  var mixed=cols.filter(function(c){return c.signs});if(!mixed.length)return;
  var row=new Array(t.n).fill(""),i,all=[];
  mixed.forEach(function(c,k){var clash=false;for(i=0;i<t.n;i++)if(c.signs[i]&&row[i]&&c.signs[i]!==row[i])clash=true;
    if(clash&&k){c.signsApart=true;return}for(i=0;i<t.n;i++)if(c.signs[i])row[i]=c.signs[i]});
  row.forEach(function(x){if(x&&all.indexOf(x)<0)all.push(x)});
  var own=cols.filter(function(c){if(!c.codes||!c.labels||c.labels.length<2||c.labels.length>12||!c.labels.every(function(l){return /^[A-Za-z]{3}$/.test(String(l).trim())&&(CUR_SYM[String(l).trim().toUpperCase()]||CUR_WORDS.indexOf(String(l).trim().toUpperCase())>=0)}))return false;
    var map={},back={},fits=true;for(var r=0;r<t.n;r++){var k=c.codes[r],s=row[r];if(k<0||!s)continue;if(map[k]!=null&&map[k]!==s||back[s]!=null&&back[s]!==k)fits=false;map[k]=s;back[s]=k}return fits})[0]||null;
  var name=own?own.name:"Currency";if(!own){var taken={};cols.forEach(function(c){taken[c.name.toLowerCase()]=1});if(taken.currency)name="Currency sign";for(i=2;taken[name.toLowerCase()];i++)name="Currency sign "+i;
    var cc=inferColumn(name,row,{dec:t.read&&t.read.decimal||".",role:"category"});cc.fromSigns=mixed.filter(function(c){return !c.signsApart}).map(function(c){return c.name});cc.reason="the signs written in "+cc.fromSigns.map(q).join(" and ");
    cols.push(cc);columns.push({name:name,role:ROLE_OF[cc.type]||"dimension",type:cc.type,unit:null,code:false,reason:cc.reason,confidence:"high",level:false})}
  mixed.forEach(function(c){if(c.signsApart){t.notes.push({level:"warn",text:q(c.name)+" holds "+c.signSet.join(", ")+" in an order of its own, so it is not added up."});return}
    var bare=0;for(i=0;i<t.n;i++)if(!c.signs[i]&&c.values[i]===c.values[i])bare++;
    t.notes.push({level:"warn",text:q(c.name)+" is written with "+c.signSet.length+" different signs ("+c.signSet.join(", ")+"). Each currency is totaled on its own"+(bare?", and "+bare+" "+plural(bare,"amount","amounts")+" with no sign "+plural(bare,"is","are")+" kept out of all of them":"")+"; nothing is converted."})});
}
/* the first 20 rows as read, for the page's preview; keep lists the raw column indexes in table order */
function sampleRows(t,keep){
  keep=keep||t.raw.map(function(_,j){return j});
  var out=[],n=Math.min(20,t.n);
  for(var i=0;i<n;i++){var r=[];for(var k=0;k<keep.length;k++)r.push(t.raw[keep[k]][i]);out.push(r)}
  return out;
}

/* ================= Excel and other workbooks (SheetJS) ================= */
/* the true extent of a sheet from its cell keys, not from the declared !ref (which can claim a million rows) */
function sheetExtent(X,ws){
  var e={r0:Infinity,c0:Infinity,r1:-1,c1:-1,cells:0,nums:0},data=ws&&ws["!data"],r,c,cell;
  if(!ws)return e;
  if(data){for(r=0;r<data.length;r++){var row=data[r];if(!row)continue;for(c=0;c<row.length;c++){cell=row[c];if(cell&&cell.v!=null&&cell.v!==""&&cell.t!=="z"){e.cells++;if(cell.t==="n"||cell.t==="d")e.nums++;if(r<e.r0)e.r0=r;if(r>e.r1)e.r1=r;if(c<e.c0)e.c0=c;if(c>e.c1)e.c1=c}}}}
  else for(var key in ws){if(key.charCodeAt(0)===33)continue;cell=ws[key];if(!cell||cell.v==null||cell.v===""||cell.t==="z")continue;var a=X.utils.decode_cell(key);e.cells++;if(cell.t==="n"||cell.t==="d")e.nums++;if(a.r<e.r0)e.r0=a.r;if(a.r>e.r1)e.r1=a.r;if(a.c<e.c0)e.c0=a.c;if(a.c>e.c1)e.c1=a.c}
  return e;
}
var CUR_FMT_TOK=new RegExp("^("+CUR_ALT+")$");
/* the currency of a number format: [$€-407] -> €, "€" literal, or a bare $ € £ ¥ ₹ */
function fmtSym(z){
  var m=/\[\$([^\]\-]+)(?:-[0-9A-Fa-f]+)?\]/.exec(z);if(m&&m[1]&&CUR_FMT_TOK.test(m[1].trim()))return m[1].trim();
  var re=/"([^"]*)"/g;while((m=re.exec(z))){var lit=m[1].trim();if(CUR_FMT_TOK.test(lit))return lit}
  var bare=z.replace(/\[[^\]]*\]|"[^"]*"|\\./g,""),b=/[$\u20ac\u00a3\u00a5\u20b9]/.exec(bare);return b?b[0]:"";
}
function pad2(n){return (n<10?"0":"")+n}
function cellText(X,cell,d1904,html){
  if(!cell||cell.v==null||cell.t==="e"||cell.t==="z")return "";
  if(cell.t==="n"){
    var z=cell.z==null?"":String(cell.z),v=cell.v;if(!isFinite(v))return "";
    var zc=z.replace(/"[^"]*"|\\./g,"");
    if(/\[(h+|m+|s+)\]/i.test(zc))return durationText(Math.round(v*86400)); /* elapsed time: a duration, never a date */
    var isDate=z&&X&&X.SSF&&X.SSF.is_date?X.SSF.is_date(z):/[dy]/i.test(zc.replace(/\[[^\]]*\]/g,""));
    if(isDate){
      var core=zc.replace(/\[[^\]]*\]/g,""),hasDate=/[dy]/i.test(core)||(/m/i.test(core)&&!/[hs]/i.test(core)),hasTime=/[hs]/i.test(core);
      if(!hasDate&&hasTime){var sec=Math.round((v-Math.floor(v))*86400),hh=Math.floor(sec/3600)%24,mi=Math.floor(sec%3600/60),ss=sec%60;return pad2(hh)+":"+pad2(mi)+(/s/i.test(core)&&ss?":"+pad2(ss):"")}
      var ms=Math.round((v+(d1904?1462:0)-25569)*DAY/1000)*1000;if(html)ms=Math.round(ms/DAY)*DAY;
      var iso2=new Date(ms).toISOString();
      if(!isFinite(ms)||ms<Date.UTC(1800,0,1))return String(v);
      return iso2.slice(11,19)==="00:00:00"?iso2.slice(0,10):iso2.slice(0,16).replace("T"," ");
    }
    if(zc.indexOf("%")>=0)return String(+(v*100).toPrecision(12))+"%";
    var sym=fmtSym(z),a=Math.abs(v),body=String(+a.toPrecision(15));
    if(/^0{2,}$/.test(zc.trim())&&v>=0&&v===Math.floor(v))body=body.padStart(zc.trim().length,"0");
    return (v<0?"-":"")+sym+body;
  }
  if(cell.t==="d"&&cell.v instanceof Date)return cell.v.toISOString().slice(0,10);
  if(cell.t==="b")return cell.v?"Yes":"No";
  return String(cell.v);
}
/* a sheet -> rows of strings. Rows start at sheet row 1 so rows.src is the Excel row number; merged cells are filled
   (except single-row titles across the whole table). opts: {html} rounds HTML date serials. */
function sheetRows(X,ws,d1904,opts){
  opts=opts||{};
  if(!ws)return [];
  var e=opts.extent||sheetExtent(X,ws);if(e.r1<0)return [];
  var rows=[],src=[],dense=ws["!data"],r,c;
  for(r=0;r<=e.r1;r++){var row=[];
    for(c=e.c0;c<=e.c1;c++){var cell=dense?(dense[r]||[])[c]:ws[X.utils.encode_cell({r:r,c:c})];row.push(cellText(X,cell,d1904,opts.html))}
    rows.push(row);src.push(r+1)}
  var W=e.c1-e.c0+1;
  (ws["!merges"]||[]).forEach(function(mg){
    var s=mg.s,en=mg.e;if(s.r>e.r1||s.c>e.c1)return;
    if(s.r===en.r&&(en.c-s.c+1)>=W*.8&&W>2)return;
    var v=rows[s.r]&&rows[s.r][s.c-e.c0];if(!v)return;
    for(var rr=s.r;rr<=Math.min(en.r,e.r1);rr++)for(var cc=Math.max(s.c,e.c0);cc<=Math.min(en.c,e.c1);cc++){if(rr===s.r&&cc===s.c)continue;var ci=cc-e.c0;if(!rows[rr][ci])rows[rr][ci]=v}
  });
  rows.src=src;rows.delimiter=null;rows.quoteRepairs=[];rows.cells=e.cells;
  return rows;
}

EA.ingest={signsFor:signsFor,decode:decode,decodeText:decodeText,sniffFormat:sniffFormat,parseJSONTable:parseJSONTable,
  sniffDialect:sniffDialect,sniffDelim:sniffDelim,tokenize:tokenize,parseDelimited:parseDelimited,
  MISSING:MISSING,isMissing:isMissing,CUR:CUR,readNum:readNum,parseNum:parseNum,numStyleOf:numStyleOf,numStyle:numStyle,proofOf:proofOf,
  parseDuration:parseDuration,durationText:durationText,
  MON:MON,monthOf:monthOf,utc:utc,RE_ISO:RE_ISO,RE_YMD:RE_YMD,RE_NUM:RE_NUM,RE_DMY:RE_DMY,RE_MDY:RE_MDY,RE_MY:RE_MY,RE_YQ:RE_YQ,RE_QY:RE_QY,parseDate:parseDate,DATE_NAME:DATE_NAME,
  filled:filled,kindOf:kindOf,TOTAL_RE:TOTAL_RE,FOOT_RE:FOOT_RE,pickHeader:pickHeader,toTable:toTable,periodOf:periodOf,wideCheck:wideCheck,decideDateOrder:decideDateOrder,
  ID_HINT:ID_HINT,CODE_HINT:CODE_HINT,MEASURE_HINT:MEASURE_HINT,inferColumn:inferColumn,toCategory:toCategory,
  buildTable:buildTable,regions:regions,sameColumns:sameColumns,stackRows:stackRows,lineSums:lineSums,sampleRows:sampleRows,sheetExtent:sheetExtent,fmtSym:fmtSym,cellText:cellText,sheetRows:sheetRows};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
