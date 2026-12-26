/* Skive A engine: the book (EA.book). Second edition.
   compose(rep, env) runs at the end of analyze(). It reads the semantic profile (semantics.js), computes facts locally,
   asks which questions the sheet can answer, rejects unsound claims with a reason, and returns spreads: classic-shaped
   findings that also carry f.book (the question, a visual plan, every interaction state, the numbers behind each state
   and a note on why this finding was chosen). Every state is computed here, so a saved report can be explored without rows.
   Selection never looks at a file name, a subject, a row count or an expected answer.
   Load order: stats.js, ingest.js, analyze.js, insights.js, recipes.js, semantics.js, book.js, engine.js. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
function SM(){return EA.semantics}
function S(){return EA.stats}
var MINUS="\u2212",ARROW="\u2192",DAY=864e5;

/* ---------------- display ---------------- */
function digits(a,dp){var s=a.toFixed(dp),p=s.split(".");p[0]=p[0].replace(/\B(?=(\d{3})+(?!\d))/g,",");return p.join(".")}
function trimZ(s){return s.indexOf(".")>=0?s.replace(/0+$/,"").replace(/\.$/,""):s}
/* exact display: thousands separators, a real minus sign, units attached; currency keeps cents only under 100 */
function show(v,f,dp){
  if(v==null||v!==v||!isFinite(v))return "n/a";
  var t=f&&f.t,a=Math.abs(v),s;
  if(f&&f.scale&&t!=="percent"&&t!=="duration"){s=trimZ(digits(a,dp!=null?dp:a>=100?0:2));return (v<0&&/[1-9]/.test(s)?MINUS:"")+(t==="currency"?f.sym||"$":"")+s+(f.word?S().SCALE_WORD[f.scale]:f.scale)+(f.suffix||"")}
  if(t==="currency"){s=digits(a,dp!=null?dp:(a>=100||Math.abs(a-Math.round(a))<5e-7?0:2));return (v<0&&/[1-9]/.test(s)?MINUS:"")+(f.sym||"$")+s}
  if(t==="percent"){s=trimZ(digits(a,dp!=null?dp:1));return (v<0&&/[1-9]/.test(s)?MINUS:"")+s+"%"}
  if(t==="duration")return S().fmt(v,f);
  if(f&&f.fixed&&dp==null)dp=a>=100||Math.abs(a-Math.round(a))<5e-7?0:2;
  s=f&&f.fixed?digits(a,dp):trimZ(digits(a,dp!=null?dp:2));if(f&&f.suffix&&f.one&&s==="1")return (v<0?MINUS:"")+s+f.one;return (v<0&&/[1-9]/.test(s)?MINUS:"")+s+(f&&f.suffix?f.suffix:"");
}
function signed(v,f,dp){var s=show(Math.abs(v),f,dp);if(!/[1-9]/.test(s))return s;return (v<0?MINUS:"+")+s}
function pc(v,dp){return show(v,{t:"percent"},dp==null?1:dp)}
function pcs(v,dp){return signed(v,{t:"percent"},dp==null?1:dp)}
function pc0(v){var a=Math.abs(v);return (v<0&&a>=.5?MINUS:"")+(a>=10?String(Math.round(a)):trimZ(a.toFixed(1)))+"%"}
function q(s){return "\u201c"+s+"\u201d"}
function cap(s){s=String(s);return s.charAt(0).toUpperCase()+s.slice(1)}
function list(a){a=a.filter(Boolean);
  /* "Pasta, penne" in a list needs a stronger divider than the comma it already holds */
  if(a.length>1&&a.some(function(x){return /, [A-Za-z]/.test(String(x).replace(/\u201c[^\u201d]*\u201d|\([^)]*\)/g,""))}))return a.slice(0,-1).join("; ")+"; and "+a[a.length-1];
  return a.length<=1?a.join(""):a.length===2?a[0]+" and "+a[1]:a.slice(0,-1).join(", ")+" and "+a[a.length-1]}
function clip(s,n){s=String(s);return s.length>n?s.slice(0,n-1).replace(/[\s,;:]+$/,"")+"\u2026":s}
function plain(s){return String(s||"").replace(/\*/g,"")}
function hash(s){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return (h>>>0).toString(36)}
function nounP(noun,n){return SM().plural(noun,n)}
function nWord(n){return SM().countWord(n)}
/* how a measure is named in a sentence: "Budget USD" -> "budget", "Cumulative liters" -> "cumulative liters" */
function inWords(m){var b=m.unit&&m.unit.bare;return m.convertedFrom&&/^(in|as|to|into)?$/i.test(String(b==null?m.name:b).trim())?S().ph(m.convertedFrom)+" in "+(m.unit.code||m.unit.label||""):null}
function mName(m){if(m.nameless)return "the total";if(m.capName)return S().ph(m.capName);var u=m.unit||{},w=inWords(m);if(w)return w;return S().ph(u.kind==="currency"||u.kind==="power"||u.abbr||u.percent?(u.bare||m.name):m.name)}
function mTitle(m){if(m.nameless)return "Total";if(m.capName)return S().nice(m.capName);var u=m.unit||{},w=inWords(m);if(w)return cap(w);return S().nice(u.kind==="currency"||u.kind==="power"||u.abbr||u.percent?(u.bare||m.name):m.name)}
/* Only something that flows past a meter (power, gas, water, fuel) "passes the meter". Distance, hours and counts of anything else rise. */
var FLOWS=/^(kwh|mwh|wh|gwh|kvah|m3|m\u00b3|cf|ccf|ft3|therms?|btu|mj|gj|l|litres?|liters?|gal|gallons?)$/i,SUPPLY={gas:"gas",water:"water","hot water":"hot water","cold water":"cold water",elec:"electricity",electric:"electricity",electricity:"electricity",power:"electricity",steam:"steam",heat:"heat",diesel:"diesel",petrol:"petrol",fuel:"fuel",oil:"oil",milk:"milk"};
function metered(m){var u=m.unit||{},n=SM().norm(m.name);return FLOWS.test(u.code||"")||FLOWS.test(u.label||"")||/\b(meter|gas|water|electric\w*|elec|energy|steam)\b/.test(n)}
function meterTalk(m){
  var n=SM().norm((m.unit&&m.unit.bare)||m.name).replace(/\b(m3|kwh|mwh|litres?|liters?|cumulative|cum|total|meter|readings?|index|counter|register|dial)\b/g," ").replace(/\s+/g," ").trim(),what=Object.prototype.hasOwnProperty.call(SUPPLY,n)?SUPPLY[n]:"";
  var said=mName(m).replace(/^cum\b\.?/,"cumulative").replace(/^total (?=\w)|(?=\w*) total$/g,"").trim(),bare=!said||/^(value|values|reading|readings|meter|meter reading|total|counter|index|the total|number|figure|figures)$/.test(SM().norm(said));
  return {metered:metered(m),what:what,of:what?" of "+what:"",name:bare?"the reading":said,many:bare?"the readings":said}}
/* "1.0 points", "1 point" */
function points(d,dp){var s=grouped0(Math.abs(d).toFixed(dp||0));return s+(s==="1"?" point":" points")}
function grouped0(s){var p=s.split(".");p[0]=p[0].replace(/\B(?=(\d{3})+(?!\d))/g,",");return p.join(".")}
function isMoney(m){return !!(m&&m.cash||m&&m.fmt&&(m.fmt.t==="currency"||m.fmt.sym||m.fmt.prefix)||m&&m.unit&&m.unit.kind==="currency")}
/* an average is shown to one more decimal than the figures it comes from; money to the penny, or as finely as a price is written */
function dpA(m){var s=m.col&&m.col.stats;return isMoney(m)&&!(m.dp||0)&&s&&Math.max(Math.abs(s.min),Math.abs(s.max))>=1000&&s.min>=100?0:isMoney(m)?Math.max(2,m.dp||0):(m.dp||0)>=2?Math.min(4,m.dp):(m.dp||0)+1}
function dp2(m){return isMoney(m)?Math.max(2,m.dp||0):Math.min(4,(m.dp||0)+2)}
function up(d,a,b){return d>=0?a:b}

/* ---------------- columns ---------------- */
/* any column that names things as a dimension: categories as they are, identifiers through their keys */
function asDim(c){
  if(!c)return null;if(c.codes&&c.labels)return c;if(c._dim)return c._dim;if(!c.keys)return null;
  var map=new Map(),labels=[],counts=[],codes=new Int32Array(c.keys.length).fill(-1);
  for(var i=0;i<c.keys.length;i++){var k=c.keys[i];if(k==null||k==="")continue;var j=map.get(k);if(j===undefined){j=labels.length;map.set(k,j);labels.push(k);counts.push(0)}codes[i]=j;counts[j]++}
  c._dim=SM().saidNumber({name:c.name,codes:codes,labels:labels,counts:counts,type:"category"});return c._dim;
}
function entityDim(X){
  var g=X.sem.grain,c=g.entity?X.byName[g.entity]:null;if(c)return c.codes||c.keys?asDim(c):SM().dimOf(c,X.N);
  if(g.kind==="series"||g.single)return null;                                    /* one row per date: a word on the row describes the day, it is not a set of things */
  if(g.thing&&X.byName[g.thing])return SM().dimOf(X.byName[g.thing],X.N);
  var d=X.sem.dims.filter(function(x){return x.labels.length>=2&&x.labels.length<=24});return d[0]||null;
}
function timeCube(X,m,dim){
  var T=X.sem.time,D=T.distinct,ix=new Map();D.forEach(function(t,i){ix.set(t,i)});
  var E=dim?dim.labels.slice():[""],k=E.length,v=D.map(function(){return new Array(k).fill(0)}),n=D.map(function(){return new Array(k).fill(0)}),vals=m.col.values;
  var once=X.sem.copies&&m.kind!=="flow"?X.sem.copies:null;   /* a level written twice for one thing on one date is one level */
  for(var i=0;i<X.N;i++){if(once&&once[i])continue;var t=T.t[i],x=vals[i];if(t!==t||x!==x)continue;var a=ix.get(t),e=dim?dim.codes[i]:0;if(a==null||e<0)continue;v[a][e]+=x;n[a][e]++}
  return {D:D,E:E,v:v,n:n};
}
/* Things and dates. A sheet keyed by several columns (warehouse and item) is compared thing by thing and shown by its lead column, so a row
   missing for one item cannot pass for a fall at its warehouse. */
function cubeOf(X,m){
  var lead=entityDim(X),th=X.sem.thing,full=th&&th.parts&&lead&&th.parts.indexOf(lead.name)>=0?th:lead,C=timeCube(X,m,full),i;C.lead=lead;C.full=full;C.of=null;
  if(full!==lead){C.of=new Int32Array(full.labels.length).fill(-1);for(i=0;i<X.N;i++){var e=full.codes[i];if(e>=0&&C.of[e]<0)C.of[e]=lead.codes[i]}}
  C.word=function(n){return !full?(n===1?"row":"rows"):full.parts?list(full.parts.map(function(x){return SM().nounOf(x)}))+(full.parts.length===2?(n===1?" pair":" pairs"):(n===1?" combination":" combinations")):nounP(SM().nounOf(full.name),n)};
  /* the dates worth comparing hold most of the things */
  C.cover=C.n.map(function(r){return r.filter(function(x){return x>0}).length});var typical=C.cover.slice().sort(function(a,b){return a-b})[Math.floor(C.D.length/2)];
  C.good=[];C.cover.forEach(function(x,a){if(x>0&&x>=.5*typical)C.good.push(a)});
  return C;
}
/* one date against another, on the things that have a row on both. A thing with a row on only one of them is missing from the other, not zero there. */
function matchUp(C,ia,ib){
  var fine=[],e,A=0,B=0;
  for(e=0;e<C.E.length;e++){var ha=C.n[ia][e]>0,hb=C.n[ib][e]>0;if(!ha&&!hb)continue;var a=C.v[ia][e],b=C.v[ib][e];if(ha&&hb){A+=a;B+=b}fine.push({e:e,label:C.E[e],a:ha?a:null,b:hb?b:null,d:ha&&hb?b-a:null})}
  var both=fine.filter(function(r){return r.d!=null}),only=fine.filter(function(r){return r.d==null}),rows=fine;
  if(C.of){var by=[];rows=[];fine.forEach(function(r){var g=C.of[r.e];if(g<0)return;var o=by[g];if(!o){o=by[g]={label:C.lead.labels[g],a:null,b:null,d:null,n:0};rows.push(o)}if(r.d!=null){o.a=(o.a||0)+r.a;o.b=(o.b||0)+r.b;o.d=o.b-o.a;o.n++}});
    rows.forEach(function(o){if(o.d==null)only.filter(function(r){return C.lead.labels[C.of[r.e]]===o.label}).forEach(function(r){if(r.a!=null)o.a=(o.a||0)+r.a;if(r.b!=null)o.b=(o.b||0)+r.b})})}
  return {ia:ia,ib:ib,rows:rows,A:A,B:B,delta:B-A,n:both.length,of:fine.length,both:both,matched:rows.filter(function(r){return r.d!=null}),only:only,gone:only.filter(function(r){return r.b==null}),fresh:only.filter(function(r){return r.a==null})};
}
/* who is missing from one of the two dates, said with the figure they do have */
function coverage(X,c,la,lb,f,dp){var t="",few=function(rs){return list(rs.slice(0,4).map(function(r){return r.label}).concat(rs.length>4?[(rs.length-4)+" more"]:[]))};
  if(c.gone.length)t+=" "+few(c.gone)+" "+(c.gone.length===1?"has":"have")+" no row for "+lb+(c.gone.length<=2?" ("+list(c.gone.map(function(r){return show(r.a,f,dp)}))+ON(X)+la+")":"")+", so "+(c.gone.length===1?"it is":"they are")+" left out of the change, not read as a fall.";
  if(c.fresh.length)t+=" "+few(c.fresh)+" "+(c.fresh.length===1?"has":"have")+" no row for "+la+(c.fresh.length<=2?" ("+list(c.fresh.map(function(r){return show(r.b,f,dp)}))+ON(X)+lb+")":"")+", so "+(c.fresh.length===1?"it is":"they are")+" left out of the change"+(c.gone.length?" too":"")+".";
  return t.trim()}
function sumAll(m){var s=0,v=m.col.values;for(var i=0;i<v.length;i++)if(v[i]===v[i])s+=v[i];return s}
function groupSums(X,m,dim){var out=new Array(dim.labels.length).fill(0),n=new Array(dim.labels.length).fill(0),v=m.col.values;for(var i=0;i<X.N;i++){var g=dim.codes[i];if(g<0||v[i]!==v[i])continue;out[g]+=v[i];n[g]++}return {sum:out,n:n}}
function blanksOf(X,names){var out=[];names.forEach(function(nm){var c=X.byName[nm];if(c&&c.missing>0)out.push(q(nm)+" is blank in "+c.missing.toLocaleString("en-US")+" of "+X.N.toLocaleString("en-US")+" rows")});return out}

/* ---------------- spreads ---------------- */
var KIND={observed:"Observed",subset:"Subset",scenario:"Calculated scenario"};
/* a spread is a classic finding plus f.book; finish() fills the classic fields from the opening state */
/* what a spread is about, in the file's own words: the group it compares when the question is about parts, else what it measures */
var PARTS={which_parts_made_the_difference:1,who_accounts_for_most:1,mix_or_rate:1,where_each_item_went:1,may_tables_join:1,sparse_register:1};
function topicOf(X,sp){
  var cols=(sp.cols||[]).map(String),tc=X.T&&X.T.col,isM=function(n){try{return !!X.sem.measure(n)}catch(e){return false}};
  var ms=cols.filter(isM),dims=cols.filter(function(n){return !isM(n)&&n!==tc&&n.indexOf("ratio:")!==0});
  var t=PARTS[sp.book.q]?(dims[0]||ms[0]):(ms[0]||dims[0]);
  if(!t)t=cols[0]?cols[0].replace(/^ratio:/,""):sp.title;
  /* the page is titled with the name as it is said, not as it was typed into the header; a long one stops at a word */
  if(t&&cols.indexOf(t)>=0)t=isM(t)?mTitle(X.sem.measure(t)):S().nice(t);
  if(sp.kind==="weekday")t+=" by weekday";
  t=String(t||"").trim();if(t.length>60)t=t.slice(0,60).replace(/\s+\S*$/,"")+"\u2026";return t;
}
/* a sentence that opens with a label from the sheet still opens with a capital; a name with its own capitals (iPhone, pH) is left alone */
function sentenceCase(X,s){
  if(typeof s!=="string"||!s)return s;if(!/^\*?(mm|cm|km|kg|g|ml|l|kwh|kw|mw|t|ha|m|ph|rpm|psi|ppm)\b/.test(s))s=s.replace(/^(\*?)([a-z\u00df-\u00ff])(?=[a-z\u00df-\u00ff-]*(?:[\s\u2019',*]|$))/,function(_,a,c){return a+c.toUpperCase()});
  if(!X.numbered)X.numbered=X.sem.dims.filter(function(d){return d.plainLabels&&d.labels.length}).map(function(d){return String(d.labels[0]).replace(/\s+\d+$/,"")}).filter(function(n){return /^[a-z][a-z -]*$/.test(n)});
  X.numbered.forEach(function(n){s=s.replace(new RegExp("([.!?] \\*?)"+n+"(?= \\d)","g"),function(_,a){return a+n.charAt(0).toUpperCase()+n.slice(1)})});return s}
function finish(X,sp){
  var b=sp.book,key=b.initial,st=b.states[key];if(!st)return null;
  Object.keys(b.states).forEach(function(k){var s=b.states[k];s.head=sentenceCase(X,String(s.head||"").replace(/ {2,}/g," ").replace(/% %(?=[ ,.;])/g,"%"));s.deck=sentenceCase(X,String(s.deck||"").replace(/ {2,}/g," ").replace(/% %(?=[ ,.;])/g,"%").trim())});
  Object.keys(b.states).forEach(function(k){var s=b.states[k];s.kind=s.kind||"observed";s.tag=KIND[s.kind];s.text=plain(s.head)});
  var rep=X.sem.rel("repeat"),N=X.rowsN||X.N;if(X.realCols)sp.cols=X.realCols;
  b.numbers=Object.assign({columns:sp.cols.map(q).join(", "),included:N.toLocaleString("en-US")+" "+(N===1?"row":"rows"),excluded:"None",
    blanks:blanksOf(X,sp.cols).join("; ")||"None in the columns used",
    duplicates:rep?rep.rows.length+" "+(rep.rows.length===1?"row repeats":"rows repeat")+" an earlier row exactly and "+(rep.rows.length===1?"is":"are")+" still counted":"No exact copies"},b.numbers||{});
  if(X.filterText)b.numbers.filters=X.filterText;
  /* rows left out when the file was read (a total the rows already contain, titles, notes) are named beside every figure */
  var sk=(X.read&&X.read.skipped)||[],tot=sk.filter(function(k){return k.kind==="total"}),oth=sk.filter(function(k){return k.kind!=="total"});
  if(tot.length||oth.length){var parts=[];
    if(tot.length){var tv=[];tot.forEach(function(k){(k.values||[]).forEach(function(v){if(typeof v==="number")tv.push(v)})});var fv=[];Object.keys(sp.facts||{}).forEach(function(k){if(typeof sp.facts[k]==="number")fv.push(sp.facts[k])});
      var agree=tv.filter(function(v){return fv.some(function(x){return Math.abs(x-v)<1e-9})})[0];
      parts.push((tot.length===1?"Row "+tot[0].row+" ("+q(clip(tot[0].text,30))+"), a total the rows already contain":tot.length+" total rows the rows already contain")+(agree!=null?"; it agrees with the figure here ("+agree.toLocaleString("en-US")+")":""))}
    var sub9=oth.filter(function(k){return k.kind==="subtotal"}),you9=oth.filter(function(k){return k.kind==="user"}),rh9=oth.filter(function(k){return k.kind==="repeat-header"}),nt9=oth.length-sub9.length-you9.length-rh9.length;
    if(sub9.length)parts.push(sub9.length+" subtotal "+(sub9.length===1?"row":"rows")+" the rows already contain");
    if(you9.length)parts.push(you9.length+" "+(you9.length===1?"row":"rows")+" you left out");
    if(rh9.length)parts.push(rh9.length+" repeated header "+(rh9.length===1?"row":"rows"));
    if(nt9)parts.push(nt9+" title or note "+(nt9===1?"line":"lines")+" outside the table");
    b.numbers.excluded=(b.numbers.excluded&&b.numbers.excluded!=="None"?b.numbers.excluded+"; ":"")+parts.join("; ")}
  if(!b.topic)b.topic=topicOf(X,sp);
  var f={id:sp.id,kind:sp.kind||"book",score:sp.score,title:sp.title,headline:plain(st.head),detail:st.deck||"",caveats:[].concat(b.numbers.caveat?[b.numbers.caveat]:[]),
    stat:{value:st.fig||"",label:st.figCap||""},cols:sp.cols,facts:sp.facts||{},chart:sp.chart||null,conf:sp.conf||null,book:b};
  if(sp.classic)f.classic=sp.classic;
  return f;
}
function reject(X,claim,reason,rule){if(!X.rejected.some(function(r){return r.claim===claim}))X.rejected.push({claim:claim,reason:reason,rule:rule||"unsound"})}
function choice(X,c){var v=X.sem.pick(c.id,c.unit);c.value=v!=null&&c.options.some(function(o){return o.id===v})?v:(c.free&&v!=null?v:null);c.status=c.value!=null?"confirmed":c.status||"unresolved";if(!X.choices.some(function(x){return x.id===c.id}))X.choices.push(c);return c.value}
function fact(key,label,value,text,extra){return Object.assign({key:key,label:label,value:value,text:text},extra||{})}

/* ---------------- 1. a balance compared across dates ---------------- */
/* "on May 8", but "in June", "in Q2", "in 2026"; an amount for a week falls "in the week of May 8", a level "on May 8" */
function ON(X){var T=X.sem.time;if(T&&T.periodic&&/^(day|visit|attempt|lap)$/.test(T.unit))return " on ";return T&&(T.yearly||T.monthly||T.quarterly||T.periodic)?" in ":T&&(T.day||T.kind==="clock")?" at ":" on "}
function DURING(X){var T=X.sem.time;return T&&T.weekly?" in the week "+(T.weekEnd?"to ":"of "):ON(X)}
function UNIT(X){var T=X.sem.time;return T&&(T.unit==="year"||T.unit==="quarter"||T.unit==="month"||T.periodic)?T.unit:T&&(T.kind==="timestamp"||T.kind==="clock")?"reading":"date"}
/* "187 came in altogether", not "187 came in in total" */
function inTotal(nm){return /\b(in|on|up|out|off)$/.test(nm)?" altogether":" in total"}
function qBalance(X,m){
  var T=X.sem.time;if(!T||T.distinct.length<2)return null;
  var C=cubeOf(X,m),dim=C.lead,k=C.D.length,f=m.fmt,dp=m.dp,nm=mName(m),Nm=cap(nm),i,cover=C.cover,good=C.good;
  /* a last date with only a few of the things so far is named, not read as a collapse */
  if(good.length<2)return null;
  var ib=good[good.length-1],lb=T.label(C.D[ib]),thin=C.D.slice(ib+1).map(function(t,j){return {label:T.label(t),n:cover[ib+1+j]}}).filter(function(x){return x.n>0});
  var naive=0;C.v.forEach(function(r){r.forEach(function(x){naive+=x})});
  reject(X,show(naive,f,dp)+" "+nm+" in total",cap(nm)+" is a balance: adding "+k+" dates counts the same stock "+(k===2?"twice":k+" times")+".","balance_summed_across_dates");
  /* one comparison: the latest date against date ia */
  function cmp(ia){var c=matchUp(C,ia,ib),max=0;c.la=T.label(C.D[ia]);
    c.top=c.matched.slice().sort(function(x,y){return Math.abs(y.d)-Math.abs(x.d)||(x.label<y.label?-1:1)});c.tie=c.top.filter(function(r){return Math.abs(r.d)===Math.abs(c.top[0].d)}).map(function(r){return r.label});
    c.rows.forEach(function(r){max=Math.max(max,r.a||0,r.b||0)});c.max=max;
    c.tbl={head:[dim?dim.name:"",c.la,lb,"Change"],rows:c.rows.map(function(r){return [r.label,r.a==null?"no row":show(r.a,f,dp),r.b==null?"no row":show(r.b,f,dp),r.d==null?"":signed(r.d,f,dp)]}).concat([[c.only.length?"On both":"All",show(c.A,f,dp),show(c.B,f,dp),signed(c.delta,f,dp)]])};
    return c}
  function plate(c,aside){return {rows:c.rows.map(function(r){return {label:r.label,a:r.a,b:r.b,d:r.d,aside:r.label===aside}}),a:{label:c.la,total:c.A},b:{label:lb,total:c.B},delta:c.delta,max:c.max,tie:c.tie,partial:c.only.length>0,fmt:f,dp:dp}}
  function moves(rs){return list(rs.filter(function(r){return r.d!=null}).slice(0,4).map(function(r){return r.label+" "+(r.d===0?"did not move":up(r.d,"rose ","fell ")+show(Math.abs(r.d),f,dp))}))}
  var cum=m.kind==="cumulative",things=dim?nounP(SM().nounOf(dim.name),2):"rows";
  function cumAll(c,extra){var rose=c.matched.filter(function(r){return r.d>=0}),fell=c.matched.filter(function(r){return r.d<0}),gain=0;rose.forEach(function(r){gain+=r.d});
    return {kind:"observed",fig:signed(gain,f,dp),figCap:meterTalk(m).many+", "+c.la+" to "+lb,
      head:cap(meterTalk(m).many)+" rose *"+show(gain,f,dp)+"* across "+rose.length+" "+(dim?nounP(SM().nounOf(dim.name),rose.length):"rows")+" between "+c.la+" and "+lb+(fell.length?"; "+list(fell.map(function(r){return r.label}))+" read lower, which the sheet does not explain":"")+".",
      deck:(rose.length>1?cap(list(rose.slice().sort(function(a,b){return b.d-a.d}).slice(0,4).map(function(r){return r.label+" "+show(r.d,f,dp)})))+". ":"")+"Each reading is a running total, so only the change between readings is counted; the readings themselves are never added."+(fell.length?" A fall is not counted as negative use.":"")+(extra||""),
      ledger:c.matched.slice(0,6).map(function(r){return [r.label,show(r.a,f,dp)+" "+ARROW+" "+show(r.b,f,dp),r.d<0?"reads "+show(-r.d,f,dp)+" lower":signed(r.d,f,dp)]}).concat([["All "+things,"",signed(gain,f,dp)]]),
      plate:plate(c,null),numbers:{values:c.matched.map(function(r){return [r.label,r.d<0?"reads "+show(-r.d,f,dp)+" lower":signed(r.d,f,dp)]}).concat([["Rise counted",signed(gain,f,dp)]]),table:c.tbl,period:c.la+" to "+lb,comparison:"Each "+(dim?SM().nounOf(dim.name):"row")+"\u2019s latest reading against its "+(c.ia===good[good.length-2]?"reading before":"first reading")}}}
  function stAll(c,extra){if(cum)return cumAll(c,extra);var part=c.only.length>0,n0=c.n;return {kind:"observed",fig:show(c.B,f,dp),figCap:nm+", "+lb+(part?", "+n0+" of "+c.of+" "+C.word(c.of):""),
    head:part?Nm+" at the "+(n0===1?C.word(1):nWord(n0).toLowerCase()+" "+C.word(n0))+" recorded both times "+(c.delta===0?"held at *"+show(c.B,f,dp)+"*":up(c.delta,"rose ","fell ")+show(Math.abs(c.delta),f,dp)+" to *"+show(c.B,f,dp)+"*")+" between "+c.la+" and "+lb+"."
      :Nm+" stood at *"+show(c.B,f,dp)+"*"+ON(X)+lb+", "+(c.delta===0?"unchanged from":up(c.delta,"up ","down ")+show(Math.abs(c.delta),f,dp)+" from "+show(c.A,f,dp)+ON(X).replace(/ $/,""))+" "+c.la+".",
    deck:(part?coverage(X,c,c.la,lb,f,dp)+" ":"")+(c.matched.length>1?cap(moves(c.top))+". ":"")+"The "+UNIT(X)+"s are compared, never added: a balance is counted once per "+UNIT(X)+"."+(extra||""),
    ledger:c.matched.slice(0,6).map(function(r){return [r.label,show(r.a,f,dp)+" "+ARROW+" "+show(r.b,f,dp),signed(r.d,f,dp)]}).concat(C.of?[]:c.only.slice(0,2).map(function(r){return [r.label,(r.a==null?"no row":show(r.a,f,dp))+" "+ARROW+" "+(r.b==null?"no row":show(r.b,f,dp)),""]})).concat([[part?"On both "+UNIT(X)+"s":dim?"All "+nounP(SM().nounOf(dim.name),2):"Total",show(c.A,f,dp)+" "+ARROW+" "+show(c.B,f,dp),signed(c.delta,f,dp)]]),
    plate:plate(c,null),numbers:{values:[[c.la,show(c.A,f,dp)],[lb,show(c.B,f,dp)],["Change",signed(c.delta,f,dp)]],table:c.tbl,period:c.la+" to "+lb,comparison:"The latest date against "+(c.ia===good[good.length-2]?"the one before it":"the first date recorded")}}}
  function stAside(c,label){var t0=c.matched.filter(function(r){return r.label===label})[0];if(!t0||cum)return null;var A2=c.A-t0.a,B2=c.B-t0.b,d2=B2-A2;
    return {kind:"subset",fig:show(B2,f,dp),figCap:nm+" without "+t0.label+", "+lb,
      head:"With "+t0.label+" set aside, "+nm+" "+(d2===0?"held at":up(d2,"rose to","fell to"))+" *"+show(B2,f,dp)+"*, "+(d2===0?"unchanged from":up(d2,"up ","down ")+show(Math.abs(d2),f,dp)+" from")+" "+show(A2,f,dp)+".",
      deck:t0.label+" moved "+signed(t0.d,f,dp)+" on its own and is left out of both dates here. Everything else is unchanged.",
      ledger:c.matched.filter(function(r){return r!==t0}).slice(0,6).map(function(r){return [r.label,show(r.a,f,dp)+" "+ARROW+" "+show(r.b,f,dp),signed(r.d,f,dp)]}).concat([["Without "+t0.label,show(A2,f,dp)+" "+ARROW+" "+show(B2,f,dp),signed(d2,f,dp)]]),
      plate:plate(c,t0.label),numbers:{values:[[c.la,show(A2,f,dp)],[lb,show(B2,f,dp)],["Change",signed(d2,f,dp)]],excluded:"Rows for "+t0.label+" on both dates",table:c.tbl,period:c.la+" to "+lb}}}
  var P=cmp(good[good.length-2]),F=good.length>2?cmp(good[0]):null,la=P.la,states={},controls=[],initial="all";
  if(!P.matched.length)return null;if(F&&!F.matched.length)F=null;
  /* over many dates, the lowest and highest say more than the last step alone */
  var range="";if(good.length>=8&&!cum){var tots=good.map(function(a){var t=0;C.v[a].forEach(function(x){t+=x});return {a:a,t:t,n:cover[a]}}),fullC=Math.max.apply(null,cover),whole=tots.filter(function(x){return x.n===fullC});
    if(whole.length>=.6*good.length){var lo=whole.reduce(function(p,q0){return q0.t<p.t?q0:p}),hi=whole.reduce(function(p,q0){return q0.t>p.t?q0:p});
      if(hi.t>lo.t)range=" Over the "+good.length+" "+UNIT(X)+"s it was lowest"+ON(X)+T.label(C.D[lo.a])+" at "+show(lo.t,f,dp)+" and highest"+ON(X)+T.label(C.D[hi.a])+" at "+show(hi.t,f,dp)+"."}}
  if(thin.length)range+=" "+cap(list(thin.slice(0,3).map(function(x){return x.label})))+" "+(thin.length===1?"has":"have")+" rows for only "+list(thin.slice(0,3).map(function(x){return String(x.n)}))+" of "+C.E.length+" "+C.word(C.E.length)+", so "+lb+" is the latest "+UNIT(X)+" compared.";
  var t0=P.matched.length>1&&P.tie.length===1?P.top[0]:null;
  if(!F){
    states.all=stAll(P,range);
    if(t0){states.aside=stAside(P,t0.label);controls.push({id:"scope",label:"Challenge",options:[{id:"all",label:"All "+(dim?nounP(SM().nounOf(dim.name),2):"rows")},{id:"aside",label:"Set "+clip(t0.label,18)+" aside"}],value:"all"})}
  }else{
    /* more than two dates: the latest is set against the one before it, and the reader can set it against the first instead.
       Uneven spacing is said out loud, because nothing is known between the dates that were recorded. */
    var gaps=[];for(i=1;i<k;i++)gaps.push(Math.round((C.D[i]-C.D[i-1])/DAY));var gmin=Math.min.apply(null,gaps),gmax=Math.max.apply(null,gaps);
    var spacing=T.kind==="date"&&!T.periodic&&gmin>0&&gmax>1.5*gmin?" The "+k+" dates are not evenly spaced ("+list(gaps.slice(0,6).map(String))+" days apart); nothing is known between them.":"";
    var since=" Since "+F.la+", the first of "+k+" "+UNIT(X)+"s, it is "+(F.delta===0?"unchanged at "+show(F.B,f,dp):up(F.delta,"up ","down ")+show(Math.abs(F.delta),f,dp)+" from "+show(F.A,f,dp))+(F.only.length>P.only.length?" across the "+F.n+" "+C.word(F.n)+" recorded on both":"")+"."+range;
    var aP=t0?stAside(P,t0.label):null,aF=t0?stAside(F,t0.label):null,both=!!(aP&&aF);
    if(both){states["all|prev"]=stAll(P,since+spacing);states["all|first"]=stAll(F,spacing);states["aside|prev"]=aP;states["aside|first"]=aF;initial="all|prev";
      controls.push({id:"scope",label:"Challenge",options:[{id:"all",label:"All "+(dim?nounP(SM().nounOf(dim.name),2):"rows")},{id:"aside",label:"Set "+clip(t0.label,18)+" aside"}],value:"all"})}
    else{states.prev=stAll(P,since+spacing);states.first=stAll(F,spacing);initial="prev"}
    controls.push({id:"base",label:"Compare "+lb+" with",options:[{id:"prev",label:P.la},{id:"first",label:F.la}],value:"prev"});
  }
  var cols=[m.name,T.name].concat(dim?[dim.name]:[]);
  return finish(X,{id:"book|balance|"+m.name,score:86,title:mTitle(m)+", "+la+" to "+lb,cols:cols,
    facts:{balance_first:P.A,balance_last:P.B,balance_delta:P.delta,dates:k,balance_start:F?F.A:null,balance_delta_since_start:F?F.delta:null},
    chart:{type:"slope",items:P.matched.map(function(r){return {label:r.label,a:r.a,b:r.b,hi:r.label===(P.top[0]&&P.top[0].label)}}),aLabel:la,bLabel:lb,fmt:f},
    book:{q:"change_by_component",line:mTitle(m)+" compared by date, never added",scope:la+" "+ARROW+" "+lb,controls:controls,states:states,initial:initial,
      plate:{type:"paired",stock:"forest",caption:"Open marks the earlier date, solid marks "+lb+"; the right margin holds each change."},
      plan:{question:"change_by_component",factKeys:["balance.first","balance.last","balance.delta"],group:dim?dim.name:null,renderer:"paired_positions",domain:"zero_to_max_of_both_dates",earlier:"open_circle",later:"solid_circle",annotation:"largest_absolute_change_with_ties",action:controls.length?"isolate_component_both_dates":null,fallback:"aligned_difference_table"},
      facts:[fact("balance.first",Nm+ON(X)+la,P.A,show(P.A,f,dp),{periods:[la]}),fact("balance.last",Nm+ON(X)+lb,P.B,show(P.B,f,dp),{periods:[lb]}),fact("balance.delta","Change",P.delta,signed(P.delta,f,dp),{periods:[la,lb]})]
        .concat(F?[fact("balance.start",Nm+ON(X)+F.la,F.A,show(F.A,f,dp),{periods:[F.la]}),fact("balance.span","Change since "+F.la,F.delta,signed(F.delta,f,dp),{periods:[F.la,lb]})]:[]),
      numbers:{formula:"Balance on a date = sum of "+q(m.name)+" over the rows for that date. Change = "+lb+" minus the earlier date. Dates are compared, never added together.",
        period:la+" to "+lb+(k>2?" (the latest two of "+k+" dates)":""),comparison:"The latest date against the one before it",
        caveat:"A balance says what was there on each date, not what came in or went out in between."},
      why:{reason:(m.status==="confirmed"?"You confirmed that "+q(m.name)+" is a balance on each date":"The header marks "+q(m.name)+" as a point-in-time balance ("+m.evidence[0]+")")+", so the fair question is how it changed between dates.",
        alternative:"Adding every row gives "+show(naive,f,dp)+", which counts the same stock on each date.",
        limit:P.matched.length>1?"Opposite moves can cancel in the total; the paired marks keep them visible.":"Two dates show a difference, not a trend.",
        invalid:"If "+q(m.name)+" records activity during each period, the dates should be added instead."}}});
}

/* ---------------- 2. activity added across a few periods ---------------- */
var BARE=/^(qty|quantity|amount|amt|volume|number|count|value|cost|spend|spending|income|revenue|turnover|usage|consumption|distance|weight|mass|length|area|energy|time|duration)$/;
function qFlow(X,m){
  var T=X.sem.time;if(!T||T.distinct.length<2||T.distinct.length>12)return null;
  var dim=entityDim(X),C=timeCube(X,m,dim),k=C.D.length,f=m.fmt,dp=m.dp,nm=mName(m),Nm=cap(nm),i,j;
  var per=C.D.map(function(t,a){var tot=0;C.v[a].forEach(function(x){tot+=x});return {label:T.label(t),total:tot,parts:C.E.map(function(e,j2){return {label:e,value:C.v[a][j2],has:C.n[a][j2]>0}})}});
  var total=0;per.forEach(function(p){total+=p.total});
  var ent=C.E.map(function(e,j2){var s=0;for(var a=0;a<k;a++)s+=C.v[a][j2];return {label:e,value:s}}).sort(function(x,y){return y.value-x.value});
  var gaps=[];if(!T.regular&&T.step>0)for(i=1;i<k;i++)if(C.D[i]-C.D[i-1]>1.5*T.step)gaps.push([T.label(C.D[i-1]),T.label(C.D[i])]);
  /* dates that come at no fixed step are a diary, not a series with holes in it */
  if(gaps.length>1&&gaps.length>=(k-1)/3)gaps=[];var gapText=gaps.map(function(g){return "between "+g[0]+" and "+g[1]});gaps=gaps.map(function(g){return g[0]+" to "+g[1]});
  /* one row per date with a shop, a person or a task beside it: say who or what the total is made of */
  var O9=EA.book.opening,by9=dim||!O9||!O9.groupDims?[]:O9.groupDims(X,m,1).filter(function(d){return d.labels.length>=2&&d.labels.length<=8&&d.labels.length<X.N}),who="";
  if(by9.length){var g9=groupSums(X,m,by9[0]),w9=by9[0].labels.map(function(l,j9){return {label:l,value:g9.sum[j9]}}).sort(function(x,y){return y.value-x.value}).filter(function(x){return x.value});
    if(w9.length>1)who="By "+SM().nounOf(by9[0].name)+": "+list(w9.slice(0,4).map(function(x){return x.label+" "+show(x.value,f,dp)}).concat(w9.length>4?[(w9.length-4)+" more"]:[]))+". "}
  var last=per[k-1];
  reject(X,"Only the latest period ("+show(last.total,f,dp)+")","It would drop activity already recorded in earlier periods; "+nm+" adds across periods.","flow_latest_only");
  var perText=k<=3?list(per.map(function(p){return show(p.total,f,dp)+ON(X)+p.label})):"from "+show(per[0].total,f,dp)+ON(X)+per[0].label+" to "+show(last.total,f,dp)+ON(X)+last.label;
  var deck=(dim&&ent.length>1?list(ent.slice(0,3).map(function(e){return e.label+" "+show(e.value,f,dp)}))+" across "+(k===2?"both":"all "+k)+" periods. ":who)+"Each row is activity in its own period, so periods add up."+(gaps.length?" No rows fall "+list(gapText)+"; the gap is shown, not filled with zeros.":"");
  var tbl={head:[dim?dim.name:""].concat(per.map(function(p){return p.label})).concat(["Total"]),rows:C.E.map(function(e,j2){var s=0;return [e].concat(per.map(function(p){s+=p.parts[j2].value;return p.parts[j2].has?show(p.parts[j2].value,f,dp):"no row"})).concat([show(s,f,dp)])}).concat([["All"].concat(per.map(function(p){return show(p.total,f,dp)})).concat([show(total,f,dp)])])};
  var shareT={head:tbl.head.slice(0,-1),rows:C.E.map(function(e,j2){return [e].concat(per.map(function(p){return p.total>0?pc(100*p.parts[j2].value/p.total):"n/a"}))})};
  var canShare=dim&&C.E.length>1&&per.every(function(p){return p.total>0&&p.parts.every(function(x){return x.value>=0})});
  function plate(mode){return {periods:per,mode:mode,groups:C.E,total:total,fmt:f,dp:dp,gaps:gaps}}
  var base={kind:"observed",fig:show(total,f,dp),figCap:nm+", "+per[0].label+" to "+last.label,head:(BARE.test(nm)?"The "+nm.replace(/^qty$/,"quantity").replace(/^amt$/,"amount")+" adds up to *"+show(total,f,dp)+"*":"*"+show(total,f,dp)+"* "+(m.nameless?"in total":nm+inTotal(nm)))+": "+perText+".",deck:deck,
    ledger:per.slice(-5).map(function(p){return [p.label,show(p.total,f,dp),""]}).concat([["Total",show(total,f,dp),""]]),plate:plate("total"),numbers:{values:per.map(function(p){return [p.label,show(p.total,f,dp)]}).concat([["Total",show(total,f,dp)]]),table:tbl}};
  var states={total:base},controls=[];
  if(canShare){
    var lead=ent[0],shA=100*per[0].parts[C.E.indexOf(lead.label)].value/per[0].total,shB=100*last.parts[C.E.indexOf(lead.label)].value/last.total;
    states.share=Object.assign({},base,{head:lead.label+" made up *"+pc(shB)+"* of "+nm+ON(X)+last.label+", "+(Math.abs(shB-shA)<.05?"the same as":up(shB-shA,"up from ","down from ")+pc(shA))+ON(X)+per[0].label+".",
      fig:pc(shB),figCap:lead.label+" share, "+last.label,deck:"Each stack is drawn to the same height so the split can be compared; the totals differ ("+perText+").",
      ledger:C.E.slice(0,6).map(function(e,j2){return [e,pc(100*per[0].parts[j2].value/per[0].total)+" "+ARROW+" "+pc(100*last.parts[j2].value/last.total),""]}),plate:plate("share"),numbers:{values:[[lead.label+" share, "+per[0].label,pc(shA)],[lead.label+" share, "+last.label,pc(shB)]],table:shareT}});
    controls.push({id:"mode",label:"Show",options:[{id:"total",label:"Totals"},{id:"share",label:"Share"}],value:"total"});
  }
  return finish(X,{id:"book|flow|"+m.name,score:84,title:mTitle(m)+" by "+T.unit,cols:[m.name,T.name].concat(dim?[dim.name]:[]),
    facts:{total:total,periods:k,first_period:per[0].total,last_period:last.total},
    chart:{type:"col",labels:per.map(function(p){return p.label}),values:per.map(function(p){return p.total}),fmt:f},
    book:{q:"total_by_period",line:mTitle(m)+" summed by "+T.unit,scope:per[0].label+" to "+last.label,controls:controls,states:states,initial:"total",
      plate:{type:"stacks",stock:"rust",caption:"One stack per period, drawn to scale. Bands are "+(dim?nounP(SM().nounOf(dim.name),2):"rows")+"."},
      plan:{question:"total_by_period",factKeys:["flow.total"].concat(per.map(function(p,i2){return "flow.period."+i2})),group:dim?dim.name:null,renderer:"proportional_stacks",domain:"zero_to_largest_period",action:canShare?"toggle_total_and_share":null,fallback:"period_table"},
      facts:[fact("flow.total","Total "+nm,total,show(total,f,dp),{periods:[per[0].label,last.label]})].concat(per.map(function(p,i2){return fact("flow.period."+i2,Nm+", "+p.label,p.total,show(p.total,f,dp),{periods:[p.label]})})),
      numbers:{formula:"Total = sum of "+q(m.name)+" over every row. Each period is the sum of its own rows.",period:per[0].label+" to "+last.label+" ("+k+" periods)",comparison:"Periods side by side",
        caveat:gaps.length?"Periods with no rows are left as gaps. A missing record is not a zero.":"Totals depend on every period being present in the sheet."},
      why:{reason:q(m.name)+" reads as activity ("+m.evidence[0]+"), so periods can be added and compared.",alternative:"Reading it as a balance would report only the latest period, "+show(last.total,f,dp)+".",limit:k<=2?"Two periods show a difference, not a trend.":"Periods may differ in length.",invalid:"If the numbers are balances on each date, adding them double counts."}}});
}

/* ---------------- 3. a measure whose meaning changes the arithmetic ---------------- */
function qAsk(X,m){
  var T=X.sem.time;if(!T||T.distinct.length<2)return null;
  var C=cubeOf(X,m),dim=C.lead,k=C.D.length,f=m.fmt,dp=m.dp,total=0,i,run=m.shape==="running",nm=m.nameless?"the total":m.many?"the figures":S().ph(m.name),Q0=m.nameless||m.many?cap(nm):m.generic?q(m.name):cap(nm);
  C.v.forEach(function(r){r.forEach(function(x){total+=x})});
  /* what is true under every reading: the latest figure beside the one before it, on the things recorded both times */
  var good=C.good.length>1?C.good:[k-2,k-1],c=matchUp(C,good[good.length-2],good[good.length-1]);
  if(!c.n&&C.good.length<2)c=matchUp(C,k-2,k-1);
  var la=T.label(C.D[c.ia]),lb=T.label(C.D[c.ib]),A=c.A,B=c.B,d=c.delta,part=c.only.length>0,many=dim&&c.of>1;
  var tot=C.v.map(function(r){var t=0;r.forEach(function(x){t+=x});return t}),runs=[],cur=0,falls=[];
  for(i=1;i<k;i++){var dd=tot[i]-tot[i-1];if(dd<0){runs.push(cur);cur=0;falls.push({at:T.label(C.D[i]),by:-dd})}else cur+=dd}runs.push(cur);
  var runText=falls.length?"it rose "+show(runs[0],f,dp)+", read "+show(falls[0].by,f,dp)+" lower on "+falls[0].at+(runs.length===2?", then rose "+show(runs[1],f,dp):" and at "+(falls.length-1)+" more "+(falls.length===2?"point":"points")):"it rose "+show(runs[0],f,dp)+" between "+T.label(C.D[0])+" and "+lb;
  var perRun=null;
  if(run&&dim&&C.E.length>1){perRun=C.E.map(function(e,j){var prev=null,rise=0,fl=0;for(var a=0;a<k;a++){if(!C.n[a][j])continue;var x=C.v[a][j];if(prev!=null){if(x<prev)fl++;else rise+=x-prev}prev=x}return {label:e,rise:rise,falls:fl}});
    runText=list(perRun.slice(0,4).map(function(p){return p.label+" rose "+show(p.rise,f,dp)+(p.falls?" with "+p.falls+" unexplained "+(p.falls===1?"fall":"falls"):"")}))+(perRun.length>4?", and "+(perRun.length-4)+" more":"")}
  var units=UNIT(X)+"s",step=d===0?"unchanged":up(d,"up ","down ")+show(Math.abs(d),f,dp),both=part?" at the "+c.n+" "+C.word(c.n)+" recorded both times":"";
  var pick=choice(X,{id:"kind:"+(m.pickAs||m.name),field:m.name,unit:m.unit.code,question:m.nameless||m.many?"What do the figures in these "+C.E.length+" columns represent?":/^[A-Za-z]+$/.test(m.name)&&!/s$/i.test(m.name)?"What does each "+S().ph(m.name)+" represent?":"What does each figure under "+q(m.name)+" represent?",blocking:true,
    why:m.evidence.join("; ")+".",options:(run?[
      {id:"cumulative",label:"A running total",effect:"Each reading includes the ones before: "+runText+". Readings are never added."}]:[
      {id:"balance",label:"A balance on that date",effect:c.n?show(B,f,dp)+both+ON(X)+lb+", "+step+" from "+show(A,f,dp)+". Dates are never added.":"Each date is compared with the last. Dates are never added."}]).concat([
      {id:"flow",label:run?"An amount for each date":m.many?"Activity that adds up":"Activity during the period",effect:show(total,f,dp)+" in total across "+k+" "+(run?"dates":"periods")+(m.many?" and "+C.E.length+" columns":"")+"."},
      {id:"separate",label:"Keep values separate",effect:"Each value is shown as written. No combined total."}])});
  var sep=pick==="separate";
  reject(X,"A combined total of "+show(total,f,dp),(m.many?"The "+C.E.length+" headers do":"The header "+q(m.name)+" does")+" not say whether the numbers can be added across dates.","ambiguous_measure_total");
  /* with no grouping column the dates run down the page; otherwise one column per date (the latest five when there are more) */
  var dShow=C.D.map(function(t,a){return a}).slice(-5),head,rows;
  if(dim){head=[C.full.parts?cap(list(C.full.parts)):dim.name].concat(dShow.map(function(a){return T.label(C.D[a])}));rows=C.E.map(function(e,j){return [e].concat(dShow.map(function(a){return C.n[a][j]?show(C.v[a][j],f,dp):"\u2014"}))})}
  else{head=[T.name,m.name];rows=C.D.map(function(t,a){return [T.label(t),show(tot[a],f,dp)]})}
  var whole=C.cover.every(function(x){return x===C.E.length});
  var each=many&&k<=6&&whole&&!run?" Each "+UNIT(X)+" on its own, across "+C.word(2)+": "+list(tot.map(function(x){return show(x,f,dp)}))+".":"";
  /* across things, a sum on one date is only stated where the header counts something; otherwise each thing is compared with itself */
  var head1,fig,figCap,rose=c.both.filter(function(r){return r.d>0}).length,fell=c.both.filter(function(r){return r.d<0}).length,top=c.both.slice().sort(function(x,y){return Math.abs(y.d)-Math.abs(x.d)})[0];
  var idle=!c.n&&pick==null;if(!c.n){head1=Q0+" is recorded for different "+C.word(2)+" on each "+UNIT(X)+", so *nothing is compared* yet.";fig=String(C.E.length);figCap=C.word(C.E.length)+" recorded"}
  else if(many&&(m.generic||run)){var same=c.n-rose-fell,main=rose>=fell,lead0=main?rose:fell,other=main?fell:rose;
    head1=!rose&&!fell?Q0+" did not change for any of *"+c.n+"* "+C.word(c.n)+" between "+la+" and "+lb+"."
      :Q0+" "+(main?"rose":"fell")+" for *"+(lead0===c.n?(c.n===2?"both":"all "+c.n):lead0+" of "+c.n)+"* "+C.word(c.n)+" between "+la+" and "+lb+(other?" and "+(main?"fell":"rose")+" for "+other:"")+((top.d>0)===main?", most at "+top.label+": ":"; the largest change was a "+(main?"fall":"rise")+" at "+top.label+", ")+show(top.a,f,dp)+" to "+show(top.b,f,dp)+".";
    fig=!rose&&!fell?"0 of "+c.n:lead0+" of "+c.n;figCap=(main?"rose":"fell")+", "+la+" to "+lb}
  else{head1=Q0+(part?" at the "+(c.n===1?C.word(1):nWord(c.n).toLowerCase()+" "+C.word(c.n))+" recorded both times":"")+": *"+show(B,f,dp)+"*"+ON(X)+lb+", "+(d===0?"the same as":up(d,"up ","down ")+show(Math.abs(d),f,dp)+" from "+show(A,f,dp))+ON(X)+la+".";fig=show(B,f,dp);figCap=nm+", "+lb+(part?", "+c.n+" of "+c.of+" "+C.word(c.of):"")}
  var gapText=part?coverage(X,c,la,lb,f,dp)+" ":"";
  /* true whichever way the figures are read: a sum over the things on one date, the last date that has all of them, the highest figure written */
  var sure=[],full=Math.max.apply(null,C.cover),done=-1,topAt=-1,cell0=null,levels=!m.generic||m.nameless||m.many;for(i=0;i<k;i++){if(C.cover[i]===full){done=i;if(topAt<0||tot[i]>tot[topAt])topAt=i}for(var e0=0;e0<C.E.length;e0++)if(C.n[i][e0]&&(!cell0||C.v[i][e0]>cell0.v))cell0={v:C.v[i][e0],e:e0,a:i}}
  var pct0=m.col.type==="percent"||m.kind==="separate";
  if(!pct0&&levels){
    if(many&&run&&c.n)sure.push([cap(nm)+", all "+c.of+" "+C.word(2),lb,show(B,f,dp),ON(X).replace(/^ /,"").replace(/^./,function(x){return x.toUpperCase()})+lb+" the "+nWord(c.n).toLowerCase()+" "+C.word(c.n)+" have "+show(B,f,dp)+" between them."]);
    if(part&&done>=0&&full>1&&done<c.ib){var bf=done>0&&C.cover[done-1]===full?tot[done]-tot[done-1]:null;sure.push(["All "+full+" "+C.word(2)+", "+T.label(C.D[done]),"the last "+UNIT(X)+" with every one",show(tot[done],f,dp),cap(ON(X).trim())+" "+T.label(C.D[done])+", the last "+UNIT(X)+" with all "+full+" "+C.word(2)+", they came to "+show(tot[done],f,dp)+(bf!=null?bf===0?", the same as the "+UNIT(X)+" before":", "+show(Math.abs(bf),f,dp)+" "+up(bf,"more","less")+" than the "+UNIT(X)+" before":"")+"."])}
    if(topAt>=0&&topAt!==c.ib&&k>=4&&!run)sure.push(["Highest, "+T.label(C.D[topAt]),many?"all "+C.word(2)+" together":"",show(tot[topAt],f,dp),"The highest "+UNIT(X)+" was "+T.label(C.D[topAt])+", with "+show(tot[topAt],f,dp)+"."])}
  else if(!pct0&&many&&cell0&&k>=4){var mean0=0,k0=0;C.E.forEach(function(x,e1){if(C.n[c.ib][e1]){mean0+=C.v[c.ib][e1];k0++}});sure.push(["Highest single figure",C.E[cell0.e]+", "+T.label(C.D[cell0.a]),show(cell0.v,f,dp),"The highest single figure is "+show(cell0.v,f,dp)+", at "+C.E[cell0.e]+ON(X)+T.label(C.D[cell0.a])+"."]);if(k0>1)sure.push(["Average of the "+k0+", "+lb,"each counted once",show(mean0/k0,f,Math.min(3,dp+1)>1&&dp?dp:dp+1),cap(ON(X).trim())+" "+lb+" the "+nWord(k0).toLowerCase()+" averaged "+show(mean0/k0,f,dp?dp:1)+"."])}
  X.sem.measures.forEach(function(o){if(sure.length>=3||!o.fixedEach||!many||!run)return;var s9=0,n9=0,seen={};for(var r=0;r<X.N;r++){var g9=C.full?C.full.codes[r]:0,x9=o.col.values[r];if(g9<0||seen[g9]||x9!==x9)continue;seen[g9]=1;s9+=x9;n9++}if(n9===C.E.length)sure.push([mTitle(o),"the same on every "+UNIT(X)+", all "+n9+" together",show(s9,o.fmt,o.dp),mTitle(o)+" is fixed for each and comes to "+show(s9,o.fmt,o.dp)+" in all."])});
  var st={kind:"observed",fig:sep?"":fig,figCap:sep?"values as written":figCap,
    head:sep?(m.nameless||m.many?"Each figure":"Each "+S().ph(m.name))+" stands on its own: *no combined total* is claimed.":head1,
    deck:sep?"You chose to keep the values separate. They are set out as written, by "+(dim?S().ph(dim.name)+" and ":"")+"date.":gapText+(sure.length?sure.map(function(x){return x[3]}).join(" ")+" ":"")+(run?"The sheet does not say whether each figure is a running total or an amount for that "+UNIT(X)+". Read as a running total, "+runText+". Read as amounts for each date it adds to "+show(total,f,dp)+".":"The sheet does not say whether the "+units+" can be added, so there is no total yet. "+(c.n?"Read as a balance it is "+show(B,f,dp)+ON(X)+lb+", "+step+". ":"")+"Read as activity it adds to "+show(total,f,dp)+".")+each,
    ledger:sep?rows.slice(0,6).map(function(r){return [r[0],"as written",r.slice(1).join(" \u00b7 ")]}):sure.map(function(x){return [x[0],x[1],x[2]]}).concat(run&&perRun?perRun.slice(0,sure.length?3:5).map(function(p){return [p.label+", as a running total",p.falls?p.falls+(p.falls===1?" fall":" falls")+", unexplained":"rises throughout","+"+show(p.rise,f,dp)]}).concat([["As amounts per date",show(total,f,dp)+" in total",""]]):run?[["As a running total",falls.length?falls.length+(falls.length===1?" fall":" falls")+", unexplained":"readings rise throughout",runs.slice(0,3).map(function(x){return "+"+show(x,f,dp)}).join(", ")],["As amounts per date",show(total,f,dp)+" in total",""]]:[["As a balance",c.n?show(B,f,dp)+ON(X)+lb+(part?", "+c.n+" of "+c.of:""):"compared by date",c.n?signed(d,f,dp):""],["As activity",show(total,f,dp)+" in total",""]]),
    plate:{head:head,rows:rows,note:sep?"As written":"As written. Nothing is added yet."},numbers:{values:[],table:{head:head,rows:rows}}};
  /* nothing can be compared until the meaning is known: worth asking, not worth a page near the front */
  return finish(X,{id:"book|ask|"+m.name,score:idle?52:95,title:(m.many?"The "+C.E.length+" columns":S().nice(m.name))+": what the numbers are",cols:[m.name,T.name].concat(C.full&&C.full.parts?C.full.parts:dim?[dim.name]:[]),facts:{rows:X.N},chart:null,
    book:{q:"meaning_before_arithmetic",line:(m.many?cap(nWord(C.E.length))+" like columns":q(m.name))+" not added up until confirmed",scope:k>2?T.label(C.D[0])+" to "+T.label(C.D[k-1]):la+" and "+lb,ask:sep?null:"kind:"+(m.pickAs||m.name),controls:[],states:{all:st},initial:"all",
      plate:{type:"typeset",stock:"plum",caption:"The values exactly as the sheet gives them."},
      plan:{question:"meaning_before_arithmetic",factKeys:c.n?["ask.last","ask.before","ask.step"]:[],group:dim?dim.name:null,renderer:"typeset_comparison",action:"choose_meaning",fallback:"source_table"},
      facts:c.n?[fact("ask.before",cap(nm)+ON(X)+la,A,show(A,f,dp),{periods:[la]}),fact("ask.last",cap(nm)+ON(X)+lb,B,show(B,f,dp),{periods:[lb]}),fact("ask.step","Change",d,signed(d,f,dp),{periods:[la,lb]})]:[],
      numbers:{formula:"The latest "+UNIT(X)+" beside the one before it"+(part?", on the "+C.word(2)+" with a row on both":"")+". Nothing is added across "+units+".",period:T.label(C.D[0])+" to "+T.label(C.D[k-1]),comparison:lb+" against "+la+"; no total until the meaning is confirmed",caveat:"A balance and an activity count call for different arithmetic; choosing one changes the total."},
      why:{reason:"The answer changes the arithmetic, so the question comes before any total.",alternative:"Assuming activity would report "+show(total,f,dp)+"; assuming "+(run?"a running total would report rises of "+list((perRun?perRun.map(function(p){return p.rise}):runs).map(function(x){return show(x,f,dp)})):"a balance would report "+show(B,f,dp)+ON(X)+lb)+".",limit:"Nothing in the header, units or notes settles it.",invalid:"A clearer header or a note on the sheet would remove the question."}}});
}

/* ---------------- 4. a rate with its denominator: pooled rate, group rates and the mix between them ---------------- */
function qRate(X,rel){
  var T=X.sem.time,num=X.sem.measure(rel.num),den=X.sem.measure(rel.den),dim=entityDim(X);if(!num||!den)return null;
  var nn=S().ph(num.name),dn=S().ph(den.name),pf={t:"percent"};
  /* "the share that came up", where the part is named with a plain past ("Went home", "Got in") */
  if(/^(came|went|got|took|gave|ran|flew|drove|rode|swam|sang|saw|ate|drank|wrote|drew|threw|broke|stole|spoke|chose|told|lent|bought|brought|caught|taught|found|won)\b/.test(nn))nn="that "+nn;
  if(!T||T.distinct.length<2||!dim){
    var tn=sumAll(num),td=sumAll(den);if(!(td>0))return null;var r0=100*tn/td;
    var items=dim?(function(){var a=groupSums(X,num,dim),b=groupSums(X,den,dim);return dim.labels.map(function(l,i){return {label:l,value:b.sum[i]>0?100*a.sum[i]/b.sum[i]:null,n:b.sum[i],num:a.sum[i]}}).filter(function(x){return x.value!=null}).sort(function(x,y){return y.value-x.value})})():[];
    /* the average of the rows' own percentages is the tempting wrong answer whenever rows hold different numbers of cases */
    (function(){var sA=0,cA=0,nv0=num.col.values,dv0=den.col.values;for(var i0=0;i0<X.N;i0++)if(dv0[i0]>0&&nv0[i0]===nv0[i0]){sA+=100*nv0[i0]/dv0[i0];cA++}
      if(cA>1&&Math.abs(sA/cA-r0)>=.05)reject(X,"An average of the row rates ("+pc(sA/cA)+")","Averaging percentages ignores how many cases sit behind each one; the rate is "+rel.num+" \u00f7 "+rel.den+" over all rows.","rate_averaged_without_weights")})();
    /* Two groups compared across a second grouping, with no dates: when one group is ahead inside every stratum and yet behind overall,
       the overall comparison alone would mislead, so the page says both and draws every stratum beside the pooled track. */
    var rev=!T?(function(){
      var ds=X.sem.dims.filter(function(d){return d.labels.length>=2&&d.labels.length<=12}),out=null,nv=num.col.values,dv=den.col.values;
      ds.forEach(function(g){if(out||g.labels.length!==2)return;ds.forEach(function(h){if(out||h===g)return;
        var k=h.labels.length,N2=[new Array(k).fill(0),new Array(k).fill(0)],D2=[new Array(k).fill(0),new Array(k).fill(0)],i,j,sg=0,okAll=true,TN=[0,0],TD=[0,0];
        for(i=0;i<X.N;i++){var a=g.codes[i],b=h.codes[i];if(a<0||b<0||nv[i]!==nv[i]||dv[i]!==dv[i])continue;N2[a][b]+=nv[i];D2[a][b]+=dv[i]}
        for(j=0;j<k;j++){if(!(D2[0][j]>0&&D2[1][j]>0)){okAll=false;break}var x0=N2[0][j]/D2[0][j],x1=N2[1][j]/D2[1][j],s1=x1>x0?1:x1<x0?-1:0;if(!s1||(sg&&s1!==sg)){okAll=false;break}sg=s1;TN[0]+=N2[0][j];TN[1]+=N2[1][j];TD[0]+=D2[0][j];TD[1]+=D2[1][j]}
        if(!okAll)return;var P0=100*TN[0]/TD[0],P1=100*TN[1]/TD[1],ps=P1>P0?1:P1<P0?-1:0;if(!ps||ps===sg)return;
        out={g:g,h:h,N:N2,D:D2,TN:TN,TD:TD,P:[P0,P1],inner:sg>0?1:0}})});
      return out})():null;
    if(rev){
      var gi=rev.inner,go=1-gi,Lg=rev.g.labels,hn=SM().nounOf(rev.h.name),gn=SM().nounOf(rev.g.name);
      var strata=rev.h.labels.map(function(l,j){return {label:l,a:100*rev.N[0][j]/rev.D[0][j],b:100*rev.N[1][j]/rev.D[1][j],wa:100*rev.D[0][j]/rev.TD[0],wb:100*rev.D[1][j]/rev.TD[1],n:[rev.N[0][j],rev.N[1][j]],d:[rev.D[0][j],rev.D[1][j]]}});
      var big=function(side){var key=side?"wb":"wa";return strata.slice().sort(function(x,y){return y[key]-x[key]})[0]},b0=big(0),b1=big(1),R2=function(sx,side){return side?sx.b:sx.a};
      reject(X,Lg[go]+" does better than "+Lg[gi]+" ("+pc(rev.P[go])+" against "+pc(rev.P[gi])+")","Inside every "+hn+" the order is the other way round; the overall gap comes from which "+nounP(hn,2)+" each "+gn+" mostly holds.","pooled_comparison_hides_reversal");
      var tblR={head:[rev.h.name,Lg[0],Lg[1]],rows:strata.map(function(sx){return [sx.label,show(sx.n[0])+" of "+show(sx.d[0])+" ("+pc(sx.a)+")",show(sx.n[1])+" of "+show(sx.d[1])+" ("+pc(sx.b)+")"]}).concat([["All",show(rev.TN[0])+" of "+show(rev.TD[0])+" ("+pc(rev.P[0])+")",show(rev.TN[1])+" of "+show(rev.TD[1])+" ("+pc(rev.P[1])+")"]])};
      return finish(X,{id:"book|rate|"+num.name+"|"+den.name,score:88,title:cap(nn)+" of "+dn+" by "+gn+" and "+hn,cols:[num.name,den.name,rev.g.name,rev.h.name],facts:{rate_pct:r0,numerator:tn,denominator:td,reversal:true},
        chart:{type:"hbar",items:Lg.map(function(l,i){return {label:l,value:rev.P[i]}}),fmt:pf},
        book:{q:"rate_and_mix",line:cap(nn)+" \u00f7 "+dn+" by "+gn+", "+hn+" by "+hn,scope:"All rows",controls:[],initial:"observed",
          states:{observed:{kind:"observed",fig:pc(rev.P[gi]),figCap:Lg[gi]+", all "+nounP(hn,2)+"; "+Lg[go]+" "+pc(rev.P[go]),
            head:Lg[gi]+" is ahead of "+Lg[go]+" at every "+hn+", yet behind overall: *"+pc(rev.P[gi])+"* "+nn+" against "+pc(rev.P[go])+".",
            deck:list(strata.slice(0,4).map(function(sx){return sx.label+" "+pc(R2(sx,gi))+" against "+pc(R2(sx,go))}))+", "+Lg[gi]+" first. The order turns over because of the mix: "+pc(b0.wa)+" of "+Lg[0]+"\u2019s "+dn+" are "+b0.label+", and "+pc(b1.wb)+" of "+Lg[1]+"\u2019s are "+b1.label+". Over all rows, "+pc(r0)+" "+nn+" ("+show(tn)+" of "+show(td)+").",
            ledger:strata.slice(0,6).map(function(sx){return [sx.label,Lg[0]+" "+pc(sx.a)+" \u00b7 "+Lg[1]+" "+pc(sx.b),signed(sx.b-sx.a,{t:"number"},1)+" pts"]}).concat([["All "+dn,Lg[0]+" "+pc(rev.P[0])+" \u00b7 "+Lg[1]+" "+pc(rev.P[1]),signed(rev.P[1]-rev.P[0],{t:"number"},1)+" pts"]]),
            plate:{groups:strata.map(function(sx){return {label:sx.label,a:sx.a,b:sx.b,wa:sx.wa,wb:sx.wb}}),pooled:{a:rev.P[0],b:rev.P[1]},scenario:null,periods:[Lg[0],Lg[1]],mix:true,base:dn},
            numbers:{values:[[Lg[0],pc(rev.P[0],2)],[Lg[1],pc(rev.P[1],2)],["All rows",pc(r0,2)]],table:tblR}}},
          plate:{type:"tracks",stock:"plum",caption:"Fine tracks are each "+hn+", from "+Lg[0]+" to "+Lg[1]+"; the heavy track is all "+dn+" together. The bands show how each "+gn+"\u2019s "+dn+" split."},
          plan:{question:"rate_and_mix",factKeys:["rate.all","rate.g0","rate.g1"],group:rev.h.name,renderer:"rate_tracks_with_mix_bands",domain:"zero_to_100_percent_shared",annotation:"pooled_track_against_group_tracks",action:null,fallback:"group_rates_without_pooled_line"},
          facts:[fact("rate.all",cap(nn)+" of "+dn,r0,pc(r0)),fact("rate.g0",Lg[0],rev.P[0],pc(rev.P[0])),fact("rate.g1",Lg[1],rev.P[1],pc(rev.P[1]))].concat(strata.map(function(sx,j){return fact("rate.s"+j+".0",sx.label+", "+Lg[0],sx.a,pc(sx.a))})).concat(strata.map(function(sx,j){return fact("rate.s"+j+".1",sx.label+", "+Lg[1],sx.b,pc(sx.b))})),
          numbers:{formula:"Rate = sum of "+q(num.name)+" \u00f7 sum of "+q(den.name)+", within each "+hn+" and over all rows.",period:"All rows",comparison:Lg[0]+" against "+Lg[1]+", "+hn+" by "+hn+" and overall",caveat:"The overall order reflects the mix of "+nounP(hn,2)+" as well as the rates."},
          why:{reason:"Inside every "+hn+" "+Lg[gi]+" has the higher rate, yet overall "+Lg[go]+" does, so the overall comparison alone would mislead.",alternative:"Comparing only the overall rates would put "+Lg[go]+" ahead, "+pc(rev.P[go])+" to "+pc(rev.P[gi])+".",limit:"The sheet does not say why each "+gn+" holds a different mix of "+nounP(hn,2)+".",invalid:"If the "+nounP(hn,2)+" are not comparable groups, the "+hn+"-by-"+hn+" view carries less weight."}}});
    }
    return finish(X,{id:"book|rate|"+num.name+"|"+den.name,score:80,title:cap(nn)+" of "+dn,cols:[num.name,den.name].concat(dim?[dim.name]:[]),facts:{rate_pct:r0,numerator:tn,denominator:td},
      chart:items.length?{type:"hbar",items:items.map(function(x){return {label:x.label,value:x.value}}),fmt:pf}:null,
      book:{q:"share_of_whole",line:cap(nn)+" \u00f7 "+dn,scope:"All rows",controls:[],initial:"all",states:{all:{kind:"observed",fig:pc(r0),figCap:nn+" of "+dn,head:"*"+pc(r0)+"* "+nn+": "+show(tn)+" of "+show(td)+" "+dn+".",
        deck:items.length>1?list(items.slice(0,4).map(function(x){return x.label+" "+pc(x.value)+" ("+show(x.num)+" of "+show(x.n)+")"}))+".":"",ledger:items.slice(0,6).map(function(x){return [x.label,show(x.num)+" of "+show(x.n),pc(x.value)]}),
        plate:{items:items.map(function(x){return {label:x.label,value:x.value,n:x.n}}),ref:{value:r0,label:"all "+pc(r0)},fmt:pf,zero:true,max:100},numbers:{values:[[cap(nn),show(tn)],[cap(dn),show(td)],["Rate",pc(r0,2)]]}}},
        plate:{type:"dots",stock:"plum",caption:"Each track runs from zero to 100%."},plan:{question:"share_of_whole",factKeys:["rate.all"],group:dim?dim.name:null,renderer:"ordered_dots",domain:"zero_to_100",fallback:"rate_table"},
        facts:[fact("rate.all",cap(nn)+" of "+dn,r0,pc(r0))],numbers:{formula:"Rate = sum of "+q(num.name)+" \u00f7 sum of "+q(den.name)+".",period:"All rows",comparison:dim?"Groups against the overall rate":"None",caveat:"Small groups can swing widely."},
        why:{reason:q(num.name)+" never exceeds "+q(den.name)+", so the pair reads as a rate.",alternative:"Averaging the row percentages would ignore how many cases each row holds.",limit:"One period only.",invalid:"If "+q(den.name)+" is not the base for "+q(num.name)+", the rate has no meaning."}}});
  }
  var Cn=timeCube(X,num,dim),Cd=timeCube(X,den,dim),k=Cn.D.length,ia=0,ib=k-1,la=T.label(Cn.D[ia]),lb=T.label(Cn.D[ib]),laL=T.label(Cn.D[ia],true),lbL=T.label(Cn.D[ib],true);
  var G=[],NA=0,DA=0,NB=0,DB=0;
  dim.labels.forEach(function(l,i){var da=Cd.v[ia][i],db=Cd.v[ib][i],na=Cn.v[ia][i],nb=Cn.v[ib][i];NA+=na;DA+=da;NB+=nb;DB+=db;G.push({label:l,na:na,da:da,nb:nb,db:db,a:da>0?100*na/da:null,b:db>0?100*nb/db:null})});
  if(!(DA>0)||!(DB>0))return null;
  G.forEach(function(g){g.wa=100*g.da/DA;g.wb=100*g.db/DB;g.d=g.a!=null&&g.b!=null?g.b-g.a:null});
  var PA=100*NA/DA,PB=100*NB/DB,dP=PB-PA,comp=G.filter(function(g){return g.d!=null}),allUp=comp.length>1&&comp.every(function(g){return g.d>=0})&&comp.some(function(g){return g.d>0}),allDown=comp.length>1&&comp.every(function(g){return g.d<=0})&&comp.some(function(g){return g.d<0});
  var reversal=(allUp&&dP<0)||(allDown&&dP>0),canHold=G.every(function(g){return g.da===0||g.b!=null}),old=0,canMove=G.every(function(g){return g.db===0||g.a!=null}),neu=0;
  if(canHold)G.forEach(function(g){if(g.da>0)old+=g.wa/100*g.b});
  if(canMove)G.forEach(function(g){if(g.db>0)neu+=g.wb/100*g.a});
  var unw=function(key){var s=0,c=0;G.forEach(function(g){if(g[key]!=null){s+=g[key];c++}});return c?s/c:NaN},ua=unw("a"),ub=unw("b");
  reject(X,"An average of the row rates ("+pc(ua)+" to "+pc(ub)+")","Averaging percentages ignores how many cases sit behind each one; the rate is "+rel.num+" \u00f7 "+rel.den+" over all rows.","rate_averaged_without_weights");
  var dnoun=SM().nounOf(dim.name),both=comp.length===2?"Both "+nounP(dnoun,2):"Every "+dnoun,shift=G.slice().sort(function(x,y){return Math.abs(y.wb-y.wa)-Math.abs(x.wb-x.wa)})[0];
  var grpText=list(comp.slice(0,4).map(function(g){return g.label+" went from "+pc(g.a)+" to "+pc(g.b)})),mixText=shift.label+" went from "+pc(shift.wa)+" to "+pc(shift.wb)+" of "+dn;
  function plate(sc){return {groups:G.map(function(g){return {label:g.label,a:g.a,b:g.b,wa:g.wa,wb:g.wb}}),pooled:{a:PA,b:PB},scenario:sc==="rates"?{value:neu,label:"old rates "+pc(neu),hold:"rates"}:sc?{value:old,label:"old mix "+pc(old),hold:"mix"}:null,periods:[la,lb],mix:true,base:dn}}
  var tbl={head:[dim.name,la+" "+rel.num,la+" "+rel.den,la+" rate",lb+" "+rel.num,lb+" "+rel.den,lb+" rate"],rows:G.map(function(g){return [g.label,show(g.na),show(g.da),g.a==null?"n/a":pc(g.a,2),show(g.nb),show(g.db),g.b==null?"n/a":pc(g.b,2)]}).concat([["All",show(NA),show(DA),pc(PA,2),show(NB),show(DB),pc(PB,2)]])};
  var states={},controls=[];
  states.observed={kind:"observed",fig:pc(PB),figCap:nn+", "+lb,
    head:reversal?"The share "+nn+" "+(allUp?"rose":"fell")+" for "+(comp.length===2?"both "+nounP(dnoun,2):"every "+dnoun)+", yet "+up(dP,"rose","fell")+" overall from "+pc(PA)+" to *"+pc(PB)+"*.":"The share "+nn+" "+(Math.abs(dP)<.05?"held at":up(dP,"rose","fell")+" from "+pc(PA)+" to")+" *"+pc(PB)+"* between "+la+" and "+lb+".",
    deck:cap(grpText)+". "+(reversal?"The mix shifted: ":"")+cap(mixText)+".",
    ledger:G.slice(0,5).map(function(g){return [g.label,(g.a==null?"n/a":pc(g.a))+" "+ARROW+" "+(g.b==null?"n/a":pc(g.b)),g.d==null?"":signed(g.d,{t:"number"},1)+" pts"]}).concat([["All "+dn,pc(PA)+" "+ARROW+" "+pc(PB),signed(dP,{t:"number"},1)+" pts"]]),
    plate:plate(false),numbers:{values:[[laL,pc(PA,2)+" ("+show(NA)+" of "+show(DA)+")"],[lbL,pc(PB,2)+" ("+show(NB)+" of "+show(DB)+")"],["Change",signed(dP,{t:"number"},2)+" points"]],table:tbl}};
  if(canHold&&Math.abs(old-PB)>=.05){
    states.oldmix={kind:"scenario",fig:pc(old),figCap:"at the "+la+" mix",
      head:"At "+laL+"\u2019s mix and "+lbL+"\u2019s rates, the share "+nn+" would be *"+pc(old)+"*, not "+pc(PB)+".",
      deck:"Each "+dnoun+" keeps its "+lb+" rate; only the weights are held at "+la+" ("+list(G.map(function(g){return pc(g.wa)+" "+g.label}))+"). The observed "+pc(PB)+" stays marked as the reference.",
      ledger:G.slice(0,5).map(function(g){return [g.label,pc(g.wa)+" \u00d7 "+(g.b==null?"n/a":pc(g.b)),g.b==null?"":pc(g.wa/100*g.b,2)]}).concat([["Old mix, new rates","",pc(old,2)]]),
      plate:plate(true),numbers:{values:[["Old mix, new rates",pc(old,2)],["Observed",pc(PB,2)],["Difference",signed(old-PB,{t:"number"},2)+" points"]],table:tbl}};
    controls.push({id:"mix",label:"Challenge",options:[{id:"observed",label:"As observed"},{id:"oldmix",label:"Keep the old mix"}],value:"observed"});
    /* the other half of the same decomposition: the mix moves first, at the earlier rates. A distinct scenario with its own label. */
    if(canMove&&Math.abs(neu-PA)>=.05){
      states.newmix={kind:"scenario",fig:pc(neu),figCap:"at the "+la+" rates",
        head:"At "+lbL+"\u2019s mix and "+laL+"\u2019s rates, the share "+nn+" would be *"+pc(neu)+"*, not "+pc(PB)+".",
        deck:"Each "+dnoun+" keeps its "+la+" rate; only the weights move to "+lb+" ("+list(G.map(function(g){return pc(g.wb)+" "+g.label}))+"). The mix alone takes the share from "+pc(PA)+" to "+pc(neu)+"; the rates then lift it to the observed "+pc(PB)+".",
        ledger:G.slice(0,5).map(function(g){return [g.label,pc(g.wb)+" \u00d7 "+(g.a==null?"n/a":pc(g.a)),g.a==null?"":pc(g.wb/100*g.a,2)]}).concat([["New mix, old rates","",pc(neu,2)]]),
        plate:plate("rates"),numbers:{values:[["New mix, old rates",pc(neu,2)],["Observed",pc(PB,2)],["Difference",signed(neu-PB,{t:"number"},2)+" points"]],table:tbl}};
      controls[0].options.push({id:"newmix",label:"Keep the old rates"})}
  }
  return finish(X,{id:"book|rate|"+num.name+"|"+den.name,score:reversal?90:82,title:cap(nn)+" of "+dn+", "+la+" to "+lb,cols:[num.name,den.name,dim.name,T.name],
    facts:{rate_first_pct:PA,rate_last_pct:PB,change_points:dP,old_mix_rate_pct:canHold?old:null,new_mix_old_rates_pct:canMove?neu:null,reversal:reversal},
    chart:{type:"slope",items:G.filter(function(g){return g.a!=null&&g.b!=null}).map(function(g){return {label:g.label,a:g.a,b:g.b}}).concat([{label:"All "+dn,a:PA,b:PB,hi:true}]),aLabel:la,bLabel:lb},
    book:{q:"mix_or_rate",line:cap(nn)+" \u00f7 "+dn+" by "+T.unit,scope:la+" "+ARROW+" "+lb,controls:controls,states:states,initial:"observed",
      plate:{type:"tracks",stock:"plum",caption:"Fine tracks are each "+dnoun+"; the heavy track is all "+dn+" together. The bands show how the "+dn+" split."},
      plan:{question:"mix_or_rate",factKeys:["rate.first","rate.last","rate.oldmix"],group:dim.name,renderer:"rate_tracks_with_mix_bands",domain:"zero_to_100_percent_shared",annotation:reversal?"pooled_track_against_group_tracks":"pooled_track",action:controls.length?"hold_earlier_weights":null,fallback:"group_rates_without_pooled_line"},
      facts:[fact("rate.first","Share "+nn+", "+la,PA,pc(PA),{periods:[la]}),fact("rate.last","Share "+nn+", "+lb,PB,pc(PB),{periods:[lb]})].concat(canHold?[fact("rate.oldmix","Share "+nn+" at the "+la+" mix",old,pc(old),{periods:[la,lb],scenario:true})]:[]).concat(canMove?[fact("rate.newmix","Share "+nn+" at the "+la+" rates",neu,pc(neu),{periods:[la,lb],scenario:true})]:[]),
      numbers:{formula:"Share "+nn+" = sum of "+q(num.name)+" \u00f7 sum of "+q(den.name)+", for each date. Old-mix scenario = sum over "+nounP(dnoun,2)+" of ("+la+" share of "+dn+" \u00d7 "+lb+" rate). Old-rates scenario = sum of ("+lb+" share \u00d7 "+la+" rate).",period:laL+" and "+lbL,comparison:"First date against the last, pooled and by "+dnoun,
        caveat:"This is a descriptive comparison. It shows that the mix moved, not why."},
      why:{reason:reversal?"Every group moved one way and the total moved the other: the sign of the pooled change differs from every comparable group.":"The pooled rate and the group rates can tell different stories when the mix moves.",
        alternative:"The simple average of the group rates moves from "+pc(ua)+" to "+pc(ub)+", which hides the shift in weights.",limit:"Two dates only; the groups must be the same kinds of cases at both.",invalid:"If the groups changed definition between dates, the weights are not comparable."}}});
}

/* ---------------- 5. rates given without their counts ---------------- */
function qStated(X,m){
  var T=X.sem.time,dim=entityDim(X);if(!T||T.distinct.length<2||!dim||X.sem.grain.kind!=="panel")return null;
  var C=timeCube(X,m,dim),k=C.D.length,la=T.label(C.D[0]),lb=T.label(C.D[k-1]),nm=S().ph(m.name),dnoun=SM().nounOf(dim.name);
  var G=dim.labels.map(function(l,i){var ha=C.n[0][i]>0,hb=C.n[k-1][i]>0;return {label:l,a:ha?C.v[0][i]:null,b:hb?C.v[k-1][i]:null}}).filter(function(g){return g.a!=null&&g.b!=null});
  if(!G.length)return null;G.forEach(function(g){g.d=g.b-g.a});
  var ua=0,ub=0;G.forEach(function(g){ua+=g.a;ub+=g.b});ua/=G.length;ub/=G.length;
  reject(X,"An overall "+nm+" of "+pc(ub)+" (up from "+pc(ua)+")","It would average percentages without the counts behind them; the sheet has no column for the number of cases.","rate_without_denominator");
  var same=G.every(function(g){return Math.abs(g.d-G[0].d)<1e-9}),dirUp=G.every(function(g){return g.d>0}),dirDown=G.every(function(g){return g.d<0}),both=G.length===2?"Both "+nounP(dnoun,2):"All "+G.length+" "+nounP(dnoun,2);
  var head=(dirUp||dirDown)?both+" "+up(dirUp?1:-1,"rose","fell")+(same?" *"+show(Math.abs(G[0].d),{t:"number"},1)+" points*":"")+", but an overall "+nm+" *cannot be computed*.":"The "+nm+" moved differently by "+dnoun+", and an overall rate *cannot be computed*.";
  var tbl={head:[dim.name,la,lb,"Change"],rows:G.map(function(g){return [g.label,pc(g.a,2),pc(g.b,2),signed(g.d,{t:"number"},2)+" pts"]})};
  return finish(X,{id:"book|rates|"+m.name,score:83,title:S().nice(m.name)+" by "+dnoun,cols:[m.name,dim.name,T.name],facts:{groups:G.length},
    chart:{type:"slope",items:G.map(function(g){return {label:g.label,a:g.a,b:g.b}}),aLabel:la,bLabel:lb},
    book:{q:"rates_without_weights",line:S().nice(m.name)+" by "+dnoun+", never averaged",scope:la+" "+ARROW+" "+lb,controls:[],initial:"all",carry:"How many cases sit behind each rate, by "+dnoun+" and "+T.unit+"?",states:{all:{kind:"observed",fig:same?signed(G[0].d,{t:"number"},1)+" pts":String(G.length),figCap:same?"each "+dnoun:nounP(dnoun,G.length)+", no overall rate",head:head,
      deck:cap(list(G.slice(0,4).map(function(g){return g.label+" went from "+pc(g.a)+" to "+pc(g.b)})))+". Without the number of cases behind each rate, the rows cannot be weighted into one figure.",
      ledger:G.slice(0,6).map(function(g){return [g.label,pc(g.a)+" "+ARROW+" "+pc(g.b),signed(g.d,{t:"number"},1)+" pts"]}).concat([["Overall","not computed",""]]),
      plate:{groups:G.map(function(g){return {label:g.label,a:g.a,b:g.b}}),pooled:null,scenario:null,periods:[la,lb],mix:false},numbers:{values:G.map(function(g){return [g.label,pc(g.a,2)+" "+ARROW+" "+pc(g.b,2)]}),table:tbl}}},
      plate:{type:"tracks",stock:"plum",caption:"One track per "+dnoun+". There is no pooled track: the sheet does not give the counts."},
      plan:{question:"rates_without_weights",factKeys:G.map(function(g,i){return "rate.group."+i}),group:dim.name,renderer:"rate_tracks",domain:"zero_to_100_percent_shared",action:null,fallback:"rate_table",omitted:["pooled_track","mix_control"]},
      facts:G.map(function(g,i){return fact("rate.group."+i,g.label+" "+nm+", "+lb,g.b,pc(g.b),{periods:[lb]})}),
      numbers:{formula:"Each rate is shown as given. No overall rate: it needs the count of cases behind every row.",period:T.label(C.D[0],true)+" and "+T.label(C.D[k-1],true),comparison:"Each "+dnoun+" against itself",caveat:"The overall rate could rise, fall or stay flat depending on how the cases are split."},
      why:{reason:"The rates are real, but a population rate needs weights the sheet does not hold.",alternative:"A plain average of the rows ("+pc(ua)+" to "+pc(ub)+") assumes every row has the same number of cases.",limit:"Group sizes are unknown.",invalid:"Adding a column with the number of cases would allow an overall rate."}}});
}

/* ---------------- 6. a cumulative meter ---------------- */
function qMeter(X,m){
  var T=X.sem.time;if(!T)return null;
  var f=m.fmt,dp=m.dp,unit=m.unit.label&&!f.suffix&&f.t!=="currency"&&m.unit.kind!=="currency"?" "+m.unit.label:"",order=[],i;for(i=0;i<X.N;i++)if(T.t[i]===T.t[i]&&m.col.values[i]===m.col.values[i])order.push(i);
  order.sort(function(a,b){return T.t[a]-T.t[b]});if(order.length<2)return null;
  var pts=order.map(function(r){return {t:T.t[r],label:T.label(T.t[r]),v:m.col.values[r]}}),steps=[],use=0,resets=[],gaps=[],sumRead=0;
  pts.forEach(function(p){sumRead+=p.v});
  var gs=[];for(i=1;i<pts.length;i++)gs.push(pts[i].t-pts[i-1].t);var med=gs.slice().sort(function(a,b){return a-b})[Math.floor((gs.length-1)/2)];
  for(i=1;i<pts.length;i++){var d=pts[i].v-pts[i-1].v,gap=pts[i].t-pts[i-1].t>1.5*med,st={from:pts[i-1].label,to:pts[i].label,delta:d,kind:d<0?"reset":gap?"gap":"use"};
    if(d<0)resets.push({at:pts[i].label,from:pts[i-1].v,to:pts[i].v,prev:pts[i-1].label});else{use+=d;if(gap)gaps.push({from:pts[i-1].label,to:pts[i].label,delta:d,missing:Math.round((pts[i].t-pts[i-1].t)/med)-1})}
    steps.push(st)}
  var naive=pts[pts.length-1].v-pts[0].v,nm=S().ph(m.name),key=X.sem.ids.filter(function(c){return c._key&&c._key.distinct===1})[0],who=key?" on "+SM().nounOf(key.name)+" "+c0(key):"";
  function c0(c){return c.keys[order[0]]}
  reject(X,"A total of "+show(sumRead,f,dp)+unit,"It adds running totals: each reading already contains the ones before it.","cumulative_summed");
  if(resets.length)reject(X,"Last reading minus first ("+show(naive,f,dp)+unit+")","The reading falls from "+show(resets[0].from,f,dp)+" to "+show(resets[0].to,f,dp)+(T.kind==="date"?" on ":" at ")+resets[0].at+", so the two ends are not on one continuous count.","meter_discontinuity_ignored");
  /* a fall in a running total is a discontinuity. Nothing is assumed about it: not negative use, not when a reset happened,
     not the counter's limit, not a complete total. The reader is asked; until then the continuous runs stand on their own. */
  var r0=resets[0],drop=r0?r0.from-r0.to:0,AT=T.kind==="date"?" on ":" at ";
  var pick=resets.length?choice(X,{id:"reset:"+m.name,field:m.name,unit:m.unit.code,question:"The reading falls from "+show(r0.from,f,dp)+" to "+show(r0.to,f,dp)+AT+r0.at+". Was the counter reset, or did it roll over?",
    why:"A running total should never fall. A reset or a rollover would explain it; the sheet records neither.",
    options:[{id:"zero",label:"It was reset to zero",effect:"Counts the "+show(r0.to,f,dp)+unit+" read since the reset. The total is still a floor."},{id:"rollover",label:"It rolled over at its limit",effect:"Needs the counter\u2019s limit, which is not in the sheet."},{id:"unknown",label:"Not known",effect:"The runs stay separate and no total is given."}]}):null;
  var runs=[],cur={from:pts[0].label,to:pts[0].label,sum:0};steps.forEach(function(st){if(st.kind==="reset"){runs.push(cur);cur={from:st.to,to:st.to,sum:0}}else{cur.sum+=st.delta;cur.to=st.to}});runs.push(cur);
  var after=0;if(pick==="zero")resets.forEach(function(r){after+=r.to});
  var total=use+after,floor=resets.length>0,first=pts[0].label,last=pts[pts.length-1].label,U=f.suffix?"":m.unit.label||"units",counted=resets.length===0||pick==="zero";
  var runText=list(runs.map(function(r){return show(r.sum,f,dp)})),gapText=gaps.length?"Nothing was recorded between "+gaps[0].from+" and "+gaps[0].to+"; the "+show(gaps[0].delta,f,dp)+unit+" across that gap cannot be placed in time.":"";
  var head,fig,figCap,deck;
  var TK=meterTalk(m),span9=", "+first+" to "+last;
  if(!resets.length){head=TK.metered?"*"+show(total,f,dp)+unit+"*"+TK.of+" passed the meter between "+first+" and "+last+".":cap(TK.name)+" rose *"+show(total,f,dp)+unit+"* between "+first+" and "+last+".";fig=show(total,f,dp);figCap=TK.metered?((TK.what?"of "+TK.what:U)+" used").trim()+span9:"rise in "+TK.name+span9;
    deck=gapText||"It went from "+show(pts[0].v,f,dp)+" to "+show(pts[pts.length-1].v,f,dp)+" over "+pts.length+" readings"+(steps.length>=3?"; the most between two readings was "+show(steps.reduce(function(a,b){return Math.max(a,b.delta)},0),f,dp):"")+"."}
  else if(pick==="zero"){head=TK.metered?"At least *"+show(total,f,dp)+unit+"*"+TK.of+" passed the meter between "+first+" and "+last+".":cap(TK.name)+" rose by at least *"+show(total,f,dp)+unit+"* between "+first+" and "+last+".";fig="\u2265 "+show(total,f,dp);figCap=TK.metered?(U+" counted"+span9).trim():"rise in "+TK.name+span9;
    deck="You confirmed a reset to zero before "+r0.at+", so the "+show(r0.to,f,dp)+unit+" read since then is counted with the runs of "+runText+". Whatever passed between "+r0.prev+" and the reset is not in the sheet, so the figure is a floor. "+gapText}
  else{head="The reading rose *"+show(runs[0].sum,f,dp)+unit+"*, then read "+show(drop,f,dp)+" lower"+AT+r0.at+(runs.length===2?" and rose "+show(runs[1].sum,f,dp)+" more":"")+"; the sheet does not explain the drop.";
    fig=runs.slice(0,3).map(function(r){return show(r.sum,f,dp)}).join(" + ");figCap=(U+" in ").trim()+" "+nWord(runs.length).toLowerCase()+" continuous runs; no total across the drop";
    deck="The fall from "+show(r0.from,f,dp)+" to "+show(r0.to,f,dp)+" is not counted as negative use, and no reset time, counter limit or complete total is assumed"+(pick==="rollover"?". You said the counter rolled over; its limit is needed to count across the drop. ":pick==="unknown"?". You said the cause is not known. ":". ")+gapText}
  var readAs=function(st){return st.kind==="reset"?"drop, unexplained":st.kind==="gap"?"rise across a gap":"rise"};
  var tbl={head:[T.name,m.name,"Step","Read as"],rows:pts.map(function(p,j){var st=j?steps[j-1]:null;return [p.label,show(p.v,f,dp),st?signed(st.delta,f,dp):"",st?readAs(st):"first reading"]})};
  var led=steps.map(function(st){return [st.from+" "+ARROW+" "+st.to,st.kind==="reset"?"drop, unexplained":st.kind==="gap"?"gap":"",st.kind==="reset"?"reads "+show(-st.delta,f,dp)+" lower":signed(st.delta,f,dp)]}).slice(0,7);
  led.push(counted?[TK.metered?"Use counted":"Rise in all","",(floor?"\u2265 ":"")+show(total,f,dp)]:["Continuous runs","no total across the drop",runText]);
  return finish(X,{id:"book|meter|"+m.name,score:85,title:S().nice(m.name)+who,cols:[m.name,T.name],facts:{rises:use,use:counted?total:null,floor:floor,discontinuities:resets.length,gaps:gaps.length,readings:pts.length,first_run:runs[0].sum,last_run:runs[runs.length-1].sum,drop:drop||null},
    chart:{type:"line",labels:pts.map(function(p){return p.label}),values:pts.map(function(p){return p.v}),fmt:f,zero:true},
    book:{q:"use_from_meter",line:counted?(TK.metered?"Use":"The rise")+" taken from differences between readings":"Rises counted run by run; the drop is left open",scope:first+" to "+last+(T.day?", "+T.day:""),ask:resets.length&&pick==null?"reset:"+m.name:null,controls:[],initial:"all",
      carry:resets.length&&pick!=="zero"?"Was the counter reset or did it roll over"+AT+r0.at+", and what is its limit?":null,
      states:{all:{kind:"observed",fig:fig,figCap:figCap,head:head,deck:deck.trim(),ledger:led,
      plate:{points:pts,steps:steps,unit:m.unit.label||"",total:total,floor:floor,fmt:f,dp:dp,dropLabel:pick==="zero"?"reset to zero":"drop of "+show(drop,f,dp),dropNote:pick==="zero"?"as confirmed":"unexplained",foot:counted?null:["Continuous runs",runText+(m.unit.label?" "+m.unit.label:"")]},
      numbers:{values:(counted?[["Use counted",(floor?"at least ":"")+show(total,f,dp)+unit]]:runs.map(function(r,k){return ["Run "+(k+1)+", "+r.from+" to "+r.to,show(r.sum,f,dp)+unit]})).concat([["Readings",String(pts.length)],["Falls in the reading",String(resets.length)],["Gaps",String(gaps.length)]]),table:tbl}}},
      plate:{type:"meter",stock:"navy",caption:"Readings at their true times. Each step is the difference between two readings; a fall is marked, never counted as negative use."},
      plan:{question:"use_from_meter",factKeys:counted?["meter.use"]:["meter.run.0","meter.run.1"],renderer:"reading_steps_on_time",domain:"time_true_spacing",annotation:"discontinuity_and_gap",action:null,fallback:"step_table"},
      facts:counted?[fact("meter.use","Use counted",total,show(total,f,dp)+unit,{periods:[first,last],floor:floor})]:runs.map(function(r,k){return fact("meter.run."+k,"Run "+(k+1),r.sum,show(r.sum,f,dp)+unit,{periods:[r.from,r.to]})}).concat([fact("meter.drop","Fall in the reading",drop,show(drop,f,dp),{periods:[r0.prev,r0.at]})]),
      numbers:{formula:"Each rise between consecutive readings is use. A fall is marked as a discontinuity: it is not subtracted, and nothing is added across it"+(pick==="zero"?" except the reading after the confirmed reset.":"."),period:first+" to "+last+(T.day?", "+T.day:""),comparison:"Each reading against the one before",
        caveat:resets.length?"What passed between "+r0.prev+" and "+r0.at+" is not in the sheet, so no complete total can be given.":"Use between readings is not located within the interval."},
      why:{reason:(m.status==="confirmed"?"You confirmed that "+q(m.name)+" is a running total":"The header marks a running total ("+m.evidence[0]+")")+", so use is the difference between readings, never their sum.",alternative:"Adding the readings gives "+show(sumRead,f,dp)+"; last minus first gives "+show(naive,f,dp)+". Neither is use.",limit:resets.length?"The fall in the reading is unexplained, so the runs cannot be joined into one total without more information.":"Timing inside each interval is unknown.",invalid:"If the readings are per-interval amounts rather than a running total, they should be added."}}});
}

/* readings set side by side keep the same number of decimals */
function fixed(f){return f&&f.t==="number"?Object.assign({},f,{fixed:true}):f}
/* "A", "A and B", "A, B and 3 more": every row level with the first (end 1) or the last (end -1) of a sorted list, so that a tie is not told as one winner */
function level(rows,end,val){val=val||function(r){return r.value};var at=val(end<0?rows[rows.length-1]:rows[0]),t=rows.filter(function(r){return Math.abs(val(r)-at)<=1e-9*Math.max(1,Math.abs(at))}).map(function(r){return r.label}).filter(function(l,i,a){return a.indexOf(l)===i});return {n:t.length,labels:t,text:t.length<=3?list(t):list(t.slice(0,2).concat([(t.length-2)+" more"]))}}
EA.book={_p:{level:level,metered:metered,meterTalk:meterTalk,fixed:fixed,dpA:dpA,isMoney:isMoney,digits:digits,points:points,show:show,signed:signed,pc:pc,pcs:pcs,pc0:pc0,q:q,cap:cap,list:list,clip:clip,plain:plain,hash:hash,nounP:nounP,nWord:nWord,mName:mName,mTitle:mTitle,dp2:dp2,up:up,asDim:asDim,entityDim:entityDim,timeCube:timeCube,cubeOf:cubeOf,matchUp:matchUp,coverage:coverage,ON:ON,DURING:DURING,UNIT:UNIT,sumAll:sumAll,groupSums:groupSums,
  finish:finish,reject:reject,choice:choice,fact:fact,MINUS:MINUS,ARROW:ARROW,DAY:DAY,KIND:KIND},
  Q:{balance:qBalance,flow:qFlow,ask:qAsk,rate:qRate,stated:qStated,meter:qMeter}};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
