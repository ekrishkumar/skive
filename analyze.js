/* Skive A engine, part 3 of 4: the judgment engine (EA.analyze) and the native-frequency time model (EA.time). Needs stats.js.
   Every candidate finding, built in or returned by EA.insights.extend(ctx), goes through one gate:
   significance (f.test) -> Benjamini-Hochberg across the report -> confidence tag -> dedupe -> rank. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var S=EA.stats,sig=S.sig;
var MONTHS=S.MONTHS,DAYS=S.DAYS,DAY=S.DAY,strip=S.strip,pct=S.pct,fmt=S.fmt,nice=S.nice,ph=S.ph,isPlural=S.isPlural,avgOf=S.avgOf,cap=S.cap,poss=S.poss,
  describe=S.describe,pearson=S.pearson,spearman=S.spearman,histogram=S.histogram,groupBy=S.groupBy,median=S.median,quantileSorted=S.quantileSorted,
  dateLabel=S.dateLabel,PRIMARY_HINT=S.PRIMARY_HINT,PER_UNIT=S.PER_UNIT,hintName=S.hintName,colFmt=S.colFmt,defaultAgg=S.defaultAgg,smallNote=S.smallNote,dir=S.dir,
  describeChange=S.describeChange,theilSen=S.theilSen;

/* ======================= time model (B1) ======================= */
var GRAINS=["day","week","month","quarter","year"];
var SENTINELS=[Date.UTC(1900,0,1)/DAY,Date.UTC(1899,11,31)/DAY,Date.UTC(1899,11,30)/DAY,0,Date.UTC(9999,11,31)/DAY,Date.UTC(2099,11,31)/DAY];
function weekdayOf(d){return ((d+3)%7+7)%7} /* d = days since epoch; 0 = Monday */
function medianOf(a){if(!a.length)return NaN;var s=a.slice().sort(function(x,y){return x-y});return quantileSorted(s,.5)}
function gapsOf(days){var g=[];for(var i=1;i<days.length;i++)g.push(days[i]-days[i-1]);return g}
/* native frequency from the median gap between distinct dates (days since epoch, ascending) */
function nativeFreq(days){
  if(days.length<2)return "event";
  var med=medianOf(gapsOf(days));
  if(med<=1.5)return "day";if(med>=6&&med<=8)return "week";if(med>=27&&med<=32)return "month";if(med>=85&&med<=95)return "quarter";if(med>=360&&med<=370)return "year";
  var monthly=days.every(function(d){return new Date(d*DAY).getUTCDate()===1||new Date((d+1)*DAY).getUTCDate()===1});
  return monthly&&med<85?"month":"event";
}
/* count calendar days in [d0, d1) (days since epoch) whose weekday is open */
function openDaysBetween(d0,d1,open){if(d1<=d0)return 0;var n=0,full=Math.floor((d1-d0)/7),i;
  var per=0;for(i=0;i<7;i++)if(open[i])per++;n=full*per;for(var d=d0+full*7;d<d1;d++)if(open[weekdayOf(d)])n++;return n}
function phaseDaysBetween(d0,d1,phase){var n=0;for(var d=d0;d<d1;d++)if(weekdayOf(d)===phase)n++;return n}

/* EA.time.model(col, mask) -> TimeModel (tests/CONTRACTS.md 2.6) or null.
   col: a date column {name, values (UTC ms, NaN blank)}; mask: optional Uint8Array, 1 = row is in. */
function timeModel(col,mask){
  if(!col||!col.values)return null;
  var vals=col.values,N=vals.length,i,d,v,cnt=new Map();
  for(i=0;i<N;i++){if(mask&&!mask[i])continue;v=vals[i];if(v!==v||v==null||!isFinite(v))continue;d=Math.floor(v/DAY);cnt.set(d,(cnt.get(d)||0)+1)}
  var D=Array.from(cnt.keys()).sort(function(a,b){return a-b});
  if(D.length<2)return null;
  var R=0;D.forEach(function(x){R+=cnt.get(x)});
  /* 1. placeholder trim (M2) */
  var med0=medianOf(gapsOf(D)),thr=Math.max(20*med0,365),drop=new Map(),cum,cut;
  cum=0;cut=0;for(i=1;i<D.length;i++){cum+=cnt.get(D[i-1]);if(cum>=.01*R)break;if(D[i]-D[i-1]>thr)cut=i}
  for(i=0;i<cut;i++)drop.set(D[i],"isolated");
  cum=0;cut=D.length;for(i=D.length-2;i>=0;i--){cum+=cnt.get(D[i+1]);if(cum>=.01*R)break;if(D[i+1]-D[i]>thr)cut=i+1}
  for(i=cut;i<D.length;i++)drop.set(D[i],"isolated");
  SENTINELS.forEach(function(s){var j=D.indexOf(s);if(j<0||drop.has(s))return;
    var nb=Math.min(j>0?s-D[j-1]:Infinity,j<D.length-1?D[j+1]-s:Infinity);if(nb>365&&cnt.get(s)<.5*R)drop.set(s,"placeholder")});
  var D2=D.filter(function(x){return !drop.has(x)});
  if(D2.length<2)return null;
  var trimmed=[],trimmedRows=0;
  if(drop.size)for(i=0;i<N;i++){if(mask&&!mask[i])continue;v=vals[i];if(v!==v)continue;d=Math.floor(v/DAY);if(drop.has(d)){trimmedRows++;if(trimmed.length<100)trimmed.push({row:i,value:v,reason:drop.get(d)})}}
  /* 2. native frequency */
  var native=nativeFreq(D2),med=medianOf(gapsOf(D2)),dMin=D2[0],dMax=D2[D2.length-1],minT=dMin*DAY,maxT=dMax*DAY,spanDays=dMax-dMin+1;
  var phase=native==="week"?weekdayOf(dMin):0;
  /* open weekdays: for day-native data, weekdays that have rows on at least 30% of their dates */
  var open=[true,true,true,true,true,true,true];
  if(native==="day"){var occ=[0,0,0,0,0,0,0],have=[0,0,0,0,0,0,0];for(d=dMin;d<=dMax;d++)occ[weekdayOf(d)]++;D2.forEach(function(x){have[weekdayOf(x)]++});
    var o2=occ.map(function(c,w){return c>0&&have[w]>=.3*c});if(o2.some(Boolean))open=o2}
  /* 3. grain: native, coarsened only when needed (at most 60 buckets; daily data reads by month once it spans 4+ months) */
  function kOf(g){return S.bucketIndex(maxT,g,phase)-S.bucketIndex(minT,g,phase)+1}
  var start=native==="event"?(med<=3?"day":med<=10?"week":med<=45?"month":med<=135?"quarter":"year"):native,gi;
  for(gi=GRAINS.indexOf(start);gi<GRAINS.length-1;gi++){
    var g0=GRAINS[gi],k0=kOf(g0);
    if(g0==="week"&&(native==="day"||native==="event")&&kOf("month")>=4)continue;
    if(k0>60)continue;
    if(native==="event"){var nb=new Set();D2.forEach(function(x){nb.add(S.bucketIndex(x*DAY,g0,phase))});if(nb.size/k0<.8&&kOf(GRAINS[gi+1])>=3)continue}
    break;
  }
  var g=GRAINS[gi],b0=S.bucketIndex(minT,g,phase),k=kOf(g);
  if(k>400)return null;
  var per=g===native||native==="event"||native==="year"?null:native==="day"&&(g==="month"||g==="quarter"||g==="year")?"day":native==="week"&&(g==="month"||g==="quarter"||g==="year")?"week":null;
  /* 4. buckets */
  var idx=new Int32Array(N).fill(-1),n=new Array(k).fill(0),dsets=[];for(i=0;i<k;i++)dsets.push(new Set());
  for(i=0;i<N;i++){if(mask&&!mask[i])continue;v=vals[i];if(v!==v||v==null)continue;d=Math.floor(v/DAY);if(drop.has(d))continue;
    var b=S.bucketIndex(v,g,phase)-b0;if(b<0||b>=k)continue;idx[i]=b;n[b]++;dsets[b].add(d)}
  var sub={week:{month:"units",quarter:"units",year:"units"},month:{quarter:3,year:12},quarter:{year:4}};
  var ratio=1;
  if(native==="day"&&g!=="day"&&k>=3){var rs=[];for(i=1;i<k-1;i++){if(!n[i])continue;var a0=Math.round(S.bucketStart(b0+i,g,phase)/DAY),a1=Math.round(S.bucketStart(b0+i+1,g,phase)/DAY),od=openDaysBetween(a0,a1,open);if(od)rs.push(dsets[i].size/od)}if(rs.length)ratio=Math.min(1,medianOf(rs))}
  var buckets=[];
  for(i=0;i<k;i++){
    var st=S.bucketStart(b0+i,g,phase),en=S.bucketStart(b0+i+1,g,phase),sd=Math.round(st/DAY),ed=Math.round(en/DAY);
    var units=per==="day"?openDaysBetween(sd,ed,open):per==="week"?phaseDaysBetween(sd,ed,phase):1;
    var bk={start:st,end:en,label:S.bucketLabel(b0+i,g,false,phase),short:S.bucketLabel(b0+i,g,true,phase),n:n[i],days:dsets[i].size,partial:false,missing:n[i]===0,units:units,calDays:ed-sd};
    /* 5. partial buckets */
    if(!bk.missing){
      if((native==="day")&&g!=="day"){
        var full=openDaysBetween(sd,ed,open),cov=openDaysBetween(Math.max(sd,dMin),Math.min(ed,dMax+1),open);
        if(full>0&&cov/full<.97&&dsets[i].size<.97*ratio*full-.01)bk.partial=true;
      }else if(native==="event"&&g!=="day"){
        if(i===k-1&&(ed-(dMax+1))>1.5*med)bk.partial=true;
        if(i===0&&(dMin-sd)>1.5*med)bk.partial=true;
      }else if(sub[native]&&sub[native][g]!=null){
        var exp=sub[native][g]==="units"?phaseDaysBetween(sd,ed,phase):sub[native][g];
        if(dsets[i].size<exp)bk.partial=true;
      }
    }
    buckets.push(bk);
  }
  /* 7. weekday analysis is allowed only for daily events */
  var perWd=[0,0,0,0,0,0,0];D2.forEach(function(x){perWd[weekdayOf(x)]++});
  var weekdayOk=(native==="day"||(native==="event"&&D2.length/spanDays>=.4))&&perWd.every(function(c){return c===0||c>=8})&&perWd.filter(Boolean).length>=2;
  var lo=new Date(minT),hi=new Date(maxT),months=(hi.getUTCFullYear()*12+hi.getUTCMonth())-(lo.getUTCFullYear()*12+lo.getUTCMonth())+1;
  var TM={col:col.name,native:native,grain:g,perDay:per==="day",per:per,buckets:buckets,
    idx:idx,trimmed:trimmed,trimmedRows:trimmedRows,weekdayOk:weekdayOk,months:months,min:minT,max:maxT,source:"native",b0:b0,phase:phase,
    medianGap:med,spanDays:spanDays,openWeekdays:open,distinctDays:D2.length,rows:R-trimmedRows};
  Object.defineProperty(TM,"index",{enumerable:false,value:function(t){if(t==null||t!==t)return -1;var x=S.bucketIndex(t,g,phase)-b0;return x>=0&&x<k?x:-1}});
  return TM;
}
/* the legacy timeBuckets() result for a TimeModel (ctx.TB, deprecated) */
function legacyBuckets(T){if(!T)return null;return {g:T.grain,k:T.buckets.length,idx:T.idx,labels:T.buckets.map(function(b){return b.label}),short:T.buckets.map(function(b){return b.short}),
  partial:T.buckets.map(function(b){return b.partial}),min:T.min,max:T.max,b0:T.b0}}
/* Step 0 adapter, kept for old callers: wraps a legacy timeBuckets() result in the TimeModel shape */
function timeModelFromBuckets(TB,tcol){
  if(!TB||!tcol)return null;
  var g=TB.g,k=TB.k,b0=TB.b0,vals=tcol.values,N=vals.length,i,b,d;
  var n=new Array(k).fill(0),daySets=[],distinct=new Set();for(i=0;i<k;i++)daySets.push(new Set());
  for(i=0;i<N;i++){b=TB.idx[i];if(b<0)continue;n[b]++;d=Math.floor(vals[i]/DAY);daySets[b].add(d);distinct.add(d)}
  var buckets=[];
  for(i=0;i<k;i++)buckets.push({start:S.bucketStart(b0+i,g),end:S.bucketStart(b0+i+1,g),label:TB.labels[i],short:TB.short[i],n:n[i],days:daySets[i].size,partial:!!TB.partial[i],missing:n[i]===0,units:1});
  var days=Array.from(distinct).sort(function(a,b){return a-b}),native=nativeFreq(days);
  var spanDays=days.length?days[days.length-1]-days[0]+1:0,perWd=[0,0,0,0,0,0,0];days.forEach(function(x){perWd[weekdayOf(x)]++});
  var weekdayOk=(native==="day"||(native==="event"&&spanDays>0&&days.length/spanDays>=.4))&&perWd.every(function(c){return c===0||c>=8});
  var lo=new Date(TB.min),hi=new Date(TB.max),months=(hi.getUTCFullYear()*12+hi.getUTCMonth())-(lo.getUTCFullYear()*12+lo.getUTCMonth())+1;
  var TM={col:tcol.name,native:native,grain:g,perDay:false,per:null,buckets:buckets,idx:TB.idx,trimmed:[],weekdayOk:weekdayOk,months:months,min:TB.min,max:TB.max,source:"buckets",b0:b0,phase:0};
  Object.defineProperty(TM,"index",{enumerable:false,value:function(t){if(t!==t||t==null)return -1;var x=S.bucketIndex(t,g)-b0;return x>=0&&x<k?x:-1}});
  return TM;
}

/* ======================= aggregation over virtual and real measures ======================= */
/* m.count: rows; m.ratio: ratio of sums (num/den, or (num-den)/num for margins); m.agg 'wavg': weighted by m.wcol; else sum or avg of m.values */
function accum(m,keyOf,K,N){
  var s=new Float64Array(K),n=new Float64Array(K),i,k,v;
  if(m.count){for(i=0;i<N;i++){k=keyOf(i);if(k>=0){s[k]++;n[k]++}}return {s:s,n:n}}
  if(m.ratio){var a=m.num.values,b=m.den.values,mg=m.kind==="margin";
    for(i=0;i<N;i++){k=keyOf(i);if(k<0)continue;var x=a[i],y=b[i];if(x!==x||y!==y)continue;if(mg){s[k]+=x-y;n[k]+=x}else{s[k]+=x;n[k]+=y}}return {s:s,n:n}}
  var vals=m.values;
  if(m.agg==="wavg"&&m.wcol){var w=m.wcol.values;for(i=0;i<N;i++){k=keyOf(i);if(k<0)continue;v=vals[i];var ww=w[i];if(v!==v||ww!==ww)continue;s[k]+=ww*v;n[k]+=ww}return {s:s,n:n}}
  for(i=0;i<N;i++){k=keyOf(i);if(k<0)continue;v=vals[i];if(v!==v)continue;s[k]+=v;n[k]++}
  return {s:s,n:n};
}
function additive(m){return !!(m.count||(m.agg==="sum"&&!m.ratio))}
function aval(m,s,n){if(additive(m))return s;return n?s/n*(m.scale||1):NaN}
/* per-bucket series of a measure over a TimeModel: {y:[value|null], n:[rows]}; missing buckets are null, averages with no rows are null */
function seriesOf(TM,N,m){
  if(!TM||!TM.idx)return null;
  var k=TM.buckets.length,idx=TM.idx,a=accum(m,function(i){return idx[i]},k,N),y=[];
  for(var i=0;i<k;i++)y.push(TM.buckets[i].missing||(!additive(m)&&!a.n[i])?null:aval(m,a.s[i],a.n[i]));
  return {y:y,n:Array.from(a.n)};
}
/* a measure grouped by a category column: {labels, n:Float64Array, sum:Float64Array}; m null or m.count counts rows */
function groupOf(d,m){var g=groupBy(d.codes,d.labels.length,m&&!m.count?m.values:null);return {labels:d.labels,n:g.n,sum:g.sum}}

/* ======================= insights hook ======================= */
function emptyInsights(){return {findings:[],kpis:[],summary:[],ratios:[],recipe:null,notes:[],suppress:[]}}
function validFinding(f){return !!f&&typeof f==="object"&&typeof f.id==="string"&&typeof f.kind==="string"&&typeof f.headline==="string"&&typeof f.score==="number"&&isFinite(f.score)}
/* calls EA.insights.extend(ctx) when insights.js is loaded; a missing module, a throw or a malformed result never breaks the report */
function runInsights(ctx){
  var out=emptyInsights(),I=EA.insights,r=null;
  if(I&&typeof I.extend==="function"){try{r=I.extend(ctx)}catch(e){if(typeof console!=="undefined"&&console.warn)console.warn("Skive A: insights.extend failed",e)}}
  if(r&&typeof r==="object"){
    if(Array.isArray(r.findings))out.findings=r.findings.filter(validFinding);
    if(Array.isArray(r.kpis))out.kpis=r.kpis;
    if(Array.isArray(r.summary))out.summary=r.summary.filter(function(s){return typeof s==="string"});
    if(Array.isArray(r.ratios))out.ratios=r.ratios;
    if(r.recipe&&typeof r.recipe==="object")out.recipe=r.recipe;
    if(typeof r.tested==="number"&&isFinite(r.tested))out.tested=r.tested;
    if(Array.isArray(r.notes))out.notes=r.notes.filter(function(n){return n&&typeof n.text==="string"&&(n.level==="warn"||n.level==="info")});
    if(Array.isArray(r.suppress))out.suppress=r.suppress.filter(function(x){return x&&typeof x.id==="string"&&x.suppress!==false});
  }
  return out;
}

/* ======================= vocabularies ======================= */
var STATUS_WORDS=new Set(("won lost closed open active inactive terminated churned cancelled canceled refunded paid unpaid pending yes no y n true false "+
  "prospecting prospect qualification qualified proposal negotiation discovery demo completed complete in progress draft approved rejected overdue resigned "+
  "retired on leave current former trial shipped delivered returned declined accepted expired renewed").split(" "));
var STATUS_NAME=/status|stage|state|outcome|result|won|churn|active|approved|paid/i;
var LIKERT_ORDER=[
  ["strongly disagree","disagree","somewhat disagree","neither agree nor disagree","neutral","somewhat agree","agree","strongly agree"],
  ["very dissatisfied","dissatisfied","somewhat dissatisfied","neutral","somewhat satisfied","satisfied","very satisfied"],
  ["never","rarely","sometimes","often","usually","always"],
  ["very unlikely","unlikely","neutral","likely","very likely"],
  ["very poor","poor","fair","good","very good","excellent"]];
var ENTITY_DATE=/hire|hired|start|created|birth|born|restock|\blast\b|termination|terminated|joined|signup|sign up|opened|onboard/i;
var FUNNEL=/impression|click|session|user|visit|pageview|page view|lead|signup|sign up|trial|conversion|order|purchase|install|download|open|send|sent|deliver|view|reach/i;
var FLOW=/impression|click|session|user|visit|pageview|lead|signup|conversion|order|purchase|revenue|sales|cost|spend|profit|units|quantity|qty|amount|income|margin|install/i;
var OHLC=/^(adj\.?\s*)?(open|high|low|close)(ing)?(\s*price)?$/i;
var PERIOD_HEAD=/^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*'?\d{0,4}$|^(19|20)\d\d$|^q[1-4]\s*'?\d{0,4}$|^fy\s*'?\d{2,4}$|^\d{4}[-\s]?q[1-4]$/i;
var MONEYISH=/profit|income|earning|margin|net|gain|loss|ebit|cash\s*flow|balance|p&l|pnl|result/i;

function isStatusDim(d,N){
  if(!d.labels||d.labels.length>10)return false;
  var ok=0,tot=0;d.labels.forEach(function(l,i){var c=d.counts?d.counts[i]:0;tot+=c;
    var w=String(l).toLowerCase().replace(/[^a-z\s]/g," ").trim().split(/\s+/);if(w.length&&w[0]&&w.every(function(x){return STATUS_WORDS.has(x)}))ok+=c});
  return tot>0&&ok/tot>=.9&&(STATUS_NAME.test(d.name)||d.labels.length<=4);
}
function likertScale(d){
  if(!d.labels||d.labels.length<3||d.labels.length>8)return null;
  var L=d.labels.map(function(l){return String(l).toLowerCase().trim()});
  for(var s=0;s<LIKERT_ORDER.length;s++){var o=LIKERT_ORDER[s];if(L.every(function(l){return o.indexOf(l)>=0}))
    return {kind:"likert",order:d.labels.slice().sort(function(a,b){return o.indexOf(a.toLowerCase().trim())-o.indexOf(b.toLowerCase().trim())})}}
  return null;
}
function oneOf(s){return EA.stats.oddName(s)?"label under “"+s+"”":s}
/* "groups of X" for headers longer than 3 words (B9) */
function plural(s){if(String(s).split(/\s+/).length>3)return "groups of “"+s+"”";if(EA.stats.oddName(s))return "labels under “"+s+"”";if(isPlural(s))return s;
  if(/[^aeiou]y$/i.test(s))return s.slice(0,-1)+"ies";if(/(s|x|ch|sh)$/i.test(s))return s+"es";return s+"s"}

/* ======================= analyze ======================= */
function tableSeed(table,N){
  var parts=[N,(table.headers||[]).join("|")],c=(table.cols||[]).filter(function(c){return c.values})[0];
  if(c)for(var i=0;i<Math.min(64,c.values.length);i++)parts.push(c.values[i]);
  return sig.hash(parts.join(","));
}
function numToCategory(c){
  var map=new Map(),labels=[],counts=[],codes=new Int32Array(c.values.length).fill(-1),i;
  var vs=[];for(i=0;i<c.values.length;i++){var v=c.values[i];if(v===v&&!map.has(v)){map.set(v,-1);vs.push(v)}}
  vs.sort(function(a,b){return a-b});vs.forEach(function(v,j){map.set(v,j);labels.push(fmt(v,{t:"number",compact:false}));counts.push(0)});
  for(i=0;i<c.values.length;i++){var x=c.values[i];if(x===x){codes[i]=map.get(x);counts[codes[i]]++}}
  delete c.values;delete c.stats;c.type="category";c.labels=labels;c.counts=counts;c.codes=codes;c.ordered=labels.map(function(_,j){return j});c.role="category";
}
function categoryToMeasure(c){
  var num=c.labels.map(function(l){var I=EA.ingest;var x=I&&I.parseNum?I.parseNum(String(l)):parseFloat(l);return isFinite(x)?x:NaN});
  if(num.filter(function(x){return x===x}).length<num.length*.8)return;
  var v=new Float64Array(c.codes.length).fill(NaN);for(var i=0;i<c.codes.length;i++)if(c.codes[i]>=0)v[i]=num[c.codes[i]];
  delete c.codes;delete c.labels;delete c.counts;c.values=v;c.type="number";c.role="measure";
}
function subsetCols(cols,rows,N0){
  var M=rows.length;
  return cols.map(function(c){
    var o=Object.assign({},c),i;o.n=M;
    if(c.values){var v=new Float64Array(M),miss=0;for(i=0;i<M;i++){v[i]=c.values[rows[i]];if(v[i]!==v[i])miss++}o.values=v;o.missing=Math.min(miss,M);o.present=M-miss;o.unreadable=0}
    else if(c.codes){var cnt=new Array(c.labels.length).fill(0),cc=new Int32Array(M);for(i=0;i<M;i++){cc[i]=c.codes[rows[i]];if(cc[i]>=0)cnt[cc[i]]++}
      var remap=new Int32Array(c.labels.length).fill(-1),labels=[],counts=[];cnt.forEach(function(x,j){if(x>0){remap[j]=labels.length;labels.push(c.labels[j]);counts.push(x)}});
      var miss2=0;for(i=0;i<M;i++){if(cc[i]>=0)cc[i]=remap[cc[i]];else miss2++}
      o.codes=cc;o.labels=labels;o.counts=counts;o.missing=miss2;o.present=M-miss2;delete o.ordered}
    else{o.missing=0;o.present=M}
    if(c.keys){var kk=new Array(M);for(i=0;i<M;i++)kk[i]=c.keys[rows[i]];o.keys=kk}
    if(c.typed)o.typed=rows.length===c.typed.length?c.typed:Array.prototype.map.call(rows,function(r){return c.typed[r]});
    return o;
  });
}
function dateArg(x){if(typeof x==="number")return x;var t=Date.parse(String(x));return isFinite(t)?t:NaN}
/* config.filter: [{col, op:'in'|'notin'|'between', values}] -> {mask, rows, info} */
function buildFilter(cols,filters,N){
  var mask=new Uint8Array(N).fill(1),info=[],byName={};cols.forEach(function(c){byName[c.name]=c});
  filters.forEach(function(f){
    var c=f&&byName[f.col],vals=Array.isArray(f&&f.values)?f.values:[],op=f&&f.op,i;
    if(!c||["in","notin","between"].indexOf(op)<0){info.push({col:f&&f.col,op:op,values:vals,applied:false});return}
    if(c.codes){
      if(op==="between"){info.push({col:c.name,op:op,values:vals,applied:false});return}
      var want=new Set(vals.map(function(v){return String(v).toLowerCase().trim()})),hit=new Uint8Array(c.labels.length);
      var said=EA.semantics&&EA.semantics.saidNumber?EA.semantics.saidNumber(c).labels:c.labels;   /* "press 4" picks the rows marked 4 */
      c.labels.forEach(function(l,j){hit[j]=want.has(String(l).toLowerCase().trim())||want.has(String(said[j]).toLowerCase().trim())?1:0});
      for(i=0;i<N;i++){var cd=c.codes[i],h=cd>=0&&hit[cd];if(op==="in"?!h:h)mask[i]=0}
    }else if(c.keys&&op!=="between"){   /* an identifier: "lot 223" picks the row marked 223 */
      var bare=vals.map(function(v){return String(v).toLowerCase().trim()}),nn=EA.semantics&&EA.semantics.nounOf?EA.semantics.nounOf(c.name):"",ask={};bare.forEach(function(v){ask[v]=1;if(nn&&v.indexOf(nn+" ")===0)ask[v.slice(nn.length+1)]=1});
      for(i=0;i<N;i++){var ky=ask[String(c.keys[i]==null?"":c.keys[i]).toLowerCase().trim()]===1;if(op==="in"?!ky:ky)mask[i]=0}
    }else if(c.values){
      var isD=c.type==="date",num=vals.map(function(v){return isD?dateArg(v):typeof v==="number"?v:parseFloat(v)});
      for(i=0;i<N;i++){var x=c.values[i];
        if(op==="between"){var lo=num[0]===num[0]?num[0]:-Infinity,hi=num[1]===num[1]?num[1]:Infinity;if(isD&&num[1]===num[1])hi=num[1]+DAY-1;if(!(x>=lo&&x<=hi))mask[i]=0}
        else{var inn=x===x&&num.some(function(y){return isD?Math.floor(y/DAY)===Math.floor(x/DAY):y===x});if(op==="in"?!inn:inn)mask[i]=0}}
    }else{info.push({col:c.name,op:op,values:vals,applied:false});return}
    info.push({col:c.name,op:op,values:vals,applied:true});
  });
  var rows=[];for(var j=0;j<N;j++)if(mask[j])rows.push(j);
  return {mask:mask,rows:rows,info:info};
}
function filterText(info){
  return info.filter(function(f){return f.applied}).map(function(f){var v=f.values.map(String);
    return f.op==="between"?f.col+" is between "+v[0]+" and "+v[1]:f.col+(f.op==="in"?" is ":" is not ")+(v.length>1?v.slice(0,-1).join(", ")+" or "+v[v.length-1]:v[0])}).join(" and ");
}
/* a Year column (with an optional Month or Quarter companion) becomes the time axis when there is no date column (B1.8) */
var MONTH_IX={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
function yearOf(l){var s=String(l).trim(),m=/^(?:fy\s*'?)?(\d{4}|\d{2})$/i.exec(s);if(!m)return NaN;var y=+m[1];if(m[1].length===2)y+=2000;return y>=1900&&y<=2100?y:NaN}
function monthOf(l){var s=String(l).trim().toLowerCase();if(/^\d{1,2}$/.test(s)){var x=+s;return x>=1&&x<=12?x-1:NaN}var k=MONTH_IX[s.slice(0,3)];return k!=null&&/^[a-z]+\.?$/.test(s)?k:NaN}
function quarterOf(l){var m=/^(?:q\s*)?([1-4])$/i.exec(String(l).trim());return m?+m[1]-1:NaN}
function yearAxis(cols,ex){
  var yc=cols.filter(function(c){return !ex[c.name]&&/^(fiscal\s*year|year|yr|fy)$/i.test(hintName(c.name))&&(c.codes||c.values)})[0];if(!yc)return null;
  var N=(yc.codes||yc.values).length,yv=new Float64Array(N).fill(NaN),i;
  if(yc.codes){var ly=yc.labels.map(yearOf);if(ly.some(function(x){return x!==x}))return null;for(i=0;i<N;i++)if(yc.codes[i]>=0)yv[i]=ly[yc.codes[i]]}
  else{for(i=0;i<N;i++){var v=yc.values[i];if(v===v){if(v!==Math.floor(v)||v<1900||v>2100)return null;yv[i]=v}}}
  var mc=cols.filter(function(c){return c!==yc&&!ex[c.name]&&c.codes&&/^(month|mon|month name|period)$/i.test(hintName(c.name))&&c.labels.every(function(l){return monthOf(l)===monthOf(l)})})[0];
  var qc=mc?null:cols.filter(function(c){return c!==yc&&!ex[c.name]&&c.codes&&/^(quarter|qtr|q)$/i.test(hintName(c.name))&&c.labels.every(function(l){return quarterOf(l)===quarterOf(l)})})[0];
  var out=new Float64Array(N).fill(NaN),pres=0,parts=[yc.name];
  var ml=mc?mc.labels.map(monthOf):null,ql=qc?qc.labels.map(quarterOf):null;if(mc)parts.push(mc.name);if(qc)parts.push(qc.name);
  for(i=0;i<N;i++){if(yv[i]!==yv[i])continue;var mo=0;
    if(mc){if(mc.codes[i]<0)continue;mo=ml[mc.codes[i]]}else if(qc){if(qc.codes[i]<0)continue;mo=ql[qc.codes[i]]*3}
    out[i]=Date.UTC(yv[i],mo,1);pres++}
  if(pres<3)return null;
  return {name:parts.join(" and "),type:"date",synthetic:true,values:out,n:N,present:pres,missing:N-pres,parts:parts};
}

function analyze(table,config){
  config=config||{};
  var ex=Object.assign({},config.exclude||{}),aggCfg=config.agg||{},roles=(config.read&&config.read.roles)||{};
  var N0=table.n,findings=[],quality=[].concat(table.notes||[]),reasons=[];
  /* working copies: analyze never changes the cached table */
  var cols=(table.cols||[]).map(function(c){return Object.assign({},c)});
  cols.forEach(function(c){var r=roles[c.name]||c.role;
    if(r==="ignore")ex[c.name]=true;
    else if(r==="id"&&c.type!=="id"){c.type="id";c.role="id";delete c.values;delete c.codes;delete c.labels}
    else if(r==="category"&&c.values&&c.type!=="date"&&c.type!=="category")numToCategory(c);
    else if(r==="measure"&&c.type==="category"&&c.codes)categoryToMeasure(c);
  });
  /* filters (F6) are applied before all analysis */
  var mask=null,filterInfo=null,N=N0;
  if(Array.isArray(config.filter)&&config.filter.length){
    var fl=buildFilter(cols,config.filter,N0);
    if(fl.info.some(function(f){return f.applied})){mask=fl.mask;cols=subsetCols(cols,fl.rows,N0);N=fl.rows.length;filterInfo={filters:fl.info,rows:N,of:N0}}
    else filterInfo={filters:fl.info,rows:N0,of:N0};
    if(fl.info.some(function(f){return !f.applied}))quality.push({level:"warn",text:"A filter on "+fl.info.filter(function(f){return !f.applied}).map(function(f){return "“"+f.col+"”"}).join(", ")+" could not be applied and was ignored."});
    if(mask)quality.unshift({level:"info",text:"Showing only rows where "+filterText(fl.info)+" ("+N.toLocaleString("en-US")+" of "+N0.toLocaleString("en-US")+" rows)."});
  }
  var seed=tableSeed(table,N)^sig.hash(JSON.stringify(config.filter||null));
  var rowWord=N===1?"row":"rows";
  if(!N)return emptyReport(table,cols,ex,quality,filterInfo);
  /* profile */
  var cells=0,miss=0;
  cols.forEach(function(c){
    cells+=c.n;miss+=c.missing+(c.unreadable||0);
    if(c.values&&c.type!=="date"){
      var bad=0;for(var i=0;i<c.values.length;i++)if(c.values[i]===Infinity||c.values[i]===-Infinity)bad++;
      if(bad){var cv=Float64Array.from(c.values);for(i=0;i<cv.length;i++)if(!isFinite(cv[i]))cv[i]=NaN;c.values=cv;c.unreadable=(c.unreadable||0)+bad;c.present-=bad}
      c.stats=describe(c.values);c.agg=aggCfg[c.name]||defaultAgg(c)}
    if(c.type==="date"){var lo=Infinity,hi=-Infinity;for(var j=0;j<c.values.length;j++){var v=c.values[j];if(v===v){if(v<lo)lo=v;if(v>hi)hi=v}}c.min=lo;c.max=hi}
  });
  var used=cols.filter(function(c){return !ex[c.name]});
  var cand=used.filter(function(c){return c.values&&c.type!=="date"&&c.type!=="id"&&!c.code&&c.stats&&c.stats.n>=2&&c.stats.max>c.stats.min&&isFinite(c.stats.sum)});
  var byName={};cols.forEach(function(c){byName[c.name]=c});
  /* weighted averages chosen in Edit: agg 'wavg:<col>' */
  cand.forEach(function(c){var a=aggCfg[c.name];if(typeof a==="string"&&a.indexOf("wavg:")===0){var w=byName[a.slice(5)];if(w&&w.values){c.agg="wavg";c.wcol=w}else c.agg="avg"}});
  /* price x quantity (B5): Z = X*Y row by row -> the price-like member is averaged and Z is derived */
  var derived=detectProducts(cand,N);
  derived.forEach(function(dv){
    if(!aggCfg[dv.price.name])dv.price.agg="avg";dv.z.derivedFrom=[dv.x.name,dv.y.name];
    quality.push({level:"info",text:"“"+dv.z.name+"” matches “"+dv.x.name+"” × “"+dv.y.name+"”"+(dv.exact?"":" (with an extra factor such as a discount)")+" row by row, so “"+dv.price.name+"” is averaged rather than added up."});
  });
  detectSums(cand,N).forEach(function(s){s.z.derivedFrom=(s.z.derivedFrom||[]).concat([s.x.name,s.y.name]);s.z.sumOf=[s.x.name,s.y.name]});
  cand.forEach(function(m){m.fmt=colFmt(m)});
  /* second edition: units and scales named in a header or a title are written beside every figure, and left out of the name */
  S.say(null);if(EA.book&&EA.book.compose&&config.book!==false&&EA.semantics&&EA.semantics.dress)S.say(EA.semantics.dress(used,table.read));
  /* virtual measures (F4): config.ratios [{name, num, den, kind:'rate'|'per'|'margin'|'product'}] */
  var virtuals=[];
  (Array.isArray(config.ratios)?config.ratios:[]).forEach(function(r){
    var a=r&&byName[r.num],b=r&&byName[r.den];if(!a||!b||!a.values||!b.values||a.type==="date"||b.type==="date")return;
    var name=r.name||(r.kind==="product"?nice(a.name)+" × "+nice(b.name):nice(a.name)+" per "+ph(b.name));
    if(byName[name])name+=" (computed)";
    if(r.kind==="product"){var pv=new Float64Array(N);for(var i=0;i<N;i++)pv[i]=a.values[i]*b.values[i];
      var pm={name:name,virtual:true,values:pv,type:a.type==="currency"||b.type==="currency"?"currency":"number",sym:a.sym||b.sym,n:N,missing:0,present:N,derivedFrom:[a.name,b.name]};
      pm.stats=describe(pv);pm.present=pm.stats.n;pm.missing=N-pm.stats.n;pm.agg=aggCfg[name]||"sum";pm.fmt=colFmt(pm);if(pm.stats.n>=2&&pm.stats.max>pm.stats.min){virtuals.push(pm);byName[name]=pm}return}
    var kind=r.kind==="per"||r.kind==="margin"?r.kind:"rate",scale=kind==="per"?1:100,rv=new Float64Array(N).fill(NaN);
    for(i=0;i<N;i++){var x=a.values[i],y=b.values[i];if(x===x&&y===y){if(kind==="margin"){if(x)rv[i]=100*(x-y)/x}else if(y)rv[i]=scale*x/y}}
    var vm={name:name,virtual:true,ratio:true,kind:kind,num:a,den:b,scale:scale,agg:"ratio",values:rv,rowValues:rv,n:N,type:kind==="per"?a.type:"percent",sym:a.sym,
      fmt:kind==="per"?(a.type==="currency"?{t:"currency",sym:a.sym}:{t:"number"}):{t:"percent"},derivedFrom:[a.name,b.name]};
    vm.stats=describe(rv);if(vm.stats.n>=2){virtuals.push(vm);byName[name]=vm}
  });
  /* primary (B5): scored over every measure before the cap; averaged, code-like and per-unit columns are never the primary total */
  var COUNT={name:"Rows",count:true,agg:"sum",fmt:{t:"count"},label:"rows",stats:{}};
  var pool=cand.concat(virtuals),primary=null;
  if(config.primary){primary=pool.filter(function(m){return m.name===config.primary})[0]||null}
  if(!primary){
    var best=-1;
    pool.forEach(function(m){if(m.ratio||m.agg!=="sum"||PER_UNIT.test(hintName(m.name)))return;
      var nm=hintName(m.name),s=3+(m.type==="currency"?2:0)+(PRIMARY_HINT.test(nm)?3:0)+(/revenue|sales/i.test(nm)?2:0)+(m.derivedFrom?1:0)+m.present/m.n;if(s>best){best=s;primary=m}});
    if(!primary)pool.forEach(function(m){if(m.ratio||/price|cost|msrp|fare|^(adj\.?\s*)?(open|high|low|close)$/i.test(hintName(m.name)))return;
      var s=(m.type==="currency"?2:0)+(PRIMARY_HINT.test(hintName(m.name))?3:0)+m.present/m.n;if(s>best){best=s;primary=m}});
  }
  var measures=cand.slice(0,12);
  if(primary&&!primary.virtual&&measures.indexOf(primary)<0)measures=cand.slice(0,11).concat([primary]);
  measures=virtuals.concat(measures);
  var P=primary||COUNT;
  /* dimensions */
  var allDates=used.filter(function(c){return c.type==="date"}).sort(function(a,b){return b.present-a.present});
  var yAxis=allDates.length?null:yearAxis(used,ex);
  var dates=yAxis?[yAxis]:allDates;
  var dimsAll=used.filter(function(c){return c.type==="category"&&c.labels&&c.labels.length>=2&&!(yAxis&&yAxis.parts.indexOf(c.name)>=0)});
  /* second edition: "Press 4", not "4" */
  if(EA.book&&EA.book.compose&&config.book!==false&&EA.semantics&&EA.semantics.saidNumber)dimsAll=dimsAll.map(EA.semantics.saidNumber);
  dimsAll.forEach(function(d){if(!d.scale){var sc=likertScale(d);if(sc)d.scale=sc}d.status=isStatusDim(d,N)});
  var dims=dimsAll.slice(0,10);
  var nested=nestedDims(dims,N);
  function mName(m,start){ /* phrase for a measure in a sentence */
    if(!m.count&&longName(m.name)){var q="\u201c"+nice(m.name).replace(/\s*\([^)]*\)\s*$/,"")+"\u201d";var t=m.agg==="avg"||m.agg==="wavg"?"average score for "+q:"total for "+q;return start?cap(t):t}
    var s=m.count?"the number of rows":m.ratio?ph(m.name):m.agg==="avg"||m.agg==="wavg"?avgOf(m.name):ph(m.name);
    if(!m.count&&m.agg==="sum"&&!start)s="total "+s;
    return start?cap(m.count?"The number of rows":m.ratio?nice(m.name):m.agg==="avg"||m.agg==="wavg"?cap(avgOf(m.name)):nice(m.name)):s;
  }
  function mTitle(m){return m.count?"Rows":m.ratio?nice(m.name):m.agg==="avg"||m.agg==="wavg"?cap(avgOf(m.name)):nice(m.name)}
  function vals(m){return m.count?null:m.values}
  function money(m){return !m.count&&(m.type==="currency"||MONEYISH.test(hintName(m.name)))}
  function add(f){f.cols=f.cols||[];f.caveats=(f.caveats||[]).filter(Boolean);if(P&&!P.count&&f.cols[0]===P.name&&(f.kind==="trend"||f.kind==="concentration"))f.score+=8;f.score=Math.round(Math.max(1,Math.min(99,f.score)));findings.push(f)}
  var tested=0;
  /* a short label for one row: value, the most detailed category and the date */
  var labelDim=dimsAll.concat(used.filter(function(c){return c.type==="category"&&c.labels&&dimsAll.indexOf(c)<0&&!(yAxis&&yAxis.parts.indexOf(c.name)>=0)})).sort(function(a,b){return b.labels.length-a.labels.length})[0];
  function rowLabel(i,m){var p=[fmt(m.values?m.values[i]:1,m.fmt)];if(labelDim&&labelDim.codes[i]>=0)p.push(labelDim.labels[labelDim.codes[i]]);
    var dc=tcol||allDates[0];if(dc&&dc.values[i]===dc.values[i]){if(dc.synthetic&&T&&T.idx[i]>=0)p.push(T.buckets[T.idx[i]].label);else{var q=S.ymd(dc.values[i]);p.push(MONTHS[q[1]]+" "+q[2]+", "+q[0])}}return p.join(", ")}
  function dominated(orig,m,row,what,detail){
    var lab=rowLabel(row,m);
    return {id:"dominated|"+orig.id,kind:"outliers",score:Math.max(30,orig.score-6),title:"One row behind "+orig.title.charAt(0).toLowerCase()+orig.title.slice(1),
      headline:"One row ("+lab+") drives "+what+".",detail:detail+" Check this row before relying on the pattern.",
      caveats:["Unusual is not the same as wrong."],stat:{value:fmt(m.values?m.values[row]:1,m.fmt),label:"one row"},cols:orig.cols,
      facts:Object.assign({row_value:m.values?m.values[row]:null},orig.facts||{}),chart:orig.chart,dominatedBy:{row:row,value:m.values?m.values[row]:null,label:lab},conf:null};
  }

  /* --- quality notes --- */
  var fillPct=cells?100*(1-miss/cells):100;
  if(table.dupes&&!mask)quality.push({level:"warn",text:table.dupes.toLocaleString("en-US")+" "+(table.dupes===1?"row is an exact copy":"rows are exact copies")+" of an earlier row. They are still counted; remove them from the file if they are mistakes."});
  var euCols=[];
  cols.forEach(function(c){
    var nm="“"+c.name+"”";
    if(c.type==="empty")return;
    var mp=100*c.missing/c.n;
    if(c.missing&&mp>=1)quality.push({level:mp>=20?"warn":"info",text:nm+" is blank in "+c.missing.toLocaleString("en-US")+" of "+c.n.toLocaleString("en-US")+" rows ("+pct(mp)+"). Those rows are left out of anything that uses this column."});
    if(c.unreadable)quality.push({level:"warn",text:c.unreadable.toLocaleString("en-US")+" "+(c.unreadable===1?"value":"values")+" in "+nm+" could not be read as a "+(c.type==="date"?"date":"number")+" and "+(c.unreadable===1?"was":"were")+" treated as blank."});
    if(c.numFormat==="eu")euCols.push(c.name);
    if(c.type==="date"&&c.dayFirst)quality.push({level:"info",text:"Dates in "+nm+" were read as day/month/year, because at least one has a day above 12."});
    if(c.merged)quality.push({level:"info",text:nm+" had labels that differed only in capital letters or spacing. They were combined."});
    if(c.variants&&c.variants.length)quality.push({level:"info",text:nm+" has labels that differ only in capital letters ("+c.variants.slice(0,2).map(function(v){return v.map(function(x){return "\u201c"+x+"\u201d"}).join(" and ")}).join("; ")+"). They are kept as written; you can combine them under What are we measuring."});
    if(c.type==="date"&&c.ambiguous)quality.push({level:"warn",text:"Dates in "+nm+" could be month first or day first. Nothing in the column settles it, so they were read as month/day/year."});
    if(c.type==="category"&&c.labels&&c.labels.length===1)quality.push({level:"info",text:nm+" has the same value in every row, so it adds nothing to compare."});
    if(c.stats&&c.stats.n&&c.stats.max===c.stats.min)quality.push({level:"info",text:nm+" is the same number in every row."});
    if(c.stats&&c.stats.negatives&&c.stats.negatives<c.stats.n*.05&&c.agg==="sum")quality.push({level:"info",text:nm+" has "+c.stats.negatives+" negative "+(c.stats.negatives===1?"value":"values")+" (refunds or corrections, perhaps). They are included in totals."});
  });
  /* a debit/credit marker column (S/H, Dr/Cr, Debit/Credit) next to all-positive amounts: totals add money in and money out together */
  var DCR=/^(s|h|soll|haben|d|c|dr|cr|debit|credit|debet|in|out|withdrawal|deposit)$/i;
  cols.forEach(function(c){
    if(c.type!=="category"||!c.labels||c.labels.length!==2||!c.labels.every(function(l){return DCR.test(String(l).trim())}))return;
    var amt=cols.filter(function(m){return m.stats&&m.stats.n&&m.agg==="sum"&&!m.stats.negatives&&m.stats.min>=0&&(m.type==="currency"||/amount|betrag|value|sum|montant|importe|bedrag/i.test(m.name))})[0];
    if(amt)quality.push({level:"warn",text:"“"+c.name+"” marks each row of “"+amt.name+"” as money in or money out ("+c.labels.join(" or ")+"), but every amount is positive, so totals here add both together. Use a signed amount column for net figures."});
  });
  /* one file-level note for the decimal comma instead of one per column */
  if(euCols.length)quality.push({level:"info",text:(euCols.length===1?"“"+euCols[0]+"” writes":euCols.length<=4?listJoin(euCols.map(function(n){return "“"+n+"”"}))+" write":"This file writes")+" numbers the European way, with a decimal comma (1.234,56). They were read that way."});
  if(N<30)quality.push({level:"warn",text:N===1?"There is only 1 row.":"There are only "+N+" rows. Patterns in a table this small can easily be chance."});

  /* --- time --- */
  var T=null,tcol=null,timeSkip=null;
  for(var di=0;di<dates.length&&!T;di++){var TM0=timeModel(dates[di],null);if(TM0&&TM0.buckets.length>=3){T=TM0;tcol=dates[di]}}
  if(T){
    var rpd=T.rows/T.distinctDays;
    if(T.spanDays<30&&(rpd>=3||/submit|timestamp|response|logged|time/i.test(tcol.name))){
      timeSkip={column:tcol.name,days:T.spanDays};
      quality.push({level:"info",text:"“"+tcol.name+"” covers only "+T.spanDays+" days, so the report does not look at change over time."});
      T=null;tcol=null;
    }
  }
  var idCol=used.filter(function(c){return c.type==="id"&&c.present>=.95*N})[0]||used.filter(function(c){return c.type==="category"&&c.labels&&c.labels.length===c.present&&c.present>=.95*N&&N>=10})[0];
  var entity=!!(T&&idCol&&!tcol.synthetic&&ENTITY_DATE.test(hintName(tcol.name)));
  var entityNoun=entity?entityNounOf(idCol.name):null,entityVerb=entity?entityVerbOf(tcol.name):null;
  if(T){
    if(T.trimmedRows){var tv=T.trimmed[0].value;
      quality.push({level:"warn",text:T.trimmedRows===1?"1 row dated "+dateLabel(tv)+" looks like a placeholder and was left out of the timeline.":T.trimmedRows.toLocaleString("en-US")+" rows with far-off dates (such as "+dateLabel(tv)+") look like placeholders and were left out of the timeline."})}
    var missL=T.buckets.filter(function(b){return b.missing}).map(function(b){return b.label});
    if(missL.length)quality.push({level:"info",text:missL.length<=3?"No rows for "+listJoin(missL)+", so "+(missL.length===1?"that "+T.grain+" is":"those "+T.grain+"s are")+" shown as a gap, not as zero.":"No rows for "+missL.length+" "+T.grain+"s between "+missL[0]+" and "+missL[missL.length-1]+"; they are shown as gaps, not as zero."});
  }
  var gWord=T?T.grain:"",gPl=gWord+"s";
  function lab(i){return (T.grain==="week"?"the ":"")+T.buckets[i].label}
  function inL(i){return T.grain==="day"?"on "+lab(i):"in "+lab(i)}

  if(T){
    var tm=entity?[COUNT]:[P].concat(measures.filter(function(m){return m!==P&&!(m.agg!=="sum"&&m.agg!=="avg"&&!m.ratio&&m.agg!=="wavg")}).slice(0,4));
    if(!entity&&!P.count&&tm.length<3&&(T.rows/T.distinctDays>=1.5||T.native==="event"))tm.push(COUNT);
    tm.forEach(function(m){var f=trendFinding(m);if(f)add(f)});
    if(T.weekdayOk&&!entity&&(P.agg==="sum"||P.count))weekdayFinding();
  }

  function trendFinding(m){
    var K=T.buckets.length,base=accum(m,function(i){return T.idx[i]},K,N);
    var R=evalSeries(m,base.s,base.n);if(!R)return null;
    tested++;
    var f=m.fmt,subj=entity?cap(entityNoun)+" "+entityVerb:mName(m,true),plu=entity||(!m.count&&m.agg==="sum"&&!m.ratio&&isPlural(nice(m.name).split(" ").pop())),was=plu?"were":"was",F=function(v){return fmt(v,f)},mon=money(m);
    var ch=R.chosen,y=R.y,L=R.L,first=R.full[0],head,det=[],score,test=null,stat,cav=[];
    var perW=T.per&&additive(m)?" per "+T.per:"";
    /* per-week mode (C3): the subject carries "per week" and every figure is a weekly average */
    var wkM=!!R.wk;if(wkM){subj=subj+" per week";perW=""}
    /* no "up 0%" or "0% below" (C9): an amount that rounds to zero has up === null and gives no phrase */
    function zeroish(c){return c.up===null||(c.amount!=null&&!/[1-9]/.test(String(c.amount)))}
    function updown(c){if(zeroish(c))return null;return c.kind==="pct"?(c.value>0?"up ":"down ")+c.amount:c.kind==="pts"?(c.value>0?"up ":"down ")+c.amount:null}
    function rel(c){if(zeroish(c))return null;return c.kind==="pct"||c.kind==="pts"?c.amount+(c.value>0?" above ":" below "):null}
    function move(a,b,la,lb){var A=F(a),B=F(b);
      if(A===B&&(a>=0)===(b>=0))return "was about level at "+B+" "+la+" and "+lb;
      if(a===0)return "went from 0 "+la+" to "+B+" "+lb;
      if(mon&&a<0&&b>0)return "turned from a loss of "+F(-a)+" "+la+" to a gain of "+B+" "+lb;
      if(mon&&a>0&&b<0)return "turned from a gain of "+A+" "+la+" to a loss of "+F(-b)+" "+lb;
      if(mon&&a<0&&b<0)return "stayed negative, with the loss "+(Math.abs(b)>Math.abs(a)?"widening":"narrowing")+" from "+F(-a)+" "+la+" to "+F(-b)+" "+lb;
      return (b>a?"rose":b<a?"fell":"stayed level")+" from "+A+" "+la+" to "+B+" "+lb}
    var label="",facts={first:y[first],last:y[L],previous:R.P>=0?y[R.P]:null,change_vs_previous_pct:R.P>=0&&y[R.P]?100*(y[L]-y[R.P])/Math.abs(y[R.P]):null,
      change_first_to_last_pct:y[first]?100*(y[L]-y[first])/Math.abs(y[first]):null,peak:R.peak,low:R.low,year_over_year_pct:R.yoy&&R.yoy.ch.kind==="pct"?R.yoy.ch.value:null,
      full_periods:R.full.length,per_day:!!perW&&T.per==="day",typical_move_pct:R.typRel!=null?100*R.typRel:null};
    if(ch&&ch.key==="ytd"){
      var yr=new Date(T.buckets[L].start).getUTCFullYear(),whole=ch.k===(T.grain==="month"?12:4),rng=whole?String(yr):rangeLabel(ch.cur[0],L),prng=whole?String(yr-1):rangeLabel(ch.prior[0],ch.prior[ch.prior.length-1]);
      head=updown(ch.ch)?subj+" "+(whole?"in ":"for ")+rng+" "+was+" "+updown(ch.ch)+" on "+(whole?prng:"the same "+gPl+" of "+(yr-1))+".":subj+" "+move(ch.b,ch.a,"in "+prng,"in "+rng)+".";
      det.push(rng+" "+(wkM?"averages "+F(ch.a)+" a week":(additive(m)?"totals ":"averages ")+F(ch.a))+", against "+F(ch.b)+" for "+prng+".");
      label=rng+" vs "+prng;facts.ytd_change_pct=ch.ch.kind==="pct"?ch.ch.value:null;facts.compared={current:ch.a,base:ch.b,period:rng,base_period:prng};
    }else if(ch&&ch.key==="t12"){
      head=updown(ch.ch)?subj+" over the 12 "+gPl.replace("quarters","months")+" to "+lab(L)+" "+was+" "+updown(ch.ch)+" on the 12 "+gPl.replace("quarters","months")+" before.":subj+" "+move(ch.b,ch.a,"in the 12 months before","in the 12 months to "+lab(L))+".";
      det.push("The latest 12 months "+(wkM?"average "+F(ch.a)+" a week":(additive(m)?"total ":"average ")+F(ch.a))+", against "+F(ch.b)+" for the 12 before.");
      label="12 months to "+T.buckets[L].short;facts.trailing12_change_pct=ch.ch.kind==="pct"?ch.ch.value:null;facts.compared={current:ch.a,base:ch.b};
    }else if(ch&&ch.key==="yoy"){
      head=updown(ch.ch)?subj+" "+inL(L)+" "+was+" "+updown(ch.ch)+" on "+lab(ch.base)+".":subj+" "+move(y[ch.base],y[L],inL(ch.base),inL(L))+".";
      det.push("It was "+F(y[L])+" "+inL(L)+", against "+F(y[ch.base])+" "+inL(ch.base)+".");
      label=lab(L)+" vs "+lab(ch.base);facts.compared={current:y[L],base:y[ch.base]};
    }else if(ch&&ch.key==="mk"){
      var up=ch.slope>0,rate=ch.logGrowth!=null?pct(Math.abs(ch.logGrowth))+" a "+gWord:ch.pts?strip(Math.abs(ch.slope).toFixed(2))+" points a "+gWord:F(Math.abs(ch.slope))+" a "+gWord;
      /* P13: a rate that rounds to zero is said as "less than", never "about 0 points" or "-0%" */
      var tiny=!/[1-9]/.test(rate.replace(/ a \w+$/,""));if(tiny)rate=(ch.logGrowth!=null?"less than 0.1%":ch.pts?"less than 0.01 points":"a very small amount")+" a "+gWord;
      head=subj+" "+(tiny?"drifted "+(up?"up":"down")+" slightly":up?"rose":"fell")+" from "+lab(first)+" to "+lab(L)+", by "+(tiny?"":"about ")+rate+" on the fitted trend.";
      ch.tiny=tiny;
      det.push("It was "+F(y[first])+" "+inL(first)+" and "+F(y[L])+" "+inL(L)+".");
      label=T.buckets[first].short+" to "+T.buckets[L].short;facts.growth_per_period_pct=ch.logGrowth;facts.mk_p=ch.p;
    }else if(ch&&ch.key==="run"){
      var upR=ch.up;
      head=ch.ch.kind==="pct"||ch.ch.kind==="pts"?subj+" "+(upR?"rose":"fell")+" every "+gWord+" from "+lab(first)+" to "+lab(L)+", "+(upR?"up ":"down ")+ch.ch.amount+" in all.":subj+" "+move(y[first],y[L],inL(first),inL(L))+", "+(upR?"rising":"falling")+" every "+gWord+".";
      det.push("It was "+F(y[first])+" "+inL(first)+" and "+F(y[L])+" "+inL(L)+".");
      label=T.buckets[first].short+" to "+T.buckets[L].short;facts.compared={current:y[L],base:y[first]};
    }else if(ch&&ch.key==="pop"&&ch.notable){
      head=rel(ch.ch)?subj+perW+" "+inL(L)+" "+was+" "+rel(ch.ch)+lab(R.P)+(ch.welch?".":", well outside the usual "+gWord+"-to-"+gWord+" move."):subj+" "+move(ch.a0,ch.b0,inL(R.P),inL(L))+".";
      det.push("It was "+F(y[L])+" "+inL(L)+", against "+F(y[R.P])+" "+inL(R.P)+(perW?" (compared per "+T.per+", because the "+gPl+" differ in length)":"")+".");
      label=lab(L)+" vs "+lab(R.P);facts.compared={current:y[L],base:y[R.P]};facts.z=ch.z;
    }
    if(head&&ch.p<.05){
      test={name:ch.test,p:ch.p,effect:ch.effect,effectName:ch.effectName,large:ch.large};
      score=44+Math.min(30,7*-Math.log10(Math.max(ch.p,1e-12)))+Math.min(14,ch.effect*(ch.ch&&ch.ch.kind==="pts"?3:.5));
      stat={value:ch.ch?ch.ch.text:ch.tiny?(ch.logGrowth!=null?"<0.1%":"about flat"):(ch.slope>0?"+":"-")+(ch.logGrowth!=null?pct(Math.abs(ch.logGrowth)):fmt(Math.abs(ch.slope),f)),label:label};
    }else if(R.steady){
      head=subj+" held steady at about "+F(R.typVal)+(additive(m)&&!wkM?" a "+gWord:"")+".";det=[F(R.low)===F(R.peak)?"It was "+F(R.low)+" in every "+gWord+" from "+lab(first)+" to "+lab(L)+".":"It stayed between "+F(R.low)+" and "+F(R.peak)+" from "+lab(first)+" to "+lab(L)+"."];
      score=30;stat={value:F(R.typVal),label:"typical "+gWord};test=null;ch=null;
    }else if(head){ /* a comparison exists but does not pass: state it, tagged weak */
      test={name:ch.test,p:ch.p,effect:ch.effect,effectName:ch.effectName,large:false};score=40;
      stat={value:ch.ch?ch.ch.text:ch.tiny?(ch.logGrowth!=null?"<0.1%":"about flat"):(ch.slope>0?"+":"-")+(ch.logGrowth!=null?pct(Math.abs(ch.logGrowth)):fmt(Math.abs(ch.slope),f)),label:label};
    }else if(ch&&ch.key==="pop"&&ch.z>=2&&rel(ch.ch)){ /* outside the usual move, but the days within the two periods vary too much (C4) */
      head=subj+perW+" "+inL(L)+" "+was+" "+rel(ch.ch)+lab(R.P)+", though the daily figures vary too much to call it clear.";
      det=["It was "+F(y[L])+" "+inL(L)+", against "+F(y[R.P])+" "+inL(R.P)+"."];
      score=26;stat={value:ch.ch.text,label:lab(L)+" vs "+lab(R.P)};test=null;ch=null;
    }else{
      var typ=R.typRel!=null?pct(100*R.typRel):fmt(R.typAbs,f);
      head=subj+perW+" "+inL(L)+" "+was+" within "+(plu?"their":"its")+" usual range ("+gPl+" typically move about "+typ+").";
      det=["It was "+F(y[L])+" "+inL(L)+(R.P>=0?", against "+F(y[R.P])+" "+inL(R.P):"")+"."];
      score=24;stat={value:F(y[L]),label:"in "+lab(L)};test=null;ch=null;
    }
    /* context: the latest period, endpoints (detail only, F2), fitted growth, peak or low */
    if(ch&&ch.key!=="yoy"&&ch.key!=="pop"&&R.P>=0){
      var bits=[];if(R.yoy&&updown(R.yoy.ch))bits.push(updown(R.yoy.ch)+" on "+lab(R.yoy.base));
      /* "usual" is a claim about history: only when the move is under 2x the typical move between periods (C4) */
      if(R.pop&&rel(R.pop.ch))bits.push((perW?"per "+T.per+", ":"")+rel(R.pop.ch)+lab(R.P)+(R.pop.z<2?", a usual "+gWord+"-to-"+gWord+" move":!R.pop.notable?", though the daily figures vary too much to call it clear":""));
      if(bits.length)det.push(cap(lab(L))+" alone was "+F(y[L])+", "+bits.join("; ")+".");
    }
    if(ch&&ch.key!=="mk"&&R.full.length>=3)det.push("Over the whole series it went from "+F(y[first])+" "+inL(first)+" to "+F(y[L])+" "+inL(L)+".");
    if(R.annual!=null&&ch&&ch.key!=="mk")det.push(/[1-9]/.test(pct(Math.abs(R.annual)))?"The fitted trend is about "+(R.annual>=0?"+":"-")+pct(Math.abs(R.annual))+" a year.":"The fitted trend is about flat.");
    if(!R.steady&&ch){var li=R.full.length-1;if(R.pk!==L&&R.pk!==first)det.push("The peak was "+F(R.peak)+" "+inL(R.pk)+".");else if(R.tr!==first&&R.tr!==L)det.push("The low point was "+F(R.low)+" "+inL(R.tr)+".")}
    var lastB=T.buckets[K-1];
    if(lastB.partial)cav.push("The last "+gWord+" ("+lastB.label+") is incomplete, so it is drawn open and left out of the comparison.");
    if(T.buckets[0].partial&&!lastB.partial)cav.push("The first "+gWord+" ("+T.buckets[0].label+") is incomplete, so it is drawn open and left out of the comparison.");
    if(R.full.length<6)cav.push("Only "+R.full.length+" full "+gPl+" of data, so the direction may not hold.");
    if(R.full.length<4)score-=12;
    var fnd={id:"trend|"+m.name,kind:"trend",score:score,title:(entity?cap(entityNoun)+" "+entityVerb:mTitle(m))+(wkM?" per week,":"")+" by "+gWord,headline:head,detail:det.join(" "),caveats:cav,stat:stat,cols:[m.name,tcol.name],
      facts:facts,test:test,chart:{type:"line",labels:T.buckets.map(function(b){return b.short}),values:y,partial:T.buckets.map(function(b){return b.partial}),from:first,hi:L,fmt:f,zero:additive(m)}};
    /* one row must not carry the headline (B4) */
    if(test&&test.p<.05&&!m.count&&m.values&&!m.ratio){
      var win=R.window,best=-1,bv=0,ii;for(ii=0;ii<N;ii++){var bb=T.idx[ii];if(bb<0||!win[bb])continue;var vv=m.values[ii];if(vv===vv&&Math.abs(vv)>bv){bv=Math.abs(vv);best=ii}}
      if(best>=0){var s2=Float64Array.from(base.s),n2=Float64Array.from(base.n),bk=T.idx[best];
        var others=[];for(ii=0;ii<N;ii++)if(ii!==best&&T.idx[ii]===bk&&m.values[ii]===m.values[ii])others.push(m.values[ii]);
        if(others.length<4)best=-1;
        else if(additive(m)){s2[bk]-=m.values[best]-medianOf(others)}
        else{s2[bk]-=m.values[best];n2[bk]--}
        var R2=best>=0?evalSeries(m,s2,n2,{row:best,value:additive(m)?medianOf(others):NaN}):null,c2=R2&&R2[ch.key];
        if(best>=0&&(!c2||c2.p>=.05||Math.sign(c2.effectSigned)!==Math.sign(ch.effectSigned)||Math.abs(c2.effectSigned)<.5*Math.abs(ch.effectSigned))){
          return dominated(fnd,m,best,"most of the "+(ch.effectSigned>=0?"rise":"fall")+" in "+mName(m,false)+(label?" ("+label+")":""),
            "Without it, the change "+(c2&&Math.sign(c2.effectSigned)!==Math.sign(ch.effectSigned)?"goes the other way":"is "+(c2&&c2.ch?c2.ch.text:"much smaller"))+".");
        }}
    }
    return fnd;
  }
  /* comparisons over one bucket series (sums s, counts n): YTD, trailing 12, year over year, fitted trend, period over period */
  /* the units behind one bucket: daily totals for additive measures on daily data, row values for averages; null when neither applies */
  function unitsOf(m,ovr){
    if(m.count||m.ratio||!m.values||m.agg==="wavg")return null;
    var K=T.buckets.length,u=new Array(K),vals=m.values,i,b,v;
    if(additive(m)){if(T.native!=="day")return null;var mp=new Map();
      for(i=0;i<N;i++){b=T.idx[i];if(b<0)continue;v=ovr&&i===ovr.row?ovr.value:vals[i];if(v!==v)continue;var dd=Math.floor(tcol.values[i]/DAY),e=mp.get(dd);if(!e){e={b:b,s:0};mp.set(dd,e)}e.s+=v}
      mp.forEach(function(e){(u[e.b]=u[e.b]||[]).push(e.s)})}
    else for(i=0;i<N;i++){b=T.idx[i];if(b<0||(ovr&&i===ovr.row))continue;v=vals[i];if(v!==v)continue;(u[b]=u[b]||[]).push(v)}
    return u;
  }
  function welch(a,b){if(!a||!b||a.length<3||b.length<3)return null;
    function mv(x){var mu=0,q=0,i;for(i=0;i<x.length;i++)mu+=x[i];mu/=x.length;for(i=0;i<x.length;i++)q+=(x[i]-mu)*(x[i]-mu);return [mu,q/(x.length-1),x.length]}
    var A=mv(a),B=mv(b),sa=A[1]/A[2],sb=B[1]/B[2];if(!(sa+sb>0))return null;
    var t=(A[0]-B[0])/Math.sqrt(sa+sb),df=(sa+sb)*(sa+sb)/(sa*sa/(A[2]-1)+sb*sb/(B[2]-1));return {t:t,df:df,p:sig.tP2(Math.abs(t),df)}}
  function evalSeries(m,s,n,ovr){
    var K=T.buckets.length,y=new Array(K),cv=new Array(K),i,isAdd=additive(m),f=m.fmt,pts=f.t==="percent";
    for(i=0;i<K;i++){var b=T.buckets[i];y[i]=b.missing||(!isAdd&&!n[i])?null:aval(m,s[i],n[i]);cv[i]=y[i]==null?null:T.per&&isAdd?y[i]/Math.max(1,b.units):y[i]}
    /* week-native data at month or quarter grain: months hold 4 or 5 week-starts, so every comparison, endpoint and peak
       uses the per-week average (C3) */
    var wk=T.per==="week"&&isAdd;if(wk)for(i=0;i<K;i++)y[i]=cv[i];
    var full=[];for(i=0;i<K;i++)if(y[i]!=null&&!T.buckets[i].partial)full.push(i);
    if(full.length<3)return null;
    function isFull(i){return i>=0&&i<K&&y[i]!=null&&!T.buckets[i].partial}
    var L=full[full.length-1],Pi=full[full.length-2],fv=full.map(function(i){return y[i]});
    var adjD=[],adjR=[],adjY=[];for(i=1;i<K;i++)if(isFull(i)&&isFull(i-1)){adjD.push(Math.abs(cv[i]-cv[i-1]));adjY.push(Math.abs(y[i]-y[i-1]));if(cv[i-1]>0&&cv[i]>0)adjR.push(Math.abs(cv[i]/cv[i-1]-1))}
    var typAbs=adjD.length?medianOf(adjD):NaN,typY=adjY.length?medianOf(adjY):NaN,typRel=adjR.length===adjD.length&&adjR.length?medianOf(adjR):null;
    var pk=full[0],tr=full[0];full.forEach(function(i){if(y[i]>y[pk])pk=i;if(y[i]<y[tr])tr=i});
    var mn=Math.min.apply(null,fv),mx=Math.max.apply(null,fv),mu=fv.reduce(function(a,b){return a+b},0)/fv.length,sdv=Math.sqrt(fv.reduce(function(a,b){return a+(b-mu)*(b-mu)},0)/Math.max(1,fv.length-1));
    var steady=mu!==0&&((mx-mn)/Math.abs(mu)<=.10||sdv/Math.abs(mu)<.05);
    var out={wk:wk,y:y,cv:cv,full:full,L:L,P:Pi,typAbs:typAbs,typRel:typRel,steady:steady,peak:y[pk],low:y[tr],pk:pk,tr:tr,typVal:medianOf(fv),window:new Uint8Array(K)};
    function floorOK(ch){return ch.kind==="pct"?Math.abs(ch.value)>=3:ch.kind==="pts"?Math.abs(ch.value)>=.5:true}
    function eff(ch){return ch.kind==="pct"||ch.kind==="pts"?Math.abs(ch.value):10}
    function zP(z,m){return sig.tP2(.6745*z,Math.max(1,Math.round(.4*m)))}
    function wv(list){var ss=0,nn=0,uu=0;list.forEach(function(j){ss+=s[j];nn+=n[j];uu+=Math.max(1,T.buckets[j].units||1)});return wk?ss/uu:aval(m,ss,nn)}
    function paired(cur,prior){var d=[],pos=cur.every(function(j,q){return y[j]>0&&y[prior[q]]>0});cur.forEach(function(j,q){d.push(pos?Math.log(y[j]/y[prior[q]]):y[j]-y[prior[q]])});return sig.pairedT(d)}
    var per={month:12,quarter:4,week:52}[T.grain]||0,U=unitsOf(m,ovr);
    /* year to date */
    if((T.grain==="month"||T.grain==="quarter")&&per){
      var sub=T.grain==="month"?new Date(T.buckets[L].start).getUTCMonth():Math.floor(new Date(T.buckets[L].start).getUTCMonth()/3),j0=L-sub,okY=j0-per>=0;
      var cur=[],prior=[];for(i=j0;i<=L&&okY;i++){if(!isFull(i)||!isFull(i-per))okY=false;cur.push(i);prior.push(i-per)}
      if(okY&&cur.length>=2){var a=wv(cur),b=wv(prior),c=describeChange(b,a,f,{money:money(m)}),pt=paired(cur,prior);
        out.ytd={key:"ytd",k:cur.length,cur:cur,prior:prior,a:a,b:b,ch:c,p:floorOK(c)?pt.p:1,test:"paired t",effect:eff(c),effectSigned:c.kind==="pct"||c.kind==="pts"?c.value:a-b,effectName:c.kind==="pts"?"points":"pct_change",large:pt.p<.01&&eff(c)>=10}}
    }
    /* trailing 12 vs prior 12 */
    var w12=T.grain==="month"?12:T.grain==="quarter"?4:0;
    if(w12&&L-2*w12+1>=0){var c1=[],c0=[],ok12=true;for(i=L-w12+1;i<=L;i++){if(!isFull(i)||!isFull(i-w12))ok12=false;c1.push(i);c0.push(i-w12)}
      if(ok12){var a1=wv(c1),b1=wv(c0),cc=describeChange(b1,a1,f,{money:money(m)}),p12=paired(c1,c0);
        out.t12={key:"t12",a:a1,b:b1,ch:cc,p:floorOK(cc)?p12.p:1,test:"paired t",effect:eff(cc),effectSigned:cc.kind==="pct"||cc.kind==="pts"?cc.value:a1-b1,effectName:cc.kind==="pts"?"points":"pct_change",large:p12.p<.01&&eff(cc)>=10,cur:c1,prior:c0}}}
    /* same period last year */
    if(per&&isFull(L-per)&&(T.grain!=="week"||T.native==="week")){var cy=describeChange(y[L-per],y[L],f,{money:money(m)}),zy=typY>0?Math.abs(y[L]-y[L-per])/typY:(y[L]!==y[L-per]?99:0);
      var wy=U?welch(U[L],U[L-per]):null;
      out.yoy={key:"yoy",base:L-per,ch:cy,z:zy,welch:!!wy,p:!floorOK(cy)?1:wy?wy.p:adjY.length>=4?zP(zy,adjY.length):1,test:wy?"Welch t":"robust z",effect:eff(cy),effectSigned:cy.kind==="pct"||cy.kind==="pts"?cy.value:y[L]-y[L-per],effectName:cy.kind==="pts"?"points":"pct_change",large:wy?Math.abs(wy.t)>=4:zy>=6}}
    /* period over period, per day or per week when the periods differ in length */
    if(Pi>=0){var cp=describeChange(cv[Pi],cv[L],f,{money:money(m)}),zp=typAbs>0?Math.abs(cv[L]-cv[Pi])/typAbs:(cv[L]!==cv[Pi]?99:0);
      var wp=U?welch(U[L],U[Pi]):null;
      out.pop={key:"pop",ch:cp,z:zp,welch:!!wp,notable:floorOK(cp)&&(wp?wp.p<.05:zp>=2),a0:y[Pi],b0:y[L],p:!floorOK(cp)?1:wp?wp.p:zp>=2&&adjD.length>=4?zP(zp,adjD.length):1,test:wp?"Welch t":"robust z",effect:eff(cp),effectSigned:cp.kind==="pct"||cp.kind==="pts"?cp.value:cv[L]-cv[Pi],effectName:cp.kind==="pts"?"points":"pct_change",large:wp?Math.abs(wp.t)>=4:zp>=6}}
    /* fitted trend (Mann-Kendall + Theil-Sen) */
    var seq=full.map(function(i){return cv[i]}),pos=!pts&&seq.every(function(v){return v>0});
    if(full.length>=6){var mk=sig.mannKendall(seq),ts=theilSen(pos?seq.map(Math.log):seq,full),g=pos?100*(Math.exp(ts.slope)-1):null;
      var span=full[full.length-1]-full[0],tot=pos?100*(Math.exp(ts.slope*span)-1):null;
      var bigE=pos?Math.abs(tot)>=5:pts?Math.abs(ts.slope*span)>=.5:Math.abs(ts.slope*span)>=.05*Math.abs(mu||1);
      out.mk={key:"mk",p:bigE?mk.p:1,slope:pos?ts.slope:ts.slope,logGrowth:g,pts:pts&&!pos,test:"Mann-Kendall",effect:pos?Math.abs(tot):Math.abs(mk.tau)*100,effectSigned:pos?tot:ts.slope,effectName:pos?"fitted_change_pct":"tau",large:mk.p<.01&&Math.abs(mk.tau)>=.5};
      if(pos&&T.grain!=="year"){var py={day:365,week:52,month:12,quarter:4}[T.grain];out.annual=100*(Math.exp(ts.slope*py)-1);if(!isFinite(out.annual)||Math.abs(out.annual)>1e4)out.annual=null}}
    /* short series: every step in the same direction (exact permutation p = 2/n!) */
    if(full.length>=3&&full.length<6){var dirs=0,allUp=true,allDn=true;for(i=1;i<full.length;i++){if(!(cv[full[i]]>cv[full[i-1]]))allUp=false;if(!(cv[full[i]]<cv[full[i-1]]))allDn=false}
      if(allUp||allDn){var fct=1;for(i=2;i<=full.length;i++)fct*=i;var crn=describeChange(cv[full[0]],cv[L],f,{money:money(m)});
        out.run={key:"run",up:allUp,ch:crn,p:floorOK(crn)?Math.min(1,2/fct):1,test:"monotone run",effect:eff(crn),effectSigned:crn.kind==="pct"||crn.kind==="pts"?crn.value:cv[L]-cv[full[0]],effectName:crn.kind==="pts"?"points":"pct_change",large:false}}}
    /* the headline comparison, in F2 order: YoY or YTD, trailing window, then period over period */
    var order=[];if(out.ytd&&out.ytd.k>=3)order.push(out.ytd);if(out.t12)order.push(out.t12);if(out.yoy)order.push(out.yoy);if(out.mk)order.push(out.mk);if(out.run)order.push(out.run);if(out.pop)order.push(out.pop);
    var nT=order.length;order.forEach(function(c){c.p=Math.min(1,c.p*nT)});
    var pick=null;order.forEach(function(c){if(!pick&&c.p<.05)pick=c});
    if(!pick&&!steady)order.forEach(function(c){if(!pick&&c.key!=="pop")pick=c});
    if(!pick&&out.pop)pick=out.pop;
    out.chosen=pick;
    var wset=pick?(pick.key==="ytd"||pick.key==="t12"?pick.cur.concat(pick.prior):pick.key==="yoy"?[L,pick.base]:pick.key==="pop"?[L,Pi]:pick.key==="run"?[full[0],L]:full):[];
    wset.forEach(function(j){out.window[j]=1});
    return out;
  }
  function rangeLabel(a,b){var A=T.buckets[a],B=T.buckets[b];if(T.grain==="quarter")return A.label.split(" ")[0]+"–"+B.label;return A.label.split(" ")[0]+"–"+B.label}

  /* --- weekday rhythm (B1.7): daily events only, tested on per-date totals, closed days reported on their own --- */
  function weekdayFinding(){
    var d0=Math.floor(T.min/DAY),d1=Math.floor(T.max/DAY),span=d1-d0+1,tot=new Float64Array(span),has=new Uint8Array(span),pv=vals(P),i;
    for(i=0;i<N;i++){if(T.idx[i]<0)continue;var t=tcol.values[i];if(t!==t)continue;if(pv&&pv[i]!==pv[i])continue;var k=Math.floor(t/DAY)-d0;if(k<0||k>=span)continue;tot[k]+=pv?pv[i]:1;has[k]=1}
    var per=[[],[],[],[],[],[],[]],present=[0,0,0,0,0,0,0],all=0;
    for(i=0;i<span;i++){var w=weekdayOf(d0+i);per[w].push(tot[i]);if(has[i])present[w]++;all+=tot[i]}
    var avgDay=all/span;if(!(avgDay>0))return;
    var means=per.map(function(a){return a.length?a.reduce(function(x,y){return x+y},0)/a.length:0});
    var occ=per.map(function(a){return a.length}),mm=medianOf(means),closed=[],open=[];for(i=0;i<7;i++){if(present[i]<.2*occ[i]||means[i]<.05*mm)closed.push(i);else open.push(i)}
    var nm=P.count?"rows":ph(P.name),verb=P.type==="currency"?"bring in":"have",chartV=means.slice(),chart={type:"col",labels:["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],values:chartV,fmt:P.fmt};
    if(closed.length&&open.length){
      var share=0;closed.forEach(function(w){share+=per[w].reduce(function(x,y){return x+y},0)});share=100*share/all;
      var names=closed.map(function(w){return DAYS[w]+"s"});
      add({id:"weekday-closed|"+P.name,kind:"weekday",score:40,title:mTitle(P)+" per day, by day of the week",
        headline:share===0?"There are no "+(P.count?"rows":ph(P.name))+" on "+listJoin(names)+".":"Almost nothing happens on "+listJoin(names)+".",detail:listJoin(names)+" together account for "+pct(share)+" of "+nm+". The other days are compared with each other, not with these.",
        caveats:[],stat:{value:pct(share),label:"on "+listJoin(names.map(function(s){return s.slice(0,3)}))},cols:[P.name,tcol.name],facts:{closed_days:closed.map(function(w){return DAYS[w]}),closed_share_pct:share},
        chart:Object.assign({},chart,{hi:closed}),conf:null});
    }
    if(open.length<2)return;
    var groups=open.map(function(w){return per[w]}),kw=sig.kruskal(groups);tested++;
    var tmean=open.map(function(w){return trimmedMean(per[w],.1)}),avgOpen=0,cnt=0;open.forEach(function(w){per[w].forEach(function(v){avgOpen+=v;cnt++})});avgOpen/=cnt;
    var bi=0,wi=0;tmean.forEach(function(v,j){if(v>tmean[bi])bi=j;if(v<tmean[wi])wi=j});
    var lift=avgOpen?100*(tmean[bi]-avgOpen)/avgOpen:0,drop=avgOpen?100*(tmean[wi]-avgOpen)/avgOpen:0,closedNote=closed.length?" open":"";
    var head,stat,facts,hi;
    var wk=open.indexOf(5)>=0&&open.indexOf(6)>=0,wkRank=tmean.slice().sort(function(a,b){return a-b});
    var satI=open.indexOf(5),sunI=open.indexOf(6);
    if(wk&&open.length===7&&((tmean[satI]<=wkRank[1]&&tmean[sunI]<=wkRank[1])||(tmean[satI]>=wkRank[5]&&tmean[sunI]>=wkRank[5]))){
      var we=per[5].concat(per[6]),wd=[];for(i=0;i<5;i++)wd=wd.concat(per[i]);
      var wem=we.reduce(function(a,b){return a+b},0)/we.length,wdm=wd.reduce(function(a,b){return a+b},0)/wd.length,gap=wdm?100*(wem/wdm-1):0;
      if(Math.abs(gap)<10)return;
      head="Weekends "+verb+" "+pct(Math.abs(gap))+" "+(gap<0?"less":"more")+" "+nm+" per day than weekdays.";
      stat={value:(gap>=0?"+":"-")+pct(Math.abs(gap)),label:"weekend vs weekday"};hi=[5,6];
      facts={weekend_day_average:wem,weekday_day_average:wdm,weekend_gap_pct:gap};
      var detail="An average Saturday or Sunday totals "+fmt(wem,P.fmt)+", against "+fmt(wdm,P.fmt)+" for an average weekday.";
      add({id:"weekday|"+P.name,kind:"weekday",score:30+Math.min(38,Math.abs(gap)*.55),title:mTitle(P)+" per day, by day of the week",headline:head,detail:detail,caveats:[span<84?"Covers only "+Math.round(span/7)+" weeks.":null],
        stat:stat,cols:[P.name,tcol.name],facts:facts,test:{name:"Kruskal-Wallis",p:kw.p,effect:Math.abs(gap),effectName:"weekend_gap_pct",alpha:.01,large:Math.abs(gap)>=25},
        chart:Object.assign({},chart,{hi:hi,ref:{value:avgDay,label:"average day"}})});
      return;
    }
    if(lift<12)return;
    var bw=open[bi],ww=open[wi];
    add({id:"weekday|"+P.name,kind:"weekday",score:30+Math.min(38,lift*.55),title:mTitle(P)+" per day, by day of the week",
      headline:DAYS[bw]+"s "+verb+" "+pct(lift)+" more "+nm+" than an average"+closedNote+" day.",
      detail:"A typical "+DAYS[bw]+" totals "+fmt(tmean[bi],P.fmt)+", against "+fmt(avgOpen,P.fmt)+" for the average"+closedNote+" day. "+DAYS[ww]+" is the quietest"+closedNote+" day, "+pct(Math.abs(drop))+" below average.",
      caveats:[span<84?"Covers only "+Math.round(span/7)+" weeks.":null],stat:{value:"+"+pct(lift),label:DAYS[bw]+"s vs average"+closedNote+" day"},cols:[P.name,tcol.name],
      facts:{best_day_value:tmean[bi],average_day:avgOpen,best_day_lift_pct:lift,quietest_day_value:tmean[wi],quietest_day_gap_pct:drop},
      test:{name:"Kruskal-Wallis",p:kw.p,effect:lift,effectName:"lift_pct",alpha:.01,large:lift>=25},
      chart:Object.assign({},chart,{hi:[bw],ref:{value:avgOpen,label:"average"+closedNote+" day"}})});
  }

  /* --- categories: concentration, ranking, segment gaps, mix shift --- */
  var aggregated=isAggregated(dims,tcol,N);
  dims.forEach(function(d,dIx){
    var k=d.labels.length,dn=ph(d.name);
    var Sm=P.agg==="sum"&&!P.ratio?P:COUNT;
    /* personal traits (gender, ethnicity...): a share of the total mostly restates headcount and reads badly, so no ranking or concentration by them */
    var sensitive=/\b(gender|sex|race|ethnicity|ethnic|religion|disabilit\w*|nationality|marital|sexual orientation|pronouns?)\b/i.test(String(d.name).replace(/_/g," "));
    var skipShares=(d.status&&!Sm.count)||d.scale||sensitive;
    if(d.status&&!Sm.count)reasons.push("“"+d.name+"” holds outcomes, so amounts are not ranked by it.");
    var g=groupBy(d.codes,k,vals(Sm)),order=[],total=0,i;
    for(i=0;i<k;i++){order.push(i);total+=g.sum[i]}
    order.sort(function(a,b){return g.sum[b]-g.sum[a]});
    var sname=Sm.count?"rows":ph(Sm.name),nonNeg=true;for(i=0;i<k;i++)if(g.sum[i]<0)nonNeg=false;
    if(total>0&&nonNeg&&!skipShares){
      var sh=function(i){return 100*g.sum[order[i]]/total},topN=Math.min(k>8?7:8,k);
      var items=[];for(i=0;i<topN;i++)items.push({label:d.labels[order[i]],value:g.sum[order[i]],share:sh(i),hi:false});
      if(k>topN){var rest=0;for(i=topN;i<k;i++)rest+=g.sum[order[i]];items.push({label:"All other "+(k-topN),value:rest,share:100*rest/total,other:true})}
      if(k>=6){
        var s3=sh(0)+sh(1)+sh(2),cum=0,n80=0;for(i=0;i<k;i++){cum+=sh(i);n80++;if(cum>=80)break}
        var uniform=300/k;
        if(s3>=uniform*1.5&&s3>=25){
          items.forEach(function(it,i){it.hi=i<3});
          add({id:"conc|"+d.name+"|"+Sm.name,kind:"concentration",score:44+.55*(s3-uniform)+(sh(0)>=30?6:0),title:cap(sname)+" by "+dn+", largest first",
            headline:"The top 3 of "+k+" "+plural(dn)+" account for "+pct(s3)+" of "+sname+".",
            detail:d.labels[order[0]]+" alone is "+pct(sh(0))+", followed by "+d.labels[order[1]]+" ("+pct(sh(1))+") and "+d.labels[order[2]]+" ("+pct(sh(2))+"). It takes "+n80+" of the "+k+" to reach 80%.",
            caveats:[],stat:{value:pct(s3),label:"from the top 3 of "+k},cols:[Sm.name,d.name],
            facts:{groups:k,top3_share_pct:s3,top1_share_pct:sh(0),top2_share_pct:sh(1),third_share_pct:sh(2),groups_to_reach_80pct:n80,total:total,top1_value:g.sum[order[0]]},
            chart:paretoOf(items,Sm.fmt),conf:null});
        }
      }
      if(k<=12&&k>1&&sh(0)>=sh(k-1)*1.1){ /* near-equal shares are not a ranking worth showing */
        var lead=sh(0),gap=sh(0)-sh(1),lastI=k-1,top=d.labels[order[0]],yesNo=k===2&&/^(yes|no|y|n|true|false)$/i.test(top);
        var tie=[0];for(i=1;i<k&&pct(sh(i))===pct(lead);i++)tie.push(i);
        var it2=items.map(function(it,i){return {label:it.label,value:it.value,share:it.share,hi:tie.indexOf(i)>=0,other:it.other}});
        var headR;
        if(tie.length>1)headR=listJoin(tie.map(function(i){return d.labels[order[i]]}))+" tie for the largest share of "+sname+", at "+pct(lead)+(tie.length>2?" each":"")+".";
        else headR=yesNo?(Sm.count?cap(dn)+" is "+top+" in "+pct(lead)+" of rows.":"Rows where "+dn+" is "+top+" account for "+pct(lead)+" of "+sname+"."):Sm.count?top+" is the most common "+oneOf(dn)+", at "+pct(lead)+" of rows.":top+" accounts for "+pct(lead)+" of "+sname+", more than any other "+oneOf(dn)+".";
        var nx=tie.length;
        add({id:"rank|"+d.name+"|"+Sm.name,kind:"ranking",score:34+.6*(lead-100/k)+Math.min(8,gap*.3)-(tie.length>1?6:0),title:cap(sname)+" by "+dn,
          headline:headR,
          detail:(k>nx+1?"Next is "+d.labels[order[nx]]+" at "+pct(sh(nx))+". ":"")+"The smallest is "+d.labels[order[lastI]]+" at "+pct(sh(lastI))+" ("+fmt(g.sum[order[lastI]],Sm.fmt)+" of "+fmt(total,Sm.fmt)+").",
          caveats:[],stat:{value:pct(lead),label:tie.length>1?"tied":d.labels[order[0]]},cols:[Sm.name,d.name],
          facts:{groups:k,largest_share_pct:lead,second_share_pct:k>1?sh(1):null,smallest_share_pct:sh(lastI),largest_value:g.sum[order[0]],smallest_value:g.sum[order[lastI]],total:total,tied:tie.length},
          chart:{type:"hbar",items:it2,fmt:Sm.fmt,showShare:true},conf:null});
      }
      /* mix shift over time, tested by permutation (sums) or chi-square (counts) */
      if(T&&k<=8&&!entity)mixFinding(d,Sm,dIx);
    }
    /* segment gaps on averages, tested by one-way ANOVA */
    if(k<=15&&!d.scale)segmentFindings(d);
  });
  function mixFinding(d,Sm,dIx){
    var k=d.labels.length,dn=ph(d.name),sname=Sm.count?"rows":ph(Sm.name),i;
    var fullB=[];T.buckets.forEach(function(b,j){if(!b.partial&&!b.missing)fullB.push(j)});
    if(fullB.length<4)return;
    var a=fullB[0],b=fullB[fullB.length-1],np=fullB.length,half=Math.floor(np/2),early=new Uint8Array(T.buckets.length),late=new Uint8Array(T.buckets.length);
    for(i=0;i<half;i++){early[fullB[i]]=1;late[fullB[np-1-i]]=1}
    var A=new Float64Array(k),B=new Float64Array(k),ta=0,tb=0,sv=vals(Sm),rc=[],rv=[],rg=[],rd=[];
    for(i=0;i<N;i++){var c=d.codes[i],bk=T.idx[i];if(c<0||bk<0)continue;var v=sv?sv[i]:1;if(v!==v)continue;var gg=early[bk]?0:late[bk]?1:-1;if(gg<0)continue;
      if(gg===0){A[c]+=v;ta+=v}else{B[c]+=v;tb+=v}rc.push(c);rv.push(v);rg.push(gg);rd.push(Math.floor(tcol.values[i]/DAY))}
    if(!(ta>0&&tb>0))return;
    for(i=0;i<k;i++)if(A[i]<0||B[i]<0)return;
    function stat(A,B,ta,tb){var mx=0,mv=-1;for(var j=0;j<k;j++){var dd=Math.abs(100*B[j]/tb-100*A[j]/ta);if(dd>mx){mx=dd;mv=j}}return {d:mx,mv:mv}}
    var obs=stat(A,B,ta,tb),mv=obs.mv,md=100*B[mv]/tb-100*A[mv]/ta;
    if(mv<0||Math.abs(md)<3)return;
    tested++;
    var p,tname;
    if(Sm.count){var ch=sig.chi2([Array.from(A),Array.from(B)]);p=ch.p;tname="chi-square"}
    else{p=permuteMix(rc,rv,rg,rd,k,obs.d,stat,seed^sig.hash(d.name));tname="permutation"}
    /* one row must not carry the shift */
    var bi=-1,bv=0;for(i=0;i<rv.length;i++)if(rc[i]===mv&&Math.abs(rv[i])>bv){bv=Math.abs(rv[i]);bi=i}
    var dom=null;
    if(!Sm.count&&bi>=0&&p<.05){var A2=Float64Array.from(A),B2=Float64Array.from(B),ta2=ta,tb2=tb;if(rg[bi]===0){A2[mv]-=rv[bi];ta2-=rv[bi]}else{B2[mv]-=rv[bi];tb2-=rv[bi]}
      var md2=ta2>0&&tb2>0?100*B2[mv]/tb2-100*A2[mv]/ta2:0;if(Math.sign(md2)!==Math.sign(md)||Math.abs(md2)<.5*Math.abs(md))dom=bi}
    var sl=[];for(i=0;i<k;i++)sl.push({label:d.labels[i],a:100*A[i]/ta,b:100*B[i]/tb,hi:i===mv});sl.sort(function(x,y){return y.b-x.b});
    var la=lab(fullB[0])+" to "+lab(fullB[half-1]),lb=lab(fullB[np-half])+" to "+lab(fullB[np-1]);
    var fnd={id:"mix|"+d.name+"|"+Sm.name,kind:"mix",score:36+Math.min(44,Math.abs(md)*2.6),title:"Share of "+sname+" by "+dn+", early against recent",
      headline:"In "+nice(d.name)+", "+poss(d.labels[mv])+" share of "+sname+" "+dir(md,"grew","shrank")+" from "+pct(100*A[mv]/ta)+" to "+pct(100*B[mv]/tb)+".",
      detail:"That compares the first "+half+" full "+gPl+" ("+la+") with the latest "+half+" ("+lb+"), a move of "+strip(Math.abs(md).toFixed(1))+" percentage points.",
      caveats:[],stat:{value:(md>=0?"+":"-")+strip(Math.abs(md).toFixed(1))+" pts",label:d.labels[mv]+" share"},cols:[Sm.name,d.name,tcol.name],
      facts:{early_share_pct:100*A[mv]/ta,recent_share_pct:100*B[mv]/tb,change_points:md,periods_each_side:half},
      test:{name:tname,p:p,effect:Math.abs(md),effectName:"points",large:Math.abs(md)>=8},
      chart:{type:"slope",items:sl,aLabel:T.buckets[fullB[0]].short+"–"+T.buckets[fullB[half-1]].short,bLabel:T.buckets[fullB[np-half]].short+"–"+T.buckets[fullB[np-1]].short}};
    if(dom!=null){var ri=-1,seen=-1;for(i=0;i<N;i++){var c2=d.codes[i],b2=T.idx[i];if(c2<0||b2<0)continue;var v2=sv[i];if(v2!==v2)continue;if(!early[b2]&&!late[b2])continue;seen++;if(seen===dom){ri=i;break}}
      if(ri>=0){add(dominated(fnd,Sm,ri,"most of the shift in "+poss(d.labels[mv])+" share of "+sname,"Without it, the share moves "+"by less than half as much."));return}}
    add(fnd);
  }
  function permuteMix(rc,rv,rg,rd,k,obs,stat,sd){
    var R=sig.rng(sd),reps=500,ge=0,n=rc.length,i,j;
    if(n<=5000){var g=rg.slice();
      for(var r=0;r<reps;r++){for(i=n-1;i>0;i--){j=Math.floor(R()*(i+1));var t=g[i];g[i]=g[j];g[j]=t}
        var A=new Float64Array(k),B=new Float64Array(k),ta=0,tb=0;for(i=0;i<n;i++){if(g[i]===0){A[rc[i]]+=rv[i];ta+=rv[i]}else{B[rc[i]]+=rv[i];tb+=rv[i]}}
        if(ta>0&&tb>0&&stat(A,B,ta,tb).d>=obs-1e-9)ge++}
      return (ge+1)/(reps+1)}
    /* large files: permute whole days between the two halves */
    var days=new Map(),list=[];for(i=0;i<n;i++){var e=days.get(rd[i]);if(!e){e={v:new Float64Array(k),t:0,g:rg[i]};days.set(rd[i],e);list.push(e)}e.v[rc[i]]+=rv[i];e.t+=rv[i]}
    var gl=list.map(function(e){return e.g});
    for(r=0;r<reps;r++){for(i=gl.length-1;i>0;i--){j=Math.floor(R()*(i+1));t=gl[i];gl[i]=gl[j];gl[j]=t}
      A=new Float64Array(k);B=new Float64Array(k);ta=0;tb=0;
      for(i=0;i<list.length;i++){var e2=list[i],X=gl[i]===0?A:B;for(j=0;j<k;j++)X[j]+=e2.v[j];if(gl[i]===0)ta+=e2.t;else tb+=e2.t}
      if(ta>0&&tb>0&&stat(A,B,ta,tb).d>=obs-1e-9)ge++}
    return (ge+1)/(reps+1);
  }
  var statusCache;
  function statusSet(m){if(m.ratio)return null;statusCache=statusCache||{};if(statusCache[m.name]!==undefined)return statusCache[m.name];var hit=null;
    dimsAll.forEach(function(d){if(!hit&&d.status&&etaOf(d,m.values)>=.81)hit=d.name});return statusCache[m.name]=hit}
  function segmentFindings(d){
    var k=d.labels.length,dn=ph(d.name);
    var am=measures.filter(function(m){return m.agg==="avg"||m.agg==="wavg"||m.ratio}).slice(0,6);
    if(primary&&primary.agg==="sum"&&!primary.ratio&&!aggregated)am.push({name:primary.name,values:primary.values,agg:"avg",fmt:primary.fmt,stats:primary.stats,perRow:true,type:primary.type});
    am.forEach(function(m){
      /* P11: a measure that a status column almost fully sets (probability is 100 for won and 0 for lost) only repeats the
         win rate when compared across other groups, so those comparisons are skipped */
      if(!m.perRow&&statusSet(m)){if(d.status&&statusSet(m)===d.name)return;reasons.push("“"+m.name+"” is set almost entirely by “"+statusSet(m)+"”, so its averages by group repeat that column.");return}
      var rv=m.ratio?m.rowValues:m.values,n=new Float64Array(k),s=new Float64Array(k),q=new Float64Array(k),i,c,v;
      for(i=0;i<N;i++){c=d.codes[i];v=rv[i];if(c>=0&&v===v){n[c]++;s[c]+=v;q[c]+=v*v}}
      var ok=[];for(i=0;i<k;i++)if(n[i]>=5)ok.push(i);
      if(ok.length<2){reasons.push("Groups in “"+d.name+"” have fewer than 5 rows each, too few to compare averages.");return}
      tested++;
      var an=sig.anova(ok.map(function(i){return {n:n[i],sum:s[i],ss:q[i]}}));
      /* group values shown: ratio of sums or weighted mean where that is the measure, else the plain mean */
      var gv=new Float64Array(k).fill(NaN),ovS=0,ovN=0;
      if(m.ratio||m.agg==="wavg"){var acc=accum(m,function(i){return d.codes[i]},k,N);for(i=0;i<k;i++){gv[i]=aval(m,acc.s[i],acc.n[i]);if(ok.indexOf(i)>=0){ovS+=acc.s[i];ovN+=acc.n[i]}}}
      else{for(i=0;i<k;i++)gv[i]=n[i]?s[i]/n[i]:NaN;ok.forEach(function(i){ovS+=s[i];ovN+=n[i]})}
      var overall=m.ratio||m.agg==="wavg"?aval(m,ovS,ovN):ovS/ovN;
      var oks=ok.slice().sort(function(a,b){return gv[b]-gv[a]});
      var hi=oks[0],lo=oks[oks.length-1],mh=gv[hi],ml=gv[lo],relv=overall?Math.abs(mh-ml)/Math.abs(overall):0;
      if(an.omega2<.02||relv<.05)return;
      var label=longName(m.name)?mName(m,false):m.ratio?ph(m.name):avgOf(m.name),plainName=longName(m.name)?"the answers":ph(m.name);
      var dHi=Math.abs(mh-overall),dLo=Math.abs(ml-overall),focus=dLo>dHi?lo:hi,mf=focus===hi?mh:ml,ratio=ml>0?mh/ml:NaN;
      var minN=Math.min(n[hi],n[lo]),eta=an.eta2,om=an.omega2,F2=function(v){return fmt(v,m.fmt)},tied=oks.filter(function(i){return F2(gv[i])===F2(gv[focus])});
      var its=oks.slice(0,10).map(function(i){return {label:d.labels[i],value:gv[i],hi:i===focus,n:n[i]}});
      var fnd={id:"seg|"+d.name+"|"+m.name+(m.perRow?"|row":""),kind:"segment",score:28+40*Math.sqrt(om)+Math.min(8,relv*10)-(m.perRow?4:0)-(eta>.9?34:0),title:cap(label)+" by "+dn,
        headline:tied.length>1?listJoin(tied.map(function(i){return d.labels[i]}))+" tie for the "+(focus===hi?"highest":"lowest")+" "+label+", at "+fmt(mf,m.fmt)+" against "+fmt(overall,m.fmt)+" overall.":d.labels[focus]+" has the "+(focus===hi?"highest":"lowest")+" "+label+" at "+fmt(mf,m.fmt)+", against "+fmt(overall,m.fmt)+" overall.",
        detail:"The range runs from "+fmt(ml,m.fmt)+" in "+d.labels[lo]+" to "+fmt(mh,m.fmt)+" in "+d.labels[hi]+(ratio>=1.5&&isFinite(ratio)?", "+(ratio.toFixed(1)==="2.0"?"twice":strip(ratio.toFixed(1))+" times")+" as much":"")+". Differences between "+plural(dn)+" explain "+pct(100*om)+" of the variation in "+plainName+"."+(eta>.9?" In other words, "+plainName+" "+(plainName==="the answers"?"differ":"differs")+" almost entirely by "+dn+".":""),
        caveats:[minN<30?"The smallest group compared has only "+minN+" rows.":null,ok.length<k?(k-ok.length)+" "+(k-ok.length===1?"group":"groups")+" with fewer than 5 rows "+(k-ok.length===1?"is":"are")+" not shown.":null,"A difference between groups does not show what causes it."],
        stat:{value:fmt(mf,m.fmt),label:d.labels[focus]+" vs "+fmt(overall,m.fmt)+" overall"},cols:[m.name,d.name],
        facts:{highest_group_mean:mh,lowest_group_mean:ml,overall_mean:overall,variation_explained_pct:100*om,eta_squared_pct:100*eta,highest_group_rows:n[hi],lowest_group_rows:n[lo],ratio_high_to_low:ratio,p_value:an.p},
        test:{name:"ANOVA",p:an.p,effect:om,effectName:"omega2",pMax:.01,large:om>=.06},
        chart:{type:"dot",items:its.map(function(it){var i=d.labels.indexOf(it.label),o={label:it.label,value:it.value,n:it.n,hl:it.hi};
            /* 95% interval of a plain mean (t on n-1 df); ratio and weighted measures show the dot and n only */
            if(!m.ratio&&m.agg!=="wavg"&&i>=0&&n[i]>=2){var vr=Math.max(0,(q[i]-s[i]*s[i]/n[i])/(n[i]-1)),se=Math.sqrt(vr/n[i]),tq=tCrit(n[i]-1);o.lo=it.value-tq*se;o.hi=it.value+tq*se}
            return o}),fmt:m.fmt,ref:{value:overall,label:"overall "+fmt(overall,m.fmt)}}};
      /* one row must not carry the gap (B4) */
      if(an.p<.01&&!m.ratio){
        var best=-1,bd=-1;for(i=0;i<N;i++){c=d.codes[i];v=rv[i];if(c<0||v!==v||n[c]<5)continue;var dd=Math.abs(v-overall);if(dd>bd){bd=dd;best=i}}
        if(best>=0){var cb=d.codes[best],vb=rv[best],n2=Float64Array.from(n),s2=Float64Array.from(s),q2=Float64Array.from(q);n2[cb]--;s2[cb]-=vb;q2[cb]-=vb*vb;
          var ok2=ok.filter(function(i){return n2[i]>=2}),an2=sig.anova(ok2.map(function(i){return {n:n2[i],sum:s2[i],ss:q2[i]}}));
          var ov2=0,nn2=0;ok2.forEach(function(i){ov2+=s2[i];nn2+=n2[i]});ov2/=nn2;var mf2=n2[focus]?s2[focus]/n2[focus]:NaN;
          if(an2.p>=.01||Math.sign(mf2-ov2)!==Math.sign(mf-overall)||Math.abs(mf2-ov2)<.5*Math.abs(mf-overall)){
            add(dominated(fnd,m,best,(focus===hi?"the high ":"the low ")+label+" in "+d.labels[focus],"Without it, "+d.labels[focus]+" is at "+fmt(mf2,m.fmt)+" against "+fmt(ov2,m.fmt)+" overall."));return}}
      }
      add(fnd);
    });
  }

  /* --- correlations: tested, robust to one row, no identities, Simpson-checked --- */
  var cm=measures.filter(function(m){return !m.ratio}).slice(0,10);
  for(var a1=0;a1<cm.length;a1++)for(var b1=a1+1;b1<cm.length;b1++){
    var X=cm[a1],Y=cm[b1];
    if(tautology(X,Y,N))continue;
    var pr=pearson(X.values,Y.values);
    if(!(pr.n>=10)||isNaN(pr.r)||Math.abs(pr.r)<.3)continue;
    tested++;
    var sp=N>6000?spearman(thin(X.values),thin(Y.values)):spearman(X.values,Y.values),ar=Math.abs(pr.r),strength=ar>=.7?"strong":ar>=.5?"moderate":"modest",pc=sig.corr(pr.r,pr.n);
    var lock=ar>=.98,xn=ph(X.name),yn=ph(Y.name);
    var pts=[],stepS=Math.max(1,Math.ceil(pr.n/500)),seen2=0;
    for(var i2=0;i2<N;i2++){var xv=X.values[i2],yv=Y.values[i2];if(xv===xv&&yv===yv){if(seen2%stepS===0)pts.push([xv,yv]);seen2++}}
    var cf={id:"corr|"+X.name+"|"+Y.name,kind:"correlation",score:(lock?30:27+50*ar)-(pr.n<30?10:0),title:nice(Y.name)+" against "+ph(X.name),
      headline:cap(yn)+(isPlural(yn)?" tend":" tends")+(pr.r>=0?" to rise with "+xn:" to fall as "+xn+(isPlural(xn)?" rise":" rises"))+".",
      detail:"The two move "+dir(pr.r,"together","in opposite directions")+" with a "+strength+" association (correlation "+pr.r.toFixed(2)+" across "+pr.n.toLocaleString("en-US")+" rows)."+(lock?" They move almost in lockstep, which usually means one is calculated from the other.":""),
      caveats:["An association, not proof that one causes the other.",smallNote(pr.n),stepS>1?"The chart shows every "+stepS+(stepS===2?"nd":stepS===3?"rd":"th")+" row ("+pts.length+" of "+pr.n.toLocaleString("en-US")+"); the correlation uses all of them.":null],
      stat:{value:"r = "+pr.r.toFixed(2),label:strength+" association"},cols:[X.name,Y.name],
      facts:{correlation:pr.r,rank_correlation:sp.r,rows_used:pr.n,p_value:pc},
      test:{name:"Pearson",p:pc,effect:ar,effectName:"r",large:ar>=.5,minN:20,n:pr.n},
      chart:{type:"scatter",pts:pts,fit:{slope:pr.slope,intercept:pr.intercept},xLabel:nice(X.name),yLabel:nice(Y.name),xfmt:X.fmt,yfmt:Y.fmt}};
    /* one row (B4) */
    var bi2=-1,bd2=-1;for(i2=0;i2<N;i2++){xv=X.values[i2];yv=Y.values[i2];if(xv===xv&&yv===yv){var inf=Math.abs((xv-pr.mx)*(yv-pr.my));if(inf>bd2){bd2=inf;bi2=i2}}}
    if(bi2>=0){var xs=Float64Array.from(X.values),ys=Float64Array.from(Y.values);xs[bi2]=NaN;ys[bi2]=NaN;var pr2=pearson(xs,ys),pc2=sig.corr(pr2.r,pr2.n);
      if(!(pr2.r===pr2.r)||Math.sign(pr2.r)!==Math.sign(pr.r)||Math.abs(pr2.r)<.5*ar||(pc<.05&&pc2>=.05)){
        add(dominated(cf,X,bi2,"the apparent link between "+xn+" and "+yn,"Without it, the correlation is "+(pr2.r===pr2.r?pr2.r.toFixed(2):"undefined")+" instead of "+pr.r.toFixed(2)+"."));continue}}
    /* rank and linear correlations disagree: suppress */
    if(!(sp.r===sp.r)||Math.sign(sp.r)!==Math.sign(pr.r)||Math.abs(sp.r)<.5*ar){reasons.push("The link between "+xn+" and "+yn+" rests on a few extreme rows.");continue}
    /* Simpson check (B6): a dimension that explains much of either variable */
    var simp=simpson(X,Y,pr);
    if(simp){if(simp.finding)add(simp.finding);continue}
    add(cf);
  }
  /* every k-th row, so rank checks on big files stay quick (deterministic) */
  function thin(v){var st=Math.ceil(N/6000),o=new Float64Array(Math.ceil(N/st)),j=0;for(var i=0;i<N;i+=st)o[j++]=v[i];return o}
  function simpson(X,Y,pr){
    for(var di=0;di<dims.length;di++){var d=dims[di],k=d.labels.length;if(k<2||k>50)continue;
      var ex2=etaOf(d,X.values),ey=etaOf(d,Y.values);if(Math.max(ex2,ey)<=.09)continue;
      var gx=groupBy(d.codes,k,X.values),gy=groupBy(d.codes,k,Y.values),rx=new Float64Array(N).fill(NaN),ry=new Float64Array(N).fill(NaN),i;
      for(i=0;i<N;i++){var c=d.codes[i],x=X.values[i],y=Y.values[i];if(c<0||x!==x||y!==y)continue;rx[i]=x-gx.sum[c]/gx.n[c];ry[i]=y-gy.sum[c]/gy.n[c]}
      var w=pearson(rx,ry);if(!(w.r===w.r))continue;
      var flip=Math.sign(w.r)!==Math.sign(pr.r)&&Math.abs(w.r)>=.1,half=Math.abs(w.r)<.5*Math.abs(pr.r);
      if(!flip&&!half)continue;
      var out={dim:d.name,within:w.r};
      var pw=sig.corr(w.r,Math.max(3,w.n-k+1));
      if(flip&&pw<.01){var xn=ph(X.name),yn=ph(Y.name),dn=ph(d.name);
        out.finding={id:"simpson|"+X.name+"|"+Y.name+"|"+d.name,kind:"correlation",score:30+40*Math.abs(w.r),title:nice(Y.name)+" against "+xn+", within each "+dn,
          headline:"Across "+plural(dn)+", "+yn+(isPlural(yn)?" tend":" tends")+" to "+(pr.r<0?"fall":"rise")+" as "+xn+(isPlural(xn)?" rise":" rises")+", but within each "+dn+" "+(isPlural(yn)?"they":"it")+" "+(w.r>0?(isPlural(yn)?"rise":"rises"):(isPlural(yn)?"fall":"falls"))+".",
          detail:"Pooled, the correlation is "+pr.r.toFixed(2)+"; within "+plural(dn)+" it is "+w.r.toFixed(2)+". The pooled figure mostly reflects which "+plural(dn)+" have more "+xn+", not what happens when "+xn+(isPlural(xn)?" change.":" changes."),
          caveats:["An association, not proof that one causes the other."],stat:{value:"r = "+w.r.toFixed(2),label:"within "+plural(dn)},cols:[X.name,Y.name,d.name],
          facts:{pooled_correlation:pr.r,within_group_correlation:w.r,rows_used:w.n,p_value:pw},test:{name:"Pearson (within groups)",p:pw,effect:Math.abs(w.r),effectName:"r",large:Math.abs(w.r)>=.5},chart:null,plate:within(X,Y,d,pr)}}
      reasons.push("The link between "+ph(X.name)+" and "+ph(Y.name)+" reverses or fades within each "+ph(d.name)+", so it is not reported as one.");
      return out;
    }
    return null;
  }
  /* the points, the line through all of them and one line for each group, so that the reversal can be seen */
  function within(X,Y,d,pr){
    var k=d.labels.length,G=[],pts=[],i,seen=0,step=Math.max(1,Math.ceil(pr.n/500));for(i=0;i<k;i++)G.push({n:0,x:0,y:0,xx:0,xy:0,lo:Infinity,hi:-Infinity});
    for(i=0;i<N;i++){var c=d.codes[i],x=X.values[i],y=Y.values[i];if(x!==x||y!==y)continue;if(seen++%step===0)pts.push([x,y]);if(c<0)continue;var g=G[c];g.n++;g.x+=x;g.y+=y;g.xx+=x*x;g.xy+=x*y;if(x<g.lo)g.lo=x;if(x>g.hi)g.hi=x}
    var fits=G.map(function(g,j){var v=g.xx-g.x*g.x/g.n;if(g.n<3||!(v>0))return null;var m=(g.xy-g.x*g.y/g.n)/v;return {label:d.labels[j],n:g.n,slope:m,intercept:(g.y-m*g.x)/g.n,lo:g.lo,hi:g.hi}}).filter(Boolean).sort(function(a,b){return b.n-a.n}).slice(0,5);
    return pts.length>=3?{type:"scatter",pts:pts,fit:{slope:pr.slope,intercept:pr.intercept},fits:fits,xLabel:nice(X.name),yLabel:nice(Y.name),xfmt:X.fmt,yfmt:Y.fmt}:null}
  function etaOf(d,v){var k=d.labels.length,n=new Float64Array(k),s=new Float64Array(k),q=new Float64Array(k),i;for(i=0;i<N;i++){var c=d.codes[i],x=v[i];if(c>=0&&x===x){n[c]++;s[c]+=x;q[c]+=x*x}}
    var gs=[];for(i=0;i<k;i++)if(n[i])gs.push({n:n[i],sum:s[i],ss:q[i]});return sig.anova(gs).eta2||0}

  /* F10: unusual values draw as a strip of every row (at most 2,000 sampled), the fences, and the 3 most extreme rows labeled */
  function stripOf(m,s,f){
    var v=m.values,step=Math.max(1,Math.ceil(s.n/2000)),vals=[],ext=[],pos=0,i,c=0;
    for(i=0;i<N;i++){var x=v[i];if(x!==x)continue;if(x>0)pos++;if(c++%step===0)vals.push(x);if(x>s.hiFence||x<s.loFence)ext.push(i)}
    ext.sort(function(a,b){return Math.max(v[b]-s.hiFence,s.loFence-v[b])-Math.max(v[a]-s.hiFence,s.loFence-v[a])||a-b});
    var lab=dims.filter(function(d){return !d.status&&!d.scale})[0]||dims[0];
    var marks=ext.slice(0,3).map(function(r){var p=[];if(lab&&lab.codes[r]>=0)p.push(lab.labels[lab.codes[r]]);if(tcol&&tcol.values[r]===tcol.values[r])p.push(dateLabel(tcol.values[r]));return {value:v[r],label:p.length?p.join(", "):"row "+(r+1)}});
    ext.slice(0,3).forEach(function(r){if(vals.indexOf(v[r])<0)vals.push(v[r])});
    return {type:"strip",values:vals,marks:marks,fences:{lo:s.loFence,hi:s.hiFence},fmt:f,log:!!s.logFences||(pos>=.95*s.n&&s.median>0&&s.max/s.median>100)};
  }
  /* C7: all-positive, right-skewed columns (money amounts, durations) get Tukey fences on log values, so ordinary skew
     is not called unusual. Returns a copy of the stats with the fences and counts replaced. */
  function logFenced(s){
    if(!(s.n>=8&&s.min>0&&s.median>0&&s.iqr>0&&(s.mean/s.median>1.3||s.max/s.median>20)))return s;
    var srt=s.sorted,n=srt.length,lq1=Math.log(quantileSorted(srt,.25)),lq3=Math.log(quantileSorted(srt,.75)),li=lq3-lq1;if(!(li>0))return s;
    var lo=Math.exp(lq1-1.5*li),hi=Math.exp(lq3+1.5*li),ol=0,oh=0,i;for(i=0;i<n&&srt[i]<lo;i++)ol++;for(i=n-1;i>=0&&srt[i]>hi;i--)oh++;
    return Object.assign({},s,{loFence:lo,hiFence:hi,outLow:ol,outHigh:oh,logFences:true});
  }
  /* --- distributions and outliers (descriptive) --- */
  measures.filter(function(m){return !m.ratio}).slice(0,10).forEach(function(m){
    var s=m.stats,nm=ph(m.name),f=m.fmt;if(s.n<8)return;
    var H=histogram(s,m.ints),nout=s.outLow+s.outHigh;
    var skew=s.iqr>0?(s.mean-s.median)/s.iqr:0,tv=isPlural(nm)||/s$/i.test(nm)?nm+" value":nm;
    var chart={type:"hist",edges:H.edges,counts:H.counts,below:H.below,above:H.above,median:s.median,mean:s.mean,fmt:f};
    if(Math.abs(skew)>=.25&&s.median!==0&&Math.abs(s.mean-s.median)/Math.abs(s.median)>=.15){
      add({id:"dist|"+m.name,kind:"distribution",score:28+Math.min(34,Math.abs(skew)*40),title:"How "+nm+" is spread across rows",
        headline:"The typical "+tv+" is "+fmt(s.median,f)+", but the average is "+fmt(s.mean,f)+".",
        detail:(skew>0?"A small number of large values pull":"A cluster of small values pulls")+" the average "+dir(skew,"up","down")+". Half of all rows fall between "+fmt(s.q1,f)+" and "+fmt(s.q3,f)+"; the full range is "+fmt(s.min,f)+" to "+fmt(s.max,f)+".",
        caveats:[smallNote(s.n),H.above||H.below?"The chart groups "+(H.above+H.below)+" far-out "+(H.above+H.below===1?"value":"values")+" into the end "+(H.above&&H.below?"bars":"bar")+".":null],stat:{value:fmt(s.median,f),label:"median, vs "+fmt(s.mean,f)+" average"},cols:[m.name],
        facts:{median:s.median,mean:s.mean,lower_quartile:s.q1,upper_quartile:s.q3,min:s.min,max:s.max,rows_used:s.n,mean_to_median_ratio:s.mean/s.median},chart:chart,conf:null});
    }
    var s0=s;s=logFenced(s);nout=s.outLow+s.outHigh;
    if(nout>0){
      var lg=!!s.logFences,lsp=lg?Math.log(s.q3)-Math.log(s.q1):0,share=100*nout/s.n,mad=s.fenceRule==="mad";
      var ext=mad?10:lg?Math.max(s.outHigh?(Math.log(s.max)-Math.log(s.hiFence))/lsp:0,s.outLow?(Math.log(s.loFence)-Math.log(s.min))/lsp:0):Math.max(s.outHigh?(s.max-s.hiFence)/s.iqr:0,s.outLow?(s.loFence-s.min)/s.iqr:0);
      if(ext>=1.5&&share<=12){
        var high=s.outHigh>=s.outLow,fenceTxt=s.outHigh&&s.outLow?"above "+fmt(s.hiFence,f)+" or below "+fmt(s.loFence,f):s.outHigh?"above "+fmt(s.hiFence,f):"below "+fmt(s.loFence,f);
        /* more than 3% of rows is too many to call unusual up front: ranked low (C7) */
        add({id:"out|"+m.name,kind:"outliers",score:share>3?Math.min(28,26+ext):26+Math.min(30,ext*3.2)+Math.min(8,share),title:"Unusual values in "+nm,
          headline:(nout===1?"One row has an":nout.toLocaleString("en-US")+" rows have")+" unusually "+(s.outHigh&&s.outLow?"high or low":high?"high":"low")+" "+nm+".",
          detail:(s.outHigh?"The largest is "+fmt(s.max,f)+", against a typical "+fmt(s.median,f)+". ":"")+(s.outLow?"The smallest is "+fmt(s.min,f)+". ":"")+
            (mad?"Almost every row has the same value here, so unusual means more than 10 times the typical size away from it.":"Unusual here means "+fenceTxt+", which is 1.5 times the middle spread past the quartiles"+(lg?", measured on a log scale because a few large values are normal for "+nm:"")+".")+" That is "+pct(share)+" of rows.",
          caveats:["Unusual is not the same as wrong. Check these rows before removing them."],stat:{value:nout.toLocaleString("en-US"),label:"unusual "+(nout===1?"row":"rows")+" of "+s.n.toLocaleString("en-US")},cols:[m.name],
          facts:{unusual_rows:nout,unusual_high:s.outHigh,unusual_low:s.outLow,share_pct:share,max:s.max,min:s.min,median:s.median,upper_fence:s.hiFence,lower_fence:s.loFence},
          chart:stripOf(m,s,f),conf:null});
      }
    }
  });

  /* --- added analyses (insights.js, recipes.js): their findings go through the same gate and ranking --- */
  var TB=legacyBuckets(T);
  var ctx={table:mask?Object.assign({},table,{n:N,cols:cols,filtered:true}):Object.assign({},table,{cols:cols}),cols:cols,measures:measures,dims:dims,dates:dates,P:P,T:T,TB:TB,tcol:tcol,N:N,config:config,COUNT:COUNT,
    series:function(m,T2){return seriesOf(T2||T,N,m)},group:function(d,m){return groupOf(d,m)},rowsMask:mask,
    fmt:fmt,pct:pct,mName:mName,mTitle:mTitle,describeChange:describeChange,sig:sig,seed:seed,
    flags:{entity:entity,entityNoun:entityNoun,statusDims:dimsAll.filter(function(d){return d.status}).map(function(d){return d.name}),
      likert:dimsAll.filter(function(d){return d.scale}).map(function(d){return d.name}),aggregated:aggregated,timeSkipped:!!timeSkip,nested:nested.pairs}};
  var extra=runInsights(ctx);
  /* the Simpson check in insights.js: a pooled correlation that reverses or fades within groups is dropped */
  if(extra.suppress.length){var sup={};extra.suppress.forEach(function(x){var p=x.id.split("|");sup[x.id]=1;if(p.length===3)sup[p[0]+"|"+p[2]+"|"+p[1]]=1});
    findings=findings.filter(function(f){return !(f.kind==="correlation"&&sup[f.id])})}
  /* quality notes from the added analyses; a note that explains expected blanks replaces the generic blank-cells note for that column */
  extra.notes.forEach(function(n){
    if(n.replaces==="blank"&&n.col){var head="\u201c"+n.col+"\u201d is blank in ";quality=quality.filter(function(q){return !(q&&typeof q.text==="string"&&q.text.indexOf(head)===0)})}
    if(!quality.some(function(q){return q&&q.text===n.text}))quality.push({level:n.level,text:n.text});
  });
  extra.findings.forEach(function(f){f.cols=Array.isArray(f.cols)?f.cols:[];f.caveats=Array.isArray(f.caveats)?f.caveats.filter(Boolean):[];f.score=Math.round(Math.max(1,Math.min(99,f.score)));f.extra=true;
    /* added analyses are held to p < .01 unless they set their own bar (pMax or alpha) */
    if(f.test&&typeof f.test==="object"&&f.test.pMax==null&&f.test.alpha==null)f.test.pMax=.01;
    findings.push(f)});

  /* R6: parent/child exports (Shopify orders): an ID that repeats, and columns blank exactly on the repeat rows. Those
     order-level columns are never paired with line-level fields, and one note replaces their blank-cell warnings. */
  (function(){
    if(N<20)return;
    function blankAt(c,i){return c.codes?c.codes[i]<0:c.values?c.values[i]!==c.values[i]:null}
    var idc=cols.filter(function(c){return c.type==="category"&&c.codes&&c.labels&&c.labels.length>=2&&c.labels.length<=N*.9})
      .concat(cols.filter(function(c){return c.type==="id"&&c.codes&&c.labels}));
    for(var a=0;a<idc.length;a++){var P2=idc[a],seen=new Uint8Array(P2.labels.length),rp=new Uint8Array(N),nRep=0,i;
      for(i=0;i<N;i++){var cd=P2.codes[i];if(cd<0)continue;if(seen[cd]){rp[i]=1;nRep++}else seen[cd]=1}
      if(nRep<N*.1)continue;
      var Sset=cols.filter(function(c){if(c===P2)return false;var agree=0,bl=0,tot=0;for(var j=0;j<N;j++){if(P2.codes[j]<0)continue;var b=blankAt(c,j);if(b==null)return false;tot++;if(b)bl++;if(!!b===!!rp[j])agree++}return bl>0&&agree>=.98*tot});
      if(Sset.length<2)continue;
      var Sn={};Sset.forEach(function(c){Sn[c.name]=1});
      var child={};cols.forEach(function(c){if(Sn[c.name]||c===P2||!c.codes)return;var first=new Int32Array(P2.labels.length).fill(-2);
        for(var j=0;j<N;j++){var pc=P2.codes[j],v=c.codes[j];if(pc<0||v<0)continue;if(first[pc]===-2)first[pc]=v;else if(first[pc]!==v){child[c.name]=1;return}}});
      measures.forEach(function(m){if(!Sn[m.name]&&m.values)child[m.name]=1});
      findings=findings.filter(function(f){var cs=f.cols||[];return !(cs.some(function(x){return Sn[x]})&&cs.some(function(x){return child[x]}))});
      var heads=Sset.map(function(c){return "\u201c"+c.name+"\u201d is blank in "});
      quality=quality.filter(function(q){return !(q&&typeof q.text==="string"&&heads.some(function(h){return q.text.indexOf(h)===0}))});
      var nm=Sset.map(function(c){return c.name});
      quality.push({level:"info",text:"Order-level columns ("+(nm.length>4?nm.slice(0,4).join(", ")+" and "+(nm.length-4)+" more":listJoin(nm))+") are filled once per "+P2.name+"; the other rows are line items that share it. Those columns are left blank on the line rows and are not compared across line-level fields."});
      return;
    }
  })();
  /* ======================= one gate: BH -> confidence -> dedupe -> rank ======================= */
  var ps=findings.map(function(f){return f.test&&typeof f.test.p==="number"&&isFinite(f.test.p)?f.test.p:null});
  /* the BH family is every hypothesis tested, pass or fail, not only the candidates that became findings (C2):
     pad with p = 1 for tests that produced no candidate */
  var nP=ps.filter(function(p){return p!=null}).length,famN=Math.max(nP,tested+(+extra.tested||0)),psF=ps.slice();
  for(var pad=nP;pad<famN;pad++)psF.push(1);
  var qs=sig.bh(psF).slice(0,ps.length);
  findings.forEach(function(f,i){
    if(ps[i]==null){if(f.conf===undefined)f.conf=null;return}
    var t=f.test;t.q=qs[i];
    var alpha=t.alpha||.05,ok=t.q<alpha&&(t.pMax==null||t.p<t.pMax)&&!(t.minN&&t.n<t.minN);
    f.conf=ok?(t.q<.01&&t.large!==false&&(t.large||f.extra)?"clear":"likely"):"weak";
    if(f.conf==="weak"){f.caveats.push("This could be chance: the pattern is not clear enough to rule that out.");f.score=Math.max(1,Math.round(f.score*.6))}
  });
  var anyPass=findings.some(function(f){return f.conf==="clear"||f.conf==="likely"});
  if(!anyPass&&!findings.some(function(f){return f.kind==="nothing"})&&(tested>0||measures.length||dims.length)){
    var why=reasons.filter(function(r,i){return reasons.indexOf(r)===i}).slice(0,2).join(" ");
    var c0=dims[0]||cols.filter(function(c){return c.type==="category"&&!ex[c.name]&&c.labels})[0];
    findings.push({id:"nothing",kind:"nothing",score:tested?34:20,conf:null,title:"What was checked",
      headline:tested?"Nothing stood out beyond what chance alone could produce.":"There was not enough to compare in this table.",
      detail:(tested?"The report tested "+tested+" possible "+(tested===1?"pattern":"patterns")+" (changes over time, differences between groups and links between columns), and none was clear enough to call a finding. ":"")+(why||(N<30?"With only "+N+" "+rowWord+", only large differences can be told apart from chance.":"")),
      caveats:[],stat:{value:String(tested),label:tested===1?"pattern tested":"patterns tested"},cols:[],facts:{patterns_tested:tested,rows:N},
      chart:c0&&c0.labels?{type:"hbar",items:c0.labels.map(function(l,i){return {label:l,value:c0.counts[i]}}).sort(function(a,b){return b.value-a.value}).slice(0,8),fmt:{t:"count"}}:null});
  }
  if(!findings.length){
    var c1=cols.filter(function(c){return c.type==="category"&&!ex[c.name]&&c.labels})[0];
    var reason=!cand.length&&!dims.length&&!dates.length?"This table has no number, date or category columns with more than one value, so there is nothing to compare.":
      cand.length?"The number columns do not vary enough to show a pattern.":"Add a number column or a date column and drop the file again.";
    findings.push({id:"size",kind:"overview",score:10,conf:null,title:"Rows in this table",headline:N===1?"There is only 1 row.":"This table has "+N.toLocaleString("en-US")+" "+rowWord+" and "+cols.length+" "+(cols.length===1?"column":"columns")+".",
      detail:reason,caveats:[],stat:{value:N.toLocaleString("en-US"),label:rowWord},cols:[],facts:{rows:N,columns:cols.length},
      chart:c1?{type:"hbar",items:c1.labels.map(function(l,i){return {label:l,value:c1.counts[i]}}).sort(function(a,b){return b.value-a.value}).slice(0,8),fmt:{t:"count"}}:null});
  }
  /* dedupe (B6): one finding per (measure, dimension) across concentration, ranking, segment and mix; nested dimensions count as one */
  var FAMILY={concentration:1,ranking:1,segment:1,mix:1};
  var keep={},rank=function(f){return (f.conf==="weak"?0:1000)+f.score};
  findings.forEach(function(f){if(!FAMILY[f.kind]||f.cols.length<2)return;var key=f.cols[0]+"|"+(nested.root[f.cols[1]]||f.cols[1]);if(!keep[key]||rank(f)>rank(keep[key]))keep[key]=f});
  findings=findings.filter(function(f){if(!FAMILY[f.kind]||f.cols.length<2)return true;return keep[f.cols[0]+"|"+(nested.root[f.cols[1]]||f.cols[1])]===f});
  /* rank: never a weak finding up front; variety; one correlation per column */
  findings.sort(function(a,b){return rank(b)-rank(a)||(a.id<b.id?-1:a.id>b.id?1:0)});
  var LIM={segment:2,correlation:2,ratio:2,outcome:2,agree:2,crosstab:2};
  var picked=[],restA=[],kinds={},pairs={},corrCols={};
  findings.forEach(function(f){var kk=f.kind,pk=f.kind+"|"+f.cols.slice(0,2).sort().join("|"),lim=LIM[kk]||1;
    var cc=kk==="correlation"&&f.cols.slice(0,2).some(function(c){return corrCols[c]});
    var lockstep=kk==="correlation"&&f.facts&&Math.abs(f.facts.correlation||0)>=.98;
    if(f.conf!=="weak"&&!lockstep&&picked.length<7&&(kinds[kk]||0)<lim&&!pairs[pk]&&!cc){picked.push(f);kinds[kk]=(kinds[kk]||0)+1;pairs[pk]=1;if(kk==="correlation")f.cols.slice(0,2).forEach(function(c){corrCols[c]=1})}else restA.push(f)});
  if(picked.length&&picked[0].kind==="nothing"&&picked.length>1){picked.push(picked.shift())}
  /* R11: every candidate was held back (a lockstep pair, say): show an overview rather than an empty report */
  if(!picked.length){var c2=cols.filter(function(c){return c.type==="category"&&!ex[c.name]&&c.labels})[0],held=restA[0];
    picked.push({id:"size",kind:"overview",score:10,conf:null,title:"Rows in this table",headline:N===1?"There is only 1 row.":"This table has "+N.toLocaleString("en-US")+" "+rowWord+" and "+cols.length+" "+(cols.length===1?"column":"columns")+".",
      detail:held&&held.kind==="correlation"&&held.facts&&Math.abs(held.facts.correlation||0)>=.98?"The only pattern found is two columns that move in lockstep, which usually means one is calculated from the other. It is listed under More findings.":"Nothing else stood out clearly enough to lead with. The findings that were checked are listed under More findings.",
      caveats:[],stat:{value:N.toLocaleString("en-US"),label:rowWord},cols:[],facts:{rows:N,columns:cols.length},
      chart:c2?{type:"hbar",items:c2.labels.map(function(l,i){return {label:l,value:c2.counts[i]}}).sort(function(a,b){return b.value-a.value}).slice(0,8),fmt:{t:"count"}}:null})}
  var ordered=picked.concat(restA).slice(0,40);
  ordered.forEach(function(f){delete f.extra;if(f.test&&f.test.q==null&&f.test.p!=null)f.test.q=f.test.p});

  /* column profile for the page */
  var profile=cols.map(function(c){
    var o={name:c.name,type:c.type,n:c.n,missing:c.missing,unreadable:c.unreadable||0,present:c.present,excluded:!!ex[c.name]};
    if(c.stats&&c.stats.n){var s=c.stats;o.agg=c.agg==="wavg"?"wavg:"+(c.wcol&&c.wcol.name):c.agg;o.fmt=colFmt(c);o.stats={n:s.n,sum:s.sum,mean:s.mean,sd:s.sd,min:s.min,q1:s.q1,median:s.median,q3:s.q3,max:s.max,unusual:s.outLow+s.outHigh}}
    if(c.derivedFrom)o.derivedFrom=c.derivedFrom;if(c.scale)o.scale=c.scale;if(c.status)o.status=true;if(c.role)o.role=c.role;
    if(c.type==="date"&&isFinite(c.min)){o.min=dateLabel(c.min);o.max=dateLabel(c.max)}
    if(c.type==="category"&&c.labels){var ord=c.labels.map(function(_,i){return i}).sort(function(a,b){return c.counts[b]-c.counts[a]});o.distinct=c.labels.length;o.top=ord.slice(0,5).map(function(i){return {label:c.labels[i],n:c.counts[i]}})}
    else if(c.distinct!=null)o.distinct=c.distinct;
    return o;
  });
  var rep={rows:N,columns:cols.length,filled:fillPct,primary:primary?primary.name:null,
    time:tcol?{column:tcol.name,grain:T.grain,from:dateLabel(T.min),to:dateLabel(T.max),native:T.native,perDay:T.perDay,per:T.per,trimmed:T.trimmedRows,
      missing:T.buckets.filter(function(b){return b.missing}).map(function(b){return b.label}),entity:entity||undefined,synthetic:tcol.synthetic||undefined}:null,
    profile:profile,findings:ordered,shown:picked.length,quality:quality,dupes:table.dupes||0};
  if(timeSkip)rep.timeSkipped=timeSkip;
  if(filterInfo)rep.filter=filterInfo;
  if(virtuals.length)rep.virtual=virtuals.map(function(v){return {name:v.name,num:v.ratio?v.num.name:v.derivedFrom[0],den:v.ratio?v.den.name:v.derivedFrom[1],kind:v.ratio?v.kind:"product"}});
  rep.tested=tested;
  rep.kpis=extra.kpis;rep.ratios=extra.ratios;rep.recipe=extra.recipe;
  /* second edition: the book reads meaning before arithmetic, rejects unsound claims and returns spreads (semantics.js, book.js, compose.js) */
  var BK=EA.book;
  if(BK&&typeof BK.compose==="function"&&config.book!==false){try{BK.compose(rep,{cols:cols,N:N,T:T,tcol:tcol,config:config,read:table.read,exclude:ex,related:table.related})}catch(e){rep.bookError=String(e&&e.message||e);if(typeof console!=="undefined"&&console.warn)console.warn("Skive A: the book could not be composed",e)}}
  /* P3: which category labels the report text mentions, by column, so the page can mask every one of them when names are off */
  rep.labelsUsed=labelsUsed(rep.findings,rep.quality,cols);
  /* the computed summary is built after ranking, from the findings actually shown */
  var I=EA.insights,sm=null;if(I&&typeof I.summarize==="function"){try{sm=I.summarize(rep)}catch(e){sm=null}}
  rep.summary=Array.isArray(sm)?sm.filter(function(x){return typeof x==="string"&&x}):extra.summary;
  if(rep.book&&rep.book.summary&&rep.book.summary.length)rep.summary=rep.book.summary.slice();
  return rep;
}
function emptyReport(table,cols,ex,quality,filterInfo){
  return {rows:0,columns:cols.length,filled:100,primary:null,time:null,
    profile:cols.map(function(c){return {name:c.name,type:c.type,n:0,missing:0,unreadable:0,present:0,excluded:!!ex[c.name]}}),
    findings:[{id:"size",kind:"overview",score:10,conf:null,title:"No rows to show",headline:"No rows match the filter.",detail:"Change or remove the filter to see the report again.",caveats:[],stat:{value:"0",label:"rows"},cols:[],facts:{rows:0},chart:null}],
    shown:1,quality:quality,dupes:0,filter:filterInfo,tested:0,kpis:[],summary:[],ratios:[],recipe:null};
}
/* F10: a concentration finding draws as a Pareto chart (bars plus the running share, with the 80% mark) */
function paretoOf(items,f){var cum=0;return {type:"pareto",items:items.map(function(it){cum+=it.share||0;var o={label:it.label,value:it.value,share:it.share,cum:Math.min(100,cum),hi:!!it.hi};if(it.other)o.other=true;return o}),fmt:f,mark:.8}}
/* two-sided 95% t quantile (close enough for whiskers): exact table to 30 df, then the normal value with a small correction */
function tCrit(df){var T=[12.706,4.303,3.182,2.776,2.571,2.447,2.365,2.306,2.262,2.228,2.201,2.179,2.160,2.145,2.131,2.120,2.110,2.101,2.093,2.086,2.080,2.074,2.069,2.064,2.060,2.056,2.052,2.048,2.045,2.042];return df<1?NaN:df<=30?T[df-1]:1.96+2.4/df}
function longName(n){return hintName(n).split(/\s+/).length>5||/\?\s*$/.test(hintName(n))}
function labelsUsed(fs,quality,cols){
  var parts=[];function walk(x,d){if(d>4||x==null)return;if(typeof x==="string"){parts.push(x);return}if(Array.isArray(x)){x.slice(0,200).forEach(function(y){walk(y,d+1)});return}if(typeof x==="object")Object.keys(x).forEach(function(k){if(k!=="values"&&k!=="counts"&&k!=="edges"&&k!=="cells")walk(x[k],d+1)})}
  fs.forEach(function(f){walk([f.title,f.headline,f.detail,f.stat,f.caveats,f.facts,f.chart&&f.chart.items,f.chart&&f.chart.marks,f.chart&&f.chart.steps,f.chart&&f.chart.rows,f.chart&&f.chart.cols,f.dominatedBy,f.book&&f.book.labels],0)});
  (quality||[]).forEach(function(q){if(q&&q.text)parts.push(q.text)});
  var text="\u0001"+parts.join("\u0001")+"\u0001",out=[],seen={},budget=20000;
  cols.forEach(function(c){if(c.type!=="category"||!c.labels||c.labels.length>3000)return;
    var said=EA.semantics&&EA.semantics.saidNumber?EA.semantics.saidNumber(c).labels:c.labels;
    for(var i=0;i<c.labels.length&&budget>0;i++){budget--;var l=String(said[i]);if(l.length<2||seen[c.name+"\u0001"+l])continue;if(text.indexOf(l)>=0||text.indexOf(l.charAt(0).toUpperCase()+l.slice(1))>=0||text.indexOf(l.charAt(0).toLowerCase()+l.slice(1))>=0){seen[c.name+"\u0001"+l]=1;out.push({col:c.name,label:l})}}});
  /* the lines of a statement that were set aside as sums still have names */
  fs.forEach(function(f){var nm=f.book&&f.book.names;if(nm&&nm.labels)nm.labels.slice(0,200).forEach(function(l){l=String(l||"").trim();if(l.length<2||seen[nm.col+"\u0001"+l])return;var lo=l.charAt(0).toLowerCase()+l.slice(1);if(text.indexOf(l)>=0||text.indexOf(lo)>=0){seen[nm.col+"\u0001"+l]=1;out.push({col:nm.col,label:l})}})});
  /* identifiers are names too: "INV-2041", and "patient 1043" for a bare number */
  cols.forEach(function(c){if(!c.keys)return;var noun=EA.semantics&&EA.semantics.nounOf?EA.semantics.nounOf(c.name):"",had={},n=0;
    for(var i=0;i<c.keys.length&&n<6000&&budget>-60000;i++){var v=String(c.keys[i]==null?"":c.keys[i]).trim();if(!v||had[v])continue;had[v]=1;n++;budget--;
      var forms=/^[\d.,\- ]+$/.test(v)?noun?[noun+" "+v]:[]:v.length>1?[v]:[];
      forms.forEach(function(l){if(seen[c.name+"\u0001"+l])return;if(text.indexOf(l)>=0||text.indexOf(l.charAt(0).toUpperCase()+l.slice(1))>=0){seen[c.name+"\u0001"+l]=1;out.push({col:c.name,label:l})}})}});
  return out.slice(0,900);
}
function listJoin(a){return a.length<=1?(a[0]||""):a.length===2?a[0]+" and "+a[1]:a.slice(0,-1).join(", ")+" and "+a[a.length-1]}
function trimmedMean(a,t){if(!a.length)return 0;var s=a.slice().sort(function(x,y){return x-y}),k=Math.floor(s.length*t),sum=0,c=0;for(var i=k;i<s.length-k;i++){sum+=s[i];c++}return c?sum/c:0}
function entityNounOf(name){var s=hintName(name).replace(/\b(id|no|number|num|#|code|key)\b\.?/ig,"").trim();if(!s||/^sku$/i.test(s))return s?"SKUs":"rows";s=s.toLowerCase();return plural(s)}
function entityVerbOf(name){var n=hintName(name).toLowerCase();
  if(/hire/.test(n))return "hired";if(/termination|terminated/.test(n))return "who left";if(/birth|born/.test(n))return "born";if(/restock/.test(n))return "last restocked";
  if(/start/.test(n))return "started";if(/join/.test(n))return "joined";if(/sign\s*up|signup/.test(n))return "signed up";if(/open/.test(n))return "opened";if(/onboard/.test(n))return "onboarded";if(/created/.test(n))return "created";
  return "by "+n}
/* Z = X*Y within 1% on >= 90% of rows, or log Z ~ log X + log Y with R^2 > .99 (a discount-like third factor is allowed) */
function detectProducts(ms,N){
  var out=[],used={},cap=Math.min(ms.length,20),step=Math.max(1,Math.floor(N/2000)),rows=[],i;
  for(i=0;i<N;i+=step)rows.push(i);
  for(var z=0;z<cap;z++){var Z=ms[z];if(used[Z.name]||Z.agg!=="sum")continue;
    for(var a=0;a<cap;a++){if(a===z)continue;for(var b=a+1;b<cap;b++){if(b===z)continue;var X=ms[a],Y=ms[b],ok=0,tot=0,lz=[],lx=[],ly=[];
      for(var r=0;r<rows.length;r++){i=rows[r];var x=X.values[i],y=Y.values[i],zz=Z.values[i];if(x!==x||y!==y||zz!==zz)continue;tot++;var p=x*y;
        if(Math.abs(p-zz)<=.01*Math.max(Math.abs(zz),1e-9))ok++;if(x>0&&y>0&&zz>0){lx.push(Math.log(x));ly.push(Math.log(y));lz.push(Math.log(zz))}}
      if(tot<10)continue;var exact=ok>=.9*tot,fit=!exact&&lz.length>=.9*tot&&loglinR2(lx,ly,lz)>.99;
      if(exact||fit){var px=priceLike(X,Y);out.push({z:Z,x:X,y:Y,price:px,exact:exact});used[Z.name]=1;a=cap;break}}}}
  return out;
}
function priceLike(X,Y){var re=/price|cost|rate|fee|each|per|msrp|fare/i;if(re.test(hintName(X.name))&&!re.test(hintName(Y.name)))return X;if(re.test(hintName(Y.name))&&!re.test(hintName(X.name)))return Y;
  if(X.ints&&!Y.ints)return Y;if(Y.ints&&!X.ints)return X;return X.type==="currency"?X:Y}
function loglinR2(x1,x2,y){ /* two-regressor least squares, returns R^2 */
  var n=y.length,m1=0,m2=0,my=0,i;for(i=0;i<n;i++){m1+=x1[i];m2+=x2[i];my+=y[i]}m1/=n;m2/=n;my/=n;
  var s11=0,s22=0,s12=0,s1y=0,s2y=0,syy=0;for(i=0;i<n;i++){var a=x1[i]-m1,b=x2[i]-m2,c=y[i]-my;s11+=a*a;s22+=b*b;s12+=a*b;s1y+=a*c;s2y+=b*c;syy+=c*c}
  var det=s11*s22-s12*s12;if(!(Math.abs(det)>1e-12)||!syy)return 0;var b1=(s22*s1y-s12*s2y)/det,b2=(s11*s2y-s12*s1y)/det;
  if(b1<.5||b1>1.5||b2<.5||b2>1.5)return 0;return (b1*s1y+b2*s2y)/syy;
}
/* Z = X + Y within 1% on >= 90% of rows */
function detectSums(ms,N){
  var out=[],cap=Math.min(ms.length,15),step=Math.max(1,Math.floor(N/2000));
  for(var z=0;z<cap;z++)for(var a=0;a<cap;a++){if(a===z)continue;for(var b=a+1;b<cap;b++){if(b===z)continue;var X=ms[a],Y=ms[b],Z=ms[z],ok=0,tot=0;
    for(var i=0;i<N;i+=step){var x=X.values[i],y=Y.values[i],zz=Z.values[i];if(x!==x||y!==y||zz!==zz)continue;tot++;if(Math.abs(x+y-zz)<=.01*Math.max(Math.abs(zz),1e-9))ok++}
    if(tot>=10&&ok>=.9*tot&&X.stats.sum&&Y.stats.sum)out.push({z:Z,x:X,y:Y})}}
  return out;
}
/* pairs that say nothing: derived columns, the OHLC family, funnel stages, contained flows, period columns of one family */
function tautology(X,Y,N){
  var xn=hintName(X.name),yn=hintName(Y.name);
  if((X.derivedFrom&&X.derivedFrom.indexOf(Y.name)>=0)||(Y.derivedFrom&&Y.derivedFrom.indexOf(X.name)>=0))return true;
  if(OHLC.test(xn)&&OHLC.test(yn))return true;
  if(PERIOD_HEAD.test(xn)&&PERIOD_HEAD.test(yn))return true;
  if(FUNNEL.test(xn)&&FUNNEL.test(yn))return true;
  if(X.agg==="sum"&&Y.agg==="sum"&&(FLOW.test(xn)||FLOW.test(yn))){var le=true,ge=true,c=0;
    for(var i=0;i<N&&(le||ge);i++){var x=X.values[i],y=Y.values[i];if(x!==x||y!==y)continue;c++;if(y>x)le=false;if(y<x)ge=false}
    if(c>=10&&(le||ge))return true}
  return proportional(X,Y,N,xn,yn);
}
/* Z is a quantity X times a fairly steady factor (revenue = units x price): one side is named as a quantity, and either the
   ratio per row is near constant or a log-log fit has slope near 1 and R2 > .9. Holds whatever the agg (C1). */
function proportional(X,Y,N,xn,yn){
  var Q=EA.stats.QTY_HINT,qx=Q.test(xn),qy=Q.test(yn);if(!qx&&!qy)return false;
  var n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0,rs=0,rss=0,step=Math.max(1,Math.floor(N/20000));
  for(var i=0;i<N;i+=step){var x=X.values[i],y=Y.values[i];if(!(x>0)||!(y>0))continue;var lx=Math.log(x),ly=Math.log(y),q=ly-lx;
    n++;sx+=lx;sy+=ly;sxx+=lx*lx;syy+=ly*ly;sxy+=lx*ly;rs+=q;rss+=q*q}
  if(n<10)return false;
  var vx=sxx-sx*sx/n,vy=syy-sy*sy/n,cxy=sxy-sx*sy/n,vq=Math.max(0,(rss-rs*rs/n)/(n-1));
  if(Math.sqrt(vq)<.1&&vx>1e-9)return true;
  if(!(vx>1e-9&&vy>1e-9))return false;
  var r2=cxy*cxy/(vx*vy),b1=cxy/vx,b2=cxy/vy;
  return r2>.9&&((qx&&b1>.75&&b1<1.33)||(qy&&b2>.75&&b2<1.33));
}
/* each label of a child dimension maps to exactly one label of a parent dimension -> they tell one story */
function nestedDims(dims,N){
  var root={},pairs=[];
  for(var a=0;a<dims.length;a++)for(var b=0;b<dims.length;b++){if(a===b)continue;var C=dims[a],Pd=dims[b];if(C.labels.length<Pd.labels.length||(C.labels.length===Pd.labels.length&&a<b))continue; /* equal sizes: a one-to-one alias, the later column folds into the earlier */
    var map=new Int32Array(C.labels.length).fill(-1),ok=true,i;
    for(i=0;i<N&&ok;i++){var c=C.codes[i],p=Pd.codes[i];if(c<0||p<0)continue;if(map[c]<0)map[c]=p;else if(map[c]!==p)ok=false}
    if(ok&&Pd.labels.length>=2){pairs.push([C.name,Pd.name]);if(!root[C.name])root[C.name]=Pd.name}}
  Object.keys(root).forEach(function(k){var r=root[k],guard=0;while(root[r]&&guard++<10)r=root[r];root[k]=r});
  return {root:root,pairs:pairs};
}
/* each combination of date and dimensions appears once: an already-aggregated export (INS-14) */
function isAggregated(dims,tcol,N){
  if(!dims.length||N>50000||N<12)return false;
  var seen=new Set();
  for(var i=0;i<N;i++){var k=tcol&&tcol.values?String(tcol.values[i]):"";for(var j=0;j<dims.length;j++)k+="|"+dims[j].codes[i];if(seen.has(k))return false;seen.add(k)}
  return !!tcol;
}

EA.time={model:timeModel,fromBuckets:timeModelFromBuckets,nativeFreq:nativeFreq,legacy:legacyBuckets};
EA.analyze={analyze:analyze,defaultAgg:defaultAgg,buildFilter:buildFilter,plural:plural,series:seriesOf,group:groupOf,runInsights:runInsights,validFinding:validFinding,emptyInsights:emptyInsights,
  timeModel:timeModel,accum:accum,listJoin:listJoin,isStatusDim:isStatusDim,likertScale:likertScale};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
