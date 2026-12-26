/* Skive A engine: the book, part four (the plain first answer). Second edition.
   Most sheets want the same opening: one figure for the column that matters, worked out the way its meaning allows, then the figure that
   naturally goes with it. An amount is added over every row. A level is read on the latest date. A meter is differenced. A rate is weighted
   by what it is a rate of. A reading is averaged. This file works out that figure for every column, ranks the columns, and builds the pages
   that state it: a total over the whole sheet, a share with both its parts, a rate weighted by its base, answers to a survey, the bottom line
   of a statement, and the rows that cross a limit the sheet itself sets.
   Nothing here knows a file name, a subject, a row count or an expected answer.
   Load order: stats.js, ingest.js, analyze.js, insights.js, recipes.js, semantics.js, book.js, pages.js, opening.js, everyday.js, compose.js, engine.js. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var P=EA.book._p,Q=EA.book.Q;
function SM(){return EA.semantics}
function S(){return EA.stats}
var show=P.show,signed=P.signed,pc=P.pc,q=P.q,cap=P.cap,list=P.list,clip=P.clip,nounP=P.nounP,nWord=P.nWord,mName=P.mName,mTitle=P.mTitle,up=P.up,entityDim=P.entityDim,
  sumAll=P.sumAll,groupSums=P.groupSums,finish=P.finish,reject=P.reject,fact=P.fact,cubeOf=P.cubeOf,ON=P.ON,DURING=P.DURING,UNIT=P.UNIT,DAY=P.DAY;
function norm(s){return SM().norm(s)}
function n0(x){return x.toLocaleString("en-US")}
function lower(s){return S().ph(s)}
function money(m){return !!m.cash||m.col.type==="currency"||!!(m.unit&&m.unit.kind==="currency")}
/* amounts of money are shown to the penny when any row has pence; other figures keep the decimals the rows have */
function dpT(m){return money(m)&&!(m.fmt&&m.fmt.scale)?(m.dp?2:0):m.dp||0}
function dpA(m){if(money(m))return P.dpA(m);return (m.dp||0)>=2?Math.min(4,m.dp):(m.dp||0)+1}
/* percentages: one decimal, or as many as the sheet uses; two when the figure is below one */
function dpP(m,v){var d=Math.max(1,(m&&m.dp)||0);return v&&Math.abs(v)<1?Math.max(2,d):Math.min(d,2)}
function flat(m){var s=m.col.stats;return !!(s&&s.min===s.max)}

/* ---------------- words ---------------- */
function singular(w){return /ies$/.test(w)?w.replace(/ies$/,"y"):/(ch|sh|x|ss)es$/.test(w)?w.replace(/es$/,""):w.replace(/s$/,"")}
/* what one row is called, when the sheet says so: its own key ("Job"), or a tab that names what it lists ("Bookings") */
function rowNoun(X){
  var g=X.sem.grain;if((g.kind==="record"||g.kind==="entity")&&g.noun&&!/^(row|record|answer|reference)$/.test(g.noun))return g.noun;
  var t=X.sem.tab?norm(X.sem.tab):"";
  if(/^(rows|record|lines)$/.test(g.kind)&&/^[a-z]{4,14}s$/.test(t)&&!/(ss|us|is)$|^(totals|notes|sales|details|figures|results|accounts|costs|expenses|takings|finances|statistics|news|series|earnings|savings|goods|works|premises|contents|minutes|hours)$/.test(t))return singular(t);
  return null}
function rowsText(X,n){return n0(n)+" "+nounP(rowNoun(X)||"row",n)}
/* the stretch of time the rows cover, with its year said once */
function span(X){
  var T=X.sem.time;if(!T||T.kind==="clock")return null;
  var D=T.distinct,a=D[0],z=D[D.length-1],M=SM().MONTHS,A=new Date(a),Z=new Date(z),one=A.getUTCFullYear()===Z.getUTCFullYear(),noY=!!(T.noYear||X.read&&X.read.wide&&X.read.wide.noYear),w=T.weekly?(T.weekEnd?"the week to ":"the week of "):"",la,lz;
  if(T.periodic||T.yearly||T.quarterly||T.named){la=T.label(a);lz=T.label(z);return {a:la,z:lz,text:" from "+la+" to "+lz,short:la+" to "+lz}}
  var f=function(d,y){return M[d.getUTCMonth()]+(T.monthly?(y?" "+d.getUTCFullYear():""):" "+d.getUTCDate()+(y?", "+d.getUTCFullYear():""))};
  la=f(A,!one&&!noY);lz=f(Z,!noY);
  if(Math.floor(a/DAY)===Math.floor(z/DAY))return {a:lz,z:lz,text:" on "+lz,short:lz};
  return {a:la,z:lz,text:(T.monthly||T.weekly?" from "+w+la+" to "+w+lz:" between "+la+" and "+lz),short:la+" to "+lz}}
/* "9,101 kg of cheese", "16,382 visitors", or null when the header cannot follow a number ("Total in", "Fare") */
/* names that say nothing about what was counted: the figure is said on its own */
var IN_ALL=/^(value|values|amount|amounts|amt|all|total|sum|figure|figures|number|(this|last|the) (day|week|month|quarter|year|period)('s)?( total)?)$/;
var PAST=/\b(out|in|off|up|down|sold|sent|laid|used|made|lost|built|cut|fed|spent|paid|caught|drawn|run|driven|flown|grown|taken|given|sown|shipped|baked)$|[a-z]{2,}[^e\W]ed$/;
var BARE=/^(qty|quantity|amount|amt|volume|number|count|value|cost|spend|spending|income|revenue|turnover|usage|consumption|total|sum|size|weight|net|gross|area|distance|length)$/;
function said(m,v){
  var u=m.unit||{},nm=mName(m),s=show(v,m.fmt,dpT(m));if(!m.nameless&&IN_ALL.test(norm(nm)))return "*"+s+"* in all";if(money(m)||m.nameless||BARE.test(norm(nm)))return null;
  if(/\b(total|number|count|sum|no)\b/.test(nm)||/^(in|on|at|to|from|for)\b/.test(nm))return null;
  if((u.kind==="quantity"||u.kind==="energy")&&u.abbr&&u.bare&&norm(u.bare)!==norm(u.label))return "*"+s+"* "+(PAST.test(nm.split(" ")[0])?"":"of ")+nm;
  if(S().isPlural(nm)||/^(pax|people|children|staff|milk|rain|feed|honey|cattle|sheep)$/.test(nm))return "*"+s+"* "+nm;
  return null}

/* ---------------- periods of a readable length ---------------- */
/* Days are gathered into weeks or months so that a long log can be read at a glance; the sheet's own months, quarters or numbered weeks stay as
   they are. A first or last period that the rows only partly cover is marked, so it is never compared as if it were whole. */
function buckets(X){
  if(X._bk!==undefined)return X._bk;
  var T=X.sem.time;if(!T||T.kind==="clock"||!T.t)return X._bk=null;
  var D=T.distinct,n=D.length,own=!!(T.periodic||T.yearly||T.quarterly||T.monthly||T.named||(T.weekly&&n<=26)),days=(D[n-1]-D[0])/DAY,M=SM().MONTHS,L=SM().MONTHS_LONG,
    g=own?T.unit:days>=56?"month":days>=15?"week":"day",yrs=new Date(D[0]).getUTCFullYear()!==new Date(D[n-1]).getUTCFullYear(),out=[],at={},i,idx=new Int32Array(X.N).fill(-1);
  function key(t){
    if(own)return {k:t,s:t,e:t,l:T.label(t),L:T.label(t,true)};
    var d=new Date(t),y=d.getUTCFullYear(),m=d.getUTCMonth(),day=Math.floor(t/DAY);
    if(g==="month")return {k:y*12+m,s:Date.UTC(y,m,1),e:Date.UTC(y,m+1,1)-DAY,l:M[m]+(yrs?" "+y:""),L:L[m]+(yrs?" "+y:"")};
    if(g==="week"){var w=Math.floor((day+3)/7)*7-3,x=new Date(w*DAY);return {k:w,s:w*DAY,e:(w+6)*DAY,l:M[x.getUTCMonth()]+" "+x.getUTCDate(),L:"the week of "+L[x.getUTCMonth()]+" "+x.getUTCDate()}}
    return {k:day,s:day*DAY,e:day*DAY,l:M[m]+" "+d.getUTCDate(),L:L[m]+" "+d.getUTCDate()}}
  for(i=0;i<n;i++){var b=key(D[i]);if(at[b.k]==null){at[b.k]=out.length;out.push({label:b.l,long:b.L,start:b.s,end:b.e,first:D[i],last:D[i],set:{},days:0})}var o=out[at[b.k]],dd=Math.floor(D[i]/DAY);o.last=D[i];if(!o.set[dd]){o.set[dd]=1;o.days++}}
  for(i=0;i<X.N;i++){var t=T.t[i];if(t===t)idx[i]=at[key(t).k]}
  if(!own&&g!=="day"){var tol=Math.max(3,1.5*(T.step||DAY)/DAY),a=out[0],z=out[out.length-1];a.partial=(a.first-a.start)/DAY>tol;z.partial=(z.end-Math.floor(z.last/DAY)*DAY)/DAY>tol}
  return X._bk={grain:g,list:out,idx:idx,own:own}}
function bucketSums(X,m,B){var s=B.list.map(function(){return 0}),v=m.col.values;for(var i=0;i<X.N;i++)if(B.idx[i]>=0&&v[i]===v[i])s[B.idx[i]]+=v[i];return s}

/* ---------------- which column matters ---------------- */
var IN_WORD=/\b(revenue|sales|takings|turnover|income|payouts?|proceeds|raised|received|earned|earnings|charged|charge|invoiced?|billed|premium|donations?|hammer|till|paid out|fees collected|gifts?|grants?)\b/,
  OUT_WORD=/\b(cost|costs|spend|spent|spending|expenses?|paid|payments?|bought|purchases?|owed|due|arrears|debt|wages|salary|salaries)\b/,
  SIDE_WORD=/\b(tax|vat|gst|discounts?|fees?|commission|tips?|shipping|postage|deposits?|refunds?|cleaning|surcharges?|extras?|bar|free|complimentary|expected|low|high|estimate|reserve|previous|prior|last year|no.?shows?|late|errors?|rejects?|cancel\w*|breakages?|damaged|lost)\b/,
  /* what a logger says about itself, not about what it measures */
  DEVICE_WORD=/\b(battery|batt|signal|rssi|snr|voltage|firmware|uptime|sequence|seq)\b/,
  RESULT_WORD=/\b(net|profit|total|totals|overall|grand|result|all|combined|sum)\b/;
/* quantities counted in different units on different rows ("kg", "each", "m2"): never added together */
function mixed(X,m){
  if(m.kind!=="flow"&&m.kind!=="balance"&&m.kind!=="ambiguous"||money(m)||m.unit.code&&m.unit.kind==="quantity")return null;
  if(X._ud===undefined)X._ud=SM().unitDim?SM().unitDim(X.sem):null;
  if(!X._ud&&!X.sem.time&&/^(qty|quantity|no|number|how many|count|qty needed|quantity needed|need|needed|amount needed)$/.test(norm(m.name).replace(/[^a-z ]/g,"").trim())){
    if(X._il===undefined)X._il=X.sem.dims.filter(function(d){return /\b(item|items|description|material|materials|what|article|thing|part|ingredient|ingredients)\b/.test(norm(d.name))&&d.labels.length>=.9*X.N&&X.N>=4})[0]||null;
    if(X._il)return X._il}
  /* "Quantity" beside "Unit": the second column says what the first is counted in, whatever words it uses */
  if(!X._ud&&/^(qty|quantity|no|number|how many|used|usage|consumption)$/.test(norm(m.name).replace(/[^a-z ]/g,"").trim())){
    var at9=X.cols.indexOf(m.col),ub=[X.cols[at9+1],X.cols[at9-1]].filter(function(c){return c&&c.labels&&c.labels.length>1&&/^(units?|uom|unit of measure)$/.test(norm(c.name))})[0];if(at9>=0&&ub)return ub}
  return X._ud&&/\b(qty|quantity|amount|number|no|count|stock|in store|on hand|ordered|used|need|needed|have|required|size|level|pack)\b/.test(norm(m.name))?X._ud:null}
/* a level that ends within two parts in a hundred of where it began and never strayed far */
function steady(X,m){
  var T=X.sem.time;if(!T||T.distinct.length<5)return false;var C=cubeOf(X,m),tot=[],full=Math.max.apply(null,C.cover);C.v.forEach(function(r,a){if(C.cover[a]===full){var t=0;r.forEach(function(x){t+=x});tot.push(t)}});if(tot.length<5)return false;
  var lo=Math.min.apply(null,tot),hi=Math.max.apply(null,tot);return lo>0&&(hi-lo)/hi<=.03}
function importance(X,m){
  if(m._imp!==undefined)return m._imp;
  var n=norm((m.unit&&m.unit.bare)||m.name),ids=X.sem.identities||{},D=ids.derived||{},s={flow:40,balance:40,cumulative:34,power:34,ambiguous:30,separate:30,rate:20,offset:14,plan:8,commit:6,pending:6}[m.kind]||10,at=X.sem.measures.indexOf(m);
  if((X.config&&X.config.primary)===m.name)return m._imp=1000;
  if(m.limit||m.extremeOf)s-=30;if(flat(m))s-=30;
  if(money(m)&&/^(flow|balance|cumulative)$/.test(m.kind))s+=12;
  if(/^(flow|balance|cumulative|plan)$/.test(m.kind)){if(IN_WORD.test(n))s+=10;else if(OUT_WORD.test(n))s+=6;if(SIDE_WORD.test(n))s-=12;if(RESULT_WORD.test(n))s+=5}
  if(D[m.name])s+=D[m.name].type==="lag"?-30:D[m.name].type==="net"&&D[m.name].of.some(function(o){var y=X.sem.measure(o.name);return y&&y.kind==="plan"})?-16:8;   /* spent less budget is a check on the sheet, not what it is about */
  Object.keys(D).forEach(function(z){if(D[z].type!=="lag"&&D[z].of.some(function(o){return o.name===m.name}))s-=8});
  if(m.product)s+=5;if(ids.factor&&ids.factor[m.name])s-=2;
  if(X.read&&X.read.adds&&X.read.adds[m.name])s+=3;
  if(m.kind==="rate"){if(m.ratioOf)s+=4;if(m.property)s-=6;if(base(X,m)&&!m.priced)s+=base(X,m).kind==="balance"?26:6}
  if(X.sem.captions.some(function(t){var c=norm(t);return n.length>3&&c.indexOf(n)>=0}))s+=8;
  if(m.name===X.primary)s+=4;
  if(X.N)s-=20*Math.min(1,m.blanks/X.N);
  if(m.convertedFrom)s+=6;
  if(DEVICE_WORD.test(n))s-=12;
  if(mixed(X,m))s-=40;
  if(m.fixedEach||m.standing)s-=30;else if(m.kind==="balance"&&steady(X,m))s-=8;
  return m._imp=s-.5*Math.min(at,12)}
/* the column the sheet is about; null when no column holds figures that can be stated */
function mainMeasure(X){
  var best=null,ids=X.sem.identities||{},ms=X.sem.measures,run=ids.running&&ids.running.fresh?ids.running:null,
    cash=ms.some(function(m){return money(m)&&/^(flow|balance|cumulative|ambiguous|separate)$/.test(m.kind)})||ms.some(function(m){return money(m)&&m.kind==="rate"&&m.priced!==true&&/\b(price|paid|sold|fee|rent|salary)\b/.test(norm(m.name))&&!/\b(est|estimated?|guide|reserve|list|asking|rrp)\b/.test(norm(m.name))&&/^(record|entity)$/.test(X.sem.grain.kind)});
  ms.forEach(function(m){if(/^(commit|pending|offset)$/.test(m.kind))return;var s=importance(X,m);
    /* an estimate is what the sheet is about when it is the only money on it */
    if(m.kind==="plan"){if(cash||!money(m))return;s+=40}
    if(!best||s>best.s)best={m:m,s:s}});
  /* a running total only repeats the column it adds up */
  if(best&&run&&best.m.name===run.balance&&run.moves.length){var mv=X.sem.measure(run.moves[0].name);if(mv)best={m:mv,s:best.s}}
  return best}

/* ---------------- one proper figure for a column ---------------- */
/* What a rate is measured on. The rate's own header says what kind of count or quantity to look for; a column that merely shares the row
   is never used as a weight. */
var QTY=/\b(weight|net|gross|volume|vol|litres?|liters?|ltrs?|gallons?|tonnes?|tons?|kg|kgs|kilos?|lbs?|quantity|qty|milk|grain|load|delivered|batch|area|hectares?|acres?|ha)\b/,
  BASES=[
    [/\b(occupancy|occ|occupied|full|sold|filled|fill|utili[sz]ation|util|load factor)\b/,/\b(capacity|cap|seats?|spaces?|beds?|places|berths|rooms?|slots?|pitches|homes)\b/],
    [/\b(attendance|attended|attend|absence|absent|present)\b/,/\b(roll|pupils?|students?|enrol\w*|members?|staff|children|players|registered|possible)\b/],
    [/\b(moisture|moist|fat|protein|solids|sugar|starch|oil|ash|purity|abv|alcohol|salt|lactose|content)\b/,QTY,"quantity"],
    [/\b(aged?|65|over|under|owners?|owned|unemploy\w*|turnout|vaccinat\w*|uptake|female|male|women|literacy|foreign|born|graduates?|poverty|renters?|rented|disabled|retired)\b/,/\b(population|pop|residents?|inhabitants?|people|persons|households?|electorate|voters|eligible|dwellings|adults|patients)\b/],
    [/\b(grades?|pass|passed|distinction|merit|a\W?c)\b/,/\b(entries|entrants|candidates|students|pupils|entered|sat)\b/],
    [/\b(rejects?|defects?|defective|scrap|yield|faulty|first pass|rework)\b/,/\b(made|shots?|output|inspected|input|produced|units|tested|checked|parts|pieces)\b/],
    [/\b(opens?|open rate|clicks?|ctr|bounce|unsub\w*|conversion|conv|response|reply)\b/,/\b(sent|delivered|visits?|visitors|sessions|impressions|recipients|emails|mailed|invited)\b/],
    [/\b(errors?|err|fail\w*|success)\b/,/\b(requests?|reqs?|calls|jobs|hits|transactions|runs|builds)\b/],
    [/\b(churn|retention|renewal|retained)\b/,/\b(subscribers?|customers?|accounts?|members?|subs|users)\b/],
    [/\b(surviv\w*|germinat\w*|mortality|hatch\w*|emergence)\b/,/\b(sown|planted|stocked|set|eggs|seeds?|birds?|fish|trees)\b/],
    [/\b(lay|laying|hen day)\b/,/\b(hens?|birds?|layers|flock)\b/],
    [/\b(recycl\w*|diverted|composted)\b/,/\b(waste|tonnes|collected|tonnage)\b/],
    [/\b(on time|within|late|answered|sla|otif|punctual\w*)\b/,/\b(delivered|calls?|orders?|trips?|deliveries|departures|runs|drops|visits|journeys|offered|services)\b/],
    [/\b(margin|markup|commission)\b/,/\b(revenue|sales|turnover|net sales|takings)\b/,"money"],
    [/\b(discount|disc)\b/,/\b(list|rrp|full price|list value|before discount|gross)\b/,"money"]];
/* the unit a price is charged by: "Nightly rate", "Price per litre", "Hourly pay" */
function perUnit(m){
  var n=norm(m.name).replace(/[()]/g," ");if(!money(m)&&!/\b(rate|price|fee|pay|wage|tariff)\b/.test(n))return null;
  if(/\bnightly\b|(\bper|\ba|\/)\s*night\b/.test(n))return /\bnights?\b/;if(/\bhourly\b|(\bper|\ban|\/)\s*(hour|hr|h)\b/.test(n))return /\b(hours?|hrs?)\b/;
  if(/\bdaily rate\b|\bday rate\b|(\bper|\/)\s*day\b/.test(n))return /\bdays?\b/;
  var x=/(?:\bper|\/)\s*(litres?|liters?|l|kg|kilo|tonne|ton|t|kwh|mwh|mile|km|sqm|m2|m\u00b2|m3|ha|hectare|acre|gallon|gal|lb|head|seat|ticket)\b/.exec(n);
  if(x){var k=x[1].replace(/s$/,"");return new RegExp("\\b("+({l:"litres?|liters?|ltrs?|l",liter:"litres?|liters?",litre:"litres?|liters?|ltrs?|l",kilo:"kilos?|kg",kg:"kg|kgs|kilos?|weight|net",t:"tonnes?|t",tonne:"tonnes?|t",head:"head|guests?|covers|pax"}[k]||k+"s?")+")\\b")}
  if(/\b(unit (price|cost)|(price|cost) (each|per unit|per item)|each)\b/.test(n))return /\b(qty|quantity|units|items|sold|pieces)\b/;
  return null}
/* The count or the size a percentage is measured on, when another tab of the same workbook holds it for the same things: capacity for "Percent
   full", entries for "Grade 5 or above". The two tabs are matched on the names they share (and the date, when both have one), and only when each
   name has a single row to match; nothing is joined or multiplied. */
var SIZE_WORD=/\b(capacity|seats?|spaces?|beds?|places|berths|rooms?|entries|entrants|candidates|pupils?|students?|roll|population|people|residents?|households?|members?|customers?|subscribers?|headcount|homes|properties|orders?|visits?|visitors|sessions|trips?|journeys|calls?|deliveries|births|area|hectares?|acres?)\b/;
/* the columns of another tab, with the same first statistics the main table gets */
function ready(R){if(!R._ok){R._ok=true;R.cols.forEach(function(c){if(c.values&&c.type!=="date"){if(!c.stats)c.stats=S().describe(c.values);if(!c.agg)c.agg=EA.analyze.defaultAgg(c)}else if(c.type==="date"&&c.min==null){var lo=Infinity,hi=-Infinity;for(var j=0;j<c.values.length;j++){var v=c.values[j];if(v===v){if(v<lo)lo=v;if(v>hi)hi=v}}c.min=lo;c.max=hi}})}return R}
function tagOf(c,i){var k=SM().cellKey(c,i);return k==null?"":String(k).trim().toLowerCase().replace(/\s+/g," ")}
function borrow(X,m,want){
  if(m._lent!==undefined)return m._lent;m._lent=null;
  var RS=(X.related||[]).filter(function(r){return r&&!r.joined&&r.cols&&r.n});if(!RS.length)return null;
  if(!(m.col.type==="percent"||m.percentage||m.fmt&&m.fmt.t==="percent"||/%|\b(percent|percentage|pct)\b/.test(norm(m.name))))return null;
  var T=X.sem.time,dims=X.sem.dims.concat(X.sem.ids||[]).filter(function(d){return (d.codes&&d.labels)||d.keys}),best=null,i;
  RS.forEach(function(R){ready(R);
    var pair=null,date=null;
    dims.forEach(function(d){var mine={},k=0;for(i=0;i<X.N;i++){var w=tagOf(d,i);if(w&&!mine[w]){mine[w]=1;k++}}if(k<2)return;
      R.cols.forEach(function(h){if(!(h.codes||h.keys))return;var hit={},n=0;for(var j=0;j<R.n;j++){var w2=tagOf(h,j);if(w2&&mine[w2]&&!hit[w2]){hit[w2]=1;n++}}if(n>=.9*k&&(!pair||k>pair.k))pair={d:d,h:h,k:k}})});
    if(!pair)return;
    if(T&&T.t)R.cols.forEach(function(c){if(date||c.type!=="date"||!c.values)return;var set=new Set(),n=0,j;for(j=0;j<R.n;j++)set.add(c.values[j]);T.distinct.forEach(function(t){if(set.has(t))n++});if(n>=.8*T.distinct.length)date=c});
    function index(dated){var o={};for(var j=0;j<R.n;j++){var w=tagOf(pair.h,j);if(!w)continue;var k=w+(dated?"\u0001"+date.values[j]:"");if(o[k]!=null)return null;o[k]=j}return o}
    var once=index(false),both=!once&&date?index(true):null;if(!once&&!both)return;
    R.cols.forEach(function(c){
      if(c.type!=="number"||!c.values||!c.stats||!(c.stats.min>=0)||!(c.stats.max>0)||(c.ints&&c.stats.min>=1700&&c.stats.max<=2100))return;
      var nm=SM().RX.generic.test(norm(c.name).replace(/\(.*?\)/g,"").trim())&&R.tab?R.tab:c.name,s=norm(nm),fit=want&&want.test(s)?3:SIZE_WORD.test(s)?1:0;if(!fit)return;
      if(!best||fit>best.fit)best={fit:fit,c:c,name:nm,R:R,ix:once||both,dated:!once,pair:pair,same:0};else if(fit===best.fit)best.same++})});
  if(!best||(best.fit<3&&best.same))return null;
  var W=new Float64Array(X.N),lo=Infinity,hi=-Infinity,k=0,sum=0;
  for(i=0;i<X.N;i++){var w=tagOf(best.pair.d,i),j=best.ix[w+(best.dated?"\u0001"+T.t[i]:"")];W[i]=j==null?NaN:best.c.values[j];if(W[i]===W[i]){k++;sum+=W[i];lo=Math.min(lo,W[i]);hi=Math.max(hi,W[i])}}
  if(k<.8*X.N)return null;
  var u=SM().unitOf(best.c),tab=best.R.tab||best.R.name;
  return m._lent={name:best.name,col:{name:best.name,type:"number",values:W,ints:best.c.ints,stats:{min:lo,max:hi,n:k,sum:sum}},kind:best.dated?"flow":"balance",unit:u,fmt:SM().fmtOf(best.c,u),dp:best.c.ints?0:Math.min(3,best.c.stats&&best.c.stats.dp||1),status:"inferred",evidence:["it is on the tab "+q(tab)],blanks:X.N-k,lent:tab,by:best.pair.d.name}}
/* another tab, read by the same rules as this one, so that its own main figure can be stated beside this one's */
function otherTab(X,R){
  if(R._x!==undefined)return R._x;R._x=null;if(R.joined||!R.cols||!R.n||R.n>20000)return null;
  try{ready(R);var by={},me=X.read&&X.read.tab||"this tab";R.cols.forEach(function(c){by[c.name]=c});
    var x={rep:{},cols:R.cols,N:R.n,T:null,config:{},read:R.read||{},byName:by,rejected:[],choices:[],primary:null,pin:null,owned:{},related:[{name:me,tab:me,cols:X.cols,n:X.N,read:X.read}]};
    x.sem=SM().interpret({cols:R.cols,N:R.n,read:x.read,config:{},exclude:null,related:null,tab:R.tab});R._x=x}catch(e){}
  return R._x}

function base(X,m){
  if(m._base!==undefined)return m._base;m._base=null;
  if(m.ratioOf||m.kind!=="rate"||m.limit||m.extremeOf)return null;
  var say=norm(m.capBy&&m.capName?m.capBy:m.name),pct=m.percentage||m.col.type==="percent"||/%|\b(percent|percentage|pct|share|proportion|rate)\b/.test(say),D=(X.sem.identities||{}).derived||{},want=null,cash=false,price=false,own=/(?:%|percent(?:age)?|pct|share|proportion) of (?:the |all |total )?([a-z]{3,})/.exec(say);
  if(own)want=new RegExp("\\b"+own[1].replace(/s$/,"")+"s?\\b");
  else{var hit=BASES.filter(function(b){return b[0].test(say)&&(pct||b[2]==="quantity"||/^(attendance|occupancy|turnout|occ|germination|mortality|survival)\b/.test(say))})[0];if(hit){want=hit[1];cash=hit[2]==="money"}else if((want=perUnit(m)))price=true}
  if(!want)return m._base=borrow(X,m,null);
  var c=X.sem.measures.filter(function(b){return b!==m&&(b.kind==="flow"||b.kind==="balance")&&money(b)===cash&&!b.limit&&!b.extremeOf&&!flat(b)&&(want.test(norm(b.name))||want===QTY&&b.unit.kind==="quantity"||price&&want.test(norm(b.unit.label||"")))&&b.col.stats&&b.col.stats.min>=0&&!/\b(late|rejects?|errors?|deaths?|free|no.?shows?|absent|tare)\b/.test(norm(b.name))});
  if(!c.length)return m._base=price?null:borrow(X,m,want);
  c.sort(function(a,b){var w=function(x){var k=norm(x.name);return (/\bnet\b/.test(k)?-8:/\bgross\b/.test(k)?8:0)+(D[x.name]?-6:0)+(/\btotal\b/.test(k)?-3:0)+X.sem.measures.indexOf(x)/10};return w(a)-w(b)});
  m.priced=price;return m._base=c[0]}
/* the latest date worth reading: one that holds more than four in five of the things */
function levelAt(X,m){
  var C=cubeOf(X,m),full=Math.max.apply(null,C.cover),ib=C.D.length-1,ia;
  while(ib>0&&C.cover[ib]<=.8*full)ib--;if(!C.cover[ib])return null;ia=ib-1;while(ia>=0&&C.cover[ia]<=.8*full)ia--;
  var v=0;C.v[ib].forEach(function(x){v+=x});var c=ia>=0?P.matchUp(C,ia,ib):null;
  return {C:C,ia:ia,ib:ib,v:v,n:C.cover[ib],of:full,match:c&&c.n?c:null,at:X.sem.time.label(C.D[ib]),late:C.D.length-1-ib}}
/* a meter for each thing: its last reading less its first, or null when any of them ever falls */
function used(X,m){
  var T=X.sem.time;if(!T)return null;var th=X.sem.thing||null,seq=SM().sequences(X.N,T,th,X.sem.copies),v=m.col.values,tot=0,k=0,ok=true,by=[];
  seq.forEach(function(rows){var a=null,b=null;rows.forEach(function(i){var x=v[i];if(x!==x)return;if(a==null)a=x;if(b!=null&&x<b-1e-9)ok=false;b=x});if(a!=null&&b!==a){tot+=b-a;k++;by.push({label:th?th.labels[th.codes[rows[0]]]:"",value:b-a})}});
  return ok&&k?{v:tot,n:k,by:by.sort(function(a,b){return b.value-a.value})}:null}
/* one odometer for each van, one dial for each flat, read whenever somebody was there: each is taken against its own earlier reading */
function qMeterBy(X,m){
  var T=X.sem.time,th=X.sem.thing;if(!T||!th||th.labels.length<2)return null;var seq=SM().sequences(X.N,T,th,X.sem.copies),v=m.col.values,by=[],tot=0,falls=0,lone=[],f=m.fmt,dp=m.dp,noun=SM().nounOf(th.name),W=function(n){return nounP(noun,n)};
  seq.forEach(function(rows){var r=rows.filter(function(i){return v[i]===v[i]});if(!r.length)return;var lab=th.labels[th.codes[r[0]]],up0=0,dn=0;if(r.length<2){lone.push(lab);return}for(var j=1;j<r.length;j++){var d=v[r[j]]-v[r[j-1]];if(d>=0)up0+=d;else dn++}falls+=dn;tot+=up0;by.push({label:lab,a:v[r[0]],b:v[r[r.length-1]],v:up0,dn:dn,n:r.length,at:T.label(T.t[r[0]]),to:T.label(T.t[r[r.length-1]])})});
  if(by.length<2||!(tot>0))return null;by.sort(function(a,b){return b.v-a.v});
  var D=T.distinct,la=T.label(D[0]),lz=T.label(D[D.length-1]),nm=mName(m),M=function(x){return show(x,f,dp)},top=by[0],low=by[by.length-1],n=by.length,least=falls?"at least ":"",sum=sumAll(m);
  reject(X,"A total of "+M(sum),"It adds running totals: each reading already contains the ones before it.","cumulative_summed");
  reject(X,"The "+nm+" column read from top to bottom as one count",q(th.name)+" says which "+noun+" each reading belongs to, so a reading is only compared with an earlier one of the same "+noun+".","meters_mixed");
  var rows=by.map(function(x){return [x.label,M(x.a)+" "+P.ARROW+" "+M(x.b)+(x.dn?", with "+(x.dn===1?"a drop":x.dn+" drops"):""),"+"+M(x.v)]}),TK=P.meterTalk(m),head="Across the "+(n<=9?nWord(n).toLowerCase():n0(n))+" "+W(n)+", "+TK.many+" rose "+least+"*"+M(tot)+"* between "+la+" and "+lz+".",
    deck=top.label+" rose the most, "+M(top.v)+" ("+M(top.a)+" to "+M(top.b)+")"+(n>2?", and "+low.label+" the least, "+M(low.v):"")+". Each "+noun+" is read against its own earlier readings."+(falls?" "+(falls===1?"One reading is":falls+" readings are")+" lower than the one before; the sheet does not say why, so that fall is not counted either way.":"")+(lone.length?" "+list(lone.slice(0,3))+(lone.length>3?" and others":"")+" "+(lone.length===1?"has":"have")+" a single reading, which cannot be compared.":"");
  return finish(X,{id:"book|meters|"+m.name,score:falls?80:84,title:mTitle(m)+" by "+noun,cols:[m.name,th.name,T.name],facts:{added:tot,most:top.v,things:n},chart:{type:"hbar",items:by.slice(0,9).map(function(x,j){return {label:x.label,value:x.v,hi:!j}}),fmt:f},
    book:{q:"how_much_was_used",line:mTitle(m)+" read against itself, "+noun+" by "+noun,scope:la+" to "+lz,controls:[],initial:"all",states:{all:{kind:"observed",fig:(falls?"\u2265 ":"")+M(tot),figCap:"rise in "+TK.name+", "+n0(n)+" "+W(n),head:head,deck:deck,ledger:rows.slice(0,6).concat([[(n>6?"All "+n0(n)+" "+W(n):"Together"),"last less first",(falls?"\u2265 ":"")+M(tot)]]),
        plate:{labels:by.slice(0,9).map(function(x){return x.label}),values:by.slice(0,9).map(function(x){return x.v}),hi:[0],fmt:f,dp:dp,horizontal:true,more:Math.max(0,n-9)},numbers:{values:[["Added in all",M(tot)],["Most, "+top.label,M(top.v)]],table:{head:[th.name,"First reading","On","Last reading","On","Added"],rows:by.map(function(x){return [x.label,M(x.a),x.at,M(x.b),x.to,M(x.v)]})}}}},
      plate:{type:"bars",stock:"forest",caption:"What each "+noun+" added to its own count, lengths from zero."},plan:{question:"how_much_was_used",factKeys:["meters.total"],group:th.name,renderer:"zero_based_lengths",domain:"zero_to_max",fallback:"reading_ledger"},
      facts:[fact("meters.total","Added to "+nm,tot,M(tot),{periods:[la,lz]}),fact("meters.top",top.label,top.v,M(top.v))],
      numbers:{formula:"For each "+noun+": the last reading of "+q(m.name)+" less its first"+(falls?", leaving out any fall":"")+". The differences are then added.",period:la+" to "+lz,comparison:"Each "+noun+" against itself",caveat:"Use before the first reading and after the last is not in the sheet."},
      why:{reason:q(m.name)+" only ever goes up for one "+noun+", so it is a running count, and there is one for each "+noun+".",alternative:"Adding the readings, or reading them in date order as one count, would mix one "+noun+" with another.",limit:"It cannot say what happened between two readings.",invalid:"If a "+noun+" was replaced and its count started again, its difference is too small."}}})}
/* sum of the parts of a ratio, over the rows given */
function pool(X,R,use){var a=X.byName[R.num],b=X.byName[R.den],x=0,y=0,k=0;if(!a||!b||!a.values||!b.values)return null;for(var i=0;i<X.N;i++){if(use&&!use(i))continue;var p=a.values[i],r=b.values[i];if(p!==p||r!==r)continue;x+=p;y+=r;k++}return y?{v:R.k*x/y,num:x,den:y,n:k}:null}
function weigh(X,m,b,use){var x=0,y=0,k=0,v=m.col.values,w=b.col.values;for(var i=0;i<X.N;i++){if(use&&!use(i))continue;if(v[i]!==v[i]||!(w[i]>0))continue;x+=v[i]*w[i];y+=w[i];k++}return y?{v:x/y,den:y,n:k}:null}
function onDate(X,t){return function(i){return X.sem.time.t[i]===t}}
/* eggs laid by hens, seats sold in a hall: the top happens afresh each time and the bottom is there each time, so all dates are pooled */
function eventRate(X,R){var a=R&&X.sem.measure(R.num);return !!(a&&a.kind==="flow")}
function proper(X,m,only){
  if(!only){if(m._own!==undefined)return m._own;m._own=null}
  var f=m.fmt,T=X.sem.time,g=X.sem.grain.kind,v=m.col.values,N=X.N,i,o=null,L,z;
  if(!m.col.stats||!m.col.stats.n)return null;
  var run=(X.sem.identities||{}).running;
  if(only&&!/^(flow|plan|rate)$/.test(m.kind))return null;
  /* a column that only adds up another ends on the total so far */
  if(run&&run.fresh&&run.balance===m.name){for(i=N-1;i>=0;i--)if(v[i]===v[i])break;if(i<0)return null;var last=i;if(T&&T.t)for(i=0;i<N;i++)if(v[i]===v[i]&&T.t[i]>T.t[last])last=i;o={how:"sofar",v:v[last],note:"so far",dp:dpT(m)}}
  else if(mixed(X,m))return null;
  else if(/^(flow|plan|commit|pending)$/.test(m.kind)||(m.kind==="balance"&&!T&&/^(entity|grid|record)$/.test(g))){var tt=0;if(only){for(i=0;i<N;i++)if(only(i)&&v[i]===v[i])tt+=v[i]}else tt=sumAll(m);o={how:"total",v:tt,note:"in total",dp:dpT(m)}}
  else if(m.kind==="balance"&&T&&(L=levelAt(X,m)))o={how:"level",v:L.v,note:(ON(X)+L.at).trim(),dp:dpT(m),at:L.at,delta:L.match?L.match.delta:null};
  else if(m.kind==="cumulative"&&(L=used(X,m)))o={how:"used",v:L.v,note:"last reading less the first"+(L.n>1?", "+nounP(SM().nounOf(X.sem.thing.name),2)+" together":""),dp:dpT(m),by:L.by};
  else if(m.kind==="rate"||m.kind==="power"){
    var R=m.ratioOf,b=R?null:base(X,m),den=R?X.sem.measure(R.den):b,use=only||null,when="",share=m.col.type==="percent"||R&&R.k===100||/%/.test(m.name);
    /* where the base is a level, one date is one population: the latest is read, not all of them added */
    if(!only&&T&&den&&den.kind==="balance"&&!eventRate(X,R)&&(L=levelAt(X,den))){use=onDate(X,L.C.D[L.ib]);when=ON(X)+L.at}
    if(R&&(z=pool(X,R,use)))o={how:"pooled",v:z.v,note:lower(R.num)+" \u00f7 "+lower(R.den)+when,dp:share?dpP(m,z.v):dpA(m),num:z.num,den:z.den,when:when};
    else if(b&&(z=weigh(X,m,b,use)))o={how:"weighted",v:z.v,note:"weighted by "+mName(b)+when,dp:share?dpP(m,z.v):dpA(m),den:z.den,when:when};
    else{var s=0,k=0,sk=X.sem.copies;for(i=0;i<N;i++)if(v[i]===v[i]&&!(sk&&sk[i])&&(!only||only(i))){s+=v[i];k++}if(k)o={how:"mean",v:s/k,note:"average of "+n0(k),dp:dpA(m)}}}
  if(o){o.m=m;o.text=show(o.v,f,o.dp)}
  if(!only)m._own=o;
  return o}
/* the other figures worth having beside the main one, each worked out its own way; the ones tied to it come first */
function companions(X,m0,max,only){
  var out=[],ids=X.sem.identities||{},run=ids.running&&ids.running.fresh?ids.running:null;
  X.sem.measures.forEach(function(m){
    if(m===m0||/\btargets?\b/.test(norm(m.name))||run&&run.balance===m.name||mixed(X,m)||m.limit||m.extremeOf||m.standing||m.fixedEach||m.kind==="ambiguous"||m.kind==="separate"||m.kind==="offset"||m.kind==="power"||m.unsaid||(m.kind!=="flow"&&flat(m)))return;
    if(m.inCurrencies)return;
    var p=proper(X,m,only);if(!p)return;var w=importance(X,m),R=m.ratioOf;
    if(p.how==="mean"&&money(m)&&/^(series|panel)$/.test(X.sem.grain.kind))return;
    if(p.how==="mean"&&(m.col.type==="percent"||m.percentage||/%|\b(percent|percentage|pct)\b/.test(norm(m.name)))&&m.kind==="rate")return;
    /* "Over 6 weeks" beside "Waiting": a part of the level, read as a share of it on the same date */
    if(m.partOf===m0.name&&p.how==="level"){var pw=proper(X,m0);if(pw&&pw.v>0&&pw.at===p.at){out.push({m:m,p:Object.assign({},p,{note:pc(100*p.v/pw.v)+" of "+mName(m0)+ON(X)+p.at,share:100*p.v/pw.v}),w:w+80});return}}
    if(R&&(R.num===m0.name||R.den===m0.name))w+=60;else if(p.how==="weighted"&&base(X,m)===m0)w+=45;else if(p.how==="mean")w-=m.property?40:16;
    if(m.product&&m.product.of.indexOf(m0.name)>=0||m0.product&&m0.product.of.indexOf(m.name)>=0)w+=18;
    if(p.how==="mean"&&X.N<5)return;out.push({m:m,p:p,w:w})});
  out.sort(function(a,b){return b.w-a.w});
  return fold(out,m0,max||3).slice(0,max||3)}
function fold(out,m0,max){
  if(out.length>max)out.slice().forEach(function(x){var R=x.p.how==="pooled"&&x.m.ratioOf;if(!R||R.num===m0.name||R.den===m0.name)return;var two=out.filter(function(y){return y.m.name===R.num||y.m.name===R.den});if(two.length<2||two.some(function(y){return y.p.how!=="total"}))return;
    var at=Math.min(out.indexOf(two[0]),out.indexOf(two[1]),out.indexOf(x));out=out.filter(function(y){return y!==x&&two.indexOf(y)<0});out.splice(at,0,{m:x.m,w:x.w,p:Object.assign({},x.p,{note:show(x.p.num,two[0].m.name===R.num?two[0].m.fmt:two[1].m.fmt)+" of "+show(x.p.den,two[0].m.name===R.den?two[0].m.fmt:two[1].m.fmt)+" "+lower(R.den)})})});
  return out}
function rowOf(x){return [mTitle(x.m),x.p.note,x.p.text]}

/* a header that says what was done is said as the people or things it was done to */
var WHOLE_SAID={applied:"those who applied",invited:"those invited",entered:"those who entered",registered:"those who registered",enrolled:"those enrolled",booked:"those booked",eligible:"those eligible",ordered:"what was ordered",planted:"what was planted",sown:"what was sown",laid:"what was laid",set:"what was set",offered:"what was offered",issued:"what was issued"};
/* the grouping that explains an amount best: a reason, a kind or a product before a place, a place before a person */
var WHY_WORD=/\b(reason|cause|fault|happened|problem|issue|defect|complaint|why)\b/,KIND_WORD=/\b(reason|cause|fault|happened|problem|issue|type|kind|category|class|crop|product|species|item|model|channel|source|service|code|what|variety|genre|style|section|account|line)\b/,PLACE_WORD=/\b(region|site|building|branch|store|shop|city|country|depot|route|area|zone|location|where|venue|bar|stage|house|dept|department|team|press|station)\b/;
function groupDims(X,m,max){
  var ed=X.sem.grain.kind==="panel"?entityDim(X):null,seen={};
  /* what each thing is counted in (kg, tin, each) sorts the units, not the things */
  if(X._ud===undefined)X._ud=SM().unitDim?SM().unitDim(X.sem):null;
  var ticks={};EA.book.picksOf(X).forEach(function(p){ticks[p.c.name]=1});EA.book.wordedOf(X).forEach(function(w){ticks[w.c.name]=1});
  return X.sem.dims.filter(function(d){if(d===X._ud||seen[d.name]||ticks[d.name]||scaleLike(X,d)||d.labels.length<2||d.labels.length>40||d.labels.length>.67*X.N||(X.sem.time&&X.sem.time.col===d)||datePart(X,d)||(!(m&&m.unit&&money(m))&&d.labels.every(function(l){return SM().isCcy(l)})))return false;seen[d.name]=1;var c=0;for(var i=0;i<X.N;i++)if(d.codes[i]>=0)c++;return c>=.7*X.N})
    .map(function(d){var n=norm(d.name),k=d.labels.length;return {d:d,w:(d===ed?6:0)+(WHY_WORD.test(n)?1.5:0)+(KIND_WORD.test(n)?5:PLACE_WORD.test(n)?4:/\b(by|who|name|staff|driver|engineer|person|customer|client|grower|supplier)\b/.test(n)?1:2)+(k>=3&&k<=12?2:k===2?0:-1)+(SM().RX.idish.test(n)?-4:0)-(SM().yesNo(d)?3:0)}})
    .sort(function(a,b){return b.w-a.w}).slice(0,max||2).map(function(x){return ynSaid(x.d)})}
/* "Yes" on its own says nothing: the group is said with the question it answers */
function ynSaid(d){if(d.ynSaid||!SM().yesNo(d))return d;var h=String(d.name).trim();if(h.length>28||/\?/.test(h))return d;return Object.assign({},d,{ynSaid:true,labels:d.labels.map(function(l){return h+": "+String(l).trim().toLowerCase()})})}
/* "Task" 1 to 5 beside "Interview 1" and "Interview 2", both 1 to 5: it may well be a score, so nothing is said by it */
function scaleLike(X,d){var L=d.plainLabels||d.labels;if(L.length>11||!L.every(function(l){return /^\d{1,2}$/.test(String(l).trim())}))return false;var hi=Math.max.apply(null,L.map(Number));if(hi>10)return false;
  return X.sem.measures.filter(function(m){var s=m.col.stats;return m.col.ints&&m.kind==="rate"&&s&&s.min>=0&&s.max<=10&&Math.abs(s.max-hi)<=2}).length>=2}
/* "Which department do you help in?" groups by department */
function dimNoun(d){if(SM().yesNo(d)||d.ynSaid)return "answer";var n=SM().nounOf(d.name);if(!S().oddName(d.name)&&n.split(" ").length<=4)return n;
  var w=/\b(departments?|teams?|roles?|sites?|areas?|groups?|shifts?|classes|class|grades?|years?|days?|branch(?:es)?|regions?|types?|courses?|sessions?|age)\b/i.exec(norm(d.name));return w?singular(w[1].toLowerCase()):/\?/.test(d.name)?"answer":n}
/* "by department"; "by \u201cSpp\u201d" when the header is not a word for anything */
function byDim(d){var n=dimNoun(d);if(d.ynSaid)return "by answer";return "by "+(n==="answer"||S().oddName(n)?q(S().nice(d.name)):n)}
function byShort(d){var n=dimNoun(d);return "By "+clip(n==="answer"?S().nice(d.name).replace(/\?$/,""):n,18)}
/* a month, a quarter or a year in a column of its own only repeats the dates beside it */
function datePart(X,d){return !!X.sem.time&&X.sem.time.col!==d&&(/^(month|week|wk|quarter|qtr|year|yr|season|period)s?( (name|no|number))?$/.test(norm(d.name))||d.labels.length>1&&d.labels.every(function(l){return /^((jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?( ?'?\d{2,4})?|q[1-4]( ?\d{2,4})?|(19|20)\d{2})$/i.test(String(l).trim())}))}
/* the rows themselves, by the name that tells them apart, when a short list has no other grouping */
function keyDim(X){
  var g=X.sem.grain,c=X.byName[g.key||g.entity||""]||null;if(!c||X.N>400||X.N<3)return null;if(c.codes&&c.labels)return SM().saidNumber(c);
  if(c.keys){var at={},labels=[],codes=new Int32Array(X.N);for(var i=0;i<X.N;i++){var k=String(c.keys[i]==null?"":c.keys[i]).trim();if(!k){codes[i]=-1;continue}if(at[k]==null){at[k]=labels.length;labels.push(k)}codes[i]=at[k]}
    return labels.length>=.9*X.N?SM().saidNumber({name:c.name,type:"category",codes:codes,labels:labels,counts:labels.map(function(){return 1})}):null}
  return null}
/* a column that says how each row turned out: how many, and what share of those that say */
var STATUS=/\b(status|result|outcome|decision|state|sold|paid|passed|pass|verdict|stage|resolved|approved|returned|delivered|complete[d]?|done|condition|rsvp|attending|got|bought)\b/;
function statusOf(X,skip){
  var d=X.sem.dims.filter(function(d2){return STATUS.test(norm(d2.name))&&d2.labels.length>=2&&d2.labels.length<=12})[0];if(!d||!/^(record|rows|entity|lines)$/.test(X.sem.grain.kind))return null;
  var n=0,by={},c=[],same=0;d.labels.forEach(function(l,j){var k=0;for(var i=0;i<X.N;i++)if(d.codes[i]===j&&!(skip&&skip[i]))k++;n+=k;var w=String(l).trim().toLowerCase().replace(/[.!]+$/,"");if(by[w]){same++;by[w].n+=k;if(k>by[w].most){by[w].most=k;by[w].label=l}}else{by[w]={label:l,n:k,most:k};c.push(by[w])}});
  c.sort(function(a,b){return String(a.label).length-String(b.label).length});
  c.slice().forEach(function(x){var w=String(x.label).trim().toLowerCase().replace(/[.!]+$/,"");if(w.length<4||x.gone)return;c.forEach(function(y){if(y===x||y.gone)return;var z=String(y.label).trim().toLowerCase();if(z.indexOf(w+" ")===0||z.indexOf(w+",")===0||z.indexOf(w+" (")===0||z.indexOf(w+":")===0){y.gone=true;x.also=(x.also||[{l:x.label,n:x.n}]).concat([{l:y.label,n:y.n}]);x.n+=y.n}})});
  c=c.filter(function(x){return !x.gone});c.sort(function(a,b){return b.n-a.n});if(n<.5*X.N||n<5||c.length<2)return null;
  return {d:d,n:n,rows:c,top:c[0],blank:X.N-n,same:same}}
/* "19 of 26 are marked “Pass”, 73.1%, and 4 “Fail”" */
function statusText(X,st){
  var a=st.top,b=st.rows[1];if(!a||a.n>=st.n)return "";
  return n0(a.n)+" of "+(st.blank?"the "+n0(st.n)+" with a "+lower(st.d.name):n0(st.n))+" "+(a.n===1?"is":"are")+" marked "+q(a.label)+(/^(y|n|yes|no|true|false|x|\u2713|0|1)$/i.test(String(a.label).trim())?" under "+q(S().nice(st.d.name)):"")+", "+pc(100*a.n/st.n)+(a.also?" (counting "+list(a.also.slice(1).map(function(x){return n0(x.n)+" "+q(x.l)}))+")":"")+(b?", and "+n0(b.n)+" "+q(b.label):"")+(st.rows.length>2?" ("+st.rows.length+" "+(st.rows.some(function(r){return /^(y|n|yes|no|true|false|maybe)$/i.test(String(r.label).trim())})?"answers":nounP(dimNoun(st.d),st.rows.length))+" in all)":"")+"."+(st.blank?" "+n0(st.blank)+" "+(st.blank===1?"has":"have")+" none yet.":"")+(st.same?" Spellings that differ only in capitals are counted together.":"")}
function ranked(X,m,d){var g=groupSums(X,m,d);return d.labels.map(function(l,i){return {label:l,value:g.sum[i],n:g.n[i]}}).sort(function(a,b){return b.value-a.value})}
/* rows entered twice: what one count of each would give */
function twice(X,m){var r=X.sem.rel("repeat");if(!r)return null;var e=0;r.rows.forEach(function(x){var v=m.col.values[x.row];if(v===v)e+=v});return e?{n:r.rows.length,v:e}:null}

/* months that follow one another with none missing */
function follow(B,ix){for(var i=1;i<ix.length;i++){var a=new Date(B.list[ix[i-1]].start),b=new Date(B.list[ix[i]].start);if((b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth()!==1)return false}return true}

/* a target, a goal or a budget beside the amount it is for: one for the whole sheet, or one on every row */
var GOAL=/\b(targets?|goals?|quota|budget(?:ed)?|forecast|expected|planned|plan)\b/;
function goalOf(X,m,only){
  if(m.kind!=="flow"&&!(m.kind==="plan"&&m===X.main))return null;if(GOAL.test(norm(m.name)))return null;
  var words=function(n){return norm(n).replace(GOAL," ").replace(/\([^)]*\)/g," ").split(/[^a-z0-9]+/).filter(function(w){return w.length>1&&!/^(the|of|for|per|total|amount|this|week|month|day|year|to|date|kg|gbp|usd|eur)$/.test(w)})},mine=words(m.name),best=null;
  X.sem.measures.forEach(function(o){if(o===m||!GOAL.test(norm(o.name))||o.limit||money(o)!==money(m)||(o.unit.code||"")!==(m.unit.code||"")||!/^(plan|flow|balance|rate|ambiguous)$/.test(o.kind)||o.col.type==="percent")return;
    var w=words(o.name),fit=!w.length?(m===X.main?1:0):w.every(function(x){return mine.some(function(y){return y.replace(/s$/,"")===x.replace(/s$/,"")})})?2:0;if(fit&&(!best||fit>best.fit))best={o:o,fit:fit}});
  if(!best)return null;var a=m.col.values,b=best.o.col.values,s=0,t=0,k=0,hit=0,hi=0,i,one=flat(best.o)&&best.o.col.stats.n>=3;
  for(i=0;i<X.N;i++){if(only&&!only(i)||a[i]!==a[i]||b[i]!==b[i])continue;k++;s+=a[i];t+=b[i];hi=Math.max(hi,a[i]);if(a[i]>=b[i]-1e-9)hit++}
  if(k<3||!(t>0))return null;
  /* the same figure on every row is one target for all of it when no single row comes near it and the rows together do */
  if(one&&hi<.6*b[firstReal(b)]&&s>=.2*b[firstReal(b)])return {o:best.o,whole:true,goal:b[firstReal(b)],v:s,pct:100*s/b[firstReal(b)],n:k};
  return {o:best.o,whole:false,goal:t,v:s,pct:100*s/t,n:k,hit:hit}}
function firstReal(v){for(var i=0;i<v.length;i++)if(v[i]===v[i])return i;return 0}
/* every month within one part in a hundred of the same amount: a rent, a loan payment, a subscription */
function level12(sums,wm){var v=wm.map(function(j){return sums[j]}).sort(function(a,b){return a-b}),mid=v[v.length>>1],k=0;v.forEach(function(x){if(Math.abs(x-mid)<=.01*Math.abs(mid))k++});return k>=.9*v.length}
function goalText(X,m,G){var f=G.o.fmt,dp=dpT(G.o),nm=mName(G.o),d=G.v-G.goal;return "That is "+pc(G.pct)+" of the "+nm+" of "+show(G.goal,f,dp)+(Math.abs(d)>=.5*Math.pow(10,-dp)?", "+show(Math.abs(d),f,dp)+" "+(d<0?"short":"over"):"")+(G.whole||G.hit==null?"":"; "+n0(G.hit)+" of "+rowsText(X,G.n)+" reached theirs")+"."}

/* ---------------- 30. the total over the whole sheet ---------------- */
function qWhole(X,m,more){
  if(m.kind!=="flow"&&!(m.kind==="plan"&&m===X.main))return null;
  var still=!!(more&&more.still),v=m.col.values,N=X.N,T=still?null:X.sem.time,B=still?null:buckets(X),sp=still?null:span(X),f=m.fmt,dp=dpT(m),total=sumAll(m),nm=mName(m),Nm=cap(nm),i,cnt=0,M=function(x){return show(x,f,dp)},pos=true;
  for(i=0;i<N;i++)if(v[i]===v[i]){cnt++;if(v[i]<0)pos=false}if(!cnt||!(Math.abs(total)>0))return null;
  var g=X.sem.grain,events=/^(record|rows|lines)$/.test(g.kind)||!!g.events,k=B?B.list.length:0,sums=B?bucketSums(X,m,B):null,dims=groupDims(X,m,2),tw=twice(X,m),comp,kd=null,st0=statusOf(X);
  if((!B||k<2)&&!dims.filter(function(d){var r=ranked(X,m,d)[0];return r&&r.value<.995*total}).length){kd=keyDim(X);if(!kd)return null;dims=[kd]}
  /* twenty-four months or more: the latest twelve against the twelve before, which no season can distort */
  var wm=[];if(B&&B.grain==="month"&&(!B.own||T.monthly))B.list.forEach(function(b,j){if(!b.partial)wm.push(j)});
  var yr=wm.length>=24&&follow(B,wm)&&!level12(sums,wm)?wm.slice(-24):null,year=yr?1:-1,cur=0,was=0,yEnd=yr?B.list[yr[23]]:null;if(yr)yr.forEach(function(j,a){if(a<12)was+=sums[j];else cur+=sums[j]});
  comp=more&&more.comp?more.comp:companions(X,m,4,yr?function(r){var j=B.idx[r];return j>=yr[12]&&j<=yr[23]}:null);
  var days=0,daily=T&&T.kind!=="clock"&&!B.own&&!events&&g.kind!=="record";if(B)B.list.forEach(function(b){days+=b.days});daily=daily&&days>=10&&(T.step||0)<=1.5*DAY;
  var per=B&&!daily&&!events&&k>=4&&year<0?{n:k,u:B.grain}:daily?{n:days,u:"day"}:null,each=per?total/per.n:null,A=Math.min(dpA(m),each!=null&&Math.abs(each)>=100&&!money(m)?0:1);if(money(m))A=2;
  /* the last whole period, and the one still filling up */
  var whole=[];if(B)B.list.forEach(function(b,j){if(!b.partial)whole.push(j)});var lastW=whole.length?whole[whole.length-1]:-1,part=B&&k&&B.list[k-1].partial?B.list[k-1]:null,hiB=-1;whole.forEach(function(j){if(hiB<0||sums[j]>sums[hiB])hiB=j});
  var tops=dims.map(function(d){var r=ranked(X,m,d);return {d:d,r:r,top:r[0],noun:dimNoun(d)}}).filter(function(x){return x.top&&x.top.value>0&&x.top.value<.995*total});
  var phrase=said(m,total),capN=/ in all$/.test(phrase||"")?"in all":nm,range=year>=0?" in the twelve months to "+yEnd.long:sp?sp.text:"",shown0=year>=0?cur:total,
    named=tops.length&&g.kind==="panel"&&year<0&&!events&&!(per&&per.u==="day"),
    tail=year>=0?", "+(cur===was||!was?"the same as":show(Math.abs(100*(cur-was)/was),{t:"percent"},1)+" "+up(cur-was,"more","less")+" than")+" in the twelve before":events?" across "+rowsText(X,cnt):per&&per.u==="day"?", about "+show(each,f,A)+" a day":named?"; "+(P.level(tops[0].r,1).n>1?P.level(tops[0].r,1).text+" account for "+M(tops[0].top.value)+" each":tops[0].top.label+" accounts for "+M(tops[0].top.value)+(pos?", "+pc(100*tops[0].top.value/total,0)+" of it":"")):!sp&&cnt>1?" across "+rowsText(X,cnt):"";
  var head=(year<0&&phrase?phrase:Nm+" came to *"+M(shown0)+"*")+range+tail+".",bits=[];
  /* a payment of interest and principal, a fee and a fare: what the total is made of */
  var made=((X.sem.identities||{}).derived||{})[m.name],mk=made&&made.type==="sum"&&made.of.length<=4?made.of.map(function(o){return X.sem.measure(o.name)}).filter(function(y){return y&&y.kind==="flow"&&sumAll(y)>0}):[];
  if(made&&mk.length===made.of.length&&mk.length>1&&year<0)bits.push("It is made up of "+list(mk.map(function(y){return show(sumAll(y),y.fmt,dpT(y))+" "+mName(y)}))+".");
  /* equal payments: there is no highest month worth naming */
  var loV=Infinity,hiV=-Infinity;for(i=0;i<N;i++)if(v[i]===v[i]){loV=Math.min(loV,v[i]);hiV=Math.max(hiV,v[i])}var even=cnt>=4&&loV>0&&hiV<=1.01*loV;
  if(even)bits.push("Every one is about the same, "+(M(loV)===M(hiV)?M(loV):M(loV)+" to "+M(hiV))+".");
  if(B&&k>=3&&lastW>=0&&year<0&&!even){var lb=B.list[lastW],own=B.own;
    bits.push((part?cap(lb.long)+", the last full "+B.grain+", had "+M(sums[lastW])+"; "+part.long+" so far covers "+part.days+" "+(part.days===1?"day":"days")+" and has "+M(sums[k-1]):"The "+(own?"latest "+B.grain:"last "+B.grain)+", "+lb.long+", had "+M(sums[lastW]))+(hiB!==lastW&&hiB>=0?"; the highest "+(part&&sums[k-1]>sums[hiB]?"full "+B.grain+" ":"")+"was "+M(sums[hiB])+(B.grain==="week"&&!own?" in ":own?ON(X):B.grain==="day"?" on ":" in ")+B.list[hiB].long:"")+".")}
  if(year>=0)bits.push("All "+k+" months together come to "+M(total)+".");
  if(still&&cnt>1)bits.push("That is "+show(total/cnt,f,Math.max(1,dp||0))+" each, on average.");
  var goal=goalOf(X,m,yr?function(r){var j=B.idx[r];return j>=yr[12]&&j<=yr[23]}:null);if(goal)bits.unshift(goalText(X,m,goal));
  if(st0&&st0.top.n<st0.n)bits.push(statusText(X,st0));
  tops.slice(named?1:0,2).forEach(function(x){if(pos)bits.push(cap(byDim(x.d))+", "+x.top.label+" has the most: "+M(x.top.value)+", "+pc(100*x.top.value/total,0)+" of the total.")});
  if(tw)bits.push((tw.n===1?"One row repeats":tw.n+" rows repeat")+" an earlier row exactly; counted once, the total is "+M(total-tw.v)+".");
  if(cnt<N)bits.push(n0(N-cnt)+" "+nounP(rowNoun(X)||"row",N-cnt)+" "+(N-cnt===1?"has":"have")+" no figure and "+(N-cnt===1?"adds":"add")+" nothing.");
  var led=[];
  led.push([cap(nounP(rowNoun(X)||"row",2)),cnt<N?"with a figure":"",n0(cnt)]);
  if(year>=0){led=[["The twelve months before","",M(was)],["Change","",signed(cur-was,f,dp)]]}
  else if(each!=null&&per.u==="day")led=[["Average a day","over "+n0(days)+" days with a row",show(each,f,A)]].concat(N===days?[]:led);
  else if(each!=null)led=[["Average a "+per.u,"over "+k+" "+per.u+"s",show(each,f,A)]];
  if(goal)led.push([mTitle(goal.o),pc(goal.pct)+" of it reached",show(goal.goal,goal.o.fmt,dpT(goal.o))]);
  comp=comp.filter(function(x){return !goal||x.m!==goal.o});comp=fold(comp,m,st0||goal?2:4).slice(0,st0||goal?2:4);comp.forEach(function(x){led.push(rowOf(x))});
  if(st0&&st0.top.n<st0.n)led.push([st0.top.label,"by "+lower(st0.d.name)+", "+n0(st0.top.n)+" of "+n0(st0.n),pc(100*st0.top.n/st0.n)]);
  if(tops.length&&pos)led.push([tops[0].top.label,"the most "+byDim(tops[0].d),M(tops[0].top.value)]);
  if(B&&lastW>=0&&k>=3&&year<0&&!B.own)led.push([cap(B.list[lastW].long),"the last full "+B.grain,M(sums[lastW])]);
  led=led.slice(0,6).concat([[year>=0?"The latest twelve months":"Total","",M(shown0)]]);
  /* drawings: one bar per period while they can be labelled, a line when there are many; one bar per group beside it */
  var states={},opts=[],facts=[fact("whole.total",year>=0?Nm+", the latest twelve months":"Total "+nm,shown0,M(shown0),sp?{periods:[sp.a,sp.z]}:{})],tbl=B?{head:[cap(B.grain),m.name],rows:B.list.slice(-120).map(function(b,j){var at=j+Math.max(0,k-120);return [b.label+(b.partial?" (part)":""),M(sums[at])]}).concat([["Total",M(total)]])}:null;
  if(each!=null)facts.push(fact("whole.each","Average a "+per.u,each,show(each,f,A)));
  comp.forEach(function(x,j){facts.push(fact("whole.also"+j,mTitle(x.m)+", "+x.p.note,x.p.v,x.p.text))});
  if(goal){facts.push(fact("whole.goal",mTitle(goal.o),goal.goal,show(goal.goal,goal.o.fmt,dpT(goal.o))));facts.push(fact("whole.goalpc","Share of "+mName(goal.o),goal.pct,pc(goal.pct)))}
  tops.forEach(function(x,j){facts.push(fact("whole.top"+j,x.top.label+", "+nm,x.top.value,M(x.top.value)))});
  if(st0)st0.rows.slice(0,4).forEach(function(r,j){facts.push(fact("whole.status"+j,r.label,r.n,n0(r.n)));facts.push(fact("whole.statuspc"+j,r.label+", share",100*r.n/st0.n,pc(100*r.n/st0.n)))});
  var values=[["Total",M(total)]].concat(year>=0?[["Latest twelve months",M(cur)],["The twelve before",M(was)]]:[]).concat(each!=null?[["Average a "+per.u,show(each,f,A)]]:[]).concat(comp.map(function(x){return [mTitle(x.m)+" ("+x.p.note+")",x.p.text]}));
  var type=B&&k>=2?(k<=14?"bars":"path"):"bars",timePlate=!B||k<2?null:k<=14?{labels:B.list.map(function(b){return b.label+(b.partial?"*":"")}),values:sums,hi:year>=0?[]:[hiB>=0?hiB:0],part:B.list.map(function(b,j){return b.partial?j:-1}).filter(function(j){return j>=0}),fmt:f,dp:dp}
    :(function(){var pts=B.list.map(function(b,j){return {t:b.start,v:sums[j],label:b.label}}).filter(function(p,j){return !B.list[j].partial}),lo=pts[0],hi=pts[0],s=0;pts.forEach(function(p){s+=p.v;if(p.v<lo.v)lo=p;if(p.v>hi.v)hi=p});return {points:pts,avg:s/pts.length,lo:lo.t,hi:hi.t,mark:null,avgText:show(s/pts.length,f,money(m)?dp:Math.min(1,dp)),zero:pos,fmt:f,dp:dp}})();
  if(timePlate&&timePlate.avgText)values.push(["Average of the "+timePlate.points.length+" "+B.grain+"s drawn",timePlate.avgText]);
  var first=null;
  if(timePlate){states.time={kind:"observed",fig:M(shown0),figCap:capN+(year>=0?", the latest twelve months":sp?", "+sp.short:""),head:head,deck:bits.join(" "),ledger:led,plate:timePlate,numbers:{values:values,table:tbl}};opts.push({id:"time",label:"Over time"});first="time"}
  tops.forEach(function(x,j){var id="by"+j,rows=x.r.filter(function(r){return r.n>0}),far=rows.length>40?rows.slice(0,12):rows,pl={labels:far.map(function(r){return r.label}),values:far.map(function(r){return r.value}),hi:[0],fmt:f,dp:dp,horizontal:true,more:rows.length-far.length},
      gt={head:[x.d.name,"Rows",m.name],rows:rows.slice(0,200).map(function(r){return [r.label,n0(r.n),M(r.value)]}).concat([["Total",n0(cnt),M(total)]])};
    if(!first){states[id]={kind:"observed",fig:M(total),figCap:capN+(sp?", "+sp.short:", "+rowsText(X,cnt)),head:head,deck:bits.join(" "),ledger:led,plate:pl,numbers:{values:values,table:gt}};first=id}
    else states[id]={kind:"observed",fig:M(x.top.value),figCap:nm+", "+x.top.label,head:x.top.label+" has the most"+(capN==="in all"?"":" "+nm)+": *"+M(x.top.value)+"*"+(pos?", "+pc(100*x.top.value/total,0)+" of "+M(total):"")+range.replace(/ in the twelve months.*$/,"")+".",
      deck:(rows.length>1?list(rows.slice(1,4).map(function(r){return r.label+" "+M(r.value)}))+(rows.length===2?" makes up the rest.":rows.length>4?" come next.":" make up the rest."):""),ledger:rows.slice(0,6).map(function(r){return [r.label,rowsText(X,r.n),M(r.value)]}).concat([["Total","",M(total)]]),plate:Object.assign({as:"bars"},pl),numbers:{values:rows.slice(0,12).map(function(r){return [r.label,M(r.value)]}),table:gt}};
    opts.push({id:id,label:byShort(x.d)})});
  if(!first)return null;
  return finish(X,{id:"book|whole|"+(more&&more.key||m.name),score:84,title:mTitle(m)+(sp?", "+sp.short:""),cols:more&&more.cols?more.cols:[m.name].concat(T?[T.name]:[]).concat(dims.map(function(d){return d.name})),facts:{total:total,rows:cnt,average_each:each,periods:k||null,latest_twelve_months:year>=0?cur:null,twelve_before:year>=0?was:null},
    chart:timePlate?(k<=14?{type:"col",labels:B.list.map(function(b){return b.label}),values:sums,fmt:f}:{type:"line",labels:B.list.map(function(b){return b.label}),values:sums,fmt:f,zero:true}):{type:"hbar",items:tops[0].r.slice(0,8).map(function(r,j){return {label:r.label,value:r.value,hi:j===0}}),fmt:f},
    book:{q:"how_much_in_all",line:mTitle(m)+(B?" summed over "+(sp?sp.short:"all rows"):" summed over all rows"),scope:sp?sp.short:"All "+n0(N)+" rows",controls:opts.length>1?[{id:"view",label:"Show",options:opts,value:first}]:[],initial:first,states:states,
      plate:{type:type,stock:"rust",caption:timePlate?(k<=14?"One bar per "+B.grain+", lengths from zero."+(B.list.some(function(b){return b.partial})?" A star marks a "+B.grain+" the rows only partly cover.":""):"One point per "+B.grain+". The dashed line is the average."):"Lengths from zero, largest first."},
      plan:{question:"how_much_in_all",factKeys:["whole.total"],group:dims.length?dims[0].name:null,renderer:"zero_based_lengths",domain:"zero_to_max",action:opts.length>1?"choose_split":null,fallback:"period_table"},facts:facts,
      numbers:{formula:"Total = sum of "+q(m.name)+" over every row."+(each!=null?" Average = the total \u00f7 "+n0(per.n)+" "+per.u+"s"+(per.u==="day"?" that have a row":"")+".":"")+comp.filter(function(x){return x.p.how==="pooled"||x.p.how==="weighted"}).map(function(x){return " "+cap(mTitle(x.m))+(x.p.how==="pooled"?" = sum of "+q(x.m.ratioOf.num)+" \u00f7 sum of "+q(x.m.ratioOf.den)+(x.m.ratioOf.k!==1?" \u00d7 "+x.m.ratioOf.k:""):" is weighted by "+q(base(X,x.m).name))+"."}).join(""),
        period:sp?sp.short:"All rows",comparison:year>=0?"The latest twelve months against the twelve before":"None",caveat:part?B.list[k-1].long+" is only partly covered, so it is not compared with a full "+B.grain+".":"The total depends on every row being present in the sheet."},
      why:{reason:q(m.name)+" adds up ("+(m.evidence[0]||"each row is its own amount")+"), and it is the figure the other columns describe.",alternative:B&&k>2?"The latest "+B.grain+" alone would leave out "+M(total-sums[k-1])+" that the sheet also records.":"A ranking on its own would not say how much there is in all.",
        limit:"A total says how much, not whether that is high or low.",invalid:"If the figures are levels on each date, or running totals, adding them would be wrong; you can change how the column is read."}}})}

/* ---------------- 30b. how many rows there are, and what they are ---------------- */
/* One spelling key for a label: capitals, spaces and punctuation set aside, and a single slip in a longer word */
/* the same word once capitals, spaces and stops are set aside; a grade's plus or minus and a sharp are part of the name (VG+ is not VG) */
function spell(l){return String(l==null?"":l).toLowerCase().trim().replace(/&/g,"and").replace(/\+/g,"plus").replace(/#/g,"sharp").replace(/\*/g,"star").replace(/[-\u2212\u2013]$/,"minus").replace(/[^a-z0-9\u00c0-\uffff]+/g,"")}
function oneOff(a,b){if(Math.abs(a.length-b.length)>1||a===b||Math.min(a.length,b.length)<6||/\d/.test(a+b))return false;var i=0,j=0,d=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue}if(++d>1)return false;if(a.length>b.length)i++;else if(b.length>a.length)j++;else{if(a[i]===b[j+1]&&a[i+1]===b[j]){i+=2;j+=2;continue}i++;j++}}return d+(a.length-i)+(b.length-j)<=1}
/* the labels of a column with how many rows each has; spellings of one label are counted together and all of them are kept to be shown */
function tally(X,d,skip){
  var by={},out=[],n=0,same=0;d.labels.forEach(function(l,j){var k=0;for(var i=0;i<X.N;i++)if(d.codes[i]===j&&!(skip&&skip[i]))k++;if(!k)return;n+=k;var w=spell(l)||String(l);if(by[w]){by[w].n+=k;by[w].as.push({l:l,n:k})}else{by[w]={key:w,n:k,as:[{l:l,n:k}]};out.push(by[w])}});
  out.sort(function(a,b){return b.n-a.n});
  out.slice().forEach(function(x){if(x.gone)return;out.forEach(function(y){if(y===x||y.gone||y.n>x.n||y.n>2||x.n<3||!oneOff(x.key,y.key))return;y.gone=true;x.n+=y.n;x.as=x.as.concat(y.as)})});
  out=out.filter(function(x){return !x.gone});out.forEach(function(x){x.as.sort(function(a,b){return b.n-a.n});x.label=x.as[0].l;same+=x.as.length-1});out.sort(function(a,b){return b.n-a.n});
  return {d:d,rows:out,n:n,blank:X.N-(skip?Object.keys(skip).length:0)-n,same:same}}
function qCount(X){
  var g=X.sem.grain,N=X.N,T=X.sem.time;if(!/^(record|rows|entity|lines)$/.test(g.kind)||N<8)return null;
  /* the same tag or lot number on a row that repeats exactly is the same thing written twice: it is counted once, and the page says so */
  var tw=X.sem.rel("repeat"),kc=tw&&(g.kind==="entity"||g.kind==="record"&&g.unique)?X.byName[g.key||g.entity]:null,once=null;
  if(kc&&tw.rows.every(function(r){return /^[a-z]{0,6}[\s\-\/#.]?\d[\w\-\/.]*$/i.test(String(SM().keyAt(kc,r.row)||"").trim())})){once={};tw.rows.forEach(function(r){once[r.row]=1});N-=tw.rows.length}
  var ds=X.sem.dims.filter(function(d){return !scaleLike(X,d)}).map(function(d){return tally(X,d,once)}).filter(function(t){var k=t.rows.length;return k>=2&&k<=40&&k<=.5*N&&t.n>=.5*N&&t.rows[0].n>=2&&t.d.name!==g.key&&t.d.name!==g.entity});
  ds=ds.filter(function(t){return !(T&&T.col===t.d)}).map(function(t){var n=norm(t.d.name),k=t.rows.length;t.w=(STATUS.test(n)?6:0)+(KIND_WORD.test(n)?5:PLACE_WORD.test(n)?4:2)+(k>=3&&k<=15?2:k===2?1:0)-(t.blank>.2*N?3:0)-(/^(net|no|number|bench|bay|row|box|seat|time|start|by)$/.test(n)?4:0)-(t.d.number||t.d.plainLabels?3:0);return t}).sort(function(a,b){return b.w-a.w}).slice(0,4);
  if(!ds.length)return null;
  var noun=rowNoun(X)||(g.kind==="rows"||g.kind==="lines"?T&&!X.cols.some(function(c){return /^(entry|entries|journal|journal entry)( (no|number|id|ref))?$/.test(norm(c.name))})?"entry":"row":g.noun&&g.noun!=="row"?g.noun:"row"),W=function(n){return n0(n)+" "+nounP(noun,n)},sp=span(X),st0=statusOf(X,once),kind=ds.slice().sort(function(a,b){var z=function(t){return (WHY_WORD.test(norm(t.d.name))?1:0)+(KIND_WORD.test(norm(t.d.name))?3:0)+(PLACE_WORD.test(norm(t.d.name))?2:0)+(t.rows.length>=3?2:0)-(st0&&t.d===st0.d?6:0)};return z(b)-z(a)})[0],top=kind.rows[0],dn=dimNoun(kind.d),bits=[],
    days=T&&T.distinct.length>1&&T.distinct.length<=60?" on "+n0(T.distinct.length)+" "+(T.kind==="date"?"dates":"times"):"";
  var tied=kind.rows.filter(function(r){return r.n===top.n}),head="*"+(tw&&!once?n0(N)+" rows":W(N))+"*"+(sp?sp.text:"")+days+(tied.length>2&&tied.length===kind.rows.length?", "+n0(top.n)+" for each of the "+n0(tied.length)+" "+nounP(dn,tied.length)+".":"; "+(tied.length>1?list(tied.slice(0,3).map(function(r){return r.label}).concat(tied.length>3?[(tied.length-3)+" more"]:[]))+" have the most "+byDim(kind.d)+", "+n0(top.n)+" each":top.label+" is the most common "+nounP(dn,1)+", with "+n0(top.n))+".");
  if(st0&&st0.top.n<st0.n)bits.push(statusText(X,st0));
  bits.push("There are "+n0(kind.rows.length)+" "+nounP(dn,kind.rows.length)+": "+list(kind.rows.slice(0,4).map(function(r){return r.label+" "+n0(r.n)}).concat(kind.rows.length>4?[(kind.rows.length-4)+" more"]:[]))+"."+(kind.blank?" "+W(kind.blank)+" "+(kind.blank===1?"has":"have")+" none.":""));
  ds.filter(function(t){return t!==kind&&!(st0&&t.d===st0.d)}).slice(0,2).forEach(function(t){var few=t.rows.slice(0,3).map(function(r){return r.label+" "+n0(r.n)});bits.push(cap(byDim(t.d))+": "+list(t.rows.length>3?few.concat([(t.rows.length-3)+" more"]):few)+".")});
  var typed=ds.filter(function(t){return t.same}).slice(0,1).map(function(t){var x=t.rows.filter(function(r){return r.as.length>1})[0];return "Labels that differ only in capitals, spacing or one letter are counted together here ("+list(x.as.slice(0,4).map(function(a){return q(a.l)}))+(t.same>x.as.length-1?", and others":"")+"); the sheet itself is not changed."})[0];if(typed)bits.push(typed);
  var reads=X.sem.measures.filter(function(m){return m.kind==="rate"&&!m.ratioOf&&!m.limit&&m.col.type!=="percent"&&m.col.stats&&m.col.stats.n>=.5*N}).slice(0,2),asked0=X.sem.measures.filter(function(m){return /does not say/.test((m.evidence||[]).join(" "))&&!m.capName})[0];
  if(asked0)bits.push("The sheet does not say what the figures under "+q(asked0.name)+" count, so they are not added up.");
  if(tw)bits.push((tw.rows.length===1?"One row repeats":tw.rows.length+" rows repeat")+" an earlier row exactly"+(once?" and "+(tw.rows.length===1?"is":"are")+" counted once here; the sheet has "+n0(X.N)+" rows.":"; counted once there are "+W(N-tw.rows.length)+"."));
  var led=[[tw&&!once?"Rows as entered":cap(nounP(noun,2)),sp?sp.short:"",n0(N)]];if(st0&&st0.top.n<st0.n)led.push([st0.top.label,"by "+lower(st0.d.name)+", "+n0(st0.top.n)+" of "+n0(st0.n),pc(100*st0.top.n/st0.n)]);
  kind.rows.slice(0,3).forEach(function(r){led.push([r.label,byDim(kind.d)+", "+pc(100*r.n/kind.n),n0(r.n)])});ds.filter(function(t){return t!==kind&&!(st0&&t.d===st0.d)}).slice(0,1).forEach(function(t){led.push([t.rows[0].label,byDim(t.d)+", "+pc(100*t.rows[0].n/t.n),n0(t.rows[0].n)])});led=led.slice(1,7).concat([led[0]]);
  var states={},opts=[],order=[kind].concat(ds.filter(function(t){return t!==kind}));
  order.forEach(function(t,j){var id="by"+j,far=t.rows.slice(0,9),noun2=dimNoun(t.d),pl={labels:far.map(function(r){return r.label}),values:far.map(function(r){return r.n}),hi:[0],fmt:{t:"count"},dp:0,horizontal:true,more:t.rows.length-far.length},tb={head:[t.d.name,"Rows","Share"].concat(t.same?["Written as"]:[]),rows:t.rows.slice(0,200).map(function(r){return [r.label,n0(r.n),pc(100*r.n/t.n)].concat(t.same?[r.as.map(function(a){return a.l+" "+a.n}).join("; ")]:[])}).concat(t.blank?[["(blank)",n0(t.blank),""].concat(t.same?[""]:[])]:[])};
    states[id]=!j?{kind:"observed",fig:n0(N),figCap:tw&&!once?"rows as entered":nounP(noun,N)+(sp?", "+sp.short:""),head:head,deck:bits.join(" "),ledger:led,plate:pl,numbers:{values:[[cap(nounP(noun,2)),n0(N)]].concat(t.rows.slice(0,8).map(function(r){return [r.label,n0(r.n)]})),table:tb}}
      :{kind:"observed",fig:pc(100*t.rows[0].n/t.n),figCap:t.rows[0].label+", as a share of "+W(t.n),head:t.rows[0].label+" makes up *"+pc(100*t.rows[0].n/t.n)+"* "+byDim(t.d)+": "+n0(t.rows[0].n)+" of "+W(t.n)+(t.blank?" that have one":"")+".",deck:(t.rows.length>1?list(t.rows.slice(1,5).map(function(r){return r.label+" "+n0(r.n)}))+(t.rows.length>5?" come next.":" make up the rest."):""),ledger:t.rows.slice(0,6).map(function(r){return [r.label,pc(100*r.n/t.n),n0(r.n)]}).concat([["All","",n0(t.n)]]),plate:pl,numbers:{values:t.rows.slice(0,12).map(function(r){return [r.label,n0(r.n)]}),table:tb}};
    opts.push({id:id,label:clip(cap(byDim(t.d)),21)})});
  return finish(X,{id:"book|count|Rows",score:78,title:cap(nounP(noun,2))+(sp?", "+sp.short:""),cols:order.map(function(t){return t.d.name}).concat(T?[T.name]:[]),facts:{rows:N,most_common:top.n,labels:kind.rows.length},chart:{type:"hbar",items:kind.rows.slice(0,8).map(function(r,j){return {label:r.label,value:r.n,hi:j===0}}),fmt:{t:"count"}},
    book:{q:"how_many_and_what",line:"Rows counted, "+byDim(kind.d),scope:sp?sp.short:"All "+n0(X.N)+" rows",controls:opts.length>1?[{id:"view",label:"Show",options:opts,value:"by0"}]:[],initial:"by0",states:states,plate:{type:"bars",stock:"brown",caption:"Rows for each label, lengths from zero, largest first."},
      plan:{question:"how_many_and_what",factKeys:["count.rows","count.top"],group:kind.d.name,renderer:"zero_based_lengths",domain:"zero_to_max",action:opts.length>1?"choose_split":null,fallback:"frequency_ledger"},
      facts:[fact("count.rows",cap(nounP(noun,2)),N,n0(N)),fact("count.top",top.label,top.n,n0(top.n)),fact("count.kinds",cap(nounP(dn,2)),kind.rows.length,n0(kind.rows.length))].concat(st0?[fact("count.status",st0.top.label,st0.top.n,n0(st0.top.n)),fact("count.statuspc",st0.top.label+", share",100*st0.top.n/st0.n,pc(100*st0.top.n/st0.n))]:[]),
      numbers:{formula:"A count of rows for each label. Blank cells are not a label.",period:sp?sp.short:"All rows",comparison:"Labels side by side",caveat:(once?"A row that repeats exactly is counted once":"It counts rows as the sheet has them")+(kind.same?", with spellings of one label together":"")+"."},
      why:{reason:"Each row is one "+noun+", and the sheet has no amount that adds up to more than the rows do.",alternative:reads.length?"An average of "+q(reads[0].name)+" over every row would mix "+(kind.rows.length>1?"different "+nounP(dn,2):"unlike rows")+".":"A total would need a column of amounts.",limit:"Counts say how many there are, not whether that is many.",invalid:"If one "+noun+" can take several rows, the count is of rows, not of "+nounP(noun,2)+"."}}})}

/* ---------------- 30c. two tabs that answer each other: a plan and what was paid, what came in and what it cost ---------------- */
var T_PLAN=/\b(estimates?|estimated|budgets?|budgeted|quotes?|quoted|quotation|plan|planned|contract|bill of quantities|pledges?|pledged|invoiced|invoices|billed|orders?|ordered)\b/,T_PAID=/\b(paid|payments?|spent|spend|spending|actuals?|receipts?|received|invoices?|remitt\w*|settled)\b/,T_IN=/\b(sales|income|revenue|takings|bookings?|payouts?|proceeds|donations?|raised|fees|earnings|rents?|receipts|turnover|subscriptions)\b/,T_OUT=/\b(costs?|expenses?|spending|spend|spent|outgoings?|purchases|bills?|payments?|expenditure|overheads|wages)\b/;
/* the gap between two columns is not money that came in or went out */
var GAP=/\b(over|under|variance|var|difference|diff|change|surplus|deficit|shortfall)\b/;
function gapCol(X,m){var d=((X.sem.identities||{}).derived||{})[m.name];return GAP.test(norm(m.name))||!!(d&&d.type==="net"&&d.of.some(function(o){var y=X.sem.measure(o.name);return y&&y.kind==="plan"}))}
/* columns on the same tab that say the opposite: a tab with "Spent" on it is not income */
function holds(X,rx){return X.sem.measures.some(function(o){return o.kind!=="rate"&&!gapCol(X,o)&&rx.test(norm(o.name))})}
function qTabs(X,main){
  if(!main||gapCol(X,main)||!money(main)||!(X.related||[]).length||X.filterText)return null;var p1=proper(X,main);if(!p1||p1.how!=="total"||!(p1.v>0))return null;
  var me=X.read&&X.read.tab||null,best=null;if(!me)return null;
  X.related.forEach(function(R){if(R.placed||R.joined||!R.tab||best&&best.rank>1)return;var x=otherTab(X,R);if(!x)return;var mm=mainMeasure(x),m2=mm&&mm.m;if(!m2||gapCol(x,m2)||!money(m2)||(m2.unit.code||m2.col.sym||"")!==(main.unit.code||main.col.sym||""))return;
    if(m2.kind!=="flow"&&m2.kind!=="plan"||x.sem.rel("currency"))return;var p2=proper(x,m2);if(!p2||p2.how!=="total"||!(p2.v>0))return;
    var a=norm(me)+" "+norm(main.name),b=norm(R.tab)+" "+norm(m2.name),A={X:X,m:main,p:p1,tab:me},B={X:x,m:m2,p:p2,tab:R.tab},rel=null;
    if(T_PLAN.test(norm(me)+" "+norm(main.name))&&T_PAID.test(b)&&!T_PLAN.test(norm(R.tab)))rel={t:"plan",a:A,b:B};else if(T_PLAN.test(b)&&T_PAID.test(a)&&!T_PLAN.test(norm(me)))rel={t:"plan",a:B,b:A};
    else if(T_IN.test(a)&&!T_OUT.test(a)&&!holds(X,T_OUT)&&T_OUT.test(b)&&!T_IN.test(norm(R.tab))&&!holds(x,T_IN))rel={t:"net",a:A,b:B};else if(T_IN.test(b)&&!T_OUT.test(b)&&!holds(x,T_OUT)&&T_OUT.test(a)&&!T_IN.test(norm(me))&&!holds(X,T_IN))rel={t:"net",a:B,b:A};
    if(!rel)return;rel.rank=rel.t==="plan"?1:2;if(!best||rel.rank>best.rank)best=rel});
  if(!best)return null;
  var a=best.a,b=best.b,plan=best.t==="plan",f=a.m.fmt,dp=Math.max(dpT(a.m),dpT(b.m)),M=function(x){return show(x,f,dp)},d=a.p.v-b.p.v,share=100*b.p.v/a.p.v,sa=span(a.X),sb=span(b.X),say=function(o){var n=mName(o.m);return BARE.test(norm(n))?lower(o.tab):n},an=say(a),bn=say(b),ca=rowsText(a.X,a.X.N),cb=rowsText(b.X,b.X.N);
  reject(X,"The two tabs added together, "+M(a.p.v+b.p.v),plan?"What was planned and what was paid are the same money twice.":"Money that came in and money that went out are not one total.","tabs_added_together");
  var head=plan?"*"+M(b.p.v)+"* of the "+M(a.p.v)+" "+an+" has been "+(/\b(spent|spend|spending|actual)/.test(norm(b.tab+" "+b.m.name))?"spent":/receiv|receipt/.test(norm(b.tab+" "+b.m.name))?"received":"paid")+", "+pc(share)+"."
      :"*"+M(Math.abs(d))+"* "+(d>=0?"was left":"more went out than came in")+(d>=0?" after costs":"")+": "+M(a.p.v)+" "+an+" less "+M(b.p.v)+" "+(bn===an?"on the tab "+q(b.tab):bn)+".",
    deck=(plan?(d>=0?M(d)+" of it is left.":M(-d)+" more than planned has gone out."):b.p.v>0?"Costs took "+pc(share)+" of what came in.":"")+" The first figure is from the tab "+q(a.tab)+" ("+ca+(sa?", "+sa.short:"")+") and the second from "+q(b.tab)+" ("+cb+(sb?", "+sb.short:"")+"). No rows were matched between them."+(sa&&sb&&(sa.a!==sb.a||sa.z!==sb.z)&&!plan?" The two tabs do not cover quite the same dates.":"");
  var led=[[S().nice(a.tab),mTitle(a.m),M(a.p.v)],[S().nice(b.tab),mTitle(b.m),(plan?"":"\u2212")+M(b.p.v)],plan?["Share so far","",pc(share)]:null,[plan?(d>=0?"Left":"Over"):d>=0?"Left":"Short","",M(Math.abs(d))]].filter(Boolean),pl={labels:[clip(S().nice(a.tab),14),clip(S().nice(b.tab),14)].concat([plan?(d>=0?"Left":"Over"):d>=0?"Left":"Short"]),values:[a.p.v,b.p.v,Math.abs(d)],hi:[plan?1:2],fmt:f,dp:dp,horizontal:true};
  var comp=companions(X,main,2);comp.forEach(function(x){led.splice(led.length-1,0,rowOf(x))});
  return finish(X,{id:"book|tabs|"+main.name,score:91,title:S().nice(a.tab)+" and "+lower(b.tab),cols:[main.name],facts:{first:a.p.v,second:b.p.v,difference:d,share_pct:share},chart:{type:"hbar",items:pl.labels.map(function(l,j){return {label:l,value:pl.values[j],hi:j===pl.hi[0]}}),fmt:f},
    book:{q:plan?"plan_against_paid":"what_was_left",line:"Two tabs, each added up on its own",scope:"Tabs "+q(a.tab)+" and "+q(b.tab),controls:[],initial:"all",states:{all:{kind:"observed",fig:plan?pc(share):M(Math.abs(d)),figCap:plan?bn+" out of "+an:d>=0?"left after costs":"more out than in",head:head,deck:deck.trim(),ledger:led,plate:pl,numbers:{values:led.map(function(r){return [r[0]+(r[1]?", "+r[1]:""),r[2]]}),table:{head:["Tab","Column","Rows","Total"],rows:[[a.tab,a.m.name,n0(a.X.N),M(a.p.v)],[b.tab,b.m.name,n0(b.X.N),M(b.p.v)]]}}}},
      plate:{type:"bars",stock:"rust",caption:"Lengths from zero. Each bar is the total of one tab, or the difference between them."},plan:{question:plan?"plan_against_paid":"what_was_left",factKeys:["tabs.first","tabs.second"],group:null,renderer:"zero_based_lengths",domain:"zero_to_max",fallback:"two_line_ledger"},
      facts:[fact("tabs.first",cap(an)+", "+a.tab,a.p.v,M(a.p.v)),fact("tabs.second",cap(bn)+", "+b.tab,b.p.v,M(b.p.v)),fact("tabs.left",plan?"Left":"Left after costs",d,M(Math.abs(d))),fact("tabs.share","Share",share,pc(share))].concat(comp.map(function(x,j){return fact("tabs.also"+j,mTitle(x.m)+", "+x.p.note,x.p.v,x.p.text)})),
      numbers:{formula:"Sum of "+q(a.m.name)+" on "+q(a.tab)+(plan?" beside the sum of ":" less the sum of ")+q(b.m.name)+" on "+q(b.tab)+".",period:sb?sb.short:"All rows",comparison:"One tab against the other",caveat:"The two are read together because of what the tabs are called; the sheet does not say that they cover the same thing."},
      why:{reason:"The workbook keeps "+(plan?"what was planned and what was paid":"what came in and what it cost")+" on separate tabs, in one currency.",alternative:"Either tab alone answers half the question.",limit:"Nothing was matched row by row, so it cannot say which "+(plan?"items are paid":"costs belong to which income")+".",invalid:"If the tabs are about different jobs or years, the comparison does not hold."}}})}

/* ---------------- 31. a share with both its parts ---------------- */
/* "Reject %" beside "Rejects" and "Shots", or "Occ %" beside sold and available: both parts are added up first, over all rows, by group and by period */
function range9(sp,when){return when?when.trim()+", ":sp?sp.text.trim()+", ":""}
function qShare(X,rel){
  var a=X.sem.measure(rel.num),b=X.sem.measure(rel.den);if(!a||!b)return null;
  var R={num:a.name,den:b.name,k:100},T=X.sem.time,sp=span(X),B=buckets(X),pf={t:"percent"},level=T&&b.kind==="balance"&&a.kind!=="flow",each=T&&b.kind==="balance"&&a.kind==="flow",L=level?levelAt(X,b):null,when=L?ON(X)+L.at:"",use=L?onDate(X,L.C.D[L.ib]):null,z=pool(X,R,use);
  if(!z||!(z.den>0)||z.v<0)return null;
  var own=rel.stated?X.sem.measure(rel.stated):null,
    /* a ratio the sheet does not call a percentage ("SR" over runs and balls) is said as so many for every hundred */
    per100=!!own&&own.col.type!=="percent"&&!own.percentage&&!/%|\b(percent|percentage|pct|per ?cent|rate|share|ratio|yield|occ|occupancy|utili[sz]ation|util|margin|conversion|conv|ctr|coverage|full|fill|sold|attendance|turnout|eff|efficiency)\b/.test(norm(own.name)),
    dp=z.v<1?2:1,pp=function(x){return per100?show(x,{t:"number"},dp):pc(x,dp)},an=mName(a),bn=mName(b),An=cap(an),alikeU=(a.unit.code||"")===(b.unit.code||""),fa=function(x){return show(x,a.fmt,dpT(a))},fb=function(x){return show(x,b.fmt,dpT(b))},i,s=0,c=0,va=a.col.values,vb=b.col.values;
  for(i=0;i<X.N;i++)if(vb[i]>0&&va[i]===va[i]&&(!use||use(i))){s+=100*va[i]/vb[i];c++}
  if(c>1&&Math.abs(s/c-z.v)>=.05)reject(X,"An average of the row rates ("+pp(s/c)+")","Averaging percentages ignores how much sits behind each one; "+q(a.name)+" and "+q(b.name)+" are added up first, which gives "+pp(z.v)+".","rate_averaged_without_weights");
  /* what the rate is called on the sheet, in words that can follow "The": "Reject %" is the reject rate */
  var label=per100?an+" for every 100 "+bn:own?lower(String(own.name).replace(/%/g," rate ").replace(/\b(rate)\s+rate\b/i,"$1").replace(/[_\s]+/g," ").trim()):an+" as a share of "+bn;if(!per100&&/^rate$|\brate rate\b/.test(label))label=an+" as a share of "+bn;if(per100)pf={t:"number"};
  var dims=groupDims(X,b,3),own1=!dims.length&&!T&&X.N<=60?keyDim(X):null;if(own1)dims=[own1];
  var by=dims.map(function(d){var rows=d.labels.map(function(l,j){var p=pool(X,R,function(r){return d.codes[r]===j&&(!use||use(r))});return p&&p.den>0?{label:l,value:p.v,num:p.num,den:p.den}:null}).filter(Boolean).sort(function(x,y){return y.value-x.value});return {d:d,noun:dimNoun(d),rows:rows}}).filter(function(x){return x.rows.length>=2&&x.rows[0].value>x.rows[x.rows.length-1].value});
  /* the grouping that separates the rates most comes first */
  by.sort(function(x,y){var gap=function(o){return o.rows[0].value-o.rows[o.rows.length-1].value};return gap(y)-gap(x)});
  var tm=null;if(B&&B.list.length>=3&&!L){var pts=B.list.map(function(o,j){var p=pool(X,R,function(r){return B.idx[r]===j});return p&&p.den>0?{label:o.label,long:o.long,value:p.v,num:p.num,den:p.den,t:o.start,partial:!!o.partial}:null}).filter(Boolean);if(pts.length>=3)tm=pts}
  else if(L&&L.C.D.length>=3){var ps=L.C.D.map(function(t,j){if(L.C.cover[j]<=.8*L.of)return null;var p=pool(X,R,onDate(X,t));return p&&p.den>0?{label:T.label(t),long:T.label(t,true),value:p.v,num:p.num,den:p.den,t:t}:null}).filter(Boolean);if(ps.length>=3)tm=ps}
  var part=z.num<=z.den*1.0001&&alikeU&&!per100,G=by[0]||null,hi=G?G.rows[0]:null,lo=G?G.rows[G.rows.length-1]:null,comp=companions(X,b,5).filter(function(x){return x.m!==a&&x.m!==own}).slice(0,2);
  var head=cap(/^the /.test(label)?label:"the "+label)+" was *"+pp(z.v)+"*"+(when||(sp?sp.text:""))+": "+fa(z.num)+(a.fmt.suffix?" of "+an:"")+" "+(part?"of "+fb(z.den)+" "+(b.fmt.suffix?"of ":"")+bn:"from "+fb(z.den)+(b.fmt.suffix?" of ":" ")+bn)+".";
  if(per100)head=cap(range9(sp,when))+"there were *"+pp(z.v)+"* "+an+" for every 100 "+bn+": "+fa(z.num)+" "+an+" from "+fb(z.den)+" "+bn+".";
  /* "Sold" out of "Seats on sale": 66.4% of seats on sale were sold */
  var DONE1=/^(sold|booked|used|returned|let|filled|occupied|opened|clicked|delivered|passed|failed|completed|taken|paid|collected|fixed|converted|cleared|approved|hatched|germinated|cracked|rejected|scrapped|missed|cancelled|canceled|recycled|reused|recovered|treated|inspected|checked)$/,did=DONE1.test(an)&&!DONE1.test(bn)&&!PAST.test(bn)&&part;
  if(did){label="share "+an;head=(/^the /.test(bn)?"":"")+"*"+pp(z.v)+"* of "+bn+" "+(S().isPlural(bn.split(/ (?:on|of|in|at|for|to|with|available|per|offered) /)[0])||/^(people|children|staff)\b/.test(bn)?"were ":"was ")+an+(when||(sp?sp.text:""))+": "+fa(z.num)+" of "+fb(z.den)+"."}
  /* "Accepted" out of "Applied": 30.6% of those who applied were accepted */
  else if(!own&&part&&WHOLE_SAID[bn]){var wh9=WHOLE_SAID[bn],one9=/^what /.test(wh9);label=an+" as a share of "+wh9;
    head=(/^(attended|came|arrived|turned up|replied|responded|germinated|hatched|survived|passed|failed|finished|completed|came up|withdrew)$/.test(an)?"*"+pp(z.v)+"* of "+wh9+" "+an:/^(accepted|admitted|offered|enrolled|appointed|hired|interviewed|shortlisted|received|delivered|collected|returned|used|sold|taken|filled|rejected|refused|declined|cancell?ed|paid|confirmed)$/.test(an)?"*"+pp(z.v)+"* of "+wh9+(one9?" was ":" were ")+an:An+" came to *"+pp(z.v)+"* of "+wh9)+(when||(sp?sp.text:""))+": "+fa(z.num)+" of "+fb(z.den)+"."}
  else if(!own)head=An+" came to *"+pp(z.v)+"* of "+bn+(when||(sp?sp.text:""))+": "+fa(z.num)+" of "+fb(z.den)+".";
  /* a level is there again on every date, so its sum is not a number of things and is not said as one */
  if(each){fb=function(){return "the "+bn+" there each "+UNIT(X)};head=(own?cap(/^the /.test(label)?label:"the "+label):An+" for every hundred "+bn)+" was *"+(own?pp(z.v):show(z.v,{t:"number"},dp))+"*"+(sp?sp.text:"")+": "+fa(z.num)+(a.fmt.suffix?" of ":" ")+an+", set against the "+bn+" there each "+UNIT(X)+"."}
  var prev=L&&tm&&tm.length>1?tm[tm.length-2]:null,bits=[];
  if(prev)bits.push("That is "+(Math.abs(z.v-prev.value)<.5*Math.pow(10,-dp)?"unchanged from ":P.points(z.v-prev.value,dp)+" "+up(z.v-prev.value,"higher","lower")+" than"+ON(X))+prev.long+" ("+pp(prev.value)+").");
  if(G)bits.push(pp(hi.value)!==pp(lo.value)?cap(byDim(G.d))+", "+P.level(G.rows,1).text+" "+(P.level(G.rows,1).n>1?"were":"was")+" highest at "+pp(hi.value)+" and "+P.level(G.rows,-1).text+" lowest at "+pp(lo.value)+".":cap(byDim(G.d))+", it was about the same for "+(G.rows.length===2?"both":"all "+n0(G.rows.length))+", "+pp(hi.value)+".");
  if(tm&&!L){var full=tm.filter(function(p){return !p.partial});if(full.length>=2){var h2=full.slice().sort(function(x,y){return y.value-x.value});if(pp(h2[0].value)===pp(h2[h2.length-1].value))bits.push("By "+B.grain+", it stayed at "+pp(h2[0].value)+".");else bits.push("By "+B.grain+", it ran from "+pp(h2[h2.length-1].value)+(B.own?ON(X):" in ")+h2[h2.length-1].long+" to "+pp(h2[0].value)+(B.own?ON(X):" in ")+h2[0].long+".")}}
  /* rows with a whole and no part (or the other way round) are in neither figure; when that is a real amount, the page says how much */
  var lone=0,loneV=0;for(i=0;i<X.N;i++)if((!use||use(i))&&vb[i]>0&&va[i]!==va[i]){lone++;loneV+=vb[i]}
  if(lone&&loneV>.02*(z.den+loneV))bits.push(n0(lone)+" more "+nounP(rowNoun(X)||"row",lone)+" "+(lone===1?"has":"have")+" "+fb(loneV)+(b.fmt.suffix?" of ":" ")+bn+" and no "+q(a.name)+", so "+(lone===1?"it is":"they are")+" left out; if nothing was "+(PAST.test(an)?an:"there")+", the figure would be "+pp(100*z.num/(z.den+loneV))+".");
  var led=(G?G.rows.slice(0,G.rows.length<=5?5:3).concat(G.rows.length<=5?[]:G.rows.slice(-1)).map(function(r){return [r.label,fa(r.num)+" of "+fb(r.den),pp(r.value)]}):[]).concat(comp.map(rowOf)).concat([["All",fa(z.num)+" of "+fb(z.den),pp(z.v)]]);
  var max=function(rows){var x=0;rows.forEach(function(r){x=Math.max(x,r.value)});return part?Math.min(100,x>50?100:x*1.25):x*1.15},states={},opts=[],first=null,values=[["Overall",pp(z.v)],[An,fa(z.num)],[cap(bn),fb(z.den)]];
  function dots(rows){return {items:rows.slice(0,9).map(function(r){return {label:r.label,value:r.value,n:r.den}}),ref:{value:z.v,label:"all "+pp(z.v)},fmt:pf,dp:dp,zero:true,max:max(rows)}}
  function table(name,rows){return {head:[name,a.name,b.name,"Rate"],rows:rows.slice(0,200).map(function(r){return [r.label,fa(r.num),fb(r.den),pc(r.value,2)]}).concat([["All",fa(z.num),fb(z.den),pc(z.v,2)]])}}
  by.forEach(function(x,j){var id="by"+j,t=x.rows[0],w=x.rows[x.rows.length-1];
    states[id]=!first?{kind:"observed",fig:pp(z.v),figCap:label+(when||(sp?", "+sp.short:"")),head:head,deck:bits.join(" "),ledger:led,plate:dots(x.rows),numbers:{values:values,table:table(x.d.name,x.rows)}}
      :{kind:"observed",fig:pp(t.value),figCap:label+", "+t.label,head:cap(byDim(x.d))+", the rate was highest for "+P.level(x.rows,1).text+" at *"+pp(t.value)+"* and lowest for "+P.level(x.rows,-1).text+" at "+pp(w.value)+".",deck:"Over all rows it was "+pp(z.v)+".",ledger:x.rows.slice(0,6).map(function(r){return [r.label,fa(r.num)+" of "+fb(r.den),pp(r.value)]}).concat([["All",fa(z.num)+" of "+fb(z.den),pp(z.v)]]),plate:Object.assign({as:"dots"},dots(x.rows)),numbers:{values:x.rows.slice(0,12).map(function(r){return [r.label,pp(r.value)]}),table:table(x.d.name,x.rows)}};
    if(!first)first=id;opts.push({id:id,label:byShort(x.d)})});
  var type="dots";
  if(tm&&(tm.length<=60||!first)){var pt=tm.length>200?tm.slice(-200):tm,lo2=pt[0],hi2=pt[0];pt.forEach(function(p){if(p.value<lo2.value)lo2=p;if(p.value>hi2.value)hi2=p});
    var plate=pt.length>=5?{points:pt.map(function(p){return {t:p.t,v:p.value,label:p.label}}),avg:z.v,lo:lo2.t,hi:hi2.t,mark:null,avgText:pp(z.v),fmt:pf,dp:dp}:{labels:pt.map(function(p){return p.label+(p.partial?"*":"")}),values:pt.map(function(p){return p.value}),hi:[pt.length-1],fmt:pf,dp:dp},tp=pt.length>=5?"path":"bars",fst=!first;
    states.time={kind:"observed",fig:fst?pp(z.v):pp(pt[pt.length-1].value),figCap:label+(fst?(when||(sp?", "+sp.short:"")):", "+pt[pt.length-1].label),head:fst?head:cap("the "+label.replace(/^the /,""))+" went from "+pp(pt[0].value)+(T.yearly||T.monthly||T.periodic||T.quarterly||B&&!B.own&&B.grain!=="day"?" in ":" on ")+pt[0].long+" to *"+pp(pt[pt.length-1].value)+"*"+(T.yearly||T.monthly||T.periodic||T.quarterly||B&&!B.own&&B.grain!=="day"?" in ":" on ")+pt[pt.length-1].long+".",
      deck:fst?bits.join(" "):"The dashed line is the rate over all rows, "+pp(z.v)+".",ledger:fst?led:pt.slice(-6).map(function(p){return [p.label,fa(p.num)+" of "+fb(p.den),pp(p.value)]}),plate:Object.assign({as:tp},plate),numbers:{values:pt.slice(-12).map(function(p){return [p.label,pp(p.value)]}),table:table(B?cap(B.grain):T.name,pt)}};
    if(fst){first="time";type=tp;delete states.time.plate.as}opts.push({id:"time",label:"Over time"})}
  if(!first){states.all={kind:"observed",fig:pp(z.v),figCap:label,head:head,deck:bits.join(" "),ledger:led,plate:{items:[{label:"All",value:z.v,n:z.den}],ref:null,fmt:pf,dp:dp,zero:true,max:part?100:z.v*1.3},numbers:{values:values}};first="all"}
  return finish(X,{id:"book|share|"+a.name+"|"+b.name,score:per100?68:83,title:cap(label)+(when||(sp?", "+sp.short:"")),cols:[a.name,b.name].concat(own?[own.name]:[]).concat(by.map(function(x){return x.d.name})).concat(T?[T.name]:[]),facts:{rate_pct:z.v,numerator:z.num,denominator:z.den},
    chart:G?{type:"hbar",items:G.rows.slice(0,8).map(function(r,j){return {label:r.label,value:r.value,hi:j===0}}),fmt:pf}:tm?{type:"line",labels:tm.map(function(p){return p.label}),values:tm.map(function(p){return p.value}),fmt:pf}:null,
    book:{q:"share_of_whole",line:cap(label)+" from both its parts",scope:when?L.at:sp?sp.short:"All rows",controls:opts.length>1?[{id:"view",label:"Show",options:opts,value:first}]:[],initial:first,states:states,plate:{type:type,stock:"plum",caption:type==="dots"?"One track per "+(G?G.noun:"row")+", from zero. The line marks the rate over all rows.":"The dashed line is the rate over all rows."},
      plan:{question:"share_of_whole",factKeys:["share.all"],group:G?G.d.name:null,renderer:"ordered_dots",domain:"zero_to_max",action:opts.length>1?"choose_split":null,fallback:"rate_table"},
      facts:[fact("share.all",cap(label),z.v,pp(z.v),sp?{periods:[sp.a,sp.z]}:{}),fact("share.num",An,z.num,fa(z.num)),fact("share.den",cap(bn),z.den,fb(z.den))].concat(hi?[fact("share.high",hi.label,hi.value,pp(hi.value)),fact("share.low",lo.label,lo.value,pp(lo.value))]:[]).concat(comp.map(function(x,j){return fact("share.also"+j,mTitle(x.m)+", "+x.p.note,x.p.v,x.p.text)})),
      numbers:{formula:"Rate = sum of "+q(a.name)+" \u00f7 sum of "+q(b.name)+", over the rows it covers. Row percentages are never averaged.",period:when?L.at:sp?sp.short:"All rows",comparison:G?"Each "+G.noun+" against the rate over all rows":"None",caveat:"Small groups can swing widely."},
      why:{reason:own?q(own.name)+" "+(own.evidence[0]||"").replace(/^it is /,"is ").replace(/, so it is weighted.*$/,"")+", so the overall rate can be worked out from its parts.":q(a.name)+" is a part of "+q(b.name)+", so the pair reads as a rate.",alternative:"A plain average of the rows would give "+pp(c?s/c:z.v)+" and count a small row as much as a large one.",limit:"It says how large the share is, not what is normal.",invalid:"If "+q(b.name)+" is not what "+q(a.name)+" is counted from, the rate has no meaning."}}})}

/* ---------------- 32. a percentage weighted by what it is a percentage of ---------------- */
function qWeighted(X,m){
  var b=base(X,m);if(!b)return null;
  var T=X.sem.time,sp=span(X),level=T&&(b.kind==="balance"||T.yearly&&T.distinct.length>1),L=level?levelAt(X,b):null,use=L?onDate(X,L.C.D[L.ib]):null,when=L?DURING(X)+L.at:"",z=weigh(X,m,b,use);if(!z||z.n<2)return null;
  var pct=m.percentage||m.col.type==="percent"||/%|percent|pct/.test(norm(m.name)),f=pct?{t:"percent"}:m.fmt,dp=pct?dpP(m,z.v):dpA(m),$=function(x){return show(x,f,dp)},$1=function(x){return show(x,f,m.dp)},nm=lower(S().nice(String(m.capName||m.name).replace(/^\s*%\s*(?:of\s+)?/,"percent ").replace(/\s*\(?%\)?\s*$/,"").replace(/\s+/g," ").trim()))||"the rate",bn=mName(b),i,s=0,c=0,v=m.col.values;
  for(i=0;i<X.N;i++)if(v[i]===v[i]&&(!use||use(i))){s+=v[i];c++}var mean=s/c;
  if(Math.abs(mean-z.v)>=.5*Math.pow(10,-dp))reject(X,"An average "+nm+" of "+$(mean),"Every row would count the same whatever its "+bn+"; weighted by "+bn+" it is "+$(z.v)+".","rate_averaged_without_weights");
  var D=(L?L.C.full:null)||entityDim(X)||groupDims(X,b,1)[0]||null,rows=[];
  /* one mark per thing: on the date that is read, or over all its rows */
  if(D)rows=D.labels.map(function(l,j){var w=weigh(X,m,b,function(r){return D.codes[r]===j&&(!use||use(r))});return w?{label:l,value:w.v,n:w.den}:null}).filter(Boolean).sort(function(x,y){return y.value-x.value});
  var hi=rows[0],lo=rows[rows.length-1],noun=D?SM().nounOf(D.name):"row",bits=[],late=null,prevT=L&&L.ia>=0?L.C.D[L.ia]:null,pz=prevT!=null?weigh(X,m,b,onDate(X,prevT)):null;
  if(L&&L.late&&D){var tz=L.C.D[L.C.D.length-1],lr=[];for(i=0;i<X.N;i++)if(T.t[i]===tz&&v[i]===v[i]&&D.codes[i]>=0)lr.push({label:D.labels[D.codes[i]],value:v[i]});lr.sort(function(x,y){return x.value-y.value});if(lr.length)late={at:T.label(tz),n:lr.length,lo:lr[0],hi:lr[lr.length-1]}}
  var head=cap(nm)+" was *"+$(z.v)+"*"+(when||(sp?sp.text:""))+", weighted by "+bn+(rows.length>=2&&hi.value>lo.value?"; "+P.level(rows,-1).text+" "+(P.level(rows,-1).n>1?"were":"was")+" lowest at "+$1(lo.value)+" and "+P.level(rows,1).text+" highest at "+$1(hi.value):"")+".";
  if(pz)bits.push("That is "+(Math.abs(z.v-pz.v)<.5*Math.pow(10,-dp)?"unchanged from ":(pct?P.points(z.v-pz.v,dp):show(Math.abs(z.v-pz.v),f,dp))+" "+up(z.v-pz.v,"higher","lower")+" than"+ON(X))+T.label(prevT)+" ("+$(pz.v)+").");
  if(late)bits.push(cap(late.at)+" has figures for only "+late.n+" of "+L.of+" "+nounP(noun,2)+", so it is not used for the overall rate; there "+late.lo.label+" was lowest at "+$1(late.lo.value)+".");
  bits.push(b.kind==="balance"&&T||!b.fmt.suffix&&!S().isPlural(bn)?cap(bn)+" comes to "+show(z.den,b.fmt,dpT(b))+" in all"+(b.lent?", from the tab "+q(b.lent):"")+".":"It covers "+show(z.den,b.fmt,dpT(b))+(b.fmt.suffix?" of ":" ")+bn+(b.lent?", from the tab "+q(b.lent):"")+".");
  /* a price for each and how many: what they come to together is the sum a reader would do next */
  var worth=null;if(m.priced&&!b.lent&&!use&&!X.sem.measures.some(function(o){return o!==m&&(o.product||money(o)&&/^(flow|balance)$/.test(o.kind))})){worth=0;for(i=0;i<X.N;i++)if(v[i]===v[i]&&b.col.values[i]===b.col.values[i])worth+=v[i]*b.col.values[i];
    bits.push("At those "+(/\b(rate|fee|wage|salary|pay)\b/.test(norm(m.name))?"rates":"prices")+" it all comes to "+show(worth,f,m.dp)+".")}
  if(b.lent&&L&&T.distinct.length>2){var f0=L.C.D.filter(function(t,j){return L.C.cover[j]>.8*L.of})[0],w0=f0!=null&&f0!==L.C.D[L.ib]&&f0!==prevT?weigh(X,m,b,onDate(X,f0)):null;if(w0)bits.push("It was "+$(w0.v)+ON(X)+T.label(f0)+", the first of "+T.distinct.length+" "+UNIT(X)+"s.")}
  var comp=companions(X,b,4).filter(function(x){return x.m!==m}).slice(0,2),led=(rows.length<=5?rows:rows.slice(0,2).concat(rows.slice(-2))).map(function(r){return [r.label,show(r.n,b.fmt,dpT(b))+(b.fmt.suffix?" of ":" ")+bn,$1(r.value)]}).concat(comp.map(rowOf)).slice(0,6).concat([["Overall, weighted by "+bn,"",$(z.v)]]).concat(worth!=null?[[mTitle(m)+" \u00d7 "+bn,"over all rows",show(worth,f,m.dp)]]:[]);
  var items=rows.length<=9?rows:rows.slice(0,5).concat(rows.slice(-3)),st={kind:"observed",fig:$(z.v),figCap:nm+(when||(sp?", "+sp.short:""))+", weighted by "+bn,head:head,deck:bits.join(" "),ledger:led,plate:{items:items.map(function(r){return {label:r.label,value:r.value}}),mid:rows.length<=9?0:rows.length-8,ref:{value:z.v,label:"overall "+$(z.v)},fmt:f,dp:dp},
    numbers:{values:[["Overall",$(z.v)],[cap(bn),show(z.den,b.fmt,dpT(b))],["Plain average",$(mean)]].concat(worth!=null?[[mTitle(m)+" \u00d7 "+bn,show(worth,f,m.dp)]]:[]),table:{head:[D?D.name:"Row",b.name,m.name],rows:rows.slice(0,200).map(function(r){return [r.label,show(r.n,b.fmt,dpT(b)),$1(r.value)]})}}};
  if(rows.length<2)return null;
  return finish(X,{id:"book|weighted|"+m.name,score:m.priced?62:83,title:mTitle(m)+(when||(sp?", "+sp.short:"")),cols:(b.lent?[m.name]:[m.name,b.name]).concat(D?(D.parts||[D.name]):[]).concat(T?[T.name]:[]),facts:{overall:z.v,plain_average:mean,base:z.den},chart:{type:"hbar",items:rows.slice(0,8).map(function(r,j){return {label:r.label,value:r.value,hi:j===0}}),fmt:f},
    book:{q:"rate_with_its_weights",line:mTitle(m)+" weighted by "+bn,scope:when?L.at:sp?sp.short:"All rows",controls:[],initial:"all",states:{all:st},plate:{type:"span",stock:"plum",caption:"One mark per "+noun+". The line is the overall rate, weighted by "+bn+"."},
      plan:{question:"rate_with_its_weights",factKeys:["weighted.all"],group:D?D.name:null,renderer:"common_scale_positions",domain:"data_range_or_zero",fallback:"rate_table"},
      facts:[fact("weighted.all",cap(nm),z.v,$(z.v)),fact("weighted.base",cap(bn),z.den,show(z.den,b.fmt,dpT(b)))].concat(worth!=null?[fact("weighted.worth",mTitle(m)+" \u00d7 "+bn,worth,show(worth,f,m.dp))]:[]).concat(hi?[fact("weighted.high",hi.label,hi.value,$1(hi.value)),fact("weighted.low",lo.label,lo.value,$1(lo.value))]:[]).concat(late?[fact("weighted.late",late.lo.label+", "+late.at,late.lo.value,$1(late.lo.value))]:[]).concat(pz?[fact("weighted.prev",cap(nm)+", "+T.label(prevT),pz.v,$(pz.v))]:[]),
      numbers:{formula:"Overall = sum of ("+q(m.name)+" \u00d7 "+q(b.name)+") \u00f7 sum of "+q(b.name)+".",period:when?L.at:sp?sp.short:"All rows",comparison:cap(nounP(noun,2))+" against the overall rate",caveat:q(b.name)+" is taken to be what "+q(m.name)+" is measured on."},
      why:{reason:q(m.name)+" is "+(m.priced?"a price for each unit of ":"a percentage and ")+q(b.name)+(m.priced?", so the average over all of them can be weighted.":b.lent?" on another tab says how much each one covers, so the overall rate can be weighted.":" on the same row says how much it covers, so the overall rate can be weighted."),alternative:"A plain average would give "+$(mean)+" and count the smallest "+noun+" as much as the largest.",limit:b.lent?"The weights are on another tab, "+q(b.lent)+", matched by "+lower(b.by)+"; no rows were joined.":"The weights are read from the sheet; it does not say in words that the rate is measured on them.",invalid:"If "+q(m.name)+" is a share of something else, the weights are wrong."}}})}

/* ---------------- 33. answers to a survey ---------------- */
var SCALE=/\b(0|1)\s?(?:[^0-9()]{0,14}?)(?:-|\u2013|to)\s?(3|4|5|6|7|9|10|20|100)\b|\/\s?(5|10|20|25|50|100)\)?\s*$|\bout of (5|10|20|25|50|100)\b/i;
function scaleTop(m){var said=String(m.name).replace(/_+/g," "),x=SCALE.exec(said),s=m.col.stats;if(x)return +(x[2]||x[3]||x[4]);if(!s||!m.col.ints||s.min<0||s.max>10)return 0;return /\?|\b(rate|rating|score|satisf|agree|recommend|likely|feel|easy|useful|clear|overall|quality|value|service)/i.test(said)||said.trim().split(/\s+/).length>=4?(s.max<=5?5:s.max<=7?7:10):0}
function asked(name){return clip(String(name).replace(/\s*\([^)]*\)\s*$/,"").replace(/\s*\/\s?\d+\s*$/,"").replace(/[_]+/g," ").trim(),58)}
function qSurvey(X){
  var g=X.sem.grain,N=X.N;if(N<5||/^(panel|series|grid)$/.test(g.kind))return null;
  var by={};X.sem.measures.forEach(function(m){if(m.kind!=="rate"||m.ratioOf||m.col.type==="percent"||/\b(likelihood|probability|impact|severity|consequences?|occurrence|detection|risk)\b/.test(norm(m.name)))return;var t=scaleTop(m);if(t)(by[t]||(by[t]=[])).push(m)});
  var top=Object.keys(by).sort(function(a,b){return by[b].length-by[a].length||a-b})[0];if(!top||by[top].length<2)return null;
  var rows=by[top].map(function(m){var s=0,k=0,hi=0,v=m.col.values;for(var i=0;i<N;i++)if(v[i]===v[i]){s+=v[i];k++;if(v[i]>=+top-1)hi++}return {m:m,label:asked(m.name),value:k?s/k:NaN,n:k,high:k?100*hi/k:0}}).filter(function(r){return r.n>=3});if(rows.length<2)return null;
  rows.sort(function(a,b){return b.value-a.value});
  var hi=rows[0],lo=rows[rows.length-1],over=rows.filter(function(r){return /\boverall\b/i.test(norm(r.m.name))})[0]||null,f={t:"number"},A=N>=60?2:1,$=function(x){return show(x,f,A)},noun=rowNoun(X)||"response",out=" out of "+top,short=rows.filter(function(r){return r.n<N});
  if($(hi.value)===$(lo.value))A=2;
  function qs(end){return P.level(rows.map(function(r){return {label:q(r.label),value:r.value}}),end).text}
  /* the usual question about recommending has its own scale, so it is told apart */
  var rec=X.sem.measures.filter(function(m){return /\brecommend/i.test(norm(m.name))&&m.col.stats&&m.col.stats.max<=10&&m.col.stats.min>=0&&scaleTop(m)>=10})[0],rt="";if(rec){var p=0,d=0,k=0,v=rec.col.values;for(var i=0;i<N;i++)if(v[i]===v[i]){k++;if(v[i]>=9)p++;else if(v[i]<=6)d++}if(k)rt="On recommending, "+pc(100*p/k)+" gave 9 or 10 and "+pc(100*d/k)+" gave 6 or less, a net score of "+show(100*(p-d)/k,f,1)+"."}
  var yes=X.sem.dims.filter(function(d2){return d2.labels.length>=2&&d2.labels.length<=4&&d2.labels.some(function(l){return /^y(es)?$/i.test(l)})})[0],yt="";if(yes){var yi=0,yn=0;yes.labels.forEach(function(l,j){yn+=yes.counts[j];if(/^y(es)?$/i.test(l))yi=yes.counts[j]});if(yn)yt=" "+pc(100*yi/yn)+" said yes to "+q(asked(yes.name))+"."}
  var head=over?q(over.label)+" averaged *"+$(over.value)+"*"+out+", from "+(over.n<N?n0(over.n)+" of the "+n0(N):"all "+n0(N))+" "+nounP(noun,N)+".":n0(N)+" "+nounP(noun,N)+": "+qs(1)+" scored highest, *"+$(hi.value)+"*"+out+", and "+qs(-1)+" lowest, "+$(lo.value)+".";
  var deck=(over&&(hi!==over||lo!==over)?"Of the "+rows.length+" questions on this scale, "+qs(1)+" scored highest at "+$(hi.value)+" and "+qs(-1)+" lowest at "+$(lo.value)+". ":"")+(short.length?"Blank answers are left out of each average. ":"")+rt+yt;
  var st={kind:"observed",fig:over?$(over.value):n0(N),figCap:over?over.label+", average"+out:nounP(noun,N)+", "+rows.length+" questions scored"+out,head:head,deck:deck.trim(),ledger:rows.slice(0,7).map(function(r){return [r.label,r.n<N?n0(r.n)+" answered":"",$(r.value)]}),
    plate:{items:rows.slice(0,9).map(function(r){return {label:clip(r.label,70),value:r.value,n:r.n}}),ref:null,fmt:f,dp:A,zero:true,max:+top},numbers:{values:rows.slice(0,12).map(function(r){return [r.label,$(r.value)+" ("+n0(r.n)+" answered)"]}),table:{head:["Question","Answered","Average","Share giving "+(+top-1)+" or "+top],rows:rows.map(function(r){return [asked(r.m.name),n0(r.n),show(r.value,f,2),pc(r.high)]})}}};
  return finish(X,{id:"book|survey",score:92,title:"What the answers say",cols:rows.map(function(r){return r.m.name}),facts:{responses:N,highest:hi.value,lowest:lo.value,overall:over?over.value:null},chart:{type:"hbar",items:rows.slice(0,8).map(function(r,j){return {label:clip(r.label,40),value:r.value,hi:j===0}}),fmt:f},
    book:{q:"what_the_answers_say",topic:"The answers, question by question",line:rows.length+" questions averaged, one by one",scope:n0(N)+" "+nounP(noun,N),controls:[],initial:"all",states:{all:st},plate:{type:"dots",stock:"navy",caption:"One track per question, from 0 to "+top+"."},
      plan:{question:"what_the_answers_say",factKeys:["survey.high","survey.low"],group:null,renderer:"ordered_dots",domain:"zero_to_scale_top",fallback:"question_table"},
      facts:[fact("survey.n",cap(nounP(noun,2)),N,n0(N)),fact("survey.high",hi.label,hi.value,$(hi.value)),fact("survey.low",lo.label,lo.value,$(lo.value))].concat(over?[fact("survey.overall",over.label,over.value,$(over.value))]:[]),
      numbers:{formula:"For each question: the plain average of the answers given. Blank answers are left out.",period:"All rows",comparison:"Questions that share a scale of "+top,caveat:"The answers speak for the people who answered, not for everyone who was asked."},
      why:{reason:rows.length+" columns hold marks on the same scale, so they are set side by side.",alternative:"One page per question would hide which stands apart.",limit:"An average hides how far the answers spread.",invalid:"If a low mark is the good end of a scale, the order turns round."}}})}

/* ---------------- 34. the bottom line of a statement ---------------- */
function qStatement(X){
  var L=X.read&&X.read.lines;if(!L||!L.lines||L.lines.length<3||!L.sums||!L.sums.length)return null;if(!L.net&&!/\b(to pay|due|payable|owed|owing)\b/i.test(L.lines[L.sums[L.sums.length-1]].label))return null;
  var cols=L.columns||[],tc=-1,use=[],w=X.read.wide&&X.read.wide.applied;cols.forEach(function(c,i){if(/^(grand )?(total|sum|overall|all|full year|year)$/i.test(String(c).trim()))tc=i;else use.push(i)});if(L.order)use.sort(function(a,b){return L.order.indexOf(cols[a])-L.order.indexOf(cols[b])});
  var end9=L.lines[L.sums[L.sums.length-1]];if(!w&&tc>=0&&use.length>=2){var ad8=0;use.forEach(function(i){ad8+=end9.v[i]});if(Math.abs(ad8-end9.v[tc])<=.51*use.length)w=true}
  if(use.length>1&&!w){var in9=use.filter(function(i){return L.sums.every(function(s){return !(L.lines[s].blank&&L.lines[s].blank[i])})}),now9=in9.filter(function(i){return !/\b(year to date|ytd|to date|so far|cumulative|running|since \w+|(last|previous|prior) \w+)\b/i.test(norm(cols[i]))});if(now9.length!==1)return null;use=now9}
  var m0=(!w&&use.length===1?X.sem.measures.filter(function(m){return m.name===cols[use[0]]})[0]:null)||X.sem.measures.filter(function(m){return m.kind==="flow"})[0];if(!m0)return null;var f=m0.fmt,dp=dpT(m0),M=function(x){return show(x,f,dp)};
  var T0=L.lines.map(function(l){var s=0;use.forEach(function(i){var x=l.v[i];if(x===x&&x!=null)s+=x});return {label:l.label,v:l.v,total:tc>=0&&l.v[tc]!=null&&l.v[tc]===l.v[tc]?l.v[tc]:s,sum:!!l.parts,parts:l.parts}});
  var last=T0[L.sums[L.sums.length-1]],INC=/\b(sales|revenue|income|turnover|takings|receipts|fees|earned|funds in|money in)\b/i,tops=L.sums.map(function(i){return T0[i]}).filter(function(x){return x!==last&&INC.test(x.label)&&!/\b(cost|expens|other|net income|operating income|tax|insurance|levy|contributions?|taxable)\b/i.test(x.label)}),top=tops[0]||T0.filter(function(x){return !x.sum&&INC.test(x.label)&&!/\b(cost|tax|insurance|levy|contributions?)\b/i.test(x.label)})[0]||null;
  if(!last)return null;
  /* a payslip is read from the gross pay down */
  if(/\b(net pay|take[- ]?home|net (wages?|salary))\b/i.test(last.label))top=T0.filter(function(x){return x!==last&&/\b(gross|total) (pay|earnings|wages?|salary)\b/i.test(x.label)})[0]||null;var margin=top&&top.total>0?100*last.total/top.total:null;if(margin!=null&&margin>100&&!L.order&&last.parts&&last.parts.length>=2){top=null;margin=null}var sp=w&&use.length>1?{text:" from "+cols[use[0]]+" to "+cols[use[use.length-1]],short:cols[use[0]]+" to "+cols[use[use.length-1]]}:null,ln=function(s){return /^[A-Z]{2,}\b|^[A-Z][a-z]+ [A-Z]/.test(s)?s:SM().lcFirst(s)};
  var mids=L.sums.map(function(i){return T0[i]}).filter(function(x){return x!==last&&x!==top}),best=null,worst=null;if(use.length>=3)use.forEach(function(i){var x=last.v[i];if(!(x===x)||x==null)return;if(!best||x>best.v)best={v:x,l:cols[i]};if(!worst||x<worst.v)worst={v:x,l:cols[i]}});
  var head=last.label+" came to *"+M(last.total)+"*"+(top?" on "+ln(top.label)+" of "+M(top.total):"")+(sp?sp.text:"")+(margin!=null?", "+pc(margin):"")+".",bits=[];
  /* no sales or income to set it against: what it is made of is said instead */
  if(!top&&last.parts&&last.parts.length){var pl9=[],mi9=[],P9=0,M9=0;last.parts.forEach(function(p){var x=T0[p.i],y=p.s*x.total;if(!y)return;if(y>0){pl9.push(x);P9+=y}else{mi9.push(x);M9-=y}});
    var nm9=function(a){return a.length<=3?list(a.map(function(x){return ln(x.label)})):list(a.slice(0,2).map(function(x){return ln(x.label)}).concat([(a.length-2)+" other lines"]))};
    if(pl9.length&&mi9.length)head=last.label+" came to *"+M(last.total)+"*"+(sp?sp.text:"")+": "+(pl9.length===1?ln(pl9[0].label)+" of "+M(P9):M(P9)+" of "+nm9(pl9))+", less "+(mi9.length===1?M(M9)+" "+ln(mi9[0].label):M(M9)+" for "+nm9(mi9))+"."}
  if(mids.length)bits.push(cap(list(mids.slice(0,3).map(function(x){return ln(x.label)+" "+(x.total<0?"was ":"came to ")+M(x.total)+(top&&top.total>0?" ("+pc(100*x.total/top.total)+")":"")})))+".");
  if(best&&best.l!==worst.l)bits.push("It was highest in "+best.l+" at "+M(best.v)+" and lowest in "+worst.l+" at "+M(worst.v)+".");
  /* years are read one against the next; what they come to together is the smaller fact */
  var yrs=L.every==="year"&&use.length>=3,yn=use[use.length-1],yp=use[use.length-2],figY=null;if(yrs&&last.v[yn]===last.v[yn]&&last.v[yn]!=null&&last.v[yp]===last.v[yp]&&last.v[yp]!=null){
    var a9=last.v[yp],b9=last.v[yn],d9=b9-a9,pt9=a9>0&&b9>0?" ("+signed(100*d9/a9,{t:"percent"},1)+")":"",tp9=top&&top.v[yn]>0&&top.v[yp]>0?top:null;figY=b9;
    head=last.label+" "+SM().were(last.label)+" *"+M(b9)+"* in "+cols[yn]+", "+(d9===0?"the same as in "+cols[yp]:(d9>0?"up ":"down ")+M(Math.abs(d9))+" from "+M(a9)+" in "+cols[yp]+pt9)+".";
    bits=[];if(tp9){var e9=tp9.v[yn]-tp9.v[yp];bits.push(tp9.label+" "+(e9===0?"stayed at "+M(tp9.v[yn]):(e9>0?"rose ":"fell ")+M(Math.abs(e9))+" to "+M(tp9.v[yn]))+". "+cap(ln(last.label))+" "+(SM().were(last.label)==="were"?"are ":"is ")+pc(100*b9/tp9.v[yn])+" of "+ln(tp9.label)+", against "+pc(100*a9/tp9.v[yp])+" in "+cols[yp]+".")}
    if(best&&best.l!==worst.l)bits.push("Over the "+(["","","","three","four","five","six","seven","eight","nine"][use.length]||n0(use.length))+" years it was highest in "+use.filter(function(i){return last.v[i]===best.v}).map(function(i){return cols[i]}).join(" and ")+" at "+M(best.v)+" and lowest in "+worst.l+" at "+M(worst.v)+".")}
  if(L.short&&T0[L.short.line]===last){var ad9=0;use.forEach(function(i){ad9+=L.short.adds[i]});if(figY!=null)ad9=L.short.adds[yn];var df9=(figY!=null?figY:last.total)-ad9;if(Math.abs(df9)>=Math.pow(10,-dp)/2)bits.push("The lines above it come to "+M(ad9)+(figY!=null?" for "+cols[yn]:"")+"; the sheet does not explain the difference of "+M(Math.abs(df9))+".")}
  else if(last.parts&&!last.parts.length)bits.push(q(last.label)+" is used as written: the sheet does not list everything between it and the lines above.");
  else bits.push("Lines that add up others are used as they stand and never added again.");
  /* what stands under the last sum belongs to the statement but not to that sum */
  var under=T0.slice(Math.max.apply(null,L.sums)+1).filter(function(x){return x.total&&!L.sums.some(function(k){return (T0[k].parts||[]).some(function(p){return T0[p.i]===x})})});if(under.length&&figY==null)bits.splice(bits.length-1,0,"Under it, "+list(under.slice(0,3).map(function(x){return ln(x.label)+" "+(SM().were(x.label)==="were"?"are ":"is ")+M(x.total)}))+".");
  var led=L.sums.map(function(i){return T0[i]});if(top&&led.indexOf(top)<0)led.unshift(top);if(!top&&led.length<3&&last.parts)led=last.parts.slice(0,6).map(function(p){return T0[p.i]}).filter(function(x){return led.indexOf(x)<0}).concat(led);
  reject(X,"A total of every line","The statement\u2019s own sums repeat the lines above them, so adding every line counts the same money more than once.","restated_lines_summed");
  var st={kind:"observed",fig:M(figY!=null?figY:last.total),figCap:ln(last.label)+(figY!=null?", "+cols[yn]:sp?", "+sp.short:""),head:head,deck:bits.join(" "),ledger:figY!=null?led.slice(0,7).map(function(x){return [x.label,M(x.v[yp])+" \u2192 "+M(x.v[yn]),signed(x.v[yn]-x.v[yp],f,dp)]}):led.slice(0,7).map(function(x){return [x.label,top&&top.total>0&&x!==top?pc(100*x.total/top.total):"",M(x.total)]}),
    plate:use.length>=2?{labels:use.map(function(i){return cols[i]}),values:use.map(function(i){return last.v[i]||0}),hi:[],fmt:f,dp:dp}:{labels:led.map(function(x){return x.label}),values:led.map(function(x){return x.total}),hi:[led.indexOf(last)],fmt:f,dp:dp,horizontal:true},
    numbers:{values:led.map(function(x){return [x.label,M(x.total)]}).concat(margin!=null?[[last.label+" as a share of "+ln(top.label),pc(margin)]]:[]),table:{head:[L.label||"Line"].concat(use.map(function(i){return cols[i]})).concat(use.length>1?["Total"]:[]),rows:T0.map(function(x){return [x.label].concat(use.map(function(i){var y=x.v[i];return y===y&&y!=null?M(y):""})).concat(use.length>1?[M(x.total)]:[])})}}};
  return finish(X,{id:"book|statement",score:89,title:last.label+(sp?", "+sp.short:""),cols:[m0.name],facts:{bottom_line:last.total,top_line:top?top.total:null,margin_pct:margin},chart:use.length>=2?{type:"col",labels:use.map(function(i){return cols[i]}),values:use.map(function(i){return last.v[i]||0}),fmt:f}:null,
    book:{q:"what_is_the_bottom_line",names:{col:L.label||"Line",labels:T0.map(function(x){return x.label}),forms:T0.reduce(function(o,x){o[SM().lcFirst(x.label)]=x.label;return o},{})},topic:last.label,line:last.label+" read from the statement",scope:sp?sp.short:"The whole statement",controls:[],initial:"all",states:{all:st},plate:{type:"bars",stock:"forest",caption:use.length>=2?last.label+", one bar per "+(w?SM().norm(X.read.wide.kind||"period"):"column")+", from zero. A loss is hatched and hangs below.":"The statement\u2019s own sums, lengths from zero."},
      plan:{question:"what_is_the_bottom_line",factKeys:["statement.bottom"].concat(top?["statement.top"]:[]),group:null,renderer:"zero_based_lengths",domain:"zero_to_max",fallback:"statement_table"},
      facts:[fact("statement.bottom",last.label,last.total,M(last.total))].concat(top?[fact("statement.top",top.label,top.total,M(top.total))]:[]).concat(margin!=null?[fact("statement.margin",last.label+" as a share of "+ln(top.label),margin,pc(margin))]:[]).concat(mids.slice(0,4).map(function(x,j){return fact("statement.mid"+j,x.label,x.total,M(x.total))})),
      numbers:{formula:(last.parts&&!last.parts.length?q(last.label)+" is the sheet\u2019s own figure and could not be checked, because not every line that leads to it is listed. ":"Each sum is the sheet\u2019s own; it was checked against the lines it adds up in every column. ")+"The share is "+ln(last.label)+(top?" \u00f7 "+ln(top.label):"")+".",period:sp?sp.short:"As given",comparison:top?"Against "+ln(top.label):"None",caveat:"Only what is on the statement is counted.",excluded:L.sums.length+" lines that add up others are not added again"},
      why:{reason:"The lines are a statement: "+L.sums.length+" of them add up the others, and the last one is what is left.",alternative:"A ranking of the lines would mix sales with costs.",limit:"It shows how the result is made up, not why it moved.",invalid:"If a line is missing from the sheet, the result is only part of the picture."}}})}

/* ---------------- 35. rows that cross a limit the sheet itself sets ---------------- */
/* The limit is a column ("Spec", "Min"), a pair of figures in a note ("keep between 2 and 8 C"), or nought for days overdue. */
function limits(X){
  var out=[],ms=X.sem.measures,N=X.N,i;
  function test(name,of,side,limitAt,text){var v=of.col.values,n=0,hit=[];for(i=0;i<N;i++){var x=v[i],l=limitAt(i);if(x!==x||l!==l||l==null)continue;n++;if(side==="min"?x<l:x>l)hit.push({row:i,v:x,l:l,gap:Math.abs(x-l)})}if(n>=5)out.push({name:name,of:of,side:side,n:n,hit:hit.sort(function(a,b){return b.gap-a.gap}),text:text,fixed:text?limitAt(0):null})}
  ms.forEach(function(m){if(m.limit){var of=X.sem.measure(m.limit.of);if(of){var n8=out.length,s8=m.col.stats;test(m.name,of,m.limit.side,function(i){return m.col.values[i]},null);if(out.length>n8&&s8&&s8.min===s8.max)out[n8].fixed=s8.min}}
    /* a specification beside the results measured against it: the last column in the same unit is the final result */
    else if(/^(spec|specified|specification|required|requirement|design|design strength|standard)\b/.test(norm(m.unit.bare||m.name))||/^(spec|specified|required)\b/.test(norm(m.name))){var u=tailOf(m.name),same=ms.filter(function(b){return b!==m&&b.kind==="rate"&&u&&tailOf(b.name)===u});if(same.length){var age=function(b){var a=/(\d+)\s*-?\s*(?:day|week|hour|month|d|wk|hr)s?\b/i.exec(norm(b.name));return a?+a[1]:-1},z=same.every(function(b){return age(b)>=0})?same.slice().sort(function(a,b){return age(b)-age(a)})[0]:same[same.length-1];test(m.name,z,"min",function(i){return m.col.values[i]},null)}}});
  X.sem.captions.forEach(function(t){
    var r=/\b(?:between|from|keep|range|within|at)\b[^0-9\-\u2212]{0,16}([\-\u2212]?\d+(?:\.\d+)?)\s*(?:\u00b0?\s?[CF]\b)?\s*(?:and|to|-|\u2013)\s*([\-\u2212]?\d+(?:\.\d+)?)\s*(\u00b0?\s?[CF]\b|%|ph\b|bar\b|psi\b|ppm\b|mm\b|kg\b)?/i.exec(t),one=r?null:/\b(max(?:imum)?|limit|below|under|not (?:exceed|above|over)|no more than|at most|up to|min(?:imum)?|at least|above|over|not below|no less than)\b[^0-9\-\u2212]{0,16}([\-\u2212]?\d+(?:\.\d+)?)\s*(\u00b0?\s?[CF]\b|%|ph\b|bar\b|psi\b|ppm\b|mm\b|kg\b)/i.exec(t);
    if(!r&&!one)return;var unit=((r?r[3]:one[3])||"").replace(/[\u00b0\s]/g,"").toLowerCase(),num=function(s){return +String(s).replace("\u2212","-")};
    var fit=ms.filter(function(m){return m.kind==="rate"&&!m.ratioOf&&(!unit||tailOf(m.name)===unit||norm(m.unit.label||"").replace(/[\u00b0\s]/g,"")===unit)});if(!fit.length||(!unit&&fit.length>1))return;
    var hiM=fit.filter(function(m){return /\b(max|maximum|high|highest)\b/.test(norm(m.name))})[0]||fit[0],loM=fit.filter(function(m){return /\b(min|minimum|low|lowest)\b/.test(norm(m.name))})[0]||fit[0];
    if(r){var lo=num(r[1]),hi=num(r[2]);if(!(hi>lo))return;test("the note",hiM,"max",function(){return hi},t);test("the note",loM,"min",function(){return lo},t)}
    else{var most=/max|limit|below|under|exceed|not above|not over|no more|at most|up to/i.test(one[1])&&!/not below/i.test(one[1]);test("the note",most?hiM:loM,most?"max":"min",function(){return num(one[2])},t)}});
  /* days overdue: anything above nought is late */
  ms.forEach(function(m){if(/\b(overdue|past due|days late|late days)\b/.test(norm(m.name))&&m.col.stats.max>0&&(m.col.stats.min<=0||m.blanks)&&!money(m)){var v=m.col.values,n=0,hit=[];for(i=0;i<N;i++){n++;if(v[i]>0)hit.push({row:i,v:v[i],l:0,gap:v[i]})}if(n>=5)out.push({name:m.name,of:m,side:"max",n:n,hit:hit.sort(function(a,b){return b.gap-a.gap}),text:null,fixed:0,late:true})}});
  return out}
function tailOf(name){var m=/\(([^)]{1,14})\)\s*$/.exec(name),p=String(name).trim().split(/[\s_]+/);return norm(m?m[1]:p.length>1?p[p.length-1]:"").replace(/[\u00b0\s]/g,"")}
/* what to call one row in a list of exceptions */
function rowName(X,i){var g=X.sem.grain,T=X.sem.time,c=g.key?X.byName[g.who]||X.byName[g.key]:g.entity?X.byName[g.entity]:null,s="";
  if(!c)c=X.sem.dims.filter(function(d){return d.labels.length>=.5*X.N})[0]||null;
  if(c)s=c.keys?c.keys[i]:c.codes&&c.codes[i]>=0?c.labels[c.codes[i]]:"";if(!s&&X.cols[0]&&X.cols[0].raw)s=X.cols[0].raw[i]||"";
  if(c&&/^\d{1,9}$/.test(String(s).trim())){var nn=SM().nounOf(c.name);if(/^[a-z][a-z \-]{1,15}$/.test(nn)&&!/^(record|row|answer|no|number|id|code|ref|value|item)$/.test(nn))s=nn+" "+String(s).trim()}   /* "invoice 10465" */
  var t=T&&T.t&&T.t[i]===T.t[i]?T.label(T.t[i]):"";return clip(s?String(s):t||"row "+(i+1),30)}
function firstOf(X,hits){var T=X.sem.time,t=Math.min.apply(null,hits.map(function(h){return T.t[h.row]}));return ON(X)+T.label(t)}
function qLimits(X){
  var L=limits(X).filter(function(x){return x.hit.length<x.n||x.n<8});if(!L.length)return null;L.sort(function(a,b){return (b.hit.length?1:0)-(a.hit.length?1:0)||b.hit.length/b.n-a.hit.length/a.n});
  var A=L[0],m=A.of,f=m.fmt,dp=m.dp,M=function(x){return show(x,f,dp)},k=A.hit.length,noun=A.fixed!=null&&!A.late?"reading":rowNoun(X)||"row",under=A.side==="min",wayW=under?"below":"above",worst=A.hit[0],nm=mName(m),T=X.sem.time,U=m.fmt.suffix?"":A.text?" "+(/(\u00b0?\s?[CF]\b|%)/.exec(A.text)||["",""])[1].trim():"";
  var lim=A.late?"past due":A.fixed!=null?wayW+" "+M(A.fixed)+U:wayW+" "+(/ at$/.test(norm(A.name))?"their "+q(A.name)+" level":/^(min|max|minimum|maximum|limit)$/.test(norm(A.name))?"their "+({min:"minimum",max:"maximum"}[norm(A.name)]||norm(A.name)):"the "+lower(A.name)+" set for "+(noun==="row"?"them":"each"));
  var tie9=worst?A.hit.filter(function(h){return Math.abs(h.gap-worst.gap)<1e-9}):[],where=worst?P.level(tie9.map(function(h){return {label:rowName(X,h.row),value:0}}),1).text:"",when=worst&&T&&T.t&&T.t[worst.row]===T.t[worst.row]?ON(X)+T.label(T.t[worst.row]):"";
  var head=k?"*"+k+"* of "+n0(A.n)+" "+nounP(noun,A.n)+" "+(k===1?"is":"are")+" "+lim+"; "+(A.late?"the longest is "+M(worst.v)+" days"+(where?", "+where:""):A.fixed!=null?"the "+(under?"lowest":"highest")+" was "+M(worst.v)+U+(tie9.length>1?" on "+n0(tie9.length)+" readings"+(when?", first"+firstOf(X,tie9):""):when||(where?", "+where:"")):tie9.length>1?"the furthest are "+where+", "+(tie9.every(function(h){return h.v===worst.v&&h.l===worst.l})?M(worst.v)+" against "+M(worst.l):M(worst.gap)+" "+wayW)+" each":"the furthest is "+where+", "+M(worst.v)+" against "+M(worst.l))+".":"None of the "+n0(A.n)+" "+nounP(noun,A.n)+" is "+lim+".";
  var other=L.slice(1).filter(function(x){return x.of!==A.of||x.side!==A.side})[0],bits=[];
  if(A.text)bits.push("The sheet says "+q(clip(String(A.text).trim().replace(/[.\s]+$/,""),120))+".");
  if(other)bits.push((other.hit.length?n0(other.hit.length)+" of "+n0(other.n)+" "+(other.hit.length===1?"is":"are"):"None is")+" "+(other.side==="min"?"below ":"above ")+(other.fixed!=null?show(other.fixed,other.of.fmt,other.of.dp)+U:"its "+lower(other.name))+".");
  if(k>1)bits.push((k===2?"The other is ":k<=6?"The others are ":"Next are ")+list(A.hit.slice(1,4).map(function(h){return rowName(X,h.row)+" at "+M(h.v)+(A.fixed!=null?"":" against "+M(h.l))}).concat(k>4?[(k-4)+" more"]:[]))+".");
  if(under&&A.fixed==null&&!A.late){var lm9=X.sem.measure(A.name),on9=0;if(lm9)for(var z9=0;z9<X.N;z9++)if(m.col.values[z9]===lm9.col.values[z9])on9++;if(on9)bits.push(n0(on9)+" more "+(on9===1?"is":"are")+" exactly at "+(on9===1?"its":"their")+" "+lower(A.name)+".")}
  if(A.n<X.N)bits.push(n0(X.N-A.n)+" "+nounP(noun,X.N-A.n)+" "+(X.N-A.n===1?"has":"have")+" no "+nm+" yet and "+(X.N-A.n===1?"is":"are")+" not counted.");
  var rows=A.hit.slice(0,8),st={kind:"observed",fig:k+" of "+n0(A.n),figCap:nounP(noun,2)+" "+lim,head:head,deck:bits.join(" "),ledger:rows.slice(0,6).map(function(h){return [rowName(X,h.row),A.late?"":(A.fixed!=null?"limit ":lower(A.name)+" ")+M(h.l),M(h.v)]}).concat([[cap(wayW)+(A.late?" nought":" the limit"),"of "+n0(A.n),String(k)]]),
    plate:rows.length?{items:rows.map(function(h){return {label:rowName(X,h.row),value:h.v,lo:Math.min(h.v,h.l),hi:Math.max(h.v,h.l)}}),mid:0,ref:A.fixed!=null?{value:A.fixed,label:"limit "+M(A.fixed)}:null,fmt:f,dp:dp}:{items:[{label:"Within the limit",value:A.n}],mid:0,ref:null,fmt:{t:"number"},dp:0},
    numbers:{values:[[cap(wayW)+" the limit",k+" of "+n0(A.n)]],table:{head:["Row","Figure","Limit"],rows:A.hit.slice(0,200).map(function(h){return [rowName(X,h.row),M(h.v),M(h.l)]})}}};
  return finish(X,{id:"book|limits|"+m.name,score:k?88:66,title:cap(nounP(noun,2))+" "+(A.late?"past due":wayW+" the limit"),cols:[m.name].concat(X.byName[A.name]&&A.name!==m.name?[A.name]:[]),facts:{crossed:k,tested:A.n},chart:null,
    book:{q:"which_cross_the_limit",topic:mTitle(m)+" against its limit",line:mTitle(m)+" checked against "+(A.text?"the note on the sheet":A.late?"nought":q(A.name)),scope:n0(A.n)+" "+nounP(noun,A.n),controls:[],initial:"all",states:{all:st},plate:{type:"span",stock:"burgundy",caption:rows.length?"Each mark is one "+noun+"; the bar runs from its limit to its figure.":"No figure crosses the limit."},
      plan:{question:"which_cross_the_limit",factKeys:["limits.crossed","limits.tested"],group:null,renderer:"range_to_limit",domain:"data_range",fallback:"exception_table"},facts:[fact("limits.crossed",cap(nounP(noun,2))+" "+lim,k,String(k)),fact("limits.tested","Checked",A.n,n0(A.n))].concat(worst?[fact("limits.worst","Furthest from the limit",worst.v,M(worst.v))]:[]),
      numbers:{formula:"A row counts when "+q(m.name)+" is "+wayW+" "+(A.fixed!=null?M(A.fixed):q(A.name)+" on the same row")+". Rows without a figure are not counted.",period:"All rows",comparison:"Each row against its own limit",caveat:"The limit is the sheet\u2019s own; whether crossing it matters is for you to say."},
      why:{reason:A.text?"A note on the sheet sets the limit.":A.late?"The column counts days past a due date.":q(A.name)+" gives the limit for each row.",alternative:"An average would hide the few that cross it.",limit:"It counts crossings, not how long they lasted.",invalid:"If "+(A.text?"the note":q(A.name))+" is a guide rather than a limit, the count means less."}}})}

EA.book.opening={scaleTop:scaleTop,asked:asked,byShort:byShort,PAST:PAST,IN_ALL:IN_ALL,otherTab:otherTab,tally:tally,ready:ready,statusText:statusText,ranked:ranked,span:span,buckets:buckets,importance:importance,main:mainMeasure,proper:proper,base:base,companions:companions,rowNoun:rowNoun,rowsText:rowsText,rowOf:rowOf,groupDims:groupDims,dimNoun:dimNoun,byDim:byDim,datePart:datePart,keyDim:keyDim,statusOf:statusOf,mixed:mixed,money:money,levelAt:levelAt,limits:limits,twice:twice,dpT:dpT};
Q.count=qCount;Q.meterBy=qMeterBy;Q.tabs=qTabs;Q.whole=qWhole;Q.share=qShare;Q.weighted=qWeighted;Q.survey=qSurvey;Q.statement=qStatement;Q.limits=qLimits;
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
