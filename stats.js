/* Skive A engine, part 1 of 4: formatting, statistics, significance tests and time buckets (EA.stats).
   Load order: stats.js, ingest.js, analyze.js, insights.js, recipes.js, engine.js. Runs in the worker, in the page (fallback) and in Node. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
var DAY=864e5;

/* ---------------- formatting ---------------- */
function strip(s){return String(parseFloat(s))}
function sig3(x){return String(Number(x.toPrecision(3)))}
var UNITS=[[1e12,"T"],[1e9,"B"],[1e6,"M"],[1e3,"K"]];
/* a >= 0. dp: fixed decimals for the mantissa (charts use it to make axis labels unique); without dp, 3 significant digits.
   Values that round up to 1000 of a unit move to the next unit, so 999,999 reads "1M", never "1000K" (M25). */
function compact(a,dp){
  var fixed=dp!=null&&dp>=0;
  for(var u=0;u<UNITS.length;u++){
    var lim=UNITS[u][0]===1e3?1e4:UNITS[u][0];
    if(a>=lim){
      var x=a/UNITS[u][0],s=fixed?x.toFixed(dp):sig3(x);
      if(+s>=1000&&u>0){x=a/UNITS[u-1][0];s=fixed?x.toFixed(dp):sig3(x);return s+UNITS[u-1][1]}
      return s+UNITS[u][1];
    }
  }
  if(a>=1e4-.5&&!fixed)return sig3(a/1e3)+"K"; /* 9,999.6 and up */
  if(fixed)return a>=1000?groupDigits(a,dp):a.toFixed(dp);
  if(a>=100)return Math.round(a).toLocaleString("en-US");if(a>=10)return strip(a.toFixed(1));if(a>=1)return strip(a.toFixed(2));
  if(a===0)return "0";return strip(a.toPrecision(2));
}
function groupDigits(a,dp){
  var s=a.toFixed(dp==null?0:dp),p=s.split("."),i=p[0].replace(/\B(?=(\d{3})+(?!\d))/g,",");return p.length>1?i+"."+p[1]:i;
}
/* a minus sign only when the shown digits are not all zero ("-0%" never appears) */
function signed(neg,s){return neg&&/[1-9]/.test(s)?"-"+s:s}
function pct(v,dp){if(v==null||isNaN(v))return "n/a";var a=Math.abs(v);return signed(v<0,(dp!=null?a.toFixed(dp):a>=10?String(Math.round(a)):strip(a.toFixed(1))))+"%"}
/* seconds -> "2m 31s", "1h 20m", "45s", "3d 4h" */
function duration(sec){
  var a=Math.abs(sec),neg=sec<0;
  if(a<1)return signed(neg,strip(a.toFixed(2))+"s");
  var s=Math.round(a),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),r=s%60,out;
  if(d)out=d+"d"+(h?" "+h+"h":"");else if(h)out=h+"h"+(m?" "+m+"m":"");else if(m)out=m+"m"+(r?" "+r+"s":"");else out=r+"s";
  return signed(neg,out);
}
/* f: {t:'number'|'currency'|'percent'|'share'|'count'|'duration', sym, dp, compact, suffix}
   dp: fixed decimals. compact:false writes the full number with thousands separators ("1,234,567"). */
/* suffix: a unit written after the number ("x" for return on spend) */
/* f.scale: the sheet writes thousands (k), millions (m) or billions (bn). A full figure keeps the sheet's own number and names the scale; a short one is worked out in units */
var SCALES={k:1e3,m:1e6,bn:1e9},SCALE_WORD={k:" thousand",m:" million",bn:" billion"};
function fmtScaled(v,f){var g={},k,a,s;for(k in f)if(k!=="scale"&&k!=="word")g[k]=f[k];if(v==null||isNaN(v)||!isFinite(v))return "n/a";
  if(f.compact!==false){delete g.dp;return fmt(v*SCALES[f.scale],g)}a=Math.abs(v);s=strip(groupDigits(a,f.dp!=null?f.dp:a>=100?0:a>=1?2:4));return signed(v<0,(f.t==="currency"?f.sym||"$":"")+s+(f.word?SCALE_WORD[f.scale]:f.scale)+(f.suffix||""))}
function fmt(v,f){if(f&&f.scale&&SCALES[f.scale]&&f.t!=="percent"&&f.t!=="share"&&f.t!=="count")return fmtScaled(v,f);var s=fmtCore(v,f);return f&&typeof f.suffix==="string"&&f.suffix&&s!=="n/a"?s+f.suffix:s}
function fmtCore(v,f){
  if(v==null||isNaN(v))return "n/a";f=f||{};var t=f.t||"number",a=Math.abs(v),neg=v<0,dp=f.dp,full=f.compact===false,s;
  if(!isFinite(v))return "n/a";
  if(t==="share")return pct(v,dp);
  if(t==="duration")return duration(v);
  if(t==="percent")return signed(neg,(dp!=null?(full?groupDigits(a,dp):a.toFixed(dp)):a>=100?String(Math.round(a)):strip(a.toFixed(1))))+"%";
  if(t==="count"){s=full?groupDigits(a,dp||0):a>=1e5?compact(a,dp):dp!=null?groupDigits(a,dp):Math.round(a).toLocaleString("en-US");return signed(neg,s)}
  s=full?groupDigits(a,dp!=null?dp:a>=100?0:a>=1?2:4):compact(a,dp);
  if(full&&dp==null)s=s.replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
  /* an amount of money has two decimals or none: "\u00a395.90", not "\u00a395.9" */
  if(SPELL&&t==="currency"&&dp==null&&a<100&&/\.\d+$/.test(s))s=a.toFixed(2);
  if(t==="currency")return signed(neg,(f.sym||"$")+s);
  return signed(neg,s);
}
var MONTH_WORD=/^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?|mon(day)?|tue(s(day)?)?|wed(nesday)?|thu(rs(day)?)?|fri(day)?|sat(urday)?|sun(day)?)\b/i;
var TITLES={},SPELL=false,LONGER={qty:"quantity",amt:"amount",occ:"occupancy",avg:"average",avge:"average",moist:"moisture"},INITIALS=/\b(rh|co2|nox|bmi|arpu|mrr|aov|roas|cpc|cpm|cpa|ltv|cac|nps|sku|url|sla|gdp|bp|uv|adr|roi|kpi|rsvp)\b/gi;
/* the sheet's own short forms, written the way they are said */
function spelt(s){return s.replace(/\b(qty|amt|occ|avge?|moist)\b\.?(?=\s|$)/gi,function(w,k){var l=LONGER[k.toLowerCase()];return /^[A-Z]/.test(w)?l.charAt(0).toUpperCase()+l.slice(1):l}).replace(INITIALS,function(w){return w.toUpperCase()})}
function nice(name){if(Object.prototype.hasOwnProperty.call(TITLES,name))return TITLES[name];if(SPELL)return spelt(tidy(name));return tidy(name)}
function tidy(name){var s=String(name).replace(/[_]+/g," ").replace(/\s+/g," ").trim();if(/^[A-Z0-9 %#$&\/().-]+$/.test(s)&&/[A-Z]{4,}/.test(s))s=s.charAt(0)+s.slice(1).toLowerCase();return s}
/* names as they are said once their unit is written beside the figure ("Storage due USD" is "storage due"); filled for the second edition only */
var SAY={};
function ph(name){if(Object.prototype.hasOwnProperty.call(SAY,name))name=SAY[name];return lc(nice(name).replace(/\s*\([^)]*\)\s*$/,"")||nice(name))}
/* "What happened", "Spp", "W/E", "Fixed by": a header that is a clause, a question or an abbreviation names no thing. It is quoted, never made plural */
function oddName(name){
  var t=String(name==null?"":name).replace(/_/g," ").replace(/\s*\([^)]*\)/g,"").trim(),n=t.toLowerCase();if(!n)return false;if(/\?/.test(t))return true;
  if(/^(which|what|how|do|did|does|are|is|was|were|where|when|who|why|whether|has|have|can|would|will|if)\b/.test(n))return true;
  var w=n.split(/\s+/),z=w[w.length-1];
  if(/^[a-z]{1,2}(\/[a-z]{1,3})+$/.test(n)||(w.length===1&&/^[b-df-hj-np-tv-xz]{2,5}$/.test(n)))return true;
  if(/^(by|on|at|to|for|from|in|out|up|off|since|until|due|got|sold|paid|made|left|sent|kept|taken|given|done|found|held|when|where)$/.test(z))return true;
  return /[a-z]{3,}ed$/.test(z)&&!/(seed|feed|breed|weed|speed|need|creed|steed|breed|bleed|greed|shed|sled|hundred|naked|sacred|kindred|biped|moped|watershed|flowerbed|seabed)$/.test(z)}
function isPlural(s){return /[^su]s$/i.test(s)&&!/(is|ss)$/i.test(s)}
function avgOf(name){return "average "+(ph(name).replace(/^(avg|average|mean)\.?\s+/i,"")||ph(name))}
/* lowercase the first letter of a phrase, but never a month, a weekday or an all-caps word (B9) */
/* a header with more capitalized words ("Line Total", "North America Sales") is left as written, so it never reads "line Total"
   and proper nouns keep their capitals (C10) */
function lc(s){if(!(/^[A-Z][a-z]/.test(s)&&!MONTH_WORD.test(s)))return s;
  if(String(s).split(/\s+/).slice(1).some(function(x){return /^[A-Z][a-z]/.test(x)}))return s;
  return s.charAt(0).toLowerCase()+s.slice(1)}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
/* "Operations'" and "West's" (B9) */
function poss(s){return /s$/i.test(s)?s+"’":s+"’s"}

/* ---------------- statistics ---------------- */
function clean(a){var o=[];for(var i=0;i<a.length;i++){var v=a[i];if(v===v&&v!=null)o.push(v)}return o}
function sum(a){var s=0,c=0;for(var i=0;i<a.length;i++){var v=a[i];if(v!==v||v==null)continue;var y=v-c,t=s+y;c=(t-s)-y;s=t}return s}
function mean(a){var c=clean(a);return c.length?sum(c)/c.length:NaN}
function variance(a){var c=clean(a),n=c.length;if(n<2)return NaN;var m=sum(c)/n,s=0;for(var i=0;i<n;i++)s+=(c[i]-m)*(c[i]-m);return s/(n-1)}
function sd(a){return Math.sqrt(variance(a))}
function quantileSorted(s,p){var n=s.length;if(!n)return NaN;var h=(n-1)*p,lo=Math.floor(h),hi=Math.min(n-1,lo+1);return s[lo]+(h-lo)*(s[hi]-s[lo])}
function sortedCopy(a){var c=Float64Array.from(clean(a));c.sort();return c}
function quantile(a,p){return quantileSorted(sortedCopy(a),p)}
function median(a){return quantile(a,.5)}
/* Tukey fences; when the middle half is a single value (IQR 0), values more than 10 times the typical non-zero size away
   from the median are flagged instead (M15), so one typo in a column of ones is still found. */
function describe(a){
  var s=sortedCopy(a),n=s.length;if(!n)return {n:0};
  var total=sum(s),m=total/n,ss=0,neg=0,zero=0,i;
  for(i=0;i<n;i++){ss+=(s[i]-m)*(s[i]-m);if(s[i]<0)neg++;else if(s[i]===0)zero++}
  var q1=quantileSorted(s,.25),q3=quantileSorted(s,.75),iqr=q3-q1,loF=q1-1.5*iqr,hiF=q3+1.5*iqr,ol=0,oh=0,rule="tukey",med=quantileSorted(s,.5);
  if(iqr>0){for(i=0;i<n&&s[i]<loF;i++)ol++;for(i=n-1;i>=0&&s[i]>hiF;i--)oh++}
  else if(n>=8){
    var nz=[];for(i=0;i<n;i++)if(s[i]!==0)nz.push(Math.abs(s[i]));
    if(nz.length){nz.sort(function(x,y){return x-y});var typ=Math.max(quantileSorted(nz,.5),Math.abs(med)),band=10*typ;
      loF=med-band;hiF=med+band;rule="mad";for(i=0;i<n&&s[i]<loF;i++)ol++;for(i=n-1;i>=0&&s[i]>hiF;i--)oh++}
  }
  return {n:n,sum:total,mean:m,sd:n>1?Math.sqrt(ss/(n-1)):NaN,min:s[0],max:s[n-1],q1:q1,median:med,q3:q3,iqr:iqr,loFence:loF,hiFence:hiF,outLow:ol,outHigh:oh,fenceRule:rule,negatives:neg,zeros:zero,sorted:s};
}
function pearson(x,y){
  var n=0,sx=0,sy=0,i,a,b;for(i=0;i<x.length;i++){a=x[i];b=y[i];if(a===a&&b===b&&a!=null&&b!=null){n++;sx+=a;sy+=b}}
  if(n<3)return {r:NaN,n:n};var mx=sx/n,my=sy/n,sxx=0,syy=0,sxy=0;
  for(i=0;i<x.length;i++){a=x[i];b=y[i];if(a===a&&b===b&&a!=null&&b!=null){sxx+=(a-mx)*(a-mx);syy+=(b-my)*(b-my);sxy+=(a-mx)*(b-my)}}
  if(!sxx||!syy)return {r:NaN,n:n};
  var slope=sxy/sxx;return {r:Math.max(-1,Math.min(1,sxy/Math.sqrt(sxx*syy))),n:n,slope:slope,intercept:my-slope*mx,mx:mx,my:my};
}
function ranks(v){var n=v.length,o=new Array(n),r=new Float64Array(n),i=0,j,k;for(j=0;j<n;j++)o[j]=j;o.sort(function(a,b){return v[a]-v[b]});
  while(i<n){j=i;while(j+1<n&&v[o[j+1]]===v[o[i]])j++;var rk=(i+j)/2+1;for(k=i;k<=j;k++)r[o[k]]=rk;i=j+1}return r}
function spearman(x,y){var a=[],b=[];for(var i=0;i<x.length;i++)if(x[i]===x[i]&&y[i]===y[i]&&x[i]!=null&&y[i]!=null){a.push(x[i]);b.push(y[i])}
  if(a.length<3)return {r:NaN,n:a.length};var p=pearson(ranks(a),ranks(b));return {r:p.r,n:a.length}}
function linreg(y){var n=y.length,x=new Float64Array(n);for(var i=0;i<n;i++)x[i]=i;var p=pearson(x,Float64Array.from(y));return {slope:p.slope,intercept:p.intercept,r2:p.r*p.r,r:p.r}}
/* Theil-Sen line through (x, y): the median of all pairwise slopes; nulls and NaN are skipped. x defaults to 0..n-1. */
function theilSen(y,x){
  var X=[],Y=[],i,j;for(i=0;i<y.length;i++){var v=y[i];if(v!=null&&v===v){X.push(x?x[i]:i);Y.push(v)}}
  var n=X.length;if(n<2)return {slope:NaN,intercept:NaN,n:n};
  var sl=[],step=n>400?Math.ceil(n/400):1;
  for(i=0;i<n;i+=step)for(j=i+1;j<n;j+=step)if(X[j]!==X[i])sl.push((Y[j]-Y[i])/(X[j]-X[i]));
  sl.sort(function(a,b){return a-b});var slope=quantileSorted(sl,.5),res=[];
  for(i=0;i<n;i++)res.push(Y[i]-slope*X[i]);res.sort(function(a,b){return a-b});
  return {slope:slope,intercept:quantileSorted(res,.5),n:n};
}
function niceStep(raw){var p=Math.pow(10,Math.floor(Math.log10(raw))),f=raw/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p}
function histogram(d,ints){
  var s=d.sorted,n=s.length,lo=s[0],hi=s[n-1];
  if(d.iqr>0){lo=Math.max(lo,d.q1-3*d.iqr);hi=Math.min(hi,d.q3+3*d.iqr)}
  else if(d.fenceRule==="mad"&&(d.outLow||d.outHigh)){lo=Math.max(lo,d.loFence);hi=Math.min(hi,d.hiFence)}
  if(hi<=lo)return {edges:[lo,lo+1],counts:[n-countOut(s,lo,lo+1)],below:countBelow(s,lo),above:countAbove(s,lo+1)};
  var target=Math.max(6,Math.min(20,Math.ceil(Math.log2(n)+1))),step=niceStep((hi-lo)/target);
  if(ints&&step<1)step=1;
  var start=Math.floor(lo/step)*step,nb=Math.max(1,Math.ceil((hi-start)/step-1e-9));if(start+nb*step<=hi)nb++;
  var counts=new Array(nb).fill(0),edges=[],below=0,above=0,i;
  for(i=0;i<=nb;i++)edges.push(+(start+i*step).toPrecision(12));
  for(i=0;i<n;i++){var v=s[i];if(v<start){below++;continue}var b=Math.floor((v-start)/step+1e-9);if(b>=nb){if(v<=edges[nb]+1e-9)b=nb-1;else{above++;continue}}counts[b]++}
  return {edges:edges,counts:counts,below:below,above:above};
}
function countBelow(s,lo){var c=0;for(var i=0;i<s.length;i++)if(s[i]<lo)c++;return c}
function countAbove(s,hi){var c=0;for(var i=0;i<s.length;i++)if(s[i]>hi)c++;return c}
function countOut(s,lo,hi){return countBelow(s,lo)+countAbove(s,hi)}
/* group a measure by category codes; values null means count rows */
function groupBy(codes,k,values){
  var n=new Float64Array(k),s=new Float64Array(k),i,c,v;
  if(!values){for(i=0;i<codes.length;i++){c=codes[i];if(c>=0){n[c]++;s[c]++}}}
  else for(i=0;i<codes.length;i++){c=codes[i];v=values[i];if(c>=0&&v===v){n[c]++;s[c]+=v}}
  return {n:n,sum:s};
}
function topShare(vals,k){var s=vals.slice().sort(function(a,b){return b-a}),t=0,top=0;for(var i=0;i<s.length;i++){t+=s[i];if(i<k)top+=s[i]}return t?top/t:NaN}

/* ---------------- distributions and significance tests (sig.*) ---------------- */
function lgamma(x){
  var c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];
  var y=x,t=x+5.5;t-=(x+.5)*Math.log(t);var s=1.000000000190015;for(var j=0;j<6;j++)s+=c[j]/++y;return -t+Math.log(2.5066282746310005*s/x);
}
function betacf(a,b,x){
  var M=300,EPS=3e-14,FP=1e-300,qab=a+b,qap=a+1,qam=a-1,c=1,d=1-qab*x/qap,m,m2,aa,del,h;
  if(Math.abs(d)<FP)d=FP;d=1/d;h=d;
  for(m=1;m<=M;m++){m2=2*m;aa=m*(b-m)*x/((qam+m2)*(a+m2));d=1+aa*d;if(Math.abs(d)<FP)d=FP;c=1+aa/c;if(Math.abs(c)<FP)c=FP;d=1/d;h*=d*c;
    aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2));d=1+aa*d;if(Math.abs(d)<FP)d=FP;c=1+aa/c;if(Math.abs(c)<FP)c=FP;d=1/d;del=d*c;h*=del;if(Math.abs(del-1)<EPS)break}
  return h;
}
/* regularized incomplete beta I_x(a,b) */
function ibeta(x,a,b){
  if(x<=0)return 0;if(x>=1)return 1;
  var bt=Math.exp(lgamma(a+b)-lgamma(a)-lgamma(b)+a*Math.log(x)+b*Math.log(1-x));
  return x<(a+1)/(a+b+2)?bt*betacf(a,b,x)/a:1-bt*betacf(b,a,1-x)/b;
}
/* regularized upper incomplete gamma Q(a,x) */
function gammq(a,x){
  if(x<=0)return 1;var gln=lgamma(a),i;
  if(x<a+1){var ap=a,s=1/a,del=s;for(i=0;i<500;i++){ap++;del*=x/ap;s+=del;if(Math.abs(del)<Math.abs(s)*3e-14)break}return Math.max(0,1-s*Math.exp(-x+a*Math.log(x)-gln))}
  var b=x+1-a,c=1/1e-300,d=1/b,h=d,an;for(i=1;i<500;i++){an=-i*(i-a);b+=2;d=an*d+b;if(Math.abs(d)<1e-300)d=1e-300;c=b+an/c;if(Math.abs(c)<1e-300)c=1e-300;d=1/d;var dl=d*c;h*=dl;if(Math.abs(dl-1)<3e-14)break}
  return Math.min(1,Math.exp(-x+a*Math.log(x)-gln)*h);
}
function erfc(x){var z=Math.abs(x),t=1/(1+.5*z),r=t*Math.exp(-z*z-1.26551223+t*(1.00002368+t*(.37409196+t*(.09678418+t*(-.18628806+t*(.27886807+t*(-1.13520398+t*(1.48851587+t*(-.82215223+t*.17087277)))))))));return x>=0?r:2-r}
function normCdf(z){return .5*erfc(-z/Math.SQRT2)}
function normP2(z){return isFinite(z)?Math.min(1,erfc(Math.abs(z)/Math.SQRT2)):0} /* two-sided */
function tP2(t,df){if(!isFinite(t))return 0;if(!(df>0))return 1;return Math.min(1,ibeta(df/(df+t*t),df/2,.5))} /* two-sided */
function fP(F,d1,d2){if(!(F>0))return 1;if(!isFinite(F))return 0;return Math.min(1,ibeta(d2/(d2+d1*F),d2/2,d1/2))} /* upper tail */
function chi2P(x,k){if(!(x>0))return 1;if(!isFinite(x))return 0;return gammq(k/2,x/2)}

/* one-way ANOVA. groups: arrays of numbers, or {n, sum, ss} summaries (ss = sum of squares of the values).
   omega2 is the bias-corrected share of variation explained (reported as "explains X%"). */
function anova(groups){
  var k=0,N=0,T=0,ns=[],ms=[],ssw=0,i,j;
  for(i=0;i<groups.length;i++){var g=groups[i],n,s,q;
    if(Array.isArray(g)||ArrayBuffer.isView(g)){n=0;s=0;q=0;for(j=0;j<g.length;j++){var v=g[j];if(v===v&&v!=null){n++;s+=v;q+=v*v}}}else{n=g.n;s=g.sum;q=g.ss}
    if(!n)continue;k++;N+=n;T+=s;ns.push(n);ms.push(s/n);var w=q-s*s/n;ssw+=w>0?w:0}
  if(k<2||N<=k)return {F:NaN,p:1,omega2:0,eta2:0,k:k,n:N,dfB:k-1,dfW:N-k};
  var gm=T/N,ssb=0;for(i=0;i<k;i++)ssb+=ns[i]*(ms[i]-gm)*(ms[i]-gm);
  var dfB=k-1,dfW=N-k,msw=ssw/dfW,sst=ssb+ssw,F=msw>0?(ssb/dfB)/msw:(ssb>0?Infinity:NaN);
  var p=F===F?fP(F,dfB,dfW):1,om=sst+msw>0?(ssb-dfB*msw)/(sst+msw):0;
  return {F:F,p:p,omega2:Math.max(0,om),eta2:sst>0?ssb/sst:0,k:k,n:N,dfB:dfB,dfW:dfW,ssb:ssb,ssw:ssw};
}
/* Kruskal-Wallis H test with the tie correction. groups: arrays of numbers. */
function kruskal(groups){
  var all=[],gi=[],i,j,k=0;
  for(i=0;i<groups.length;i++){var g=groups[i],c=0;for(j=0;j<g.length;j++){var v=g[j];if(v===v&&v!=null){all.push(v);gi.push(k);c++}}if(c)k++}
  var N=all.length;if(k<2||N<=k)return {H:NaN,p:1,df:k-1,n:N};
  var r=ranks(all),R=new Float64Array(k),n=new Float64Array(k);for(i=0;i<N;i++){R[gi[i]]+=r[i];n[gi[i]]++}
  var H=0;for(i=0;i<k;i++)H+=R[i]*R[i]/n[i];H=12/(N*(N+1))*H-3*(N+1);
  var s=Float64Array.from(all).sort(),t=0;i=0;while(i<N){j=i;while(j+1<N&&s[j+1]===s[i])j++;var m=j-i+1;if(m>1)t+=m*m*m-m;i=j+1}
  var corr=1-t/(N*N*N-N);if(corr>0)H/=corr;
  return {H:H,p:chi2P(H,k-1),df:k-1,n:N};
}
/* two-sided p for a Pearson r on n pairs */
function corrP(r,n){if(!(n>2)||r!==r)return 1;if(Math.abs(r)>=1)return 0;return tP2(r*Math.sqrt((n-2)/(1-r*r)),n-2)}
/* chi-square test of independence. table: rows of counts. resid: adjusted standardized residuals. */
function chi2(table){
  var R=table.length,C=R?table[0].length:0,rs=new Float64Array(R),cs=new Float64Array(C),N=0,i,j;
  for(i=0;i<R;i++)for(j=0;j<C;j++){var v=+table[i][j]||0;rs[i]+=v;cs[j]+=v;N+=v}
  var rr=[],cc=[];for(i=0;i<R;i++)if(rs[i]>0)rr.push(i);for(j=0;j<C;j++)if(cs[j]>0)cc.push(j);
  var x=0,resid=[];for(i=0;i<R;i++){resid.push(new Array(C).fill(0))}
  if(rr.length<2||cc.length<2)return {chi2:0,df:0,p:1,resid:resid,cramerV:0,n:N};
  rr.forEach(function(i){cc.forEach(function(j){var e=rs[i]*cs[j]/N,o=+table[i][j]||0;x+=(o-e)*(o-e)/e;
    var den=Math.sqrt(e*(1-rs[i]/N)*(1-cs[j]/N));resid[i][j]=den>0?(o-e)/den:0})});
  var df=(rr.length-1)*(cc.length-1);
  return {chi2:x,df:df,p:chi2P(x,df),resid:resid,cramerV:Math.sqrt(x/(N*Math.min(rr.length-1,cc.length-1))),n:N};
}
/* two-proportion z test (pooled) */
function twoProp(x1,n1,x2,n2){
  if(!(n1>0&&n2>0))return {z:NaN,p:1,p1:NaN,p2:NaN,diff:NaN};
  var p1=x1/n1,p2=x2/n2,pp=(x1+x2)/(n1+n2),se=Math.sqrt(pp*(1-pp)*(1/n1+1/n2)),z=se>0?(p1-p2)/se:0;
  return {z:z,p:se>0?normP2(z):1,p1:p1,p2:p2,diff:p1-p2};
}
/* Mann-Kendall trend test (tie-corrected variance, continuity correction). Nulls are skipped. */
function mannKendall(y){
  var v=[],i,j;for(i=0;i<y.length;i++)if(y[i]!=null&&y[i]===y[i])v.push(y[i]);
  var n=v.length;if(n<3)return {S:0,z:0,p:1,tau:0,n:n};
  var S=0;for(i=0;i<n-1;i++)for(j=i+1;j<n;j++){var d=v[j]-v[i];S+=d>0?1:d<0?-1:0}
  var s=v.slice().sort(function(a,b){return a-b}),tie=0;i=0;while(i<n){j=i;while(j+1<n&&s[j+1]===s[i])j++;var t=j-i+1;if(t>1)tie+=t*(t-1)*(2*t+5);i=j+1}
  var vs=(n*(n-1)*(2*n+5)-tie)/18,z=vs>0?(S>0?(S-1)/Math.sqrt(vs):S<0?(S+1)/Math.sqrt(vs):0):0;
  return {S:S,z:z,p:normP2(z),tau:S/(n*(n-1)/2),n:n};
}
/* paired t test on differences d */
function pairedT(d){
  var c=clean(d),n=c.length;if(n<2)return {t:NaN,p:1,df:n-1,mean:n?c[0]:NaN,n:n};
  var m=sum(c)/n,v=0;for(var i=0;i<n;i++)v+=(c[i]-m)*(c[i]-m);v/=n-1;var se=Math.sqrt(v/n),t=se>0?m/se:(m!==0?Infinity:0);
  return {t:t,p:t===t?tP2(t,n-1):1,df:n-1,mean:m,n:n};
}
/* Benjamini-Hochberg adjusted p-values (q-values), in the input order. Non-finite p stay null.
   A candidate passes the false-discovery cut at level q when its adjusted value is below q. */
function bh(ps,q){
  var idx=[],i;for(i=0;i<ps.length;i++)if(ps[i]!=null&&isFinite(ps[i]))idx.push(i);
  var m=idx.length,out=new Array(ps.length).fill(null);if(!m)return out;
  idx.sort(function(a,b){return ps[a]-ps[b]});var prev=1;
  for(i=m-1;i>=0;i--){var v=Math.min(prev,ps[idx[i]]*m/(i+1));prev=v;out[idx[i]]=Math.min(1,v)}
  if(q!=null)out.pass=out.map(function(v){return v!=null&&v<q});
  return out;
}
/* FNV-1a hash of a string, as an unsigned 32-bit integer */
function hash(s){s=String(s);var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
/* seeded mulberry32: the same table always gets the same random stream, so reports are deterministic */
function rng(seed){var a=typeof seed==="number"?seed>>>0:hash(seed);return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
var sig={anova:anova,kruskal:kruskal,corr:corrP,chi2:chi2,twoProp:twoProp,mannKendall:mannKendall,pairedT:pairedT,bh:bh,rng:rng,hash:hash,
  normCdf:normCdf,normP2:normP2,tP2:tP2,fP:fP,chi2P:chi2P,ibeta:ibeta,gammq:gammq,lgamma:lgamma};

/* ---------------- change wording (B2) ---------------- */
/* describeChange(a, b, f, opts) -> {text, kind, value, phrase, up}
   a: the base (earlier) value, b: the new value, f: the fmt spec of the measure.
   kind 'pct'      both values > 0: value is the percent change, text "+12%"
   kind 'pts'      percent measures (f.t 'percent' or 'share', or opts.points): value is the change in points, text "+1.4 pts"
   kind 'fromZero' a = 0: value is b, text "from 0"
   kind 'signFlip' a and b on opposite sides of 0: value is b - a
   kind 'abs'      anything else (both negative, a falling to 0, no change): value is b - a
   phrase is a verb phrase for after the subject: "rose 12%", "went from 0 to $100", "turned from a loss of $100 to a gain of $50",
   "stayed negative, with the loss widening from $100 to $200". opts.money (or a currency measure) enables loss/gain wording. */
function describeChange(a,b,f,o){
  f=f||{};o=o||{};var F=function(v){return fmt(v,f)},money=o.money!=null?!!o.money:f.t==="currency";
  if(a==null||b==null||!isFinite(a)||!isFinite(b))return {text:"n/a",kind:"abs",value:NaN,phrase:"could not be compared",up:null};
  var d=b-a;
  if(f.t==="percent"||f.t==="share"||o.points){
    var pts=strip(Math.abs(d).toFixed(1)),w=pts==="1"?"point":"points";
    if(pts==="0")return {text:"0 pts",kind:"pts",value:d,phrase:"was unchanged at "+F(b),up:null};
    return {text:(d>0?"+":"-")+pts+" pts",kind:"pts",value:d,phrase:(d>0?"rose ":"fell ")+pts+" "+w+" to "+F(b),up:d>0,amount:pts+" "+w};
  }
  if(a>0&&b>0){
    var v=100*d/a,p=pct(Math.abs(v));
    if(!/[1-9]/.test(p))return {text:"0%",kind:"pct",value:v,phrase:"was about unchanged at "+F(b),up:null,amount:"0%"};
    return {text:(v>0?"+":"-")+p,kind:"pct",value:v,phrase:(v>0?"rose ":"fell ")+p+" to "+F(b),up:v>0,amount:p};
  }
  if(a===0&&b===0)return {text:"0",kind:"abs",value:0,phrase:"stayed at 0",up:null};
  if(a===0)return {text:"from 0",kind:"fromZero",value:b,phrase:"went from 0 to "+F(b),up:b>0};
  var ds=(d>0?"+":"")+F(d);
  if((a<0&&b>0)||(a>0&&b<0)){
    var ph=money?(a<0?"turned from a loss of "+F(-a)+" to a gain of "+F(b):"turned from a gain of "+F(a)+" to a loss of "+F(-b)):"went from "+F(a)+" to "+F(b);
    return {text:ds,kind:"signFlip",value:d,phrase:ph,up:b>a};
  }
  if(a<0&&b<0){
    var wid=Math.abs(b)>Math.abs(a);
    return {text:ds,kind:"abs",value:d,phrase:money?"stayed negative, with the loss "+(wid?"widening":"narrowing")+" from "+F(-a)+" to "+F(-b):(d>0?"rose":"fell")+" from "+F(a)+" to "+F(b),up:d>0};
  }
  /* one side is 0 */
  return {text:ds,kind:"abs",value:d,phrase:(d>0?"rose":"fell")+" from "+F(a)+" to "+F(b),up:d>0};
}

/* ---------------- time buckets ---------------- */
function ymd(t){var d=new Date(t);return [d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()]}
/* phase (weeks only): days to shift so weeks start on the data's own weekday; 0 = weeks start on Monday */
function bucketIndex(t,g,phase){var d;
  if(g==="day")return Math.floor(t/DAY);if(g==="week")return Math.floor((Math.floor(t/DAY)+3-(phase||0))/7);
  d=new Date(t);var y=d.getUTCFullYear(),m=d.getUTCMonth();
  return g==="month"?y*12+m:g==="quarter"?y*4+Math.floor(m/3):y;
}
function bucketStart(b,g,phase){return g==="day"?b*DAY:g==="week"?(b*7-3+(phase||0))*DAY:g==="month"?Date.UTC(Math.floor(b/12),b%12,1):g==="quarter"?Date.UTC(Math.floor(b/4),(b%4)*3,1):Date.UTC(b,0,1)}
function bucketLabel(b,g,short,phase){
  if(g==="year")return String(b);if(g==="quarter")return "Q"+(b%4+1)+" "+Math.floor(b/4);
  if(g==="month")return MONTHS[b%12]+" "+(short?"’"+String(Math.floor(b/12)).slice(2):Math.floor(b/12));
  var p=ymd(bucketStart(b,g,phase));return (g==="week"&&!short?"week of ":"")+MONTHS[p[1]]+" "+p[2];
}
/* the legacy span-based buckets (v1). analyze() now uses EA.time.model; this stays for old callers and tests. */
function timeBuckets(vals){
  var lo=Infinity,hi=-Infinity,i,v,n=0;for(i=0;i<vals.length;i++){v=vals[i];if(v===v){n++;if(v<lo)lo=v;if(v>hi)hi=v}}
  if(!n||hi===lo)return null;
  var span=(hi-lo)/DAY,g=span>365*6?"year":span>365*2.2?"quarter":span>75?"month":span>21?"week":"day";
  var b0=bucketIndex(lo,g),b1=bucketIndex(hi,g),k=b1-b0+1;if(k<2||k>400)return null;
  var idx=new Int32Array(vals.length).fill(-1);for(i=0;i<vals.length;i++){v=vals[i];if(v===v)idx[i]=bucketIndex(v,g)-b0}
  var labels=[],short=[],partial=new Array(k).fill(false);
  for(i=0;i<k;i++){labels.push(bucketLabel(b0+i,g));short.push(bucketLabel(b0+i,g,true))}
  var dset=new Set();for(i=0;i<vals.length;i++){v=vals[i];if(v===v)dset.add(Math.floor(v/DAY))}
  if(g!=="day"&&dset.size>k*2){
    var s0=bucketStart(b0,g),e0=bucketStart(b0+1,g),s1=bucketStart(b1,g),e1=bucketStart(b1+1,g);
    if((e0-lo)/(e0-s0)<.8)partial[0]=true;
    if((hi+DAY-s1)/(e1-s1)<.8)partial[k-1]=true;
  }
  return {g:g,k:k,idx:idx,labels:labels,short:short,partial:partial,min:lo,max:hi,b0:b0};
}
function dateLabel(t){var p=ymd(t);return MONTHS[p[1]]+" "+p[2]+", "+p[0]}

/* ---------------- findings engine helpers ---------------- */
/* averaged, not summed (B5). Matched on the name with any parenthetical removed, so "Units sold (last 90 days)" is a sum. */
var AVG_HINT=/price|rate\b|score|rating|\bage\b|days|\bavg|average|mean|pct|percent|ratio|margin|temp|duration|\btime\b|length|height|speed|index|rank|level|satisf|nps|latitude|longitude|share|\bper\b|tenure|csat|grade|^(adj\.?\s*)?(open|high|low|close)$|\badj\.?\s*close\b|msrp|list price|\bunit\s*(cost|price)\b|cost per|\beach\b|balance|\bbal\b|stock level|\bapr\b|\byield\b|\bfare\b|\bprob\b|probability|likelihood|delivery days|\w\.?\s*\/\s*\w/i;
var PRIMARY_HINT=/revenue|sales|amount|total|income|turnover|gmv|spend|cost|profit|value|volume|qty|quantity|units|budget|donation|payment/i;
/* per-unit or level columns that are never the primary total */
var PER_UNIT=/\bunit\s*(cost|price)\b|\bper\b|\beach\b|\bavg\b|average|price|msrp|^(adj\.?\s*)?(open|high|low|close)$|\brate\b|cost per|balance|\bbal\b|stock level|\w\.?\s*\/\s*\w/i;
function hintName(name){return String(name).replace(/\s*\([^)]*\)/g," ").replace(/[_]+/g," ").replace(/\s+/g," ").trim()}
function colFmt(c){return c.type==="currency"?{t:"currency",sym:c.sym}:c.type==="percent"?{t:"percent"}:c.type==="duration"?{t:"duration"}:{t:"number"}}
/* counts and volumes: small whole numbers here are quantities to add up, not a rating scale (C1/R2) */
var QTY_HINT=/\b(units?|qty|qtys|quantity|quantities|orders?|items?|tickets?|visits?|sold|count|pcs|pieces|sessions?|clicks?|conversions?|transactions?|bookings?|calls?|menge|anzahl|cantidad|quantité|quantite)\b/i;
function defaultAgg(c){
  var nm=hintName(c.name);
  if(c.level||c.type==="percent"||c.type==="duration"||AVG_HINT.test(nm))return "avg";
  if(c.type==="number"&&c.ints&&c.stats&&c.stats.min>=0&&c.stats.max<=10&&c.distinct<=11&&!c.scale&&!QTY_HINT.test(nm))return "avg";
  return "sum";
}
function smallNote(n){return n<30?"Based on only "+n+" "+(n===1?"row":"rows")+", so treat this as indicative.":null}
function dir(x,up,down){return x>=0?up:down}

EA.stats={say:function(m){SAY=m||{};if(!m){TITLES={};SPELL=false}},titles:function(m){TITLES=m||{};SPELL=true},SCALES:SCALES,SCALE_WORD:SCALE_WORD,MONTHS:MONTHS,DAYS:DAYS,DAY:DAY,strip:strip,sig3:sig3,compact:compact,pct:pct,fmt:fmt,duration:duration,nice:nice,ph:ph,isPlural:isPlural,oddName:oddName,avgOf:avgOf,lc:lc,cap:cap,poss:poss,
  clean:clean,sum:sum,mean:mean,variance:variance,sd:sd,quantileSorted:quantileSorted,sortedCopy:sortedCopy,quantile:quantile,median:median,describe:describe,
  pearson:pearson,ranks:ranks,spearman:spearman,linreg:linreg,theilSen:theilSen,niceStep:niceStep,histogram:histogram,groupBy:groupBy,topShare:topShare,
  sig:sig,describeChange:describeChange,
  ymd:ymd,bucketIndex:bucketIndex,bucketStart:bucketStart,bucketLabel:bucketLabel,timeBuckets:timeBuckets,dateLabel:dateLabel,
  AVG_HINT:AVG_HINT,PRIMARY_HINT:PRIMARY_HINT,QTY_HINT:QTY_HINT,PER_UNIT:PER_UNIT,hintName:hintName,colFmt:colFmt,defaultAgg:defaultAgg,smallNote:smallNote,dir:dir};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
