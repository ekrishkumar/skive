/* Skive A engine: added analyses (EA.insights). WP-C.
   F2 headline numbers (KPIs) with honest period comparisons, F3 what drove the change (drivers, mix/rate), F4 ratio and outcome
   metrics, F6 crosstabs, F7 Ask-the-data queries (runQuery, strict validation), F8 the computed summary.
   File-type recipes (pipeline, survey, roster, ledger, inventory) live in recipes.js and are called from extend().
   Load order: stats.js, ingest.js, analyze.js, insights.js, recipes.js, engine.js. Runs in the worker, the page and Node.
   Contract: tests/CONTRACTS.md. Everything here is deterministic: no Math.random, no Date.now. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var S=EA.stats,DAY=864e5,MONTHS=S.MONTHS;

/* ======================================================================================================
   1. Numeric helpers and significance tests (local, so results do not depend on load order or on WP-B)
   ====================================================================================================== */
function fin(x){return typeof x==="number"&&isFinite(x)}
function med(a){var c=[];for(var i=0;i<a.length;i++)if(fin(a[i]))c.push(a[i]);c.sort(function(x,y){return x-y});return c.length?S.quantileSorted(c,.5):NaN}
function erfc(x){var z=Math.abs(x),t=1/(1+.5*z),r=t*Math.exp(-z*z-1.26551223+t*(1.00002368+t*(.37409196+t*(.09678418+t*(-.18628806+t*(.27886807+t*(-1.13520398+t*(1.48851587+t*(-.82215223+t*.17087277)))))))));return x>=0?r:2-r}
/* two-sided normal p-value */
function normP2(z){return fin(z)?Math.min(1,erfc(Math.abs(z)/Math.SQRT2)):1}
var LG=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];
function lnGamma(x){if(x<.5)return Math.log(Math.PI/Math.sin(Math.PI*x))-lnGamma(1-x);x-=1;var a=LG[0],t=x+7.5;for(var i=1;i<9;i++)a+=LG[i]/(x+i);return .5*Math.log(2*Math.PI)+(x+.5)*Math.log(t)-t+Math.log(a)}
/* regularized upper incomplete gamma Q(a,x) */
function gammaQ(a,x){
  if(!(x>0))return 1;var n;
  if(x<a+1){var ap=a,sum=1/a,del=sum;for(n=0;n<1000;n++){ap++;del*=x/ap;sum+=del;if(Math.abs(del)<Math.abs(sum)*1e-15)break}
    return Math.max(0,1-sum*Math.exp(-x+a*Math.log(x)-lnGamma(a)))}
  var b=x+1-a,c=1e300,d=1/b,h=d;
  for(n=1;n<1000;n++){var an=-n*(n-a);b+=2;d=an*d+b;if(Math.abs(d)<1e-300)d=1e-300;c=b+an/c;if(Math.abs(c)<1e-300)c=1e-300;d=1/d;var dl=d*c;h*=dl;if(Math.abs(dl-1)<1e-15)break}
  return Math.exp(-x+a*Math.log(x)-lnGamma(a))*h;
}
function chi2P(x,df){return df>0&&x>0?gammaQ(df/2,x/2):1}
function betacf(a,b,x){var qab=a+b,qap=a+1,qam=a-1,c=1,d=1-qab*x/qap,m,aa,dl;if(Math.abs(d)<1e-300)d=1e-300;d=1/d;var h=d;
  for(m=1;m<=500;m++){var m2=2*m;aa=m*(b-m)*x/((qam+m2)*(a+m2));d=1+aa*d;if(Math.abs(d)<1e-300)d=1e-300;c=1+aa/c;if(Math.abs(c)<1e-300)c=1e-300;d=1/d;h*=d*c;
    aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2));d=1+aa*d;if(Math.abs(d)<1e-300)d=1e-300;c=1+aa/c;if(Math.abs(c)<1e-300)c=1e-300;d=1/d;dl=d*c;h*=dl;if(Math.abs(dl-1)<1e-15)break}
  return h}
function ibeta(x,a,b){if(x<=0)return 0;if(x>=1)return 1;var bt=Math.exp(lnGamma(a+b)-lnGamma(a)-lnGamma(b)+a*Math.log(x)+b*Math.log(1-x));
  return x<(a+1)/(a+b+2)?bt*betacf(a,b,x)/a:1-bt*betacf(b,a,1-x)/b}
/* two-sided Student t p-value */
function tP2(t,df){if(!fin(t))return t!==t?1:0;if(!(df>0))return 1;return ibeta(df/(df+t*t),df/2,.5)}
/* chi-square test of independence. tab: rows of counts. Returns chi2, df, p, Cramer's V, expected and adjusted standardized residuals
   (in the original row/column positions; empty rows or columns are left out of the test and get resid 0). */
function chi2(tab){
  var R=tab.length,C=R?tab[0].length:0,rt=new Array(R).fill(0),ct=new Array(C).fill(0),N=0,r,c;
  for(r=0;r<R;r++)for(c=0;c<C;c++){rt[r]+=tab[r][c];ct[c]+=tab[r][c];N+=tab[r][c]}
  var rr=rt.filter(function(x){return x>0}).length,cc=ct.filter(function(x){return x>0}).length,x2=0;
  var resid=tab.map(function(row){return row.map(function(){return 0})}),exp=tab.map(function(row){return row.map(function(){return 0})});
  if(rr<2||cc<2||!N)return {chi2:0,df:0,p:1,V:0,n:N,resid:resid,expected:exp,rowTotals:rt,colTotals:ct};
  for(r=0;r<R;r++)for(c=0;c<C;c++){if(!rt[r]||!ct[c])continue;var e=rt[r]*ct[c]/N,o=tab[r][c];exp[r][c]=e;x2+=(o-e)*(o-e)/e;
    var v=e*(1-rt[r]/N)*(1-ct[c]/N);resid[r][c]=v>0?(o-e)/Math.sqrt(v):0}
  var df=(rr-1)*(cc-1);
  return {chi2:x2,df:df,p:chi2P(x2,df),V:Math.sqrt(x2/(N*(Math.min(rr,cc)-1))),n:N,resid:resid,expected:exp,rowTotals:rt,colTotals:ct};
}
function twoProp(x1,n1,x2,n2){if(!(n1>0&&n2>0))return {z:0,p:1};var p=(x1+x2)/(n1+n2),se=Math.sqrt(p*(1-p)*(1/n1+1/n2));if(!(se>0))return {z:0,p:1};var z=(x1/n1-x2/n2)/se;return {z:z,p:normP2(z)}}
/* Benjamini-Hochberg q-values, in input order */
function bh(ps){var n=ps.length,o=ps.map(function(p,i){return i}).sort(function(a,b){return ps[a]-ps[b]}),q=new Array(n),m=1;
  for(var j=n-1;j>=0;j--){var i=o[j];m=Math.min(m,ps[i]*n/(j+1));q[i]=Math.min(1,m)}return q}
function hash(s){var h=2166136261;s=String(s);for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){var a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function wilson(x,n){if(!n)return [NaN,NaN];var z=1.96,p=x/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [100*(c-h),100*(c+h)]}
/* Theil-Sen slope over the positions of non-null values */
function theilSen(y){var x=[],v=[],i,j;for(i=0;i<y.length;i++)if(fin(y[i])){x.push(i);v.push(y[i])}var n=v.length;if(n<3)return null;
  var sl=[];for(i=0;i<n;i++)for(j=i+1;j<n;j++)sl.push((v[j]-v[i])/(x[j]-x[i]));var b=med(sl),ic=med(v.map(function(t,k){return t-b*x[k]}));return {slope:b,intercept:ic,n:n}}
function mannKendall(y){var v=y.filter(fin),n=v.length,s=0,i,j;if(n<4)return {S:0,z:0,p:1,n:n};for(i=0;i<n;i++)for(j=i+1;j<n;j++)s+=v[j]>v[i]?1:v[j]<v[i]?-1:0;
  var vs=n*(n-1)*(2*n+5)/18,z=s>0?(s-1)/Math.sqrt(vs):s<0?(s+1)/Math.sqrt(vs):0;return {S:s,z:z,p:normP2(z),n:n}}
/* standard error of a ratio of sums sum(a)/sum(b) over rows (delta method) */
function ratioSE(a,b,rows){var A=0,B=0,n=rows.length,i;for(i=0;i<n;i++){A+=a[rows[i]];B+=b[rows[i]]}if(!(B!==0)||n<2)return {r:NaN,se:NaN,n:n};
  var r=A/B,ss=0;for(i=0;i<n;i++){var e=a[rows[i]]-r*b[rows[i]];ss+=e*e}return {r:r,se:Math.sqrt(ss*n/(n-1))/Math.abs(B),n:n,A:A,B:B}}
/* p-value for the difference of two ratios of sums: seeded bootstrap when the two groups have at most 20k rows together, else delta method */
function ratioDiffP(a,b,ra,rb,seed){
  var x=ratioSE(a,b,ra),y=ratioSE(a,b,rb);if(!fin(x.r)||!fin(y.r))return {p:1,z:0};
  var se=Math.sqrt(x.se*x.se+y.se*y.se),z=se>0?(x.r-y.r)/se:0;
  if(ra.length+rb.length>20000)return {p:normP2(z),z:z,method:"delta"};
  var R=rng(seed),B=400,le=0,ge=0,d0=x.r-y.r;
  for(var k=0;k<B;k++){var d=boot(ra)-boot(rb);if(d<=0)le++;if(d>=0)ge++}
  function boot(rows){var A=0,Bs=0,n=rows.length;for(var i=0;i<n;i++){var j=rows[(R()*n)|0];A+=a[j];Bs+=b[j]}return Bs?A/Bs:0}
  var pb=Math.min(1,2*Math.min((le+1)/(B+1),(ge+1)/(B+1)));
  /* the bootstrap cannot resolve p below 1/(B+1); use the delta-method p when it agrees in direction and is smaller */
  var pd=normP2(z);return {p:d0!==0&&pb<=2/(B+1)?Math.min(pb,pd):pb,z:z,method:"bootstrap"};
}
function confOf(q,large){return q<.01&&large?"clear":q<.05?"likely":"weak"}

/* ======================================================================================================
   2. Wording helpers (American spelling; never the word the style rules ban)
   ====================================================================================================== */
function stripNum(s){return String(parseFloat(s))}
/* fmt that honors f.dp (fixed decimals) and f.suffix; stats.fmt now writes the suffix, this adds it only on the dp branch */
function F(v,f){
  f=f||{};if(v==null||!fin(v))return "n/a";if(f.scale)return S.fmt(v,f);
  if(f.dp!=null&&(f.t==="percent"||f.t==="share"||f.t==="number"||!f.t)){
    var a=Math.abs(v),s=a>=1e4&&f.t!=="percent"?S.compact(a):a.toLocaleString("en-US",{minimumFractionDigits:f.dp,maximumFractionDigits:f.dp});
    return (v<0?"-":"")+s+(f.t==="percent"||f.t==="share"?"%":"")+(f.suffix||"");
  }
  return S.fmt(v,f); /* stats.fmt writes f.suffix itself */
}
/* two amounts in one sentence share a style: "$6.0K to $11K", never "$6,032 to $11K" */
function FP(a,b,f){
  var x=F(a,f),y=F(b,f);f=f||{};if(f.scale)return [x,y];
  if(f.dp!=null||f.compact===false||!(f.t==="currency"||f.t==="number"||!f.t)||!fin(a)||!fin(b))return [x,y];
  var A=Math.abs(a),B=Math.abs(b),hi=Math.max(A,B),lo=Math.min(A,B);
  if(hi<1e4||lo<1000||lo>=1e4)return [x,y];
  var k=function(v){var t=(Math.abs(v)/1000).toFixed(1)+"K";return (v<0?"-":"")+(f.t==="currency"?(f.sym||"$"):"")+t+(f.suffix||"")};
  return [A<1e4?k(a):x,B<1e4?k(b):y];
}
function pctTxt(p){return (p>=0?"+":"-")+S.pct(Math.abs(p))}
function ptsTxt(d){var a=stripNum(Math.abs(d).toFixed(1));return a+" "+(a==="1"?"point":"points")}
function signedPts(d){return (d>=0?"+":"-")+stripNum(Math.abs(d).toFixed(1))+" pts"}
/* describeChange(a, b, f): WP-B's version from stats.js when present, else a local one with the same shape */
function change(a,b,f){
  var D=S.describeChange||(EA.stats&&EA.stats.describeChange);
  if(typeof D==="function"){try{var r=D(a,b,f);if(r&&typeof r.text==="string"&&typeof r.value==="number")return r}catch(e){}}
  return localChange(a,b,f);
}
function localChange(a,b,f){
  if(!fin(a)||!fin(b))return {text:"n/a",kind:"abs",value:NaN};
  f=f||{};
  if(f.t==="percent"||f.t==="share")return {text:signedPts(b-a),kind:"pts",value:b-a};
  if(a>0&&b>0){var p=100*(b-a)/a;return {text:pctTxt(p),kind:"pct",value:p}}
  if(a===0)return {text:"from 0",kind:"fromZero",value:b};
  if((a<0)!==(b<0))return {text:(b>=0?"turned positive":"turned negative"),kind:"signFlip",value:b-a};
  return {text:(b-a>=0?"+":"-")+F(Math.abs(b-a),f),kind:"abs",value:b-a};
}
function changeWords(a,b,f){ /* "rose $3.0K (+1.1%)" with honest baselines */
  var d=b-a;if(!fin(d))return "changed";
  if(d===0)return "was unchanged at "+F(b,f);
  if(f&&(f.t==="percent"||f.t==="share"))return (d>0?"rose ":"fell ")+ptsTxt(d)+" to "+F(b,f);
  if(a>0&&b>=0)return (d>0?"rose ":"fell ")+F(Math.abs(d),f)+" ("+pctTxt(100*d/a)+")";
  if(a===0)return "went from 0 to "+F(b,f);
  /* verb phrases only, so they follow a subject (C5); "loss" and "gain" only for money */
  var money=f&&f.t==="currency";
  if(a<0&&b<0)return money?"stayed negative, with the loss "+(b<a?"widening":"narrowing")+" from "+FP(Math.abs(a),Math.abs(b),f)[0]+" to "+FP(Math.abs(a),Math.abs(b),f)[1]:(d>0?"rose":"fell")+" from "+FP(a,b,f)[0]+" to "+FP(a,b,f)[1];
  if(a<0&&b>=0)return money?"turned from a loss of "+F(-a,f)+" to "+(b>0?"a gain of "+F(b,f):"break-even"):"went from "+FP(a,b,f)[0]+" to "+FP(a,b,f)[1];
  if(a>0&&b<0)return money?"turned from a gain of "+F(a,f)+" to a loss of "+F(-b,f):"went from "+FP(a,b,f)[0]+" to "+FP(a,b,f)[1];
  return (d>0?"rose ":"fell ")+F(Math.abs(d),f);
}
function cap(s){return s?s.charAt(0).toUpperCase()+s.slice(1):s}
function quote(s){return "\u201c"+s+"\u201d"}
function nice(n){return S.nice(n)}
function ph(n){return S.ph(n)}
function plural(s){var P=EA.analyze&&EA.analyze.plural;return P?P(s):/s$/i.test(s)?s:s+"s"}
/* "regions", or "groups of <name>" when the header is longer than 3 words */
function groupsWord(d){var n=ph(d.name);return n.split(/\s+/).length>3?"groups of "+n:plural(n)}
function oneWord(d){var n=ph(d.name);return n.split(/\s+/).length>3?"group":n}
function possessive(s){return /s$/i.test(s)?s+"\u2019":s+"\u2019s"}
function dateLabel(t){var d=new Date(t);return MONTHS[d.getUTCMonth()]+" "+d.getUTCDate()+", "+d.getUTCFullYear()}
function dayRange(a,b){var x=new Date(a),y=new Date(b);if(a===b)return dateLabel(a);
  if(x.getUTCFullYear()===y.getUTCFullYear()&&x.getUTCMonth()===y.getUTCMonth())return MONTHS[x.getUTCMonth()]+" "+x.getUTCDate()+"\u2013"+y.getUTCDate()+", "+x.getUTCFullYear();
  if(x.getUTCFullYear()===y.getUTCFullYear())return MONTHS[x.getUTCMonth()]+" "+x.getUTCDate()+" \u2013 "+MONTHS[y.getUTCMonth()]+" "+y.getUTCDate()+", "+x.getUTCFullYear();
  return dateLabel(a)+" \u2013 "+dateLabel(b)}
function listAnd(a){return a.length<2?a.join(""):a.length===2?a[0]+" and "+a[1]:a.slice(0,-1).join(", ")+" and "+a[a.length-1]}
function count(n,one,many){return n.toLocaleString("en-US")+" "+(n===1?one:(many||one+"s"))}
/* a sentence ends at . ! or ? before a capital, but not after an abbreviation or initial: St. Louis, Mt. Hood, Dr. Lee,
   Acme Co. Ltd, U.S. Retail (C6). The word before the period must be a digit, %, ) or quote, or 3+ letters that are not a known abbreviation. */
var ABBR=/^(inc|ltd|corp|co|llc|plc|bros|dept|ave|blvd|rd|st|mt|ft|dr|mr|mrs|ms|jr|sr|vs|etc|approx|no|est|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)$/i;
function sentenceEnd(s,i){if(s[i]!==".")return true;var j=i;while(j>0&&/[A-Za-z\u00c0-\u024f]/.test(s[j-1]))j--;var w=s.slice(j,i);
  if(!w)return /[\d%)\u201d"\u2019\]]/.test(s[i-1]||"");if(s[j-1]===".")return false;return w.length>=3&&!ABBR.test(w)}
function firstSentence(s,max){s=String(s||"").trim();var t=s,re=/[.!?](?=\s+[A-Z\u201c"(]|$)/g,m;
  while((m=re.exec(s))){if(sentenceEnd(s,m.index)){t=s.slice(0,m.index+1);break}}max=max||140;
  if(t.length>max){t=t.slice(0,max-1);var sp=t.lastIndexOf(" ");if(sp>max*.6)t=t.slice(0,sp);t=t.replace(/[,;:\s]+$/,"")+"\u2026"}return t}

/* ======================================================================================================
   3. Table access
   ====================================================================================================== */
function colByName(ctx,name){var cs=ctx.cols||ctx.table&&ctx.table.cols||[];for(var i=0;i<cs.length;i++)if(cs[i].name===name)return cs[i];return null}
function isExcluded(ctx,c){var ex=ctx.config&&ctx.config.exclude;return !!(ex&&ex[c.name])}
function numericCols(ctx){return (ctx.cols||[]).filter(function(c){return c.values&&c.type!=="date"&&c.type!=="id"&&!c.code&&!isExcluded(ctx,c)&&c.stats&&c.stats.n>=2})}
function catCols(ctx){return (ctx.cols||[]).filter(function(c){return c.type==="category"&&c.labels&&c.labels.length>=2&&c.codes&&!isExcluded(ctx,c)})}
function bare(name){return String(name).replace(/\([^)]*\)/g," ").replace(/[_\-]+/g," ").replace(/\s+/g," ").trim()}
/* ctx.rowsMask applies only when it matches the row count; analyze.js hands over columns already cut to the filtered rows */
function maskFn(ctx){var M=ctx.rowsMask;return M&&M.length===ctx.N?function(i){return !!M[i]}:function(){return true}}
function fmtOf(c){return c.fmt||S.colFmt(c)}
function title(ctx,c){return c.count?"Rows":c.agg==="avg"?cap(S.avgOf(c.name)):nice(c.name)}

/* ======================================================================================================
   4. Metrics: a measure, a row count or a ratio of sums, as per-row numerator a and denominator b (NaN = row not used)
   ====================================================================================================== */
function metricOfMeasure(ctx,m){
  var N=ctx.N,a=new Float64Array(N),b=new Float64Array(N),i,on=maskFn(ctx);
  if(m.ratio&&m.num&&m.den&&m.num.values&&m.den.values){ /* a virtual ratio measure from analyze.js (margin: (num - den) / num) */
    var mg=m.kind==="margin",nv=m.num.values,dv=m.den.values;
    for(i=0;i<N;i++){var p=nv[i],q=dv[i];if(on(i)&&p===p&&q===q){a[i]=mg?p-q:p;b[i]=mg?p:q}else{a[i]=NaN;b[i]=NaN}}
    var rr={name:m.name,num:m.num.name,den:mg?m.num.name:m.den.name,less:mg?m.den.name:null,kind:mg?"margin":m.kind||"per",mult:m.scale||1,fmt:fmtOf(m),w:"den",better:"high",id:"virtual"};
    return {key:"ratio:"+m.name,name:m.name,title:nice(m.name),kind:"ratio",fmt:fmtOf(m),a:a,b:b,mult:m.scale||1,ratio:rr,src:m};
  }
  if(m.count){for(i=0;i<N;i++){a[i]=on(i)?1:NaN;b[i]=1}return {key:"count",name:"Rows",title:"Rows",kind:"count",fmt:{t:"count"},a:a,b:b,mult:1,src:m}}
  var v=m.values;for(i=0;i<N;i++){var x=v[i];a[i]=on(i)&&x===x?x:NaN;b[i]=1}
  return {key:m.name,name:m.name,title:title(ctx,m),kind:m.agg==="avg"?"avg":"flow",fmt:fmtOf(m),a:a,b:b,mult:1,src:m};
}
function metricOfRatio(ctx,r){
  var N=ctx.N,n=colByName(ctx,r.num),d=colByName(ctx,r.den),l=r.less?colByName(ctx,r.less):null,a=new Float64Array(N),b=new Float64Array(N),i,on=maskFn(ctx);
  if(!n||!d)return null;
  for(i=0;i<N;i++){var x=n.values[i],y=d.values[i],z=l?l.values[i]:0;if(on(i)&&x===x&&y===y&&z===z){a[i]=x-z;b[i]=y}else{a[i]=NaN;b[i]=NaN}}
  return {key:"ratio:"+r.name,name:r.name,title:r.name,kind:"ratio",fmt:r.fmt,a:a,b:b,mult:r.mult,ratio:r,src:null};
}
function mval(met,A,B){if(met.kind==="flow"||met.kind==="count")return A;return B?met.mult*A/B:NaN}
/* per bucket (and per group when codes are given) sums of a and b */
function accum(met,idx,K,codes,G){
  G=G||1;var A=new Float64Array(K*G),B=new Float64Array(K*G),a=met.a,b=met.b,n=a.length;
  for(var i=0;i<n;i++){var k=idx?idx[i]:0;if(k<0)continue;var x=a[i];if(x!==x)continue;var g=0;if(codes){g=codes[i];if(g<0)continue}A[k*G+g]+=x;B[k*G+g]+=b[i]}
  return {A:A,B:B,G:G,K:K};
}

/* ======================================================================================================
   5. F4: ratio detection (name dictionaries plus containment) and user-defined ratios (config.ratios)
   ====================================================================================================== */
var RX={
  impr:/\bimpr(ession)?s?\b/i,clicks:/\bclicks?\b/i,conv:/\bconv(ersion)?s?\b|\bpurchases?\b|\bsign ?ups?\b/i,sessions:/\bsessions?\b|\bvisits?\b/i,
  spend:/\b(ad |media )?spend\b|\bad cost\b|\bmedia cost\b/i,cost:/\bcosts?\b|\bcogs\b|\bcost of (goods|sales)\b/i,
  revenue:/\brevenue\b|\bsales\b|\bturnover\b|\bumsatz\b|\bgmv\b|\bincome\b|\bbookings\b/i,profit:/\b(gross |net )?profit\b|\bearnings\b/i,
  units:/\bunits?\b|\bqty\b|\bquantity\b|\bmenge\b|\bcantidad\b|\bpieces\b/i,orders:/\borders?\b|\btransactions?\b/i,
  refunds:/\brefunds?\b|\breturns?\b|\bchargebacks?\b/i,churn:/\bchurn(ed)?\b|\bcancell?ations?\b|\bcancell?ed\b/i,customers:/\bcustomers?\b|\bsubscribers?\b|\baccounts\b|\bmembers\b/i,
  perUnit:/\bunit (cost|price)\b|\bprice\b|\bper\b|\beach\b|\bavg\b|\baverage\b|\brate\b|%|\bpct\b|\bmargin\b|\bshare\b/i
};
/* money ratios lead; price per unit by product is often just the price list */
var RATIO_BONUS={roas:6,cpa:6,margin:4,conversion:2,ctr:-4,price:-8,aov:0,refund:2,churn:2,user:2};
var RATIO_ORDER={margin:1,conversion:2,roas:3,cpa:4,aov:5,price:6,ctr:7,refund:8,churn:9,user:0};
/* flow measures that may take part in a ratio: summed, not a per-unit or rate column, not a code */
function flowCols(ctx){return numericCols(ctx).filter(function(c){return c.agg!=="avg"&&!RX.perUnit.test(bare(c.name))})}
function contained(num,den,minShare){var ok=0,n=0;for(var i=0;i<num.values.length;i++){var x=num.values[i],y=den.values[i];if(x===x&&y===y){n++;if(x<=y+1e-9)ok++}}return n>=5&&ok/n>=(minShare||.95)}
function rateFmt(ctx,num,den,less,mult){var A=0,B=0;for(var i=0;i<num.values.length;i++){var x=num.values[i],y=den.values[i],z=less?less.values[i]:0;if(x===x&&y===y&&z===z){A+=x-z;B+=y}}
  var v=B?Math.abs(mult*A/B):0;return {t:"percent",dp:v<10?2:1}}
function detectRatios(ctx){
  var out=[],used={},flows=flowCols(ctx),cfg=ctx.config||{};
  function find(rx,not){for(var i=0;i<flows.length;i++){var c=flows[i],n=bare(c.name);if(rx.test(n)&&(!not||!not.test(n)))return c}return null}
  function add(o){var k=o.num+"/"+o.den+"/"+(o.less||"");if(used[k])return;used[k]=1;out.push(o)}
  /* user ratios first: {name, num, den, kind:'rate'|'per'|'margin'} */
  (Array.isArray(cfg.ratios)?cfg.ratios:[]).forEach(function(r){
    if(!r||typeof r!=="object")return;var n=colByName(ctx,r.num),d=colByName(ctx,r.den);if(!n||!d||!n.values||!d.values||n===d||n.type==="date"||d.type==="date")return;
    var kind=r.kind==="rate"||r.kind==="margin"?r.kind:"per",name=typeof r.name==="string"&&r.name.trim()?r.name.trim().slice(0,60):nice(n.name)+" per "+ph(d.name);
    if(kind==="margin")add({name:name,num:n.name,den:n.name,less:d.name,kind:"margin",mult:100,fmt:{t:"percent",dp:1},w:"den",better:"high",id:"user",user:true});
    else if(kind==="rate")add({name:name,num:n.name,den:d.name,kind:"rate",mult:100,fmt:rateFmt(ctx,n,d,null,100),w:"den",better:"high",id:"user",user:true});
    else add({name:name,num:n.name,den:d.name,kind:"per",mult:1,fmt:n.type==="currency"?{t:"currency",sym:n.sym}:{t:"number",dp:2},w:"den",better:"high",id:"user",user:true});
  });
  var impr=find(RX.impr),clicks=find(RX.clicks),conv=find(RX.conv),sess=find(RX.sessions),spend=find(RX.spend),
    rev=find(RX.revenue,/\bcost|\bspend/i),profit=find(RX.profit),units=find(RX.units),orders=find(RX.orders),cost=find(RX.cost,/\bspend\b/i),
    refunds=find(RX.refunds),churn=find(RX.churn),cust=find(RX.customers,RX.churn);
  if(!spend&&cost&&(clicks||impr||conv))spend=cost; /* marketing tables often call ad spend "Cost" */
  var cur=function(c){return c&&c.type==="currency"?{t:"currency",sym:c.sym}:{t:"number",dp:2}};
  if(conv&&(clicks||sess)){var dn=clicks||sess;if(dn!==conv&&contained(conv,dn))add({name:"Conversion rate",num:conv.name,den:dn.name,kind:"rate",mult:100,fmt:rateFmt(ctx,conv,dn,null,100),w:"den",better:"high",id:"conversion"})}
  if(spend&&rev&&spend!==rev)add({name:"Return on spend",num:rev.name,den:spend.name,kind:"per",mult:1,fmt:{t:"number",dp:1,suffix:"x"},w:"den",better:"high",id:"roas"});
  if(spend&&conv&&spend!==conv)add({name:"Cost per conversion",num:spend.name,den:conv.name,kind:"per",mult:1,fmt:cur(spend),w:"num",better:"low",id:"cpa",per:"conversion"});
  if(clicks&&impr&&clicks!==impr&&contained(clicks,impr))add({name:"Click-through rate",num:clicks.name,den:impr.name,kind:"rate",mult:100,fmt:rateFmt(ctx,clicks,impr,null,100),w:"den",better:"high",id:"ctr"});
  if(rev&&profit&&profit!==rev)add({name:"Margin",num:profit.name,den:rev.name,kind:"margin",mult:100,fmt:{t:"percent",dp:1},w:"den",better:"high",id:"margin"});
  else if(rev&&cost&&cost!==spend&&cost!==rev)add({name:"Margin",num:rev.name,den:rev.name,less:cost.name,kind:"margin",mult:100,fmt:{t:"percent",dp:1},w:"den",better:"high",id:"margin"});
  if(rev&&orders&&orders!==rev&&!orders.code)add({name:"Average order value",num:rev.name,den:orders.name,kind:"per",mult:1,fmt:cur(rev),w:"den",better:"high",id:"aov",per:"order"});
  if(rev&&units&&units!==rev)add({name:nice(bare(rev.name))+" per unit",num:rev.name,den:units.name,kind:"per",mult:1,fmt:cur(rev),w:"den",better:"high",id:"price",per:"unit"});
  if(refunds){var base=rev&&refunds.type===rev.type?rev:orders&&refunds.type!=="currency"?orders:units&&refunds.type!=="currency"?units:null;
    if(base&&base!==refunds&&contained(refunds,base))add({name:"Refund rate",num:refunds.name,den:base.name,kind:"rate",mult:100,fmt:rateFmt(ctx,refunds,base,null,100),w:"den",better:"low",id:"refund"})}
  if(churn&&cust&&churn!==cust&&contained(churn,cust))add({name:"Churn rate",num:churn.name,den:cust.name,kind:"rate",mult:100,fmt:rateFmt(ctx,churn,cust,null,100),w:"den",better:"low",id:"churn"});
  out.sort(function(a,b){return (a.user?-1:RATIO_ORDER[a.id]||9)-(b.user?-1:RATIO_ORDER[b.id]||9)});
  return out.slice(0,6);
}

/* ======================================================================================================
   6. Time helpers over the TimeModel (ctx.T). Falls back to EA.time.model when ctx.T is missing.
   ====================================================================================================== */
var ENTITY_DATE=/\b(hire|hired|start|started|created|birth|born|dob|restock|restocked|joined|termination|terminated|last)\b|^last[ _]/i;
function hasIdCol(ctx){return (ctx.cols||[]).some(function(c){return c.type==="id"})}
/* B7: dates that describe an entity (hire, created, restock) never get flow sums over time */
function isEntityTime(ctx){var T=ctx.T;return !!(T&&ENTITY_DATE.test(bare(T.col||""))&&hasIdCol(ctx))}
function timeInfo(ctx){
  var T=ctx.T;
  if(!T&&ctx.tcol&&EA.time&&typeof EA.time.model==="function"){try{T=EA.time.model(ctx.tcol,ctx.rowsMask)}catch(e){T=null}}
  if(!T||!T.buckets||T.buckets.length<2)return null;
  var idx=T.idx;
  if(!idx){var c=colByName(ctx,T.col);if(!c||typeof T.index!=="function")return null;idx=new Int32Array(ctx.N);for(var i=0;i<ctx.N;i++)idx[i]=T.index(c.values[i])}
  var K=T.buckets.length,full=[],byStart={},last=-1,first=-1,k;
  for(k=0;k<K;k++){var b=T.buckets[k];full.push(!b.partial&&!b.missing&&b.n>0);byStart[b.start]=k;if(full[k]){last=k;if(first<0)first=k}}
  var spanDays=fin(T.max)&&fin(T.min)?(T.max-T.min)/DAY:(T.buckets[K-1].end-T.buckets[0].start)/DAY;
  return {T:T,idx:idx,K:K,full:full,byStart:byStart,last:last,first:first,grain:T.grain,spanDays:spanDays,nFull:full.filter(Boolean).length};
}
function yearBack(t,g){if(g==="week"||g==="day")return t-364*DAY;var d=new Date(t);d.setUTCFullYear(d.getUTCFullYear()-1);return d.getTime()}
function perYear(g){return {day:365,week:52,month:12,quarter:4,year:1}[g]||12}
function calDays(b){return Math.round((b.end-b.start)/DAY)}

/* ======================================================================================================
   7. F2: headline numbers (KPIs) with honest comparisons
   ====================================================================================================== */
function kpiOf(ctx,TI,met){
  var acc=accum(met,TI.idx,TI.K),bk=TI.T.buckets,g=TI.grain,last=TI.last;if(last<0)return null;
  function val(ks){var A=0,B=0;for(var i=0;i<ks.length;i++){A+=acc.A[ks[i]];B+=acc.B[ks[i]]}return mval(met,A,B)}
  var v=val([last]);if(!fin(v))return null;
  var flow=met.kind==="flow"||met.kind==="count";
  var native=TI.T.source==="native",perDayMode=flow&&(native?!!TI.T.per:(TI.T.native==="day"&&(g==="month"||g==="quarter")));
  var per=native?TI.T.per:"day",units=function(k){var u=bk[k].units;return native&&u>0?u:calDays(bk[k])};
  function cmp(k0,k1){var a=val([k0]),b=val([k1]);if(perDayMode&&units(k0)!==units(k1))return {c:change(a/units(k0),b/units(k1),met.fmt),perDay:true,a:a};return {c:change(a,b,met.fmt),perDay:false,a:a}}
  /* week-native data at month or quarter grain: spans with different numbers of week-starts are compared per week (C3) */
  var weekMode=perDayMode&&native&&per==="week";
  function unitSum(ks){var u=0;for(var i=0;i<ks.length;i++)u+=units(ks[i]);return u}
  function spanCmp(o,ka,kb,a,b){if(weekMode){var ua=unitSum(ka),ub=unitSum(kb);if(ua!==ub&&ua>0&&ub>0){o.change=change(a/ua,b/ub,met.fmt);o.perDay=true;o.per="week";return o}}o.change=change(a,b,met.fmt);return o}
  var kpi={name:met.title,fmt:met.fmt,value:v,period:bk[last].label,prev:null,noise:false,metric:met.key};
  if(last>0&&TI.full[last-1]){var x=cmp(last-1,last);kpi.prev={label:bk[last-1].label,value:x.a,change:x.c};if(x.perDay){kpi.prev.perDay=true;kpi.prev.per=per||"day"}}
  /* typical period-to-period movement, in the same units as the change (percent or points) */
  var mv=[],kind0=kpi.prev?kpi.prev.change.kind:null;
  for(var k=1;k<last;k++)if(TI.full[k]&&TI.full[k-1]){var y=cmp(k-1,k).c;if(y.kind===kind0&&fin(y.value))mv.push(Math.abs(y.value))}
  var typ=med(mv);
  if(kpi.prev&&mv.length>=3&&fin(typ)&&(kind0==="pct"||kind0==="pts")){kpi.typical={value:typ,kind:kind0,periods:mv.length};kpi.noise=Math.abs(kpi.prev.change.value)<2*typ;kpi.prev.noise=kpi.noise}
  /* same period last year (needs 13+ months) */
  if((g==="month"||g==="quarter"||g==="week")&&TI.T.months>=13){var j=TI.byStart[yearBack(bk[last].start,g)];
    if(j!=null&&TI.full[j]){var yv=val([j]);kpi.yoy=spanCmp({label:bk[j].label,value:yv},[j],[last],yv,v)}}
  /* year to date vs the same span a year earlier */
  if(g==="month"||g==="quarter"||g==="week"||g==="day"){
    var Y=new Date(bk[last].start).getUTCFullYear(),j1=Date.UTC(Y,0,1),j0=Date.UTC(Y-1,0,1),lastPrior=yearBack(bk[last].start,g),cur=[],pri=[],ok=true;
    for(k=0;k<=last;k++){var s=bk[k].start;if(s>=j1){cur.push(k);if(!TI.full[k])ok=false}else if(s>=j0&&s<=lastPrior){pri.push(k);if(!TI.full[k])ok=false}}
    var startOk=bk[0].start<=j0+(g==="week"?6*DAY:0)&&TI.full[TI.first]&&bk[TI.first].start<=j0+(g==="week"?6*DAY:0);
    if(ok&&startOk&&cur.length>=2&&pri.length>=2&&Math.abs(cur.length-pri.length)<=1){
      var a1=val(cur),a0=val(pri),lm=new Date(bk[last].start).getUTCMonth();
      var lab=function(y){return g==="month"||g==="quarter"?"Jan\u2013"+MONTHS[g==="quarter"?Math.min(11,lm+2):lm]+" "+y:"Year to "+dateLabel(bk[last].end-DAY).replace(/, \d+$/,"")+", "+y};
      kpi.ytd=spanCmp({label:lab(Y),value:a1,prev:{label:lab(Y-1),value:a0}},pri,cur,a0,a1);
    }
  }
  /* trailing 12 months vs the 12 before (needs 24+ months) */
  var py=g==="month"?12:g==="quarter"?4:g==="week"?52:0;
  if(py&&TI.T.months>=24&&last-2*py+1>=0){var c12=[],p12=[],ok2=true;for(k=last-py+1;k<=last;k++){c12.push(k);p12.push(k-py);if(!TI.full[k]||!TI.full[k-py])ok2=false}
    if(ok2){var t1=val(c12),t0=val(p12),ml=function(k){return bk[k].label};kpi.t12=spanCmp({label:"12 months to "+ml(last),value:t1,prev:{label:"12 months to "+ml(last-py),value:t0}},p12,c12,t0,t1)}}
  /* annualized Theil-Sen growth on log values, for the detail line */
  if(flow){var ys=[],allPos=true;for(k=TI.first;k<=last;k++){if(!TI.full[k]){ys.push(null);continue}var q=val([k]);if(perDayMode)q/=units(k);if(!(q>0))allPos=false;ys.push(q>0?Math.log(q):null)}
    if(allPos&&ys.filter(fin).length>=6){var ts=theilSen(ys);if(ts)kpi.growth={annualPct:100*(Math.exp(ts.slope*perYear(g))-1),periods:ts.n}}}
  kpi.lead=kpi.yoy?"yoy":kpi.ytd?"ytd":kpi.t12?"t12":kpi.prev?"prev":null;
  return kpi;
}
var VOLUME=/\bunits?\b|\bqty\b|\bquantity\b|\borders?\b|\bdeals?\b|\bcustomers?\b|\bsessions?\b|\busers?\b|\bvisits?\b|\bconversions?\b|\bsign ?ups?\b|\btransactions?\b|\bcount\b/i;
function kpiMetrics(ctx,ratios){
  var out=[],P=ctx.P,seen={};
  function push(m){if(m&&!seen[m.key]){seen[m.key]=1;out.push(m)}}
  if(P&&!P.count)push(metricOfMeasure(ctx,P));
  var rm=ratios.map(function(r){return metricOfRatio(ctx,r)}).filter(Boolean);
  if(rm[0])push(rm[0]);
  var inRatio={};ratios.forEach(function(r){if(r.less)inRatio[r.less]=1});
  var vol=(ctx.measures||[]).filter(function(m){return m!==P&&m.agg==="sum"&&!m.code&&VOLUME.test(bare(m.name))&&!inRatio[m.name]});
  if(vol[0])push(metricOfMeasure(ctx,vol[0]));
  rm.slice(1).forEach(function(m){if(out.length<4)push(m)});
  return out.slice(0,4);
}

/* ======================================================================================================
   8. F3: what drove the change (by dimension) and the mix/rate split for ratios
   ====================================================================================================== */
var STATUS_WORDS=/^(won|lost|open|closed|active|inactive|terminated|churned|cancell?ed|refunded|paid|unpaid|pending|yes|no|y|n|true|false|closed won|closed lost|in progress|done|complete|completed|failed|approved|rejected)$/i;
function isStatusIn(ctx,d){return isStatus(d)||!!(ctx&&ctx.flags&&Array.isArray(ctx.flags.statusDims)&&ctx.flags.statusDims.indexOf(d.name)>=0)}
function isStatus(d){return d.labels.length<=8&&d.labels.filter(function(l){return STATUS_WORDS.test(String(l).trim())}).length>=Math.max(2,Math.ceil(d.labels.length*.6))}
/* group codes for a dimension: all labels when there are at most 15, else the top 12 by |metric| plus "All other"; blanks get their own group */
function groupMap(d,met){
  var k=d.labels.length,map=new Int32Array(k),names=d.labels.slice(),G;
  if(k<=15){for(var i=0;i<k;i++)map[i]=i;G=k}
  else{var tot=new Float64Array(k);for(var r=0;r<d.codes.length;r++){var c=d.codes[r],x=met.a[r];if(c>=0&&x===x)tot[c]+=Math.abs(x)}
    var ord=d.labels.map(function(_,i){return i}).sort(function(a,b){return tot[b]-tot[a]});names=[];
    ord.forEach(function(ci,j){map[ci]=j<12?j:12;if(j<12)names.push(d.labels[ci])});names.push("All other "+(k-12));G=13}
  var codes=new Int32Array(d.codes.length),blank=false;
  for(var r2=0;r2<d.codes.length;r2++){var c2=d.codes[r2];if(c2<0){codes[r2]=G;blank=true}else codes[r2]=map[c2]}
  if(blank){names.push("(blank)");G++}
  return {codes:codes,names:names,G:G,other:k>15?12:-1,blank:blank?G-1:-1};
}
function driverCandidates(ctx,TI,met){
  var out=[],last=TI.last,base=last-1,bk=TI.T.buckets;
  if(last<1||!TI.full[base]||TI.nFull<5)return out;
  var tot=accum(met,TI.idx,TI.K),t0=tot.A[base],t1=tot.A[last],D=t1-t0;
  if(!fin(D)||D===0)return out;
  var dims=(ctx.dims||[]).filter(function(d){return !isStatusIn(ctx,d)&&d.labels.length>=2});
  dims.forEach(function(d){
    var gm=groupMap(d,met),G=gm.G,acc=accum(met,TI.idx,TI.K,gm.codes,G),dl=[],absSum=0,g;
    for(g=0;g<G;g++){var x=acc.A[last*G+g]-acc.A[base*G+g];dl.push(x);absSum+=Math.abs(x)}
    if(!(absSum>0))return;
    var top=0;for(g=1;g<G;g++)if(Math.abs(dl[g])>Math.abs(dl[top]))top=g;
    var conc=Math.abs(dl[top])/absSum;
    /* the top member's usual period-to-period movement, from earlier consecutive full periods */
    var diffs=[];for(var k=TI.first+1;k<last;k++)if(TI.full[k]&&TI.full[k-1])diffs.push(Math.abs(acc.A[k*G+top]-acc.A[(k-1)*G+top]));
    if(diffs.length<3)return;
    var typ=med(diffs),sd=typ/0.6745,z=sd>0?Math.abs(dl[top])/sd:Math.abs(dl[top])>0?99:0;
    if(conc<.4||top===gm.other||top===gm.blank)return;
    if(Math.abs(dl[top])<.01*Math.abs(t0))return;
    var v0=acc.A[base*G+top],v1=acc.A[last*G+top],r0=t0-v0,r1=t1-v1;
    /* the top member is picked after looking at all G, and its usual movement is a median of few earlier moves
       (a median-based scale has about 37% of the efficiency of a standard deviation): t with that many effective df, Bonferroni over G */
    var pz=Math.min(1,G*tP2(z,Math.max(2,Math.floor(.37*diffs.length))));
    /* B4 robustness (C8): drop the single largest row of the top member in either period and recompute */
    var dom=null,bi=-1,bv=0;for(var r=0;r<ctx.N;r++){var kk=TI.idx[r];if((kk!==last&&kk!==base)||gm.codes[r]!==top)continue;var av=met.a[r];if(av===av&&Math.abs(av)>bv){bv=Math.abs(av);bi=r}}
    /* the row is replaced by the median of the other rows in its group and period (at least 5 of them), so aggregated files with a few big rows per group are not flagged */
    var oth=[];if(bi>=0)for(r=0;r<ctx.N;r++){if(r!==bi&&TI.idx[r]===TI.idx[bi]&&gm.codes[r]===top&&met.a[r]===met.a[r])oth.push(met.a[r])}
    var unusual=false;if(oth.length>=5){var mdo=med(oth),mad=med(oth.map(function(x){return Math.abs(x-mdo)}));unusual=Math.abs(met.a[bi]-mdo)>=Math.max(10*mad,5*Math.abs(mdo))}
    if(bi>=0&&met.kind==="flow"&&unusual){var md0=med(oth),adj=TI.idx[bi]===last?-(met.a[bi]-md0):(met.a[bi]-md0),dl2=dl[top]+adj,abs2=absSum-Math.abs(dl[top])+Math.abs(dl2),conc2=abs2>0?Math.abs(dl2)/abs2:0;
      if(conc2<.4||Math.abs(dl2)<.5*Math.abs(dl[top])||Math.sign(dl2)!==Math.sign(dl[top]))dom={row:bi,value:met.a[bi],dlWithout:dl2,concWithout:conc2}}
    out.push({d:d,gm:gm,acc:acc,dl:dl,top:top,conc:conc,z:z,p:pz,typ:typ,v0:v0,v1:v1,r0:r0,r1:r1,t0:t0,t1:t1,D:D,base:base,last:last,met:met,diffs:diffs.length,dom:dom});
  });
  return out;
}
/* one row carries the driver: an outlier finding names it instead (B4, C8) */
function rowLabelOf(ctx,i,met,TI){
  var p=[F(met.a[i],met.fmt)],best=null;
  (ctx.dims||[]).forEach(function(d){if(d.codes[i]>=0&&d.labels.length>=3&&(!best||d.labels.length>best.labels.length))best=d});
  if(best)p.push(best.labels[best.codes[i]]);
  var c=TI&&colByName(ctx,TI.T.col);if(c&&c.values[i]===c.values[i]&&!c.synthetic)p.push(dateLabel(c.values[i]));
  return p.join(", ");
}
function driverDominated(ctx,TI,c,orig){
  var bk=TI.T.buckets,L0=bk[c.base].label,L1=bk[c.last].label,name=c.gm.names[c.top],met=c.met,f=met.fmt,lab=rowLabelOf(ctx,c.dom.row,met,TI);
  var head="One row ("+lab+") drives most of the "+(c.dl[c.top]>=0?"rise":"fall")+" in "+ph(met.title)+" for "+name+" in "+L1+" vs "+L0+".";
  var det="With that row, "+name+" "+(c.dl[c.top]>=0?"rose ":"fell ")+F(Math.abs(c.dl[c.top]),f)+"; without it, the change is "+(c.dom.dlWithout>=0?"+":"-")+F(Math.abs(c.dom.dlWithout),f)+". Check this row before relying on the change.";
  return {id:"dominated|"+orig.id,kind:"outliers",score:Math.max(30,orig.score-6),title:"One row behind "+orig.title.charAt(0).toLowerCase()+orig.title.slice(1),headline:head,detail:det,
    caveats:["Unusual is not the same as wrong."],stat:{value:F(c.dom.value,f),label:"one row"},cols:orig.cols,
    facts:Object.assign({row_value:c.dom.value,change_without_row:c.dom.dlWithout},orig.facts||{}),chart:orig.chart,dominatedBy:{row:c.dom.row,value:c.dom.value,label:lab},conf:null};
}
function driverFinding(ctx,TI,c){
  var met=c.met,f=met.fmt,bk=TI.T.buckets,L0=bk[c.base].label,L1=bk[c.last].label,d=c.d,name=c.gm.names[c.top];
  var dTop=c.dl[c.top],rest=c.D-dTop,gw=groupsWord(d);
  var pTop=c.v0>0?100*dTop/c.v0:NaN,pRest=c.r0>0?100*rest/c.r0:NaN,pTot=c.t0>0?100*c.D/c.t0:NaN;
  /* the per-day (or per-week) change next to the raw one, so the headline agrees with the KPI tile (C10, B1.6) */
  var tw=changeWords(c.t0,c.t1,f),T0=TI.T,u0=null,u1=null;
  if(T0.source==="native"&&T0.per&&met.kind==="flow"){u0=bk[c.base].units;u1=bk[c.last].units}
  else if(T0.native==="day"&&(TI.grain==="month"||TI.grain==="quarter")&&met.kind==="flow"){u0=calDays(bk[c.base]);u1=calDays(bk[c.last])}
  if(u0>0&&u1>0&&u0!==u1&&c.t0>0&&c.t1>0&&/\)$/.test(tw)){var pdv=100*((c.t1/u1)/(c.t0/u0)-1);tw=tw.replace(/\)$/,"; "+pctTxt(pdv)+" per "+(T0.source==="native"&&T0.per||"day")+")")}
  var inL=function(l){return /^week of/.test(l)?"the "+l:l};
  var head=met.title+" "+tw+" in "+inL(L1)+" vs "+inL(L0)+". "+name+" "+changeWords(c.v0,c.v1,f)+(Math.abs(rest)>0?((rest<0)!==(dTop<0)?" while ":", and ")+"the other "+gw+" "+changeWords(c.r0,c.r1,f).replace(/^was unchanged at .*/,"held level"):"")+".";
  var steps=c.dl.map(function(x,g){return {label:c.gm.names[g],delta:x,g:g}}).filter(function(s){return s.delta!==0}).sort(function(a,b){return Math.abs(b.delta)-Math.abs(a.delta)});
  var top5=steps.slice(0,5).map(function(s){var o={label:s.label,delta:s.delta};if(s.g===c.gm.other)o.other=true;if(s.g===c.top)o.hi=true;return o}),restSteps=steps.slice(5);
  if(restSteps.length)top5.push({label:"All other "+restSteps.length,delta:restSteps.reduce(function(s,x){return s+x.delta},0),other:true});
  var ratioTyp=c.typ>0?Math.abs(dTop)/c.typ:null;
  var det=name+" went from "+FP(c.v0,c.v1,f)[0]+" to "+FP(c.v0,c.v1,f)[1]+", "+(ratioTyp&&ratioTyp>=1.5?"about "+stripNum(ratioTyp.toFixed(ratioTyp>=10?0:1))+" times its usual move from one "+(TI.grain||"period")+" to the next":"well outside its usual range")+". It accounts for "+S.pct(100*c.conc)+" of all the movement across "+count(c.gm.names.length-(c.gm.blank>=0?1:0),oneWord(d),gw)+".";
  var cav=[];
  if((TI.T.native==="day")&&calDays(bk[c.base])!==calDays(bk[c.last])&&(TI.grain==="month"||TI.grain==="quarter"))cav.push(L1+" has "+calDays(bk[c.last])+" days and "+L0+" "+calDays(bk[c.base])+", which accounts for part of any change in totals.");
  if(c.diffs<6)cav.push("Only "+(c.diffs+1)+" earlier "+(TI.grain||"period")+"s to judge the usual movement against.");
  /* the summary line names the driver, not only the total (P16) */
  var dirW=c.D>=0?"rise":"fall",sumL=name+" accounts for "+(c.conc>=.6?"most":"the largest part")+" of the "+F(Math.abs(c.D),f)+" "+dirW+" in "+ph(met.title)+" in "+inL(L1)+" vs "+inL(L0)+": it "+changeWords(c.v0,c.v1,f)+".";
  return {summary:sumL.length<=140?sumL:null,id:"driver|"+met.key+"|"+d.name,kind:"driver",score:52+25*c.conc+Math.min(14,2*c.z),title:"What changed "+ph(met.title)+" from "+L0+" to "+L1+", by "+ph(d.name),
    headline:head,detail:det,caveats:cav,stat:{value:F(dTop,f).replace(/^(?!-)/,"+"),label:name+", "+L1+" vs "+L0},cols:[met.src?met.src.name:met.name,d.name,TI.T.col],
    facts:{total_before:c.t0,total_after:c.t1,total_change:c.D,total_change_pct:pTot,top_group:name,top_before:c.v0,top_after:c.v1,top_change:dTop,top_change_pct:pTop,
      others_before:c.r0,others_after:c.r1,others_change:rest,others_change_pct:pRest,top_share_of_movement_pct:100*c.conc,usual_move:c.typ},
    test:{name:"move vs usual movement (robust z)",p:c.p,effect:c.conc,effectName:"share of movement"},
    chart:{type:"waterfall",start:{label:bk[c.base].short||L0,value:c.t0},steps:top5,end:{label:bk[c.last].short||L1,value:c.t1},fmt:f}};
}
/* mix/rate split of a ratio between the first and last full periods: mix = sum (w1-w0) r0, rate = sum w1 (r1-r0); mix + rate = R1 - R0 exactly */
function mixRate(ctx,TI,met,d){
  var k0=TI.first,k1=TI.last;if(k0<0||k1<=k0)return null;
  var gm=groupMap(d,met),G=gm.G,acc=accum(met,TI.idx,TI.K,gm.codes,G),B0=0,B1=0,A0=0,A1=0,g;
  for(g=0;g<G;g++){A0+=acc.A[k0*G+g];B0+=acc.B[k0*G+g];A1+=acc.A[k1*G+g];B1+=acc.B[k1*G+g]}
  if(!(B0>0&&B1>0))return null;
  var R0=met.mult*A0/B0,R1=met.mult*A1/B1,mix=0,rate=0,shift=[];
  for(g=0;g<G;g++){var b0=acc.B[k0*G+g],b1=acc.B[k1*G+g],w0=b0/B0,w1=b1/B1,r1=b1?met.mult*acc.A[k1*G+g]/b1:0,r0=b0?met.mult*acc.A[k0*G+g]/b0:r1;
    mix+=(w1-w0)*r0;rate+=w1*(r1-r0);shift.push({g:g,label:gm.names[g],w0:100*w0,w1:100*w1,r0:r0,r1:r1})}
  return {d:d,gm:gm,R0:R0,R1:R1,mix:mix,rate:rate,shift:shift,k0:k0,k1:k1};
}
function mixRateFinding(ctx,TI,met,m,series){
  var f=met.fmt,bk=TI.T.buckets,L0=bk[m.k0].label,L1=bk[m.k1].label,dR=m.R1-m.R0,isPct=f.t==="percent",d=m.d;
  var sh=m.mix/dR,how=sh>=.9?"almost all":sh>=.6?"most":sh>=.4?"about half":sh>=.15?"some":"little";
  /* the group whose change in weight moved the ratio most: (w1 - w0) x (its ratio - the overall ratio) */
  var big=m.shift.slice().sort(function(a,b){return Math.abs((b.w1-b.w0)*(b.r0-m.R0))-Math.abs((a.w1-a.w0)*(a.r0-m.R0))})[0];
  var wname=ph(met.ratio.w==="num"?met.ratio.num:met.ratio.den);
  var amt=isPct?stripNum(Math.abs(dR).toFixed(1))+"-point":F(Math.abs(dR),f);
  var head=met.title+" "+(dR<0?"fell":"rose")+" from "+F(m.R0,f)+" in "+L0+" to "+F(m.R1,f)+" in "+L1+", and "+how+" of that is mix: "+big.label+" "+(big.w1>=big.w0?"grew":"shrank")+" from "+S.pct(big.w0)+" to "+S.pct(big.w1)+" of "+wname+".";
  var det="Holding each "+oneWord(d)+"\u2019s "+ph(met.title)+" at its "+L0+" level, the change in mix alone moves it "+(m.mix<0?"down ":"up ")+(isPct?ptsTxt(Math.abs(m.mix)):F(Math.abs(m.mix),f))+". Within each "+oneWord(d)+", "+ph(met.title)+" "+(Math.abs(m.rate)<(isPct?.05:Math.abs(m.R0)*.005)?"barely moved":(m.rate<0?"fell ":"rose ")+(isPct?ptsTxt(Math.abs(m.rate)):F(Math.abs(m.rate),f)))+". The two add up to the "+amt+" "+(dR<0?"drop":"rise")+".";
  return {id:"mixrate|"+met.key+"|"+d.name,kind:"mixrate",score:52+20*Math.min(1,5*Math.abs(dR)/Math.max(1e-9,Math.abs(m.R0)))+(sh>=.6?6:0)+Math.min(0,RATIO_BONUS[met.ratio.id]||0)/2,title:met.title+" from "+L0+" to "+L1+": mix and rate by "+ph(d.name),
    headline:head,detail:det,caveats:["Mix compares "+L0+" with "+L1+"; months in between are not part of the split."],
    stat:{value:isPct?signedPts(m.mix):(m.mix>=0?"+":"-")+F(Math.abs(m.mix),f),label:"from mix"},cols:[met.ratio.num,d.name,TI.T.col],
    facts:{start:m.R0,end:m.R1,change:dR,mix_effect:m.mix,rate_effect:m.rate,mix_share_pct:100*sh,biggest_shift_group:big.label,group_share_before_pct:big.w0,group_share_after_pct:big.w1},
    test:series?{name:"Mann-Kendall trend",p:series.p,effect:Math.abs(dR),effectName:isPct?"points":"change"}:null,
    chart:{type:"waterfall",start:{label:bk[m.k0].short||L0,value:m.R0},steps:[{label:"Mix of "+groupsWord(d),delta:m.mix,hi:Math.abs(m.mix)>=Math.abs(m.rate)},{label:"Within each "+oneWord(d),delta:m.rate,hi:Math.abs(m.rate)>Math.abs(m.mix)}],end:{label:bk[m.k1].short||L1,value:m.R1},fmt:f}};
}

/* ======================================================================================================
   9. F4: ratios by group, and ratio level shifts over time
   ====================================================================================================== */
function ratioByDim(ctx,met,d,seed){
  var r=met.ratio,k=d.labels.length;if(k<2||k>15)return null;
  var rows=[],A=new Float64Array(k),B=new Float64Array(k),W=new Float64Array(k),i,wc=colByName(ctx,r.w==="num"?r.num:r.den);
  for(i=0;i<k;i++)rows.push([]);
  for(i=0;i<ctx.N;i++){var c=d.codes[i],a=met.a[i];if(c<0||a!==a)continue;rows[c].push(i);A[c]+=a;B[c]+=met.b[i];W[c]+=wc.values[i]===wc.values[i]?wc.values[i]:0}
  var Wt=0;for(i=0;i<k;i++)Wt+=W[i];if(!(Wt>0))return null;
  var g=[];for(i=0;i<k;i++)if(rows[i].length>=5&&B[i]>0)g.push({i:i,label:d.labels[i],r:met.mult*A[i]/B[i],w:W[i]/Wt,n:rows[i].length});
  if(g.length<2)return null;
  var focus=g.slice().sort(function(a,b){return b.w-a.w})[0],big=g.filter(function(x){return x!==focus&&x.w>=.1});
  if(!big.length)big=g.filter(function(x){return x!==focus});
  var hi=r.better!=="low",best=big.slice().sort(function(a,b){return hi?b.r-a.r:a.r-b.r})[0],worst=big.slice().sort(function(a,b){return hi?a.r-b.r:b.r-a.r})[0];
  var focusBetter=hi?focus.r>=best.r:focus.r<=best.r,cmp=focusBetter?worst:best;
  var gap=Math.abs(focus.r-cmp.r)/Math.max(Math.abs(focus.r),Math.abs(cmp.r));
  /* percent ratios (margins, rates) move in points: a relative gap is always huge near zero or across a sign change (C2) */
  var pts=met.fmt&&met.fmt.t==="percent",diff=Math.abs(focus.r-cmp.r),floorOk=true;
  if(pts){var rr=[];for(i=0;i<ctx.N&&rr.length<20000;i++){var bi=met.b[i],ai=met.a[i];if(ai===ai&&bi>0)rr.push(met.mult*ai/bi)}
    var sdr=rr.length>2?S.sd(rr):0;floorOk=diff>=2&&diff>=.2*(fin(sdr)?sdr:0)}
  var pr=ratioDiffP(met.a,met.b,rows[focus.i],rows[cmp.i],seed);
  /* the comparator is the most extreme of the other groups: Bonferroni over those comparisons */
  pr.p=Math.min(1,pr.p*Math.max(1,big.length));
  var R=0,Bt=0;for(i=0;i<k;i++){R+=A[i];Bt+=B[i]}R=met.mult*R/Bt;
  return {d:d,g:g,focus:focus,cmp:cmp,gap:gap,floorOk:floorOk,p:pr.p,z:pr.z,method:pr.method,overall:R,focusBetter:focusBetter,wname:ph(wc.name)};
}
function ratioFinding(ctx,met,x){
  var r=met.ratio,f=met.fmt,d=x.d,fo=x.focus,cm=x.cmp,per=r.per;
  var head=r.id==="cpa"||(r.kind==="per"&&r.better==="low"&&per)?fo.label+" costs "+F(fo.r,f)+" per "+per+", against "+F(cm.r,f)+" for "+cm.label+"."
    :cap(ph(met.title))+" is "+F(fo.r,f)+" for "+fo.label+", against "+F(cm.r,f)+" for "+cm.label+".";
  if(r.id==="roas")head="Return on spend is "+F(fo.r,f)+" for "+fo.label+", against "+F(cm.r,f)+" for "+cm.label+".";
  var others=x.g.filter(function(y){return y!==fo&&y!==cm}).sort(function(a,b){return b.w-a.w}).slice(0,2);
  var det=fo.label+" takes "+S.pct(100*fo.w)+" of "+x.wname+", the most of any "+oneWord(d)+"; "+cm.label+" takes "+S.pct(100*cm.w)+". Across all "+groupsWord(d)+" "+ph(met.title)+" is "+F(x.overall,f)+"."+
    (others.length?" "+others.map(function(y){return y.label+": "+F(y.r,f)+" on "+S.pct(100*y.w)+" of "+x.wname}).join("; ")+".":"");
  var items=x.g.slice().sort(function(a,b){return b.r-a.r}).map(function(y){return {label:y.label,value:y.r,share:100*y.w,hi:y===fo||y===cm,n:y.n}});
  return {id:"ratio|"+r.name+"|"+d.name,kind:"ratio",score:46+Math.min(28,40*x.gap)+(fo.w>=.4?4:0)+(RATIO_BONUS[r.id]||0),title:met.title+" by "+ph(d.name),headline:head,detail:det,
    caveats:[r.kind==="per"||r.kind==="rate"?"Each "+oneWord(d)+"\u2019s figure is total "+ph(r.num)+" divided by total "+ph(r.den)+", not an average of row ratios.":null,"A difference between groups does not show what causes it."],
    stat:{value:F(fo.r,f),label:fo.label+" vs "+F(cm.r,f)+" for "+cm.label},cols:[r.num,d.name,r.den],
    facts:{focus_group:fo.label,focus_value:fo.r,focus_weight_share_pct:100*fo.w,compare_group:cm.label,compare_value:cm.r,compare_weight_share_pct:100*cm.w,overall:x.overall,relative_gap_pct:100*x.gap},
    test:{name:x.method==="bootstrap"?"bootstrap difference of ratios":"delta-method difference of ratios",p:x.p,effect:x.gap,effectName:"relative gap"},
    chart:{type:"hbar",items:items,fmt:f,ref:{value:x.overall,label:"overall "+F(x.overall,f)}}};
}
/* daily (or per-bucket) ratio series and the single best level shift in it */
function ratioShift(ctx,TI,met){
  var day=TI.T.native==="day",c=colByName(ctx,TI.T.col);if(!c)return null;
  var key=[],A={},B={},i;
  for(i=0;i<ctx.N;i++){var a=met.a[i];if(a!==a)continue;var t=c.values[i];if(t!==t)continue;var k=day?Math.floor(t/DAY):TI.idx[i];if(k<0)continue;if(!(k in A)){A[k]=0;B[k]=0;key.push(k)}A[k]+=a;B[k]+=met.b[i]}
  key.sort(function(x,y){return x-y});
  var ks=[],y=[];key.forEach(function(k){if(B[k]>0){ks.push(k);y.push(met.mult*A[k]/B[k])}});
  var n=y.length,minSeg=day?Math.max(14,Math.floor(n*.1)):3;if(n<2*minSeg)return null;
  var cs=[0],cq=[0];for(i=0;i<n;i++){cs.push(cs[i]+y[i]);cq.push(cq[i]+y[i]*y[i])}
  var best=null;
  for(var s=minSeg;s<=n-minSeg;s++){var n1=s,n2=n-s,m1=cs[s]/n1,m2=(cs[n]-cs[s])/n2,v1=(cq[s]-n1*m1*m1)/(n1-1),v2=(cq[n]-cq[s]-n2*m2*m2)/(n2-1),se=Math.sqrt(Math.max(v1,0)/n1+Math.max(v2,0)/n2),t=se>0?(m2-m1)/se:0;
    if(!best||Math.abs(t)>Math.abs(best.t))best={s:s,t:t,m1:m1,m2:m2,v1:v1,v2:v2}}
  if(!best)return null;
  /* a level shift should explain the series better than a straight-line trend */
  var mean=cs[n]/n,sst=cq[n]-n*mean*mean,sse=(best.v1*(best.s-1))+(best.v2*(n-best.s-1)),lr=S.linreg(y),r2Step=sst>0?1-sse/sst:0;
  var A1=0,B1=0,A2=0,B2=0;for(i=0;i<n;i++){if(i<best.s){A1+=A[ks[i]];B1+=B[ks[i]]}else{A2+=A[ks[i]];B2+=B[ks[i]]}}
  var df=Math.max(2,Math.min(best.s,n-best.s)-1);
  return {before:met.mult*A1/B1,after:met.mult*A2/B2,t:best.t,p:tP2(best.t,df),r2Step:r2Step,r2Line:fin(lr.r2)?lr.r2:0,at:ks[best.s],from:ks[0],to:ks[n-1],day:day,n:n,nBefore:best.s,nAfter:n-best.s};
}
function ratioShiftFinding(ctx,TI,met,sh){
  var f=met.fmt,isPct=f.t==="percent",bk=TI.T.buckets,when=sh.day?dateLabel(sh.at*DAY):bk[sh.at].label;
  var d=sh.after-sh.before,rel=sh.before?Math.abs(d/sh.before):0;
  var head=met.title+" "+(d<0?"fell":"rose")+" from "+FP(sh.before,sh.after,f)[0]+" to "+FP(sh.before,sh.after,f)[1]+" starting "+when+", and has stayed there.";
  var det="Before "+when+" it averaged "+F(sh.before,f)+" ("+count(sh.nBefore,sh.day?"day":"period")+"); since then, "+F(sh.after,f)+" ("+count(sh.nAfter,sh.day?"day":"period")+"). That is "+(isPct?ptsTxt(Math.abs(d))+", or ":"")+S.pct(100*rel)+" "+(d<0?"lower":"higher")+". A one-time step fits the "+(sh.day?"daily":"")+" figures better than a gradual trend.";
  var mult=met.ratio?met.ratio:null;
  return {id:"ratioshift|"+met.key,kind:"ratio",score:58+Math.min(26,60*rel),title:met.title+(sh.day?" by day":" over time"),headline:head,detail:det,
    caveats:["A step like this usually has a cause on a specific date, such as a site, price or tracking change. The data cannot say which."],
    stat:{value:isPct?signedPts(d):pctTxt(100*d/sh.before),label:"since "+when},cols:mult?[mult.num,mult.den,TI.T.col]:[met.name,TI.T.col],
    facts:{before:sh.before,after:sh.after,change:d,change_pct:100*d/sh.before,shift_date:when,days_or_periods_before:sh.nBefore,days_or_periods_after:sh.nAfter},
    test:{name:"Welch t at the best split",p:sh.p,effect:rel,effectName:"relative change"},chart:null};
}

/* ======================================================================================================
   10. Anomalies: runs of zero days in otherwise busy day-native data (tracking gaps)
   ====================================================================================================== */
function zeroRuns(ctx,TI){
  if(!TI||TI.T.native!=="day")return [];
  var c=colByName(ctx,TI.T.col);if(!c)return [];
  var flows=(ctx.measures||[]).filter(function(m){return m.agg==="sum"&&!m.code}),found={};
  flows.forEach(function(m){
    var by={},i;for(i=0;i<ctx.N;i++){var t=c.values[i],v=m.values[i];if(t!==t||v!==v)continue;var dd=Math.floor(t/DAY);by[dd]=(by[dd]||0)+v}
    var days=Object.keys(by).map(Number).sort(function(a,b){return a-b});if(days.length<28)return;
    var zero=days.filter(function(dd){return by[dd]===0}).length;if(zero>days.length*.05)return;
    var typ=med(days.map(function(dd){return by[dd]}));if(!(typ>0))return;
    for(i=0;i<days.length;i++){if(by[days[i]]!==0)continue;var j=i;while(j+1<days.length&&by[days[j+1]]===0&&days[j+1]===days[j]+1)j++;
      if(j-i+1<=7){var around=[];for(var q=Math.max(0,i-14);q<=Math.min(days.length-1,j+14);q++)if(q<i||q>j)around.push(by[days[q]]);var am=med(around);
        if(am>0&&am>=typ*.25){var key=days[i]+"-"+days[j];(found[key]=found[key]||{a:days[i],b:days[j],cols:[],around:{}}).cols.push(m.name);found[key].around[m.name]=am}}
      i=j}
  });
  return Object.keys(found).map(function(k){return found[k]}).sort(function(a,b){return b.cols.length-a.cols.length||a.a-b.a});
}
function anomalyFinding(ctx,TI,z){
  var when=dayRange(z.a*DAY,z.b*DAY),n=z.b-z.a+1,first=z.cols[0],m=colByName(ctx,first);
  var names=z.cols.map(function(n2){return ph(n2)}),all=z.cols.length>1;
  var head=cap(listAnd(names))+(all?" were all zero on ":" was zero on ")+when+".";
  var bi=typeof TI.T.index==="function"?TI.T.index(z.a*DAY):-1,bl=bi>=0&&TI.T.buckets[bi]?TI.T.buckets[bi].label:null;
  var det="The days around "+(n===1?"it":"them")+" average about "+F(z.around[first],fmtOf(m))+" "+ph(first)+" a day. A gap like this usually means tracking or the export stopped, not that nothing happened. "+(n===1?"That day still counts":"Those days still count")+" in totals"+(bl?" and pull"+(n===1?"s":"")+" down "+bl:"")+".";
  return {id:"anomaly|zero|"+z.a,kind:"anomaly",score:50+Math.min(12,4*z.cols.length),title:"A gap in the data: "+when,headline:head,detail:det,
    caveats:["If those days really had no activity, ignore this note."],stat:{value:count(n,"day"),label:"of zeros, "+when},cols:z.cols.concat([TI.T.col]),
    facts:{first_day:dateLabel(z.a*DAY),last_day:dateLabel(z.b*DAY),days:n,columns:z.cols.length,typical_around:z.around[first]},chart:null};
}

/* ======================================================================================================
   11. F6: crosstabs of two dimensions (counts, standardized residuals, chi-square after BH)
   ====================================================================================================== */
function nested(a,b,N){ /* true when every label of one dimension maps (almost) to a single label of the other */
  function f(x,y){var m={},i,c=0,ok=0;for(i=0;i<N;i++){var p=x.codes[i],q=y.codes[i];if(p<0||q<0)continue;(m[p]=m[p]||{})[q]=((m[p]||{})[q]||0)+1}
    Object.keys(m).forEach(function(k){var o=m[k],t=0,mx=0;Object.keys(o).forEach(function(j){t+=o[j];if(o[j]>mx)mx=o[j]});c+=t;ok+=mx});return c?ok/c:0}
  return f(a,b)>=.95||f(b,a)>=.95;
}
function nestedPair(ctx,A,B){var np=ctx.flags&&ctx.flags.nested;if(!Array.isArray(np))return false;return np.some(function(p){var a=p&&(p.child||p[0]),b=p&&(p.parent||p[1]);return (a===A.name&&b===B.name)||(a===B.name&&b===A.name)})}
function crosstabCandidates(ctx,skip){
  var dims=(ctx.dims||[]).filter(function(d){return d.labels.length>=2&&d.labels.length<=12&&!(skip&&skip[d.name])}),out=[],N=ctx.N,on=maskFn(ctx);
  if(N<100)return out;
  for(var x=0;x<dims.length;x++)for(var y=x+1;y<dims.length;y++){
    var A=dims[x],B=dims[y];if(isStatusIn(ctx,A)&&isStatusIn(ctx,B))continue;if(nestedPair(ctx,A,B)||nested(A,B,N))continue;
    var tab=A.labels.map(function(){return B.labels.map(function(){return 0})}),n=0;
    for(var i=0;i<N;i++){var a=A.codes[i],b=B.codes[i];if(a<0||b<0||!on(i))continue;tab[a][b]++;n++}
    if(n<100)continue;
    var t=chi2(tab);if(!t.df)continue;
    /* low expected counts make the test unreliable */
    var small=0,cells=0;t.expected.forEach(function(r){r.forEach(function(e){if(e>0){cells++;if(e<5)small++}})});if(small>cells*.2)continue;
    var hr=0,hc=0,best=0;t.resid.forEach(function(r,ri){r.forEach(function(v,ci){if(tab[ri][ci]>=5&&Math.abs(v)>Math.abs(best)){best=v;hr=ri;hc=ci}})});
    /* P10: the headline names one cell, picked as the largest residual among the eligible cells, so that cell is tested
       too (adjusted residual, Bonferroni over the cells looked at) and the finding keeps the larger of the two p-values */
    var nCell=0;t.resid.forEach(function(r,ri){r.forEach(function(v,ci){if(tab[ri][ci]>=5)nCell++})});
    var pCell=Math.min(1,normP2(best)*Math.max(1,nCell));
    out.push({A:A,B:B,tab:tab,t:t,hi:[hr,hc],resid:best,n:n,p:Math.max(t.p,pCell),pTable:t.p,pCell:pCell});
  }
  return out;
}
function crosstabFinding(ctx,c){
  var A=c.A,B=c.B,r=c.hi[0],k=c.hi[1],rt=c.t.rowTotals[r],ct=c.t.colTotals[k],pr=100*c.tab[r][k]/rt,pa=100*ct/c.n;
  var rl=A.labels[r],cl=B.labels[k];
  var head=S.pct(pr)+" of "+rl+" rows have "+quote(cl)+" for "+ph(B.name)+", against "+S.pct(pa)+" across all "+groupsWord(A)+".";
  var det=rl+" and "+cl+" occur together "+count(c.tab[r][k],"time")+", where about "+Math.round(c.t.expected[r][k])+" would be expected if "+ph(A.name)+" and "+ph(B.name)+" were unrelated. Overall the two are "+(c.t.V>=.3?"strongly":c.t.V>=.15?"clearly":"weakly")+" related (Cram\u00e9r\u2019s V "+c.t.V.toFixed(2)+", "+count(c.n,"row")+").";
  var cells=c.tab.map(function(row,ri){return row.map(function(o,ci){var t=c.t.rowTotals[ri];return {value:t?100*o/t:null,n:o,resid:c.t.resid[ri][ci]}})});
  return {id:"xtab|"+A.name+"|"+B.name,kind:"crosstab",score:34+Math.min(30,70*c.t.V)+Math.min(6,Math.abs(c.resid)/2),title:nice(B.name)+" by "+ph(A.name),headline:head,detail:det,
    caveats:["Rows that are blank in either column are left out.","An association, not proof that one causes the other."],stat:{value:S.pct(pr),label:rl+" vs "+S.pct(pa)+" overall"},cols:[A.name,B.name],
    facts:{row_group:rl,column_value:cl,row_share_pct:pr,overall_share_pct:pa,cell_count:c.tab[r][k],expected_count:c.t.expected[r][k],cramers_v:c.t.V,rows_used:c.n,standardized_residual:c.resid},
    test:{name:"chi-square",p:c.p,effect:c.t.V,effectName:"Cram\u00e9r\u2019s V"},
    chart:{type:"heatmap",rows:A.labels.slice(),cols:B.labels.slice(),cells:cells,fmt:{t:"share"},hi:c.hi}};
}

/* ======================================================================================================
   12. B6 support: the Simpson check for a correlation (pooled r vs r within the groups of a dimension)
   ====================================================================================================== */
function simpson(ctx,X,Y){
  var pooled=S.pearson(X.values,Y.values);if(!fin(pooled.r))return null;
  var best=null;
  (ctx.dims||[]).forEach(function(d){
    var k=d.labels.length;if(k<2||k>20)return;
    /* eta^2 of each variable on the dimension */
    function eta(v){var g=S.groupBy(d.codes,k,v),nn=0,ss=0,i;for(i=0;i<k;i++){nn+=g.n[i];ss+=g.sum[i]}if(!nn)return 0;var mu=ss/nn,sb=0,st=0;for(i=0;i<k;i++)if(g.n[i]){var m=g.sum[i]/g.n[i];sb+=g.n[i]*(m-mu)*(m-mu)}
      for(i=0;i<v.length;i++){var c=d.codes[i];if(c>=0&&v[i]===v[i])st+=(v[i]-mu)*(v[i]-mu)}return st?sb/st:0}
    var ex=eta(X.values),ey=eta(Y.values);if(ex<=.3&&ey<=.3)return;
    /* pooled within-group r: correlate deviations from group means */
    var gx=S.groupBy(d.codes,k,X.values),gy=S.groupBy(d.codes,k,Y.values),dx=new Float64Array(ctx.N),dy=new Float64Array(ctx.N),i;
    for(i=0;i<ctx.N;i++){var c=d.codes[i],a=X.values[i],b=Y.values[i];if(c<0||a!==a||b!==b){dx[i]=NaN;dy[i]=NaN;continue}dx[i]=a-gx.sum[c]/gx.n[c];dy[i]=b-gy.sum[c]/gy.n[c]}
    var w=S.pearson(dx,dy);if(!fin(w.r))return;
    var flip=(w.r<0)!==(pooled.r<0)&&Math.abs(w.r)>=.1,halved=Math.abs(w.r)<Math.abs(pooled.r)/2;
    if(flip||halved){if(!best||Math.abs(w.r-pooled.r)>Math.abs(best.within-best.pooled))best={dim:d.name,pooled:pooled.r,within:w.r,flip:flip,halved:halved,etaX:ex,etaY:ey}}
  });
  return best?Object.assign({suppress:true},best):{suppress:false,pooled:pooled.r};
}

/* ======================================================================================================
   13. extend(ctx): everything above, gated by BH across this module's inferential candidates
   ====================================================================================================== */
function extend(ctx){
  var out={findings:[],kpis:[],summary:[],ratios:[],recipe:null,notes:[],suppress:[]};
  if(!ctx||!ctx.cols||!ctx.N)return out;
  var cfg=ctx.config||{},cands=[],desc=[],fam=0,TI=timeInfo(ctx),seed=hash((ctx.table&&ctx.table.headers||[]).join("|")+"|"+ctx.N);
  var fl=ctx.flags||{},entity=fl.entity!=null?!!fl.entity&&!!ctx.T:isEntityTime(ctx),timeOk=!!(TI&&TI.last>=0&&TI.spanDays>=30&&!entity&&!fl.timeSkipped);
  /* recipes (F5) */
  var rec=null,R=EA.recipes,skipX={},skipLikert={};
  (Array.isArray(fl.likert)?fl.likert:[]).forEach(function(n){skipLikert[n]=1});
  if(R&&typeof R.classify==="function"&&cfg.recipe!=="none"){
    var cl=null;try{cl=typeof cfg.recipe==="string"&&cfg.recipe!=="auto"&&R.byId&&R.byId(cfg.recipe)?{id:cfg.recipe,label:R.byId(cfg.recipe).label,score:1}:R.classify(ctx.table,ctx)}catch(e){cl=null}
    if(cl&&cl.id&&cl.score>0){
      out.recipe={id:cl.id,label:cl.label,confidence:Math.round(cl.score*100)/100};
      try{rec=typeof R.analyze==="function"?R.analyze(cl.id,ctx,{seed:seed}):{findings:R.run(cl.id,ctx)||[]}}catch(e){if(typeof console!=="undefined"&&console.warn)console.warn("Skive A: recipe "+cl.id+" failed",e);rec=null}
      if(rec){(rec.findings||[]).forEach(function(f){if(f.test&&fin(f.test.p)){cands.push(f);fam++}else desc.push(f)});(rec.kpis||[]).forEach(function(k){out.kpis.push(k)});(rec.notes||[]).forEach(function(n){out.notes.push(n)});
        (rec.skipDims||[]).forEach(function(n){skipX[n]=1})}
    }
  }
  /* F4 ratios */
  var ratios=[];try{ratios=detectRatios(ctx)}catch(e){ratios=[]}
  out.ratios=ratios.map(function(r){var o={name:r.name,num:r.num,den:r.den,kind:r.kind};if(r.less)o.less=r.less;return o}).concat(rec&&rec.ratios||[]);
  var rmet=ratios.map(function(r){return metricOfRatio(ctx,r)}).filter(Boolean);
  /* one ratio finding per ratio: the dimension where the gap matters most (gap times the weight of the two groups compared) */
  rmet.forEach(function(met){
    var best=null,tried=0;
    (ctx.dims||[]).forEach(function(d){if(isStatusIn(ctx,d))return;var x=ratioByDim(ctx,met,d,seed^hash(met.key+d.name));if(!x)return;tried++;
      if(x.gap<.25||!x.floorOk)return;x.rank=x.gap*(x.focus.w+x.cmp.w);if(!best||x.rank>best.rank)best=x});
    /* every dimension tested counts, pass or fail (C2): Bonferroni over the dimensions searched */
    if(tried)fam++;
    if(best){best.p=Math.min(1,best.p*Math.max(1,tried));if(best.p<.05)cands.push(ratioFinding(ctx,met,best))}
  });
  /* F2 KPIs, F3 drivers and mix/rate, ratio level shifts, anomalies */
  if(timeOk&&TI.nFull>=3){
    if(!rec||!rec.kpis||!rec.kpis.length||rec.timeKpis){kpiMetrics(ctx,ratios).forEach(function(met){if(out.kpis.length>=4)return;var k=kpiOf(ctx,TI,met);if(k)out.kpis.push(k)})}
    var P=ctx.P;
    if(P&&!P.count&&P.agg==="sum"){var pm=metricOfMeasure(ctx,P),dc=driverCandidates(ctx,TI,pm);
      /* one hypothesis in the family (C2); its p is already Bonferroni over the members and conservative on the usual movement */
      if(dc.length){fam++;dc.sort(function(a,b){return b.conc-a.conc||b.z-a.z});var df0=driverFinding(ctx,TI,dc[0]);if(dc[0].dom&&dc[0].p<.01)desc.push(driverDominated(ctx,TI,dc[0],df0));else cands.push(df0)}}
    rmet.forEach(function(met){
      var acc=accum(met,TI.idx,TI.K),ys=[];for(var k=TI.first;k<=TI.last;k++)ys.push(TI.full[k]?mval(met,acc.A[k],acc.B[k]):null);
      var mk=mannKendall(ys),best=null;
      (ctx.dims||[]).forEach(function(d){if(isStatusIn(ctx,d)||d.labels.length>15)return;var m=mixRate(ctx,TI,met,d);if(!m)return;if(!best||Math.abs(m.mix)>Math.abs(best.mix))best=m});
      if(best){fam++;var dR=best.R1-best.R0,mat=met.fmt.t==="percent"?Math.abs(dR)>=1:Math.abs(dR)>=.05*Math.abs(best.R0);
        if(mat&&Math.abs(best.mix)>=.4*Math.abs(dR)&&ys.filter(fin).length>=6)cands.push(mixRateFinding(ctx,TI,met,best,mk))}
      var sh=ratioShift(ctx,TI,met);if(sh)fam++;
      if(sh&&fin(sh.before)&&sh.before!==0&&Math.abs(sh.after-sh.before)/Math.abs(sh.before)>=.15&&sh.r2Step>=sh.r2Line+.1&&Math.abs(sh.t)>=6)cands.push(ratioShiftFinding(ctx,TI,met,sh));
    });
  }
  if(TI&&!entity){zeroRuns(ctx,TI).slice(0,2).forEach(function(z){var f=anomalyFinding(ctx,TI,z);desc.push(f);
    out.notes.push({level:"warn",text:f.headline.replace(/\.$/,"")+". That looks like a gap in tracking or in the export; those days still count in totals."})})}
  /* F6 crosstabs (at most the 3 strongest pairs) */
  if(rec&&rec.skipDims)rec.skipDims.forEach(function(n){skipX[n]=1});Object.keys(skipLikert).forEach(function(n){if(out.recipe&&out.recipe.id==="survey")skipX[n]=1});
  try{var xc=crosstabCandidates(ctx,skipX);fam+=xc.length;xc.sort(function(a,b){return a.p-b.p||b.t.V-a.t.V}).slice(0,3).forEach(function(c){if(c.t.V>=.15)cands.push(crosstabFinding(ctx,c))})}catch(e){}
  /* B6 support: correlations the Simpson check would suppress (ids match analyze.js "corr|X|Y") */
  var cm=(ctx.measures||[]).slice(0,10);
  for(var a=0;a<cm.length;a++)for(var b=a+1;b<cm.length;b++){var pr=S.pearson(cm[a].values,cm[b].values);if(!(pr.n>=10)||!(Math.abs(pr.r)>=.3))continue;
    var sc=simpson(ctx,cm[a],cm[b]);if(sc&&sc.suppress)out.suppress.push({id:"corr|"+cm[a].name+"|"+cm[b].name,reason:"simpson",dim:sc.dim,pooled:sc.pooled,within:sc.within})}
  /* gate: BH across this module's inferential candidates; only q < .05 is returned (WP-B may re-gate with f.test.p) */
  var qs=bh(cands.map(function(f){return fin(f.test.p)?f.test.p:1}));
  cands.forEach(function(f,i){f.test.q=qs[i];if(qs[i]<.05){var large=fin(f.test.effect)&&(f.kind==="crosstab"?f.test.effect>=.2:f.kind==="driver"?f.test.effect>=.5:f.test.effect>=.3);f.conf=confOf(qs[i],large);out.findings.push(f)}});
  desc.forEach(function(f){if(f.conf===undefined)f.conf=null;out.findings.push(f)});
  out.findings.forEach(function(f){f.score=Math.round(Math.max(1,Math.min(99,f.score)));f.caveats=(f.caveats||[]).filter(Boolean);f.cols=f.cols||[];if(!f.stat)f.stat={value:"",label:""};if(!f.facts)f.facts={};if(f.chart===undefined)f.chart=null});
  out.kpis=out.kpis.slice(0,4);
  /* how many hypotheses this module tested, passed or not: analyze.js sizes its BH family with it (C2) */
  out.tested=Math.max(fam,cands.length);
  /* provisional summary from this module's findings; summarize(report) gives the real one after ranking */
  out.summary=out.findings.slice().sort(function(x,y){return y.score-x.score}).slice(0,3).map(function(f){return firstSentence(f.headline,140)});
  return out;
}

/* ======================================================================================================
   14. F8: computed summary from a finished report (after ranking). Up to 3 finding sentences plus the strongest warning.
   ====================================================================================================== */
function summarize(rep){
  if(!rep||!Array.isArray(rep.findings))return [];
  var shown=rep.findings.slice(0,typeof rep.shown==="number"&&rep.shown>=0?rep.shown:7),out=[],edits=rep.edits||{};
  shown.forEach(function(f){if(out.length>=3||!f||f.kind==="overview"||f.kind==="nothing")return;var h=edits[f.id]&&edits[f.id].headline||(typeof f.summary==="string"&&f.summary)||f.headline;var s=firstSentence(h,140);if(s&&out.indexOf(s)<0)out.push(s)});
  if(!out.length&&shown[0])out.push(firstSentence(shown[0].headline,140));
  var w=(rep.quality||[]).filter(function(q){return q&&q.level==="warn"})[0];
  if(w){var ws=firstSentence(w.text,140);if(ws&&out.indexOf(ws)<0)out.push(ws)}
  return out;
}

/* ======================================================================================================
   15. F7: Ask the data. schema() for Claude, validateQuery() and runQuery() on the local table. Rows never leave the device.
   query = {measure:{col}|{ratio:[num,den]}|{count:true}, agg:'sum'|'avg'|'median', groupBy:[<=2 cols], filter:[{col, op:'in'|'notin'|'between', values}],
            period:{grain:'day'|'week'|'month'|'quarter'|'year', compare:'prev'|'yoy'|null, from, to, col?}, top:N, sort:'desc'|'asc'|'label'}
   ====================================================================================================== */
var GRAINS={day:1,week:1,month:1,quarter:1,year:1},AGGS={sum:1,avg:1,median:1},OPS={"in":1,notin:1,between:1},SORTS={desc:1,asc:1,label:1};
var QKEYS={measure:1,agg:1,groupBy:1,filter:1,period:1,top:1,sort:1},MAX_TOP=50,MAX_ROWS=400,MAX_VALUES=200;
function bIndex(t,g){if(g==="day")return Math.floor(t/DAY);if(g==="week")return Math.floor((t/DAY+3)/7);var d=new Date(t),y=d.getUTCFullYear(),m=d.getUTCMonth();return g==="month"?y*12+m:g==="quarter"?y*4+Math.floor(m/3):y}
function bStart(b,g){return g==="day"?b*DAY:g==="week"?(b*7-3)*DAY:g==="month"?Date.UTC(Math.floor(b/12),b%12,1):g==="quarter"?Date.UTC(Math.floor(b/4),(b%4)*3,1):Date.UTC(b,0,1)}
function bLabel(b,g,short){if(g==="year")return String(b);if(g==="quarter")return "Q"+(b%4+1)+" "+Math.floor(b/4);if(g==="month")return MONTHS[b%12]+" "+(short?"\u2019"+String(Math.floor(b/12)).slice(2):Math.floor(b/12));
  var d=new Date(bStart(b,g));return (g==="week"&&!short?"week of ":"")+MONTHS[d.getUTCMonth()]+" "+d.getUTCDate()+(short?"":", "+d.getUTCFullYear())}
function tableCols(table){return table&&table.cols||[]}
function schema(table,T,opts){
  opts=opts||{};var mask=!!opts.maskLabels,labelMap={},cols=tableCols(table).map(function(c){
    var o={name:c.name,type:c.type};
    if(c.values&&c.type!=="date"){o.role=c.type==="id"||c.code?"id":"measure";o.agg=c.agg||null;if(c.stats&&c.stats.n){o.min=c.stats.min;o.max=c.stats.max}}
    else if(c.type==="date"){o.role="date";if(fin(c.min))o.from=new Date(c.min).toISOString().slice(0,10);if(fin(c.max))o.to=new Date(c.max).toISOString().slice(0,10)}
    else if(c.type==="category"){o.role="category";o.distinct=c.labels.length;
      var ord=c.labels.map(function(_,i){return i}).sort(function(a,b){return (c.counts?c.counts[b]-c.counts[a]:0)||a-b}).slice(0,12);
      o.top=ord.map(function(i,j){var l=c.labels[i];if(mask){var m=nice(c.name)+" "+(j+1);(labelMap[c.name]=labelMap[c.name]||{})[m]=l;return m}return l})}
    else o.role="other";
    return o});
  var s={rows:table?table.n:0,columns:cols};
  if(T&&T.col)s.time={column:T.col,grain:T.grain||null,from:fin(T.min)?new Date(T.min).toISOString().slice(0,10):null,to:fin(T.max)?new Date(T.max).toISOString().slice(0,10):null};
  return {schema:s,labelMap:labelMap};
}
function findCol(table,name){if(typeof name!=="string")return null;var cs=tableCols(table),i;for(i=0;i<cs.length;i++)if(cs[i].name===name)return cs[i];var l=name.trim().toLowerCase();for(i=0;i<cs.length;i++)if(String(cs[i].name).trim().toLowerCase()===l)return cs[i];return null}
function isNumCol(c){return !!(c&&c.values&&c.type!=="date"&&c.type!=="id"&&!c.code)}
function parseISO(s){if(typeof s==="number"&&fin(s))return s;if(typeof s!=="string")return NaN;var m=s.trim().match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);if(!m)return NaN;var t=Date.UTC(+m[1],+m[2]-1,m[3]?+m[3]:1);return fin(t)?t:NaN}
function validateQuery(table,T,query,opts){
  opts=opts||{};var errs=[],q={},lm=opts.labelMap||{};
  function err(s){errs.push(s)}
  if(!query||typeof query!=="object"||Array.isArray(query))return {ok:false,errors:["The query must be a JSON object."],query:null};
  Object.keys(query).forEach(function(k){if(!QKEYS[k])err("Unknown field \u201c"+k+"\u201d.")});
  var m=query.measure;
  if(!m||typeof m!=="object"||Array.isArray(m))err("measure is required: {col}, {ratio:[num,den]} or {count:true}.");
  else{var keys=Object.keys(m).filter(function(k){return m[k]!=null});
    if(keys.length!==1||["col","ratio","count"].indexOf(keys[0])<0)err("measure needs exactly one of col, ratio or count.");
    else if(keys[0]==="count"){if(m.count!==true)err("measure.count must be true.");else q.measure={count:true}}
    else if(keys[0]==="col"){var c=findCol(table,m.col);if(!c)err("Unknown column \u201c"+m.col+"\u201d.");else if(!isNumCol(c))err("\u201c"+c.name+"\u201d is not a number column.");else q.measure={col:c.name}}
    else{if(!Array.isArray(m.ratio)||m.ratio.length!==2)err("measure.ratio must be [numerator, denominator].");
      else{var cn=findCol(table,m.ratio[0]),cd=findCol(table,m.ratio[1]);
        if(!cn)err("Unknown column \u201c"+m.ratio[0]+"\u201d.");else if(!isNumCol(cn))err("\u201c"+cn.name+"\u201d is not a number column.");
        if(!cd)err("Unknown column \u201c"+m.ratio[1]+"\u201d.");else if(!isNumCol(cd))err("\u201c"+cd.name+"\u201d is not a number column.");
        if(cn&&cd&&cn===cd)err("A ratio needs two different columns.");
        if(cn&&cd&&isNumCol(cn)&&isNumCol(cd)&&cn!==cd)q.measure={ratio:[cn.name,cd.name]}}}}
  if(query.agg!=null){if(typeof query.agg!=="string"||!AGGS[query.agg])err("agg must be sum, avg or median.");else if(q.measure&&!q.measure.col)err("agg applies only to a column measure.");else q.agg=query.agg}
  if(q.measure&&q.measure.col&&!q.agg){var mc=findCol(table,q.measure.col);q.agg=mc.agg==="avg"?"avg":"sum"}
  var gb=query.groupBy==null?[]:typeof query.groupBy==="string"?[query.groupBy]:query.groupBy;q.groupBy=[];
  if(!Array.isArray(gb))err("groupBy must be a list of column names.");
  else{if(gb.length>2)err("groupBy takes at most 2 columns.");
    gb.slice(0,2).forEach(function(n){var c=findCol(table,n);if(!c)err("Unknown column \u201c"+n+"\u201d.");else if(c.type!=="category")err("\u201c"+c.name+"\u201d cannot be grouped by; use a category column, or period for dates.");else if(q.groupBy.indexOf(c.name)>=0)err("\u201c"+c.name+"\u201d is listed twice in groupBy.");else q.groupBy.push(c.name)})}
  var fl=query.filter==null?[]:query.filter;q.filter=[];
  if(!Array.isArray(fl))err("filter must be a list.");
  else{if(fl.length>8)err("At most 8 filters.");
    fl.slice(0,8).forEach(function(x,i){
      if(!x||typeof x!=="object"){err("Filter "+(i+1)+" must be an object.");return}
      Object.keys(x).forEach(function(k){if(["col","op","values"].indexOf(k)<0)err("Unknown field \u201c"+k+"\u201d in filter "+(i+1)+".")});
      var c=findCol(table,x.col);if(!c){err("Unknown column \u201c"+x.col+"\u201d in filter "+(i+1)+".");return}
      if(!OPS[x.op]){err("Filter "+(i+1)+": op must be in, notin or between.");return}
      if(!Array.isArray(x.values)||!x.values.length||x.values.length>MAX_VALUES){err("Filter "+(i+1)+": values must be a list of 1 to "+MAX_VALUES+" items.");return}
      if(x.op==="between"){
        if(x.values.length!==2){err("Filter "+(i+1)+": between needs [low, high].");return}
        var lo,hi;if(c.type==="date"){lo=parseISO(x.values[0]);hi=parseISO(x.values[1]);if(!fin(lo)||!fin(hi)){err("Filter "+(i+1)+": dates must look like 2025-01-31.");return}hi+=/^\d{4}-\d{2}$/.test(String(x.values[1]).trim())?0:0}
        else if(isNumCol(c)){lo=+x.values[0];hi=+x.values[1];if(typeof x.values[0]!=="number"||typeof x.values[1]!=="number"||!fin(lo)||!fin(hi)){err("Filter "+(i+1)+": between needs two numbers.");return}}
        else{err("Filter "+(i+1)+": between works on number and date columns.");return}
        if(lo>hi){err("Filter "+(i+1)+": low is above high.");return}
        q.filter.push({col:c.name,op:"between",values:[lo,hi]});return}
      if(c.type==="category"){var map=lm[c.name]||{},vals=[],bad=[];
        x.values.forEach(function(v){var s=String(v),real=map[s]!=null?map[s]:s,ix=c.labels.indexOf(real);if(ix<0){var l=real.trim().toLowerCase();for(var j=0;j<c.labels.length;j++)if(String(c.labels[j]).toLowerCase()===l){ix=j;break}}if(ix<0)bad.push(s);else if(vals.indexOf(ix)<0)vals.push(ix)});
        if(bad.length){err("Filter "+(i+1)+": \u201c"+c.name+"\u201d has no value "+bad.slice(0,3).map(quote).join(", ")+".");return}
        q.filter.push({col:c.name,op:x.op,values:vals.map(function(ix){return c.labels[ix]}),codes:vals});return}
      if(isNumCol(c)){if(x.values.some(function(v){return typeof v!=="number"||!fin(v)})){err("Filter "+(i+1)+": values must be numbers.");return}q.filter.push({col:c.name,op:x.op,values:x.values.slice()});return}
      err("Filter "+(i+1)+": \u201c"+c.name+"\u201d cannot be filtered with "+x.op+".");
    })}
  if(query.period!=null){var p=query.period;
    if(!p||typeof p!=="object"||Array.isArray(p))err("period must be an object.");
    else{Object.keys(p).forEach(function(k){if(["grain","compare","from","to","col"].indexOf(k)<0)err("Unknown field \u201c"+k+"\u201d in period.")});
      if(!GRAINS[p.grain])err("period.grain must be day, week, month, quarter or year.");
      var dc=p.col!=null?findCol(table,p.col):T&&T.col?findCol(table,T.col):tableCols(table).filter(function(c){return c.type==="date"})[0];
      if(!dc||dc.type!=="date")err(p.col!=null?"\u201c"+p.col+"\u201d is not a date column.":"This table has no date column for period.");
      if(p.compare!=null&&p.compare!=="prev"&&p.compare!=="yoy")err("period.compare must be prev, yoy or null.");
      if(p.compare==="yoy"&&(p.grain==="day"||p.grain==="year"))err("Year-over-year comparison needs week, month or quarter grain.");
      var pf=p.from!=null?parseISO(p.from):null,pt=p.to!=null?parseISO(p.to):null;
      if(p.from!=null&&!fin(pf))err("period.from must look like 2025-01-31.");if(p.to!=null&&!fin(pt))err("period.to must look like 2025-01-31.");
      if(fin(pf)&&fin(pt)&&pf>pt)err("period.from is after period.to.");
      if(dc&&dc.type==="date"&&GRAINS[p.grain])q.period={grain:p.grain,compare:p.compare||null,from:fin(pf)?pf:null,to:fin(pt)?pt:null,col:dc.name}}}
  if(q.groupBy.length+(q.period?1:0)>2)err("Use at most 2 groupings in all, counting period.");
  if(query.top!=null){if(typeof query.top!=="number"||query.top!==Math.floor(query.top)||query.top<1||query.top>MAX_TOP)err("top must be a whole number from 1 to "+MAX_TOP+".");else q.top=query.top}
  if(query.sort!=null){if(!SORTS[query.sort])err("sort must be desc, asc or label.");else q.sort=query.sort}
  return {ok:!errs.length,errors:errs,query:errs.length?null:q};
}
function runQuery(table,T,query,opts){
  var v=validateQuery(table,T,query,opts);
  if(!v.ok)return {columns:[],rows:[],chart:null,error:{code:"invalid_query",message:v.errors[0],errors:v.errors}};
  var q=v.query,N=table.n,i,keep=new Uint8Array(N).fill(1);
  if(opts&&opts.rowsMask)for(i=0;i<N;i++)if(!opts.rowsMask[i])keep[i]=0;
  q.filter.forEach(function(f){var c=findCol(table,f.col);
    for(i=0;i<N;i++){if(!keep[i])continue;var ok;
      if(f.op==="between"){var x=c.values[i];ok=x===x&&x>=f.values[0]&&(c.type==="date"?x<f.values[1]+DAY:x<=f.values[1])}
      else if(c.type==="category"){ok=f.codes.indexOf(c.codes[i])>=0;if(f.op==="notin")ok=!ok&&c.codes[i]>=0}
      else{ok=f.values.indexOf(c.values[i])>=0;if(f.op==="notin")ok=!ok&&c.values[i]===c.values[i]}
      if(!ok)keep[i]=0}});
  /* measure */
  var mc=q.measure.col?findCol(table,q.measure.col):null,rn=q.measure.ratio?findCol(table,q.measure.ratio[0]):null,rd=q.measure.ratio?findCol(table,q.measure.ratio[1]):null;
  /* A level is not added across dates: each group answers with its latest date. A running total is not added at all. A ratio is worked out
     from the sums of its two columns, and a reading is averaged. */
  var mean=mc&&opts&&opts.means?opts.means[mc.name]:null,when=opts&&opts.when,said=null,kf=1,levels=false,wide=false,oneCcy=null;
  /* amounts in several currencies: one currency at a time, or one line for each, never one figure over all of them */
  var spl=(mc?[mc]:rn?[rn,rd]:[]).map(function(c){var x=opts&&opts.means&&opts.means[c.name];return x&&x.split!=null?{c:c,by:x.split}:null}).filter(Boolean)[0];
  if(spl){var sc=spl.by?findCol(table,spl.by):null,inUse={},nCcy=0,noCcy=0;
    if(!sc||!sc.codes)return {columns:[],rows:[],chart:null,error:{code:"meaning",message:"\u201c"+spl.c.name+"\u201d holds several currencies in one column, so it is not added up or averaged.",errors:[]}};
    for(i=0;i<N;i++){if(!keep[i]||spl.c.values[i]!==spl.c.values[i])continue;var k9=sc.codes[i];if(k9<0){noCcy++;continue}if(!inUse[k9]){inUse[k9]=1;nCcy++}}
    if(nCcy>1&&q.groupBy.indexOf(sc.name)<0){
      if(q.groupBy.length+(q.period?1:0)>1)return {columns:[],rows:[],chart:null,error:{code:"meaning",message:"\u201c"+spl.c.name+"\u201d is in "+nCcy+" currencies. Ask about one currency, or use one grouping at a time, so that each currency can have its own line.",errors:[]}};
      q.groupBy.push(sc.name);said="\u201c"+spl.c.name+"\u201d is in "+nCcy+" currencies, so each has its own line; nothing is converted."}
    if(nCcy===1)oneCcy=sc.labels[+Object.keys(inUse)[0]];
    /* a row that names no currency belongs to none of them */
    if(noCcy&&nCcy){for(i=0;i<N;i++)if(sc.codes[i]<0)keep[i]=0;said=(said?said+" ":"")+noCcy+" "+(noCcy===1?"row names":"rows name")+" no currency and "+(noCcy===1?"is":"are")+" left out."}}
  if(mean&&mean.stood&&q.agg!=="median"){var st9=findCol(table,mean.stood.dim),dated9=!!(st9&&!st9.codes&&st9.type==="date");if(st9&&(st9.codes||dated9)&&q.groupBy.indexOf(st9.name)<0&&!q.filter.some(function(f){return f.col===st9.name})){var gk=0,gs=0;for(i=0;i<N;i++)if(keep[i]&&(dated9?st9.values[i]===st9.values[i]:st9.codes[i]>=0&&mean.stood.gone.indexOf(st9.labels[st9.codes[i]])>=0)){gk++;if(mc.values[i]===mc.values[i])gs+=mc.values[i]}
    if(gk&&mean.split!=null)said=(said?said+" ":"")+"This counts every row, with the "+gk+" marked "+mean.stood.gone.slice(0,3).map(quote).join(" or ")+" under \u201c"+st9.name+"\u201d.";
    else if(gk)said="This counts every row, with the "+gk+(dated9?" that "+(gk===1?"has":"have")+" a date under \u201c":" marked "+mean.stood.gone.slice(0,3).map(quote).join(" or ")+" under \u201c")+st9.name+"\u201d ("+(EA.book&&EA.book._p?EA.book._p.show(Math.round(gs*100)/100,fmtOf(mc),Math.abs(gs-Math.round(gs))>.005?2:0):F(gs,fmtOf(mc)))+")."}}
  if(mean&&mean.sides&&q.agg!=="median"){var sf9=findCol(table,mean.sides);if(sf9&&sf9.codes){var seen9={},n9=0,no9=0;for(i=0;i<N;i++){if(!keep[i])continue;if(sf9.codes[i]<0){if(mc.values[i]===mc.values[i])no9++}else if(!seen9[sf9.codes[i]]){seen9[sf9.codes[i]]=1;n9++}}
    if(n9>1&&q.groupBy.indexOf(sf9.name)<0){if(q.groupBy.length+(q.period?1:0)>1)return {columns:[],rows:[],chart:null,error:{code:"meaning",message:"\u201c"+sf9.name+"\u201d sorts \u201c"+mc.name+"\u201d into opposite directions. Ask about one of them, or use one grouping at a time, so that each can have its own line.",errors:[]}};
      q.groupBy.push(sf9.name);said=(said?said+" ":"")+"\u201c"+sf9.name+"\u201d says which way each amount went, so each has its own line and they are not added together."+(no9?" "+no9+" "+(no9===1?"row names":"rows name")+" no direction and "+(no9===1?"is":"are")+" left out.":"")}}}
  else if(mean&&!mean.adds&&q.agg!=="median"){
    if(mean.ratioOf&&(rn=findCol(table,mean.ratioOf.num))&&(rd=findCol(table,mean.ratioOf.den))){kf=mean.ratioOf.k||1;said="\u201c"+mc.name+"\u201d is a ratio, so \u201c"+rn.name+"\u201d and \u201c"+rd.name+"\u201d were added up first and then divided.";q.measure={ratio:[rn.name,rd.name],as:mc};mc=null}
    else if(q.agg==="sum"&&mean.kind==="rate"){q.agg="avg";said="\u201c"+mc.name+"\u201d is a reading, so it was averaged, not added."}
    else if(q.agg==="sum"&&(mean.kind==="cumulative"||mean.kind==="separate"))return {columns:[],rows:[],chart:null,error:{code:"meaning",message:mean.kind==="cumulative"?"\u201c"+mc.name+"\u201d is a running total, so its readings cannot be added. Its page shows how much it rose between readings.":"You chose to keep the values of \u201c"+mc.name+"\u201d separate, so they are not combined here.",errors:[]}};
    else if(q.agg==="sum"&&(mean.kind==="balance"||mean.kind==="ambiguous")){if(when)levels=true;else if(mean.kind==="balance")return {columns:[],rows:[],chart:null,error:{code:"meaning",message:"\u201c"+mc.name+"\u201d is a level and the rows carry no date, so adding them could count the same thing twice.",errors:[]}}}}
  var mname=q.measure.count?"Rows":q.measure.as?nice(q.measure.as.name):mc?(q.agg==="avg"?cap(S.avgOf(mc.name)):q.agg==="median"?"Median "+ph(mc.name):nice(mc.name)):nice(rn.name)+" \u00f7 "+ph(rd.name);
  var mfmt=q.measure.count?{t:"count"}:q.measure.as?fmtOf(q.measure.as):mc?fmtOf(mc):rn.type==="currency"&&rd.type!=="currency"?{t:"currency",sym:rn.sym}:{t:"number",dp:2};
  if(spl&&mc)mfmt=oneCcy!=null&&EA.semantics?EA.semantics.ccyFmt(oneCcy):{t:"number",dp:mc.ints&&q.agg==="sum"?0:2};
  /* grouping keys */
  var gcols=q.groupBy.map(function(n){return findCol(table,n)}),pc=q.period?findCol(table,q.period.col):null,g=q.period?q.period.grain:null;
  var groups={},order=[];
  for(i=0;i<N;i++){if(!keep[i])continue;var parts=[],skip=false;
    for(var j=0;j<gcols.length;j++){var cc=gcols[j].codes[i];if(cc<0){skip=true;break}parts.push(cc)}
    if(skip)continue;var b=null;
    if(pc){var t=pc.values[i];if(t!==t){continue}if(q.period.from!=null&&t<q.period.from)continue;if(q.period.to!=null&&t>=q.period.to+DAY)continue;b=bIndex(t,g)}
    var key=parts.join(",")+"|"+(b==null?"":b),o=groups[key];
    if(!o){o=groups[key]={parts:parts,b:b,A:0,B:0,n:0,vals:mc&&q.agg==="median"?[]:null};order.push(key)}
    if(levels){var w=when[i];if(w!==w||mc.values[i]!==mc.values[i])continue;if(o.at==null)o.at=w;else if(w>o.at){o.at=w;o.A=o.B=o.n=0;wide=true}else if(w<o.at){wide=true;continue}}
    if(q.measure.count){o.A++;o.B++;o.n++}
    else if(mc){var x=mc.values[i];if(x!==x)continue;o.A+=x;o.B++;o.n++;if(o.vals)o.vals.push(x)}
    else{var xn=rn.values[i],xd=rd.values[i];if(xn!==xn||xd!==xd)continue;o.A+=xn;o.B+=xd;o.n++}}
  if(levels&&wide){if(mean.kind==="ambiguous")return {columns:[],rows:[],chart:null,error:{code:"meaning",message:"The sheet does not say whether \u201c"+mc.name+"\u201d can be added across dates. Answer the question on its page first, or ask for one date at a time.",errors:[]}};
    said="\u201c"+mc.name+"\u201d is a level, so dates were not added: each figure is the level on the latest date in its "+(pc?g:"group")+"."}
  function value(o){if(q.measure.count)return o.A;if(q.measure.as)return o.B?kf*o.A/o.B:NaN;if(mc)return q.agg==="sum"?o.A:q.agg==="avg"?(o.B?o.A/o.B:NaN):med(o.vals);return o.B?o.A/o.B:NaN}
  var cols=q.groupBy.map(function(n){return n});if(pc)cols.push(cap(g));cols.push(mname);
  var list=order.map(function(k){return groups[k]});
  /* fill empty periods inside the range so lines break instead of joining */
  if(pc){var bs=list.map(function(o){return o.b});if(bs.length){var b0=Math.min.apply(null,bs),b1=Math.max.apply(null,bs);
      if(b1-b0+1>MAX_ROWS)return {columns:[],rows:[],chart:null,error:{code:"too_many_periods",message:"That is "+(b1-b0+1)+" "+g+"s; use a coarser grain or a shorter range.",errors:[]}};
      if(!gcols.length){for(var bb=b0;bb<=b1;bb++){var kk="|"+bb;if(!groups[kk]){groups[kk]={parts:[],b:bb,A:0,B:0,n:0,vals:mc&&q.agg==="median"?[]:null,empty:true};list.push(groups[kk])}}}}}
  var lookup={};list.forEach(function(o){lookup[o.parts.join(",")+"|"+o.b]=o});
  var rows=list.map(function(o){var r=o.parts.map(function(c,j){return gcols[j].labels[c]});if(pc)r.push(bLabel(o.b,g));var val=o.empty||!o.n?null:value(o);r.push(fin(val)?val:null);r._o=o;r._v=val;return r});
  /* comparison */
  if(pc&&q.period.compare){var lag=q.period.compare==="prev"?1:g==="month"?12:g==="quarter"?4:52;
    cols.push(q.period.compare==="prev"?"Previous "+g:"Year earlier");cols.push("Change");
    rows.forEach(function(r){var o=r._o,p=lookup[o.parts.join(",")+"|"+(o.b-lag)],pv=p&&p.n?value(p):null,cv=r._v;r.push(fin(pv)?pv:null);
      var ch=fin(pv)&&fin(cv)?(mfmt.t==="percent"?{value:cv-pv,kind:"pts"}:pv>0&&cv>=0?{value:100*(cv-pv)/pv,kind:"pct"}:{value:cv-pv,kind:"abs"}):null;r.push(ch?ch.value:null);r._ch=ch})}
  /* order and cap */
  var sort=q.sort||(pc?"label":"desc");
  rows.sort(function(a,b){if(sort==="label"){if(pc&&a._o.b!==b._o.b)return a._o.b-b._o.b;return String(a[0]).localeCompare(String(b[0]))}var x=fin(a._v)?a._v:-Infinity,y=fin(b._v)?b._v:-Infinity;return sort==="asc"?x-y:y-x});
  var total=rows.length,top=q.top||(pc?MAX_ROWS:gcols.length===2?MAX_ROWS:12);rows=rows.slice(0,Math.min(top,MAX_ROWS));
  /* chart */
  var chart=null,mi=cols.indexOf(mname);
  if(pc&&!gcols.length){var pr=rows.slice().sort(function(a,b){return a._o.b-b._o.b});chart={type:"line",labels:pr.map(function(r){return bLabel(r._o.b,g,true)}),values:pr.map(function(r){return r[mi]}),fmt:mfmt,zero:!!(q.measure.count||mc&&q.agg==="sum")}}
  else if(gcols.length===1&&!pc){chart={type:"hbar",items:rows.map(function(r,ix){return {label:String(r[0]),value:r[mi]||0,hi:ix===0}}),fmt:mfmt}}
  else if(gcols.length===2&&!pc){var ra=[],ca=[];rows.forEach(function(r){if(ra.indexOf(r[0])<0)ra.push(r[0]);if(ca.indexOf(r[1])<0)ca.push(r[1])});
    if(ra.length<=12&&ca.length<=12){var cells=ra.map(function(){return ca.map(function(){return {value:null,n:0,resid:0}})}),hi=[0,0],hv=-Infinity;
      rows.forEach(function(r){var a=ra.indexOf(r[0]),b=ca.indexOf(r[1]);cells[a][b]={value:r[mi],n:r._o.n,resid:0};if(fin(r[mi])&&r[mi]>hv){hv=r[mi];hi=[a,b]}});
      chart={type:"heatmap",rows:ra,cols:ca,cells:cells,fmt:mfmt,hi:hi}}}
  var outRows=rows.map(function(r){return r.slice(0,cols.length)});
  return {columns:cols,rows:outRows,chart:chart,fmt:mfmt,query:q,total:total,meaning:said,note:total>outRows.length?"Showing "+outRows.length+" of "+total+".":null};
}

EA.insights={extend:extend,runQuery:runQuery,validateQuery:validateQuery,schema:schema,summarize:summarize,
  detectRatios:detectRatios,kpiOf:kpiOf,timeInfo:timeInfo,simpson:simpson,
  /* shared with recipes.js (loaded after this file) */
  _u:{fin:fin,med:med,normP2:normP2,chi2:chi2,chi2P:chi2P,twoProp:twoProp,tP2:tP2,bh:bh,hash:hash,rng:rng,wilson:wilson,theilSen:theilSen,mannKendall:mannKendall,
    F:F,pctTxt:pctTxt,ptsTxt:ptsTxt,change:change,changeWords:changeWords,cap:cap,quote:quote,nice:nice,ph:ph,plural:plural,groupsWord:groupsWord,oneWord:oneWord,possessive:possessive,
    dateLabel:dateLabel,dayRange:dayRange,listAnd:listAnd,count:count,firstSentence:firstSentence,colByName:colByName,catCols:catCols,numericCols:numericCols,bare:bare,maskFn:maskFn,
    fmtOf:fmtOf,isStatus:isStatus,bIndex:bIndex,bStart:bStart,bLabel:bLabel,confOf:confOf,ratioDiffP:ratioDiffP}};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
