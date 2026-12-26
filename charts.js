/* Skive A drawing: every chart, export page and slide is drawn here on canvas,
   so what is on screen and what is saved come from the same code.
   THEMES below is the single source of the theme colors. index.html mirrors them as CSS variables
   (app.js copies desk, paper, ink, mute, rule, neutral, accent and soft at run time). Contrast is
   checked by tests/contrast.test.js: text pairs at least 4.5:1, data marks at least 3:1. */
(function(root){
"use strict";
var E=root.Engine;
function fmt(v,f){return E.fmt(v,f)}
function pct(v){return E.pct(v)}

/* ---------------- theme tokens (WP-D, 2026-12-14) ----------------
   neg      negative bars (columns, waterfall falls), a darker step of neutral
   onAccent text on an accent fill (buttons) */
var THEMES={
  ledger:{name:"Ledger",desk:"#e3e2dc",paper:"#fbfbf8",ink:"#16191d",mute:"#5b6065",rule:"#d9d8d1",neutral:"#8b9097",accent:"#c23b22",soft:"#f7e4dd",neg:"#5c6066",onAccent:"#ffffff",dark:false},
  harbor:{name:"Harbor",desk:"#dde5ea",paper:"#ffffff",ink:"#0f2437",mute:"#4f616d",rule:"#d5dde3",neutral:"#85929b",accent:"#0b7d86",soft:"#dce8ef",neg:"#566673",onAccent:"#ffffff",dark:false},
  graphite:{name:"Graphite",desk:"#0d0e10",paper:"#191b1f",ink:"#f0eee8",mute:"#a0a3a9",rule:"#33363c",neutral:"#686c75",accent:"#f0b23c",soft:"#3a3220",neg:"#9ea0a3",onAccent:"#16191d",dark:true},
  plum:{name:"Plum",desk:"#e5dde5",paper:"#fbf8fa",ink:"#2a1730",mute:"#685b6d",rule:"#ddd3dd",neutral:"#968999",accent:"#8f2d7a",soft:"#f1deeb",neg:"#6b5b6f",onAccent:"#ffffff",dark:false}
};
/* "Light export": the palette a dark theme prints with. Not a picker theme, so it is kept out of THEMES. */
var LIGHT={
  graphite:{name:"Graphite (light export)",desk:"#e6e6e3",paper:"#ffffff",ink:"#191b1f",mute:"#575b62",rule:"#dcdcd8",neutral:"#878b92",accent:"#946000",soft:"#f6ecd9",neg:"#5b5e64",onAccent:"#ffffff",dark:false}
};
var TOKENS=["desk","paper","ink","mute","rule","neutral","accent","soft","neg","onAccent"];
/* the theme an export is drawn in: R.lightExport (or R.light) swaps a dark theme for its light palette */
function kitTokens(R){var t=R&&R.kit&&R.kit.tokens;if(!t||typeof t!=="object")return null;for(var i=0;i<TOKENS.length;i++)if(!/^#[0-9a-f]{6}$/i.test(t[TOKENS[i]]||""))return null;return t}
/* a brand kit's tokens win (light only); otherwise the picked theme */
function themeOf(R){var k=kitTokens(R);if(k)return k;var th=THEMES[R&&R.theme]||THEMES.ledger;if(R&&(R.lightExport||R.light)&&th.dark)th=LIGHT[R.theme]||THEMES.ledger;return th}
/* scatter and strip dots: alpha of ink, high enough that a single dot clears 3:1 */
function dotAlpha(th,n){return th.dark?(n>300?.5:.62):(n>300?.4:.52)}

var SERIF='"Spectral","Iowan Old Style",Georgia,serif',SANS='"IBM Plex Sans","Helvetica Neue",Arial,sans-serif',MONO='"IBM Plex Mono",ui-monospace,Menlo,monospace';
var MINPX=0; /* on screen (u < 1.5) no chart text is drawn under 13 CSS px */
function F(ctx,w,size,fam){if(fam===SERIF){w=500;size=Math.round(size*.84)}else if(fam===MONO)size=size*.96;if(size<MINPX)size=MINPX;ctx.font=w+" "+(Math.round(size*100)/100)+"px "+fam}

/* ---------------- text helpers ---------------- */
var SEG=null;try{if(typeof Intl!=="undefined"&&Intl.Segmenter)SEG=new Intl.Segmenter("en",{granularity:"grapheme"})}catch(e){SEG=null}
/* user-perceived characters, so truncation never splits an emoji, a flag or a combining mark */
function graphemes(s){s=String(s);if(SEG){var o=[],it=SEG.segment(s)[Symbol.iterator](),r;while(!(r=it.next()).done)o.push(r.value.segment);return o}return Array.from(s)}
function ell(ctx,t,maxW){t=String(t);if(ctx.measureText(t).width<=maxW)return t;var g=graphemes(t),lo=0,hi=g.length;
  while(lo<hi){var m=(lo+hi+1)>>1;if(ctx.measureText(g.slice(0,m).join("")+"…").width<=maxW)lo=m;else hi=m-1}
  return g.slice(0,lo).join("").replace(/\s+$/,"")+"…"}
var RTL_CH=/[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
/* true when the first strong character is Hebrew or Arabic */
function isRTL(s){var m=/[A-Za-zÀ-ʯͰ-ϿЀ-ӿ֐-ࣿיִ-﷿ﹰ-ﻼ]/.exec(String(s));return !!(m&&RTL_CH.test(m[0]))}
function txt(ctx,s,x,y){s=String(s);if(isRTL(s)){var d=ctx.direction;ctx.direction="rtl";ctx.fillText(s,x,y);ctx.direction=d}else ctx.fillText(s,x,y)}
/* text with a paper halo, so lines behind it never strike it through */
function halo(ctx,s,x,y,th,u){s=String(s);var d=ctx.direction;if(isRTL(s))ctx.direction="rtl";ctx.save();ctx.strokeStyle=th.paper;ctx.lineWidth=3.5*u;ctx.lineJoin="round";ctx.strokeText(s,x,y);ctx.restore();ctx.fillText(s,x,y);ctx.direction=d}
/* text on a small paper box: for value labels a dashed reference line may cross */
function boxed(ctx,s,x,y,th,u){s=String(s);var w=ctx.measureText(s).width,z=parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)[1]),a=ctx.textAlign,l=a==="right"||a==="end"?x-w:a==="center"?x-w/2:x,f=ctx.fillStyle;
  ctx.fillStyle=th.paper;ctx.fillRect(l-2*u,y-z*.8,w+4*u,z*1.05);ctx.fillStyle=f;txt(ctx,s,x,y)}
function wrap(ctx,text,maxW){var out=[];String(text==null?"":text).split("\n").forEach(function(par){var words=par.split(/\s+/),line="";words.forEach(function(w){var t=line?line+" "+w:w;if(ctx.measureText(t).width<=maxW||!line)line=t;else{out.push(line);line=w}});out.push(line)});return out}
/* wrap to at most n lines; the last kept line ends with an ellipsis when text was cut; long words are cut too */
function wrapN(ctx,text,maxW,n){var L=wrap(ctx,text,maxW),cut=L.length>n;L=L.slice(0,n);if(cut)L[n-1]=ell(ctx,L[n-1]+" …",maxW);return L.map(function(l){return ell(ctx,l,maxW)})}
/* draws wrapped text, returns the y after the last line */
function para(ctx,text,x,y,maxW,lh,maxLines){var L=wrap(ctx,text,maxW);if(maxLines&&L.length>maxLines){L=L.slice(0,maxLines);L[maxLines-1]=ell(ctx,L[maxLines-1]+" …",maxW)}L.forEach(function(l,i){txt(ctx,ell(ctx,l,maxW),x,y+i*lh)});return y+L.length*lh}
function ease(t){return 1-Math.pow(1-Math.min(1,Math.max(0,t)),3)}
function alpha(hex,a){var n=parseInt(hex.slice(1),16);return "rgba("+(n>>16)+","+(n>>8&255)+","+(n&255)+","+a+")"}
function rgbOf(h){var n=parseInt(h.slice(1),16);return [n>>16,n>>8&255,n&255]}
function mixHex(a,b,k){a=rgbOf(a);b=rgbOf(b);return "#"+[0,1,2].map(function(i){return ("0"+Math.round(a[i]+(b[i]-a[i])*k).toString(16)).slice(-2)}).join("")}
function lum(h){return rgbOf(h).map(function(c){c/=255;return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4)}).reduce(function(s,c,i){return s+c*[.2126,.7152,.0722][i]},0)}
function contrast(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function fin(v){return typeof v==="number"&&isFinite(v)}

/* ---------------- readability rules (shared by the page, deriveTheme and tests/contrast.test.js) ----------------
   [foreground token, background token, what it is, optional]. Text pairs need 4.5:1, data marks 3:1.
   Optional pairs are checked only when the theme has both tokens (brand kits do; the built-in themes do not). */
var CHECKS={
  text:[["ink","paper","body text"],["mute","paper","axis and label text"],["mute","desk","privacy line and sample tag on the desk"],["mute","soft","caveat and check text on soft"],["ink","soft","AI note text"],
    ["accent","paper","accent kicker text"],["onAccent","accent","button text on the accent"],["paper","ink","tooltip and dock text"],["neg","paper","(also used for value text near negative bars)"],
    ["onBrand","brand","text on the cover band",1]],
  mark:[["neutral","paper","ordinary bars"],["accent","paper","highlighted bars and the line"],["mute","paper","'All other' outline, whiskers, leader lines"],["neg","paper","negative bars"],["ink","paper","waterfall totals and median lines"],["accent","desk","accent dot on the desk"]],
  TEXT:4.5,MARK:3
};
/* every failing pair of a theme, plus the single-dot and heatmap rules; [] when it is readable */
function auditTheme(th){var bad=[];
  function pair(q,need){var a=th[q[0]],b=th[q[1]];if(q[3]&&(!a||!b))return;var r=/^#[0-9a-f]{6}$/i.test(a||"")&&/^#[0-9a-f]{6}$/i.test(b||"")?contrast(a,b):0;if(r<need)bad.push(q[0]+" on "+q[1]+" "+r.toFixed(2)+" < "+need)}
  CHECKS.text.forEach(function(q){pair(q,CHECKS.TEXT)});CHECKS.mark.forEach(function(q){pair(q,CHECKS.MARK)});if(bad.length)return bad;
  var d=rgbOf(th.ink),p=rgbOf(th.paper),a=dotAlpha(th,10),dot="#"+[0,1,2].map(function(i){return ("0"+Math.round(d[i]*a+p[i]*(1-a)).toString(16)).slice(-2)}).join("");
  if(contrast(dot,th.paper)<3)bad.push("single dot "+contrast(dot,th.paper).toFixed(2)+" < 3");
  for(var k=.06;k<=.84+1e-9;k+=.02){var f=heatFill(th,k);if(Math.max(contrast(th.ink,f),contrast(th.paper,f))<4.5){bad.push("heat cell text at "+k.toFixed(2));break}}
  if(contrast(mixHex(th.paper,th.accent,.84),th.paper)<3)bad.push("darkest heat cell < 3");
  return bad}

/* ---------------- brand colors (OKLCH, no library) ---------------- */
function toLin(c){c/=255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)}
function toGam(c){c=c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055;return c*255}
/* hex -> [L, C, h in degrees] */
function oklch(hex){var c=rgbOf(hex),r=toLin(c[0]),g=toLin(c[1]),b=toLin(c[2]);
  var l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  var L=.2104542553*l+.793617785*m-.0040720468*s,A=1.9779984951*l-2.428592205*m+.4505937099*s,B=.0259040371*l+.7827717662*m-.808675766*s,h=Math.atan2(B,A)*180/Math.PI;
  return [L,Math.sqrt(A*A+B*B),h<0?h+360:h]}
/* [L, C, h] -> linear sRGB (may be out of gamut) */
function lchLin(L,C,h){var A=C*Math.cos(h*Math.PI/180),B=C*Math.sin(h*Math.PI/180);
  var l=Math.pow(L+.3963377774*A+.2158037573*B,3),m=Math.pow(L-.1055613458*A-.0638541728*B,3),s=Math.pow(L-.0894841775*A-1.291485548*B,3);
  return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s]}
function inGamut(v){return v[0]>=-1e-4&&v[0]<=1.0001&&v[1]>=-1e-4&&v[1]<=1.0001&&v[2]>=-1e-4&&v[2]<=1.0001}
/* [L, C, h] -> hex; out-of-gamut colors keep L and h and lose chroma until they fit */
function lchHex(L,C,h){L=Math.max(0,Math.min(1,L));var v=lchLin(L,C,h);
  if(!inGamut(v)){var lo=0,hi=C;for(var i=0;i<24;i++){var mid=(lo+hi)/2;if(inGamut(lchLin(L,mid,h)))lo=mid;else hi=mid}v=lchLin(L,lo,h)}
  return "#"+v.map(function(c){return ("0"+Math.round(Math.max(0,Math.min(255,toGam(Math.max(0,Math.min(1,c)))))).toString(16)).slice(-2)}).join("")}
function normHex(s){s=String(s==null?"":s).trim().toLowerCase();if(/^#?[0-9a-f]{3}$/.test(s))s=s.replace(/^#?(.)(.)(.)$/,"#$1$1$2$2$3$3");if(/^[0-9a-f]{6}$/.test(s))s="#"+s;return /^#[0-9a-f]{6}$/.test(s)?s:null}
/* a plain color word for notes and swatches ("teal", "navy", "gold") */
function colorName(hex){hex=normHex(hex);if(!hex)return "color";var o=oklch(hex),L=o[0],C=o[1],h=o[2];
  if(C<.035)return L>.985?"white":L>.82?"light gray":L<.12?"black":L<.32?"charcoal":"gray";
  function pick(n,dark,light){return L<.42&&dark?dark:L>.84&&C<.1&&light?light:n}
  if(h<40||h>=345)return pick("red","maroon","pink");if(h<70)return L<.56&&C<.16?"brown":pick("orange","brown","peach");if(h<95)return pick("gold","bronze","sand");
  if(h<122)return pick("yellow","olive","pale yellow");if(h<165)return pick("green","forest green","lime");if(h<220)return pick("teal","deep teal","aqua");
  if(h<275)return pick("blue","navy","sky blue");if(h<315)return pick("purple","deep purple","lavender");return pick("magenta","plum","pink")}
/* lower lightness (hue held) until ok(hex) passes */
function deepen(L,C,h,ok){for(var i=0;i<220&&L>0;i++){var x=lchHex(L,C,h);if(ok(x))return x;L-=.005}return lchHex(0,0,h)}
/* one brand color in, a full light theme out. tokens.brand is the exact input (decoration only: accent bars, cover band);
   tokens.accent is the readable version for text and highlighted marks. notes say in plain words what was adjusted. */
function deriveTheme(o){
  o=o||{};var brand=normHex(o.brand),sec=normHex(o.secondary),notes=[],ok=true;
  if(!brand){ok=false;notes.push("That is not a color code. Use six hex digits, like #0b7d86. Ledger red is shown until then.");brand="#c23b22"}
  var b=oklch(brand),L0=b[0],C0=b[1],h=b[2],tc=function(k,mx){return Math.min(mx,C0*k)};
  var paper=lchHex(.988,tc(.05,.005),h),desk=lchHex(.915,tc(.1,.012),h),ink=lchHex(.215,tc(.2,.03),h),rule=lchHex(.885,tc(.1,.012),h),soft=lchHex(.955,tc(.35,.035),h);
  var mute=deepen(.49,tc(.15,.025),h,function(x){return contrast(x,paper)>=4.5&&contrast(x,desk)>=4.5&&contrast(x,soft)>=4.5});
  var neutral=deepen(.66,tc(.12,.02),h,function(x){return contrast(x,paper)>=3});
  var neg=deepen(.47,tc(.12,.02),h,function(x){return contrast(x,paper)>=4.5});
  var start=lchHex(L0,C0,h),accent=deepen(L0,C0,h,function(x){return contrast(x,paper)>=4.5&&contrast(x,desk)>=3&&contrast(mixHex(paper,x,.84),paper)>=3});
  var onAccent=contrast("#ffffff",accent)>=4.5?"#ffffff":ink;
  var onBrand=contrast("#ffffff",brand)>=4.5?"#ffffff":contrast(ink,brand)>=4.5?ink:"#000000";
  var T={name:o.name?String(o.name).slice(0,40):"Your brand",desk:desk,paper:paper,ink:ink,mute:mute,rule:rule,neutral:neutral,accent:accent,soft:soft,neg:neg,onAccent:onAccent,brand:brand,onBrand:onBrand,dark:false};
  if(sec)T.brand2=sec;
  /* plain-English notes */
  var nm=colorName(brand),a=oklch(accent),dL=L0-a[0];
  if(!ok){}else if(accent===brand||accent===start&&dL<.002)notes.push("Your "+nm+" is used exactly as given, on the cover band, accent bars, labels and highlighted bars. It is dark enough to read as text.");
  else if(dL<.12)notes.push("Your "+nm+" is used exactly on the cover band and accent bars. Headlines and highlighted bars use a slightly deeper "+nm+" so they stay readable.");
  else{var an=colorName(accent);notes.push("Your "+nm+" is used exactly on the cover band and accent bars. It is too light to read as text, so headlines and highlighted bars use a deeper "+(an===nm?nm:an)+(C0<.035?".":" made from the same hue."))}
  if(ok&&C0<.035)notes.push("Your color is close to gray, so highlighted bars stand out less than they would with a stronger color.");
  else if(ok&&L0<.3)notes.push("Your "+nm+" is very dark, so highlighted bars look close to the text color.");
  if(ok&&C0>=.08&&(h<40||h>=345))notes.push("Highlighted bars use your "+nm+" to mark the main point. Here it does not mean a loss.");
  if(ok&&onBrand!=="#ffffff")notes.push("Text on the cover band is dark, so it stays readable on your "+nm+".");
  if(sec)notes.push("Your second color, "+colorName(sec)+", is used only on decoration, never on charts.");
  return {tokens:T,notes:notes,ok:ok};
}
/* a 2D context for measuring outside a draw (page heights); falls back to a width estimate */
var MEAS=null;
function measurer(){if(MEAS)return MEAS;
  try{var d=root.document,c=d&&d.createElement&&d.createElement("canvas"),x=c&&c.getContext&&c.getContext("2d");if(x&&typeof x.measureText("ab").width==="number"){MEAS=x;return x}}catch(e){}
  MEAS={font:"12px sans-serif",measureText:function(s){var m=/(\d+(?:\.\d+)?)px/.exec(this.font),z=m?+m[1]:12;return {width:graphemes(s).length*z*.56}}};return MEAS}

/* ---------------- numbers on axes ---------------- */
var NUMERIC={number:1,currency:1,count:1,percent:1,share:1};
function grp(s){var p=String(s).split(".");p[0]=p[0].replace(/\B(?=(\d{3})+(?!\d))/g,",");return p.join(".")}
function fixedNum(a,dp){var p=a.toFixed(dp).split(".");p[0]=grp(p[0]);return p.join(".")}
/* one number with fixed decimals and an optional K/M/B divisor, in the style of Engine.fmt */
function numLabel(v,f,dp,div){
  if(v==null||isNaN(v))return "n/a";f=f||{};var t=f.t||"number",a=Math.abs(v),body=a===0?"0":fixedNum(a/div,dp),neg=v<0&&/[1-9]/.test(body)?"-":"";
  if(a!==0){var dv=(div||1)*({k:1e3,m:1e6,bn:1e9}[f.scale]||1);body+=dv>=1e12?(dv>1e12?"KT":"T"):dv===1e9?"B":dv===1e6?"M":dv===1e3?"K":""}
  if(t==="share"||t==="percent")return neg+body+"%";
  if(t==="currency")return neg+(f.sym||"$")+body;
  return neg+body;
}
function divFor(mx,t){if(t==="share"||t==="percent")return 1;if(mx<(t==="count"?1e5:1e4))return 1;return mx>=1e9?1e9:mx>=1e6?1e6:1e3}
function stepDp(step){var dp=Math.max(0,-Math.floor(Math.log10(step)+1e-9)),lim=dp+3;while(dp<lim&&Math.abs(Math.round(step*Math.pow(10,dp))-step*Math.pow(10,dp))>1e-6*Math.pow(10,dp))dp++;return dp}
function uniq(a){var s={};for(var i=0;i<a.length;i++){if(s[a[i]])return false;s[a[i]]=1}return true}
/* labels for a whole axis: one precision from the tick step, more until every label is distinct (C1) */
function fmtAxis(tk,f){
  f=f||{};var t=f.t||"number",n=tk.length,i;if(!n)return [];
  if(!NUMERIC[t]){var o=tk.map(function(v){return fmt(v,f)});if(uniq(o))return o;f={t:"number"};t="number"}
  var step=Infinity,mx=0;for(i=0;i<n;i++){mx=Math.max(mx,Math.abs(tk[i]));if(i&&tk[i]!==tk[i-1])step=Math.min(step,Math.abs(tk[i]-tk[i-1]))}
  if(!(step>0&&step<Infinity))step=mx||1;
  var div=divFor(mx,t),dp=stepDp(step/div);
  if(div>1&&dp>1){div=1;dp=stepDp(step)} /* 100,025 reads better than 100.03K */
  var out=[];for(var k=0;k<10;k++){out=tk.map(function(v){return numLabel(v,f,dp,div)});if(uniq(out))return out;dp++}
  return out;
}
/* two labels (line endpoints, before/after) with enough precision to differ when the values differ */
/* the number a label shows ("$30.4K" -> 30400) */
function labelValue(s){var m=/(-?)[^0-9.-]*([0-9][0-9,]*(?:\.[0-9]+)?)\s*([KMB])?/.exec(String(s));if(!m)return NaN;var v=parseFloat(m[2].replace(/,/g,""))*(m[3]==="B"?1e9:m[3]==="M"?1e6:m[3]==="K"?1e3:1);return m[1]?-v:v}
function fmtPair(a,b,f){
  var la=fmt(a,f),lb=fmt(b,f),t=(f&&f.t)||"number";if(a===b||!fin(a)||!fin(b)||!NUMERIC[t])return [la,lb];
  /* keep the normal format unless it hides the change: equal labels, or rounding off by more than a fifth of the difference */
  var dd=Math.abs(a-b);if(la!==lb&&Math.abs(labelValue(la)-a)<=dd*.2&&Math.abs(labelValue(lb)-b)<=dd*.2)return [la,lb];
  var d=Math.abs(a-b),mx=Math.max(Math.abs(a),Math.abs(b)),div=divFor(mx,t),dp=Math.max(0,-Math.floor(Math.log10(d/div)+1e-9));
  if(div>1&&dp>1){div=1;dp=Math.max(0,-Math.floor(Math.log10(d)+1e-9))}
  for(var k=0;k<10;k++){la=numLabel(a,f,dp,div);lb=numLabel(b,f,dp,div);if(la!==lb)break;dp++}
  return [la,lb];
}
/* a snapshot KPI (open pipeline, inventory value) carries its own text, the same figure its finding quotes */
function kval(k){return k&&k.snapshot&&typeof k.text==="string"&&k.text?k.text:fmt(k.value,k.fmt)}
function signed(v,f){var s=fmt(v,f);return v>0?"+"+s:s}
/* evenly spaced ticks; int:true keeps count axes on whole numbers */
function ticks(lo,hi,n,int){if(!(hi>lo))hi=lo+1;var step=E.niceStep((hi-lo)/Math.max(1,n));if(int){if(step<1)step=1;else if(step===2.5)step=2}
  var a=Math.floor(lo/step+1e-9)*step,b=Math.ceil(hi/step-1e-9)*step,t=[];for(var v=a;v<=b+step*1e-6;v+=step)t.push(+v.toPrecision(12));return t}
/* how many y ticks a plot height allows (at least 26 units apart) */
function nY(B,u,want,used){return Math.max(1,Math.min(want,Math.floor((B.h-used*u)/(26*u))))}
function p10(e){return +("1e"+e)}
/* log ticks: powers of ten, or 1-2-5 steps when the span is short; the domain is the first and last tick */
function logTicks(lo,hi){
  var a=Math.floor(Math.log10(lo)+1e-9),b=Math.ceil(Math.log10(hi)-1e-9),t=[],e;if(b<=a)b=a+1;
  if(b-a<=3){for(e=a;e<=b;e++)[1,2,5].forEach(function(m){var v=+(m*p10(e)).toPrecision(12);if(v<=p10(b))t.push(v)});
    var lo2=t.filter(function(v){return v<=lo*1.0001}).pop(),hi2=t.filter(function(v){return v>=hi/1.0001})[0];t=t.filter(function(v){return v>=lo2&&v<=hi2});
    if(t.length>7){var keep=t.filter(function(v,i){return i===0||i===t.length-1||Math.abs(Math.log10(v)-Math.round(Math.log10(v)))<1e-9});t=keep}return t}
  var every=Math.ceil((b-a)/6);for(e=a;e<=b;e+=every)t.push(p10(e));if(Math.log10(t[t.length-1])<b)t.push(p10(b));return t;
}
function logLabels(tk,f){var o=tk.map(function(v){return fmt(v,f)});return uniq(o)?o:fmtAxis(tk,f)}

/* ---------------- shared pieces ---------------- */
function bar(ctx,x,y,w,h,r,dir){ /* rounded only at the data end: dir up, down, right or left */
  if(!(w>0&&h>0))return;var v=dir==="up"||dir==="down";r=Math.max(0,Math.min(r,v?h:w,(v?w:h)/2));ctx.beginPath();
  if(dir==="up"){ctx.moveTo(x,y+h);ctx.lineTo(x,y+r);ctx.arcTo(x,y,x+r,y,r);ctx.lineTo(x+w-r,y);ctx.arcTo(x+w,y,x+w,y+r,r);ctx.lineTo(x+w,y+h)}
  else if(dir==="down"){ctx.moveTo(x,y);ctx.lineTo(x+w,y);ctx.lineTo(x+w,y+h-r);ctx.arcTo(x+w,y+h,x+w-r,y+h,r);ctx.lineTo(x+r,y+h);ctx.arcTo(x,y+h,x,y+h-r,r);ctx.lineTo(x,y)}
  else if(dir==="left"){ctx.moveTo(x+w,y);ctx.lineTo(x+r,y);ctx.arcTo(x,y,x,y+r,r);ctx.lineTo(x,y+h-r);ctx.arcTo(x,y+h,x+r,y+h,r);ctx.lineTo(x+w,y+h)}
  else{ctx.moveTo(x,y);ctx.lineTo(x+w-r,y);ctx.arcTo(x+w,y,x+w,y+r,r);ctx.lineTo(x+w,y+h-r);ctx.arcTo(x+w,y+h,x+w-r,y+h,r);ctx.lineTo(x,y+h)}
  ctx.closePath();ctx.fill();
}
/* the "All other" bar: outlined in mute (at least 3:1) over a faint fill, so it never reads as a ranked group */
function otherBar(ctx,x,y,w,h,th,u){if(!(w>0&&h>0))return;ctx.fillStyle=alpha(th.neutral,.18);ctx.fillRect(x,y,w,h);ctx.strokeStyle=th.mute;ctx.lineWidth=1.3*u;ctx.setLineDash([]);ctx.strokeRect(x+.65*u,y+.65*u,Math.max(0,w-1.3*u),Math.max(0,h-1.3*u))}
/* diagonal hatch over a bar: the second cue (besides color) for unusual bins */
function hatch(ctx,x,y,w,h,th,u){if(!(w>2&&h>2))return;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.strokeStyle=alpha(th.paper,.55);ctx.lineWidth=1.2*u;ctx.beginPath();for(var d=-h;d<w;d+=5*u){ctx.moveTo(x+d,y+h);ctx.lineTo(x+d+h,y)}ctx.stroke();ctx.restore()}
function dashLine(ctx,x0,y0,x1,y1,color,u,w){ctx.strokeStyle=color;ctx.lineWidth=(w||1.2)*u;ctx.setLineDash([3*u,3*u]);ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();ctx.setLineDash([])}
function axisW(ctx,labels,u){F(ctx,400,11*u,MONO);var w=0;labels.forEach(function(l){w=Math.max(w,ctx.measureText(l).width)});return w+9*u}
/* horizontal gridlines with labels; zero is the strong line whenever it is inside the domain (CH-05) */
function yAxis(ctx,tk,labels,th,u,ys,x0,x1){
  F(ctx,400,11*u,MONO);ctx.textAlign="right";
  tk.forEach(function(v,i){var y=Math.round(ys(v))+.5,z=Math.abs(v)<1e-12;ctx.strokeStyle=z?th.mute:th.rule;ctx.lineWidth=(z?1.2:1)*u;ctx.globalAlpha=z?.8:1;ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(x1,y);ctx.stroke();ctx.globalAlpha=1;
    ctx.fillStyle=th.mute;ctx.fillText(labels[i],x0-7*u,ys(v)+4*u)});
}
var MON3=/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
var MIDX={Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
/* which period labels to show: round periods (every 5 or 10 years, quarter or year starts) when the labels allow it (CH-18) */
function pickIdx(lab,n,cap){
  var yr=n&&lab.every(function(l){return /^\d{4}$/.test(String(l))}),mo=n&&lab.every(function(l){return MON3.test(String(l))});
  var cands=yr?[1,2,5,10,20,25,50,100,200]:mo?[1,2,3,6,12,24,36,60,120]:[1,2,3,4,5,6,7,10,12,14,20,25,30,50,100,200],every=0,i;
  for(i=0;i<cands.length;i++)if(Math.ceil(n/cands[i])<=cap){every=cands[i];break}
  if(!every)every=Math.ceil(n/Math.max(1,cap));
  var start=0;
  if(yr){for(i=0;i<n;i++)if(+lab[i]%every===0){start=i;break}}
  else if(mo&&every>1){var m=every>=12?12:every;for(i=0;i<n;i++)if(MIDX[MON3.exec(lab[i])[1]]%m===0){start=i;break}}
  if(start>=every)start=start%every;
  var idx=[];for(i=start;i<n;i+=every)idx.push(i);return idx;
}
function xLabels(ctx,lab,n,xs,left,right,y,th,u){
  if(!n)return;F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="left";
  var mw=0,i;for(i=0;i<n;i++)mw=Math.max(mw,ctx.measureText(String(lab[i])).width);
  var cap=Math.max(2,Math.floor((right-left)/(mw+12*u))),idx=pickIdx(lab,n,cap),placed=[];
  function place(i,force){var s=String(lab[i]),w=ctx.measureText(s).width,l=xs(i)-w/2;if(l<left)l=left;if(l+w>right)l=right-w;
    for(var k=0;k<placed.length;k++)if(l<placed[k][1]+8*u&&l+w>placed[k][0]-8*u)return false;placed.push([l,l+w]);ctx.fillText(s,l,y);return true}
  idx.forEach(function(i){place(i)});
}
function empty(ctx,B,th,u,msg){F(ctx,400,12*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="center";ctx.fillText(msg,B.x+B.w/2,B.y+B.h/2);return []}

/* ---------------- charts ---------------- */
var DRAW={};
/* draw(ctx, spec, box, theme, unit, t): t runs 0 to 1 for the entrance animation. Returns hit areas {x,y,w,h,tip}. */
function draw(ctx,spec,B,th,u,t){
  if(!spec||!DRAW[spec.type])return [];t=t==null?1:t;var prev=MINPX,hits=[];MINPX=u<1.5?13:0;
  ctx.save();ctx.textBaseline="alphabetic";ctx.lineJoin="round";ctx.lineCap="round";
  try{hits=DRAW[spec.type](ctx,spec,B,th,u,t)||[]}
  catch(e){ctx.restore();ctx.save();hits=empty(ctx,B,th,u,"This chart could not be drawn.");if(root.console&&root.console.warn)root.console.warn("Skive A chart",spec.type,e)}
  ctx.restore();MINPX=prev;
  try{if(ctx.canvas)ctx.canvas.__ea={spec:spec,B:B,th:th,u:u,tf:ctx.getTransform?ctx.getTransform():null}}catch(e){}
  return hits;
}
/* repaint a chart canvas in its final state (t = 1), e.g. before printing; returns the new hit areas or null */
function paintFinal(cv){
  var s=cv&&cv.__ea;if(!s)return null;var x=cv.getContext("2d");x.save();if(s.tf&&x.setTransform)x.setTransform(s.tf);x.clearRect(s.B.x,s.B.y,s.B.w,s.B.h);x.restore();
  x.save();if(s.tf&&x.setTransform)x.setTransform(s.tf);var h=draw(x,s.spec,s.B,s.th,s.u,1);x.restore();return h;
}

/* Match only the months the engine actually compared. Keep the full time
   series on the finding for edits, source notes and exports. */
function folioComparison(f){
  var c=f&&f.chart,p=f&&f.facts&&f.facts.compared;
  if(!c||c.type!=="line"||!p||!Array.isArray(c.labels)||!Array.isArray(c.values))return null;
  var m=/^(?:Jan–([A-Z][a-z]{2}) )?(\d{4})$/.exec(p.period);
  if(!m)return null;
  var year=+m[2],end=m[1]?MIDX[m[1]]:11;
  if(!(end>0)||p.base_period!==p.period.replace(m[2],String(year-1)))return null;
  var last=c.hi==null?c.values.length-1:c.hi,first=last-end;
  if(first-12<(c.from||0)||last>=c.values.length)return null;
  var s={type:"folioComparison",year:year,priorYear:year-1,labels:[],values:[],prior:[],fmt:c.fmt};
  for(var i=0;i<=end;i++){
    for(var back=0;back<=1;back++){
      var j=first+i-back*12,tag=/^([A-Z][a-z]{2}) (?:’(\d{2})|(\d{4}))$/.exec(c.labels[j]);
      if(!tag||MIDX[tag[1]]!==i||+(tag[2]||tag[3])!==(tag[2]?(year-back)%100:year-back)||
         !fin(c.values[j])||(c.partial&&c.partial[j]))return null;
      if(!back)s.labels.push(tag[1]);
      (back?s.prior:s.values).push(c.values[j]);
    }
  }
  return s;
}

/* a plate from the book (plates.js), already rasterized on its stock: drawn whole, never cropped or stretched */
DRAW.plate=function(ctx,s,B,th,u,t){
  if(!s.cv||!s.w||!s.h)return [];var k=Math.min(B.w/s.w,B.h/s.h),w=s.w*k,h=s.h*k,x=B.x+(B.w-w)/2,y=B.y+(B.h-h)/2;
  ctx.globalAlpha=Math.min(1,t*1.6);ctx.fillStyle=s.stock||"#15303d";ctx.fillRect(x,y,w,h);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";ctx.drawImage(s.cv,x,y,w,h);ctx.globalAlpha=1;return []};
DRAW.folioComparison=function(ctx,s,B,th,u,t){
  var n=s.labels.length,all=s.values.concat(s.prior),lo=Math.min(0,...all),hi=Math.max(0,...all);
  if(lo===hi)hi=1;
  var tk=ticks(lo,hi,nY(B,u,6,26),s.fmt&&s.fmt.t==="count"),tl=fmtAxis(tk,s.fmt);
  var left=B.x+axisW(ctx,tl,u),right=B.x+B.w-12,top=B.y+9,base=B.y+B.h-22;
  if(right-left<40||base-top<20)return empty(ctx,B,th,u,"Enlarge to read");
  var step=(right-left)/(s.bars?n:n-1),hits=[],k=ease(t);
  function X(i){return left+step*(s.bars?i+.5:i)}
  function Y(v){return base-(base-top)*(v-tk[0])/(tk[tk.length-1]-tk[0])}
  F(ctx,400,12*u,SANS);ctx.textAlign="right";ctx.fillStyle=th.mute;
  tk.forEach(function(v,i){
    var y=Y(v);ctx.fillText(tl[i],left-7,y+4);
    ctx.beginPath();ctx.strokeStyle=alpha(th.mute,v===0?.6:.42);ctx.lineWidth=.85;
    ctx.setLineDash(v===0?[]:[1,4]);ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();
  });
  xLabels(ctx,s.labels,n,X,left-14,B.x+B.w,base+18,th,u);
  ctx.save();ctx.beginPath();ctx.rect(left-6,B.y,(right-left+12)*k,B.h);ctx.clip();
  var priorColor=th===THEMES.ledger?"#54666d":th.mute;
  function series(values,color,prior){
    ctx.fillStyle=color;ctx.strokeStyle=color;ctx.setLineDash(prior?[4,4]:[]);
    if(s.bars){
      var w=Math.max(1,step*.34);
      values.forEach(function(v,i){ctx.fillRect(X(i)+(prior?-w-.6:.6),Y(0),w,Y(v)-Y(0))});
      return;
    }
    ctx.lineWidth=(prior?1.55:2.2)*u;ctx.beginPath();
    values.forEach(function(v,i){if(i===0)ctx.moveTo(X(i),Y(v));else ctx.lineTo(X(i),Y(v))});
    ctx.stroke();
    if(!prior){
      ctx.lineTo(X(n-1),Y(0));ctx.lineTo(X(0),Y(0));ctx.closePath();
      ctx.fillStyle=alpha(color,th.dark?.14:.07);ctx.fill();
    }
    ctx.setLineDash([]);ctx.beginPath();ctx.arc(X(n-1),Y(values[n-1]),prior?3:4,0,7);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=th.paper;ctx.lineWidth=1.4;ctx.stroke();
  }
  series(s.prior,priorColor,true);series(s.values,th.accent,false);ctx.restore();
  var full=Object.assign({},s.fmt,{compact:false});
  s.labels.forEach(function(month,i){
    var x=X(i),px=Math.max(B.x,x-step/2),end=Math.min(B.x+B.w,x+step/2);
    var a=fmt(s.values[i],full),b=fmt(s.prior[i],full);
    if(a===b&&s.values[i]!==s.prior[i]){var pair=fmtPair(s.values[i],s.prior[i],s.fmt);a=pair[0];b=pair[1]}
    hits.push({x:px,y:top-6,w:end-px,h:base-top+12,px:x,py:Y(s.values[i]),priorY:Y(s.prior[i]),
      tip:month+" "+s.year+" "+a+" · "+s.priorYear+" "+b});
  });
  return hits;
};

/* A transient inspection mark, drawn only by the interactive reader. */
function probe(ctx,hit,th){
  if(!hit||!fin(hit.px))return;
  ctx.save();
  ctx.strokeStyle=alpha(th.ink,.62);ctx.lineWidth=1;
  ctx.setLineDash([2,3]);ctx.beginPath();ctx.moveTo(hit.px,hit.y);
  ctx.lineTo(hit.px,hit.y+hit.h);ctx.stroke();ctx.setLineDash([]);
  function dot(y,color){
    ctx.beginPath();ctx.arc(hit.px,y,4.5,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=th.paper;ctx.lineWidth=2;ctx.stroke();
  }
  if(fin(hit.priorY))dot(hit.priorY,th===THEMES.ledger?"#54666d":th.mute);
  if(!hit.missing)dot(hit.py,th.accent);
  ctx.restore();
}

DRAW.line=function(ctx,s,B,th,u,t){
  var v=s.values||[],n=v.length,lab=s.labels||[],hits=[],i,j,lo=Infinity,hi=-Infinity;
  function ok(i){return v[i]!=null&&fin(v[i])}
  for(i=0;i<n;i++)if(ok(i)){lo=Math.min(lo,v[i]);hi=Math.max(hi,v[i])}
  if(lo===Infinity)return empty(ctx,B,th,u,"No values to plot");
  if(s.zero&&lo>0)lo=0;else if(s.zero&&hi<0)hi=0;else{var pad=(hi-lo)*.15||Math.abs(hi)*.1||1;lo=lo>=0?Math.max(0,lo-pad):lo-pad}
  var tk=ticks(lo,hi+(hi-lo)*.06,nY(B,u,4,44),s.fmt&&s.fmt.t==="count"),tl=fmtAxis(tk,s.fmt),aw=axisW(ctx,tl,u),x0=B.x+aw,x1=B.x+B.w-14*u,y0=B.y+B.h-24*u,y1=B.y+20*u;
  lo=tk[0];hi=tk[tk.length-1];
  var ys=function(q){return y0-(q-lo)/(hi-lo)*(y0-y1)},xs=function(i){return n>1?x0+6*u+(x1-x0-12*u)*i/(n-1):(x0+x1)/2};
  yAxis(ctx,tk,tl,th,u,ys,x0,x1);
  xLabels(ctx,lab,n,xs,B.x,B.x+B.w,y0+17*u,th,u);
  var from=s.from==null?0:Math.max(0,s.from),to=s.hi==null?n-1:Math.min(n-1,s.hi);
  /* runs of consecutive values; a missing period breaks the line (CH-04) */
  function runs(a,b){var r=[],cur=null;for(var j=a;j<=b;j++){if(!ok(j)){cur=null;continue}if(!cur){cur=[];r.push(cur)}cur.push(j)}return r}
  function path(a,b){ctx.beginPath();runs(a,b).forEach(function(r){ctx.moveTo(xs(r[0]),ys(v[r[0]]));for(var k=1;k<r.length;k++)ctx.lineTo(xs(r[k]),ys(v[r[k]]))})}
  ctx.save();ctx.beginPath();ctx.rect(B.x,B.y,(x1+16*u-B.x)*ease(t)+(t>=1?B.w:0),B.h);ctx.clip();
  /* soft area, only down to zero and only when zero is on the axis (CH-05) */
  if(lo<=0&&hi>=0){var yz=ys(0);ctx.fillStyle=alpha(th.accent,th.dark?.14:.09);
    runs(from,to).forEach(function(r){if(r.length<2)return;ctx.beginPath();ctx.moveTo(xs(r[0]),yz);r.forEach(function(k){ctx.lineTo(xs(k),ys(v[k]))});ctx.lineTo(xs(r[r.length-1]),yz);ctx.closePath();ctx.fill()})}
  ctx.setLineDash([4*u,4*u]);ctx.strokeStyle=th.mute;ctx.lineWidth=1.5*u;
  if(from>0){path(0,from);ctx.stroke()}if(to<n-1){path(to,n-1);ctx.stroke()}
  ctx.setLineDash([]);ctx.strokeStyle=th.accent;ctx.lineWidth=2.2*u;path(from,to);ctx.stroke();
  /* a period with no neighbors would vanish as a zero-length line: give it a dot */
  runs(from,to).forEach(function(r){if(r.length===1){ctx.beginPath();ctx.arc(xs(r[0]),ys(v[r[0]]),3*u,0,7);ctx.fillStyle=th.accent;ctx.fill()}});
  for(i=0;i<n;i++){var part=i<from||i>to||!!(s.partial&&s.partial[i]);
    if(!ok(i)){hits.push({x:xs(i)-10*u,y:y1,w:20*u,h:y0-y1,tip:lab[i]+": no data",px:xs(i),py:y0,missing:true});continue}
    if(i<from||i>to){ctx.beginPath();ctx.arc(xs(i),ys(v[i]),3.5*u,0,7);ctx.fillStyle=th.paper;ctx.fill();ctx.strokeStyle=th.mute;ctx.lineWidth=1.5*u;ctx.stroke()}
    hits.push({x:xs(i)-10*u,y:y1,w:20*u,h:y0-y1,tip:lab[i]+": "+fmt(v[i],s.fmt)+(part?" (incomplete)":""),px:xs(i),py:ys(v[i])})}
  var a=-1,b=-1;for(i=from;i<=to;i++)if(ok(i)){if(a<0)a=i;b=i}
  if(a>=0){var lb=a===b?[fmt(v[a],s.fmt),""]:fmtPair(v[a],v[b],s.fmt);
    (a===b?[a]:[a,b]).forEach(function(i,k){var X=xs(i),Y=ys(v[i]);ctx.beginPath();ctx.arc(X,Y,4.5*u,0,7);ctx.fillStyle=th.accent;ctx.fill();ctx.strokeStyle=th.paper;ctx.lineWidth=2*u;ctx.stroke();
      F(ctx,600,12.5*u,SANS);ctx.fillStyle=th.ink;ctx.textAlign=k?"right":"left";var nb=v[k?i-1:i+1],ty=(nb!=null&&nb>v[i]&&Y+22*u<y0)?Y+20*u:Y-11*u;if(ty<B.y+12*u)ty=Y+20*u;
      var lx2=k?Math.min(X+8*u,x1+12*u):X-4*u;halo(ctx,lb[k],lx2,ty,th,u)})}
  ctx.restore();return hits;
};

/* rows of labeled items (hbar, pareto, dot). Wide: label column on the left. Narrow (under about 480 CSS px):
   each label sits on its own line above its bar, wrapped to two lines (CH-12), when the box is tall enough. */
function rowsLayout(ctx,items,B,u,top,bot,opt){
  opt=opt||{};var n=items.length,avail=B.h-top-bot,narrow=B.w/u<450,i;
  var bold=function(d){return d.hi||d.hl?600:400},lws=items.map(function(d){F(ctx,bold(d),12.5*u,SANS);return ctx.measureText(String(d.label)).width});
  if(narrow&&!opt.noStack){var lh=15*u,barH=opt.barH||11*u,lines=items.map(function(d){F(ctx,bold(d),12.5*u,SANS);return wrapN(ctx,d.label,B.w-(opt.indent||0),2)}),hs=lines.map(function(L){return L.length*lh+barH+12*u}),tot=hs.reduce(function(a,b){return a+b},0);
    if(tot<=avail+1){var ys=[],y=B.y+top;for(i=0;i<n;i++){ys.push(y);y+=hs[i]}
      return {stacked:true,lines:lines,lh:lh,barH:barH,rowTop:ys,rowH:hs,barY:function(i){return ys[i]+lines[i].length*lh+3*u},lw:0,bold:bold}}}
  var lw=Math.min(Math.max.apply(null,lws.concat([0])),B.w*(narrow?.42:.36)),rowH=Math.min((opt.maxRow||40)*u,avail/Math.max(1,n));
  return {stacked:false,lw:lw,rowH:rowH,rowTop:items.map(function(_,i){return B.y+top+rowH*i}),bold:bold,cy:function(i){return B.y+top+rowH*i+rowH/2}};
}
/* the stacked (phone) height rowsLayout needs, measured the same way */
function stackedHeight(ctx,items,w,u,barH){var h=0;items.forEach(function(d){F(ctx,d.hi||d.hl?600:400,12.5*u,SANS);h+=wrapN(ctx,d.label,w,2).length*15*u+barH+12*u});return h}
function rowLabels(ctx,L,items,B,th,u,i,xRight){
  var d=items[i];F(ctx,L.bold(d),12.5*u,SANS);ctx.fillStyle=d.other?th.mute:th.ink;
  if(L.stacked){ctx.textAlign="left";L.lines[i].forEach(function(l,k){txt(ctx,l,B.x,L.rowTop[i]+L.lh*(k+1)-3*u)})}
  else{ctx.textAlign="right";txt(ctx,ell(ctx,d.label,L.lw),xRight,L.cy(i)+4.5*u)}
}

DRAW.hbar=function(ctx,s,B,th,u,t){
  var it=s.items||[],n=it.length,hits=[],mx=0,mn=0;if(!n)return empty(ctx,B,th,u,"No groups to show");
  it.forEach(function(d){if(fin(d.value)){mx=Math.max(mx,d.value);mn=Math.min(mn,d.value)}});if(s.ref&&fin(s.ref.value)){mx=Math.max(mx,s.ref.value);mn=Math.min(mn,s.ref.value)}
  function vt(d){return fmt(d.value,s.fmt)+(s.showShare&&d.share!=null?"  "+pct(d.share):"")}
  F(ctx,500,12*u,MONO);var vw=0;it.forEach(function(d){vw=Math.max(vw,ctx.measureText(vt(d)).width)});
  var top=s.ref?20*u:4*u,L=rowsLayout(ctx,it,B,u,top,4*u,{barH:12*u}),k=ease(t);
  var x0=L.stacked?B.x:B.x+L.lw+12*u,x1=B.x+B.w-vw-10*u,sc=(x1-x0)/((mx-mn)||1),zx=x0-mn*sc;
  var bh=function(i){return L.stacked?L.barH:Math.max(6*u,Math.min(18*u,L.rowH*.5))},by=function(i){return L.stacked?L.barY(i):L.cy(i)-bh(i)/2};
  var rowsBot=L.rowTop[n-1]+(L.stacked?L.rowH[n-1]:L.rowH);
  /* the reference line goes in first, so bars and values sit on top of it (CH-13) */
  if(s.ref&&fin(s.ref.value)){var rx=zx+s.ref.value*sc;if(L.stacked)it.forEach(function(_,i){dashLine(ctx,rx,by(i)-3*u,rx,by(i)+bh(i)+3*u,th.ink,u)});else dashLine(ctx,rx,B.y+14*u,rx,rowsBot,th.ink,u);
    F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;var rw=ctx.measureText(s.ref.label).width;ctx.textAlign=rx+rw/2>B.x+B.w?"right":rx-rw/2<B.x?"left":"center";ctx.fillText(ell(ctx,s.ref.label,B.w),Math.max(B.x,Math.min(B.x+B.w,rx)),B.y+9*u)}
  it.forEach(function(d,i){
    var w=Math.abs(d.value||0)*sc*k,bx=d.value>=0?zx:zx-w,y=by(i),h=bh(i),cy=y+h/2;
    if(d.other&&i>0){ctx.fillStyle=th.rule;ctx.fillRect(B.x,L.rowTop[i],B.w,Math.max(1,u))}
    rowLabels(ctx,L,it,B,th,u,i,x0-12*u);
    if(d.other)otherBar(ctx,bx,y,Math.max(w,1.5*u),h,th,u);
    else{ctx.fillStyle=d.hi?th.accent:d.value<0?th.neg:th.neutral;bar(ctx,bx,y,Math.max(w,1.5*u),h,3.5*u,d.value>=0?"right":"left")}
    F(ctx,500,12*u,MONO);ctx.textAlign="left";ctx.globalAlpha=k;
    var fv=fmt(d.value,s.fmt),tx=Math.max(bx+w,zx)+8*u;ctx.fillStyle=th.ink;boxed(ctx,fv,tx,cy+4.5*u,th,u);
    if(s.showShare&&d.share!=null){ctx.fillStyle=th.mute;boxed(ctx,pct(d.share),tx+ctx.measureText(fv+"  ").width,cy+4.5*u,th,u)}
    ctx.globalAlpha=1;
    hits.push({x:B.x,y:L.rowTop[i],w:B.w,h:L.stacked?L.rowH[i]:L.rowH,tip:d.label+": "+fmt(d.value,s.fmt)+(d.share!=null?" ("+pct(d.share)+")":"")+(d.n?" from "+d.n.toLocaleString("en-US")+" rows":"")});
  });
  return hits;
};

DRAW.col=function(ctx,s,B,th,u,t){
  var v=s.values||[],lab=s.labels||[],n=v.length,hits=[],mx=0,mn=0,i;if(!n)return empty(ctx,B,th,u,"No values to plot");
  v.forEach(function(x){if(fin(x)){mx=Math.max(mx,x);mn=Math.min(mn,x)}});if(s.ref&&fin(s.ref.value)){mx=Math.max(mx,s.ref.value);mn=Math.min(mn,s.ref.value)}
  /* the domain always holds zero; negative bars hang below it (C2) */
  var tk=ticks(mn<0?mn-(mx-mn)*.16:0,mx>0?mx+(mx-mn)*.1:0,nY(B,u,4,54),s.fmt&&s.fmt.t==="count"),tl=fmtAxis(tk,s.fmt),aw=axisW(ctx,tl,u);
  var x0=B.x+aw,x1=B.x+B.w-4*u,y0=B.y+B.h-24*u,y1=B.y+(s.ref?32:22)*u,lo=tk[0],hi=tk[tk.length-1];
  var ys=function(q){return y0-(q-lo)/(hi-lo)*(y0-y1)},yz=ys(0),slot=(x1-x0)/n,bw=Math.min(slot*.56,46*u),k=ease(t);
  yAxis(ctx,tk,tl,th,u,ys,x0,x1);
  if(s.ref&&fin(s.ref.value)){var ry=ys(s.ref.value);dashLine(ctx,x0,ry,x1,ry,th.ink,u);
    /* its label is a small legend above the plot, never painted over a bar (CH-13) */
    F(ctx,400,11*u,MONO);var lab2=s.ref.label+" "+fmt(s.ref.value,s.fmt),lw=Math.min(ctx.measureText(lab2).width,B.w-30*u);ctx.fillStyle=th.mute;ctx.textAlign="right";ctx.fillText(ell(ctx,lab2,lw),x1,B.y+11*u);dashLine(ctx,x1-lw-24*u,B.y+7*u,x1-lw-6*u,B.y+7*u,th.ink,u)}
  F(ctx,400,11*u,MONO);var vw=0,lw2=0;v.forEach(function(x,i){vw=Math.max(vw,ctx.measureText(fmt(x,s.fmt)).width);lw2=Math.max(lw2,ctx.measureText(String(lab[i])).width)});
  var allVals=vw<=slot-3*u,every=lw2<=slot-4*u?1:Math.ceil((lw2+6*u)/slot);
  var imax=0,imin=0;v.forEach(function(x,i){if(x>v[imax])imax=i;if(x<v[imin])imin=i});
  v.forEach(function(x,i){var cx=x0+slot*(i+.5),isHi=!!(s.hi&&s.hi.indexOf(i)>=0),h=Math.abs(ys(x)-yz)*k;if(!fin(x))h=0;
    ctx.fillStyle=isHi?th.accent:x<0?th.neg:th.neutral;if(x>=0)bar(ctx,cx-bw/2,yz-h,bw,Math.max(h,x?1.5*u:0),3.5*u,"up");else bar(ctx,cx-bw/2,yz,bw,Math.max(h,1.5*u),3.5*u,"down");
    if(i%every===0||isHi){F(ctx,isHi?600:400,11.5*u,isHi?SANS:MONO);ctx.fillStyle=isHi?th.ink:th.mute;ctx.textAlign="center";txt(ctx,ell(ctx,lab[i],slot*every-4*u),cx,y0+17*u)}
    /* every bar carries its value when they fit; otherwise the highlighted, negative and extreme ones do */
    if(fin(x)&&(allVals||isHi||x<0||i===imax||i===imin)){F(ctx,isHi?600:400,isHi?12.5*u:11*u,isHi?SANS:MONO);ctx.fillStyle=isHi?th.ink:th.mute;ctx.textAlign="center";ctx.globalAlpha=k;
      boxed(ctx,fmt(x,s.fmt),cx,x>=0?yz-h-7*u:yz+h+14*u,th,u);ctx.globalAlpha=1}
    hits.push({x:cx-slot/2,y:y1,w:slot,h:y0-y1,tip:lab[i]+": "+fmt(x,s.fmt)})});
  return hits;
};

/* scale for one scatter axis: symmetric p1/p99 trim (CH-09), log when asked or when positive values span 3+ orders of magnitude */
function scatterAxis(vals,wantLog,nT){
  var a=vals.filter(fin).sort(function(p,q){return p-q}),n=a.length,lo=a[0],hi=a[n-1],pos=lo>0,log=pos&&(wantLog||hi/lo>=1000);
  if(!log&&n>=50){var q1=a[Math.floor((n-1)*.01)],q9=a[Math.ceil((n-1)*.99)],inner=(q9-q1)||Math.abs(q9)||1;if(hi-q9>1.2*inner)hi=q9;if(q1-lo>1.2*inner)lo=q1}
  if(log){var tk=logTicks(lo,hi);return {log:true,tk:tk,lo:tk[0],hi:tk[tk.length-1],f:function(v){return Math.log10(v)}}}
  var t2=ticks(lo,hi,nT);return {log:false,tk:t2,lo:t2[0],hi:t2[t2.length-1],f:function(v){return v}};
}
DRAW.scatter=function(ctx,s,B,th,u,t){
  var p=(s.pts||[]).filter(function(q){return fin(q[0])&&fin(q[1])}),i;if(p.length<2)return empty(ctx,B,th,u,"Not enough points to plot");
  var AX=scatterAxis(p.map(function(q){return q[0]}),s.log,Math.max(2,Math.min(5,Math.floor(B.w/(90*u))))),AY=scatterAxis(p.map(function(q){return q[1]}),s.log,nY(B,u,4,66));
  var yl=AY.log?logLabels(AY.tk,s.yfmt):fmtAxis(AY.tk,s.yfmt),xl=AX.log?logLabels(AX.tk,s.xfmt):fmtAxis(AX.tk,s.xfmt),aw=axisW(ctx,yl,u);
  var x0=B.x+aw,x1=B.x+B.w-12*u,y0=B.y+B.h-40*u,y1=B.y+26*u;
  var xs=function(q){return x0+(AX.f(q)-AX.f(AX.lo))/(AX.f(AX.hi)-AX.f(AX.lo))*(x1-x0)},ys=function(q){return y0-(AY.f(q)-AY.f(AY.lo))/(AY.f(AY.hi)-AY.f(AY.lo))*(y0-y1)};
  yAxis(ctx,AY.tk,yl,th,u,ys,x0,x1);
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;var lastR=-1e9;AX.tk.forEach(function(v,i){var w=ctx.measureText(xl[i]).width,l=Math.max(x0-w/2,Math.min(x1-w,xs(v)-w/2));if(i===0)l=Math.max(x0-4*u,xs(v)-w/2);if(l<lastR+8*u)return;ctx.textAlign="left";ctx.fillText(xl[i],l,y0+16*u);lastR=l+w});
  var logNote=AX.log||AY.log?(AX.log&&AY.log?" (log scales)":" (log scale)"):"";
  F(ctx,500,11.5*u,SANS);ctx.fillStyle=th.mute;ctx.textAlign="left";txt(ctx,ell(ctx,(s.yLabel||"")+(AY.log&&!AX.log?" (log scale)":""),B.w*.6),B.x,B.y+11*u);
  ctx.textAlign="right";txt(ctx,ell(ctx,(s.xLabel||"")+(AX.log?logNote:"")+" →",B.w*.7),x1,y0+33*u);
  var r=Math.max(1.6*u,Math.min(3*u,B.w/260)),k=ease(t),beyond=0;ctx.fillStyle=alpha(th.ink,dotAlpha(th,p.length)*k);
  for(i=0;i<p.length;i++){var X=p[i][0],Y=p[i][1];if(X<AX.lo||X>AX.hi||Y<AY.lo||Y>AY.hi){beyond++;continue}ctx.beginPath();ctx.arc(xs(X),ys(Y),r,0,7);ctx.fill()}
  if(beyond){F(ctx,500,11.5*u,SANS);var ylw=ctx.measureText((s.yLabel||"")).width;F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="right";var room=x1-B.x-Math.min(ylw,B.w*.6)-14*u,bt=beyond+" far-out "+(beyond===1?"point":"points")+" beyond the axes";if(ctx.measureText(bt).width>room)bt=beyond+" beyond the axes";ctx.fillText(ell(ctx,bt,Math.max(room,40*u)),x1,B.y+11*u)}
  if(s.fit&&fin(s.fit.slope)&&fin(s.fit.intercept)){
    var inLog=s.fit.space==="log10",fy=function(x){return inLog?(x>0?Math.pow(10,s.fit.intercept+s.fit.slope*Math.log10(x)):NaN):s.fit.intercept+s.fit.slope*x},pts=[],N=AX.log||AY.log||inLog?48:2;
    for(i=0;i<=N;i++){var fx=AX.log?Math.pow(10,AX.f(AX.lo)+(AX.f(AX.hi)-AX.f(AX.lo))*i/N):AX.lo+(AX.hi-AX.lo)*i/N,yv=fy(fx);if(fin(yv)&&(!AY.log||yv>0))pts.push([xs(fx),ys(yv)])}
    ctx.save();ctx.beginPath();ctx.rect(x0,y1-4*u,(x1-x0)*k,y0-y1+8*u);ctx.clip();ctx.beginPath();pts.forEach(function(q,j){if(j)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1])});
    ctx.strokeStyle=th.paper;ctx.lineWidth=5*u;ctx.stroke();ctx.strokeStyle=th.accent;ctx.lineWidth=2.4*u;ctx.stroke();ctx.restore()}
  return [{x:x0,y:y1,w:x1-x0,h:y0-y1,tip:(p.length-beyond).toLocaleString("en-US")+" rows plotted"+(beyond?", "+beyond+" beyond the axes":"")+"."+(s.fit?" The line is the "+(s.fit.space==="log10"?"fit on log scales.":"straight-line fit."):"")+(logNote?" Axes"+logNote+".":"")}];
};

DRAW.hist=function(ctx,s,B,th,u,t){
  var c=(s.counts||[]).slice(),e=s.edges||[],n=c.length,hits=[],mx=0,i;if(!n||e.length!==n+1)return empty(ctx,B,th,u,"No values to show");
  var LOG=!!s.log&&e[0]>0,extraLo=s.below>0,extraHi=s.above>0,bars=[];
  if(extraLo)bars.push({c:s.below,lab:"below "+fmt(e[0],s.fmt),tail:-1,lo:-Infinity,hi:e[0]});
  for(i=0;i<n;i++)bars.push({c:c[i],lab:fmt(e[i],s.fmt)+" to "+fmt(e[i+1],s.fmt),lo:e[i],hi:e[i+1]});
  if(extraHi)bars.push({c:s.above,lab:"above "+fmt(e[n],s.fmt),tail:1,lo:e[n],hi:Infinity});
  bars.forEach(function(b){mx=Math.max(mx,b.c)});
  var cf={t:"count"},tk=ticks(0,mx||1,nY(B,u,3,60),true),tl=fmtAxis(tk,cf),aw=axisW(ctx,tl,u),x0=B.x+aw,x1=B.x+B.w-6*u,y0=B.y+B.h-(LOG?38:24)*u,y1=B.y+30*u,hi=tk[tk.length-1];
  var ys=function(q){return y0-q/hi*(y0-y1)},slot=(x1-x0)/bars.length,k=ease(t),gap=Math.min(2*u,slot*.15);
  var dx0=x0+(extraLo?slot:0),dx1=x1-(extraHi?slot:0),sc=LOG?function(q){return Math.log10(q)}:function(q){return q};
  var xv=function(q){return dx0+(sc(q)-sc(e[0]))/(sc(e[n])-sc(e[0])||1)*(dx1-dx0)};
  yAxis(ctx,tk,tl,th,u,ys,x0,x1);
  bars.forEach(function(b){var bx0=b.tail<0?x0:b.tail>0?dx1:xv(b.lo),bx1=b.tail<0?dx0:b.tail>0?x1:xv(b.hi),h=(y0-ys(b.c))*k,
      unusual=(s.fenceHi!=null&&b.lo>=s.fenceHi-1e-9)||(s.fenceLo!=null&&b.hi<=s.fenceLo+1e-9)||(b.tail&&(s.fenceHi!=null||s.fenceLo!=null)),bh=Math.max(h,b.c?1.5*u:0);
    ctx.fillStyle=unusual?th.accent:b.tail?th.mute:th.neutral;bar(ctx,bx0+gap/2,y0-bh,bx1-bx0-gap,bh,2.5*u,"up");if(unusual)hatch(ctx,bx0+gap/2,y0-bh,bx1-bx0-gap,bh,th,u);
    hits.push({x:bx0,y:y1,w:bx1-bx0,h:y0-y1,tip:b.lab+": "+b.c.toLocaleString("en-US")+(b.c===1?" row":" rows")+(unusual?" (unusual)":"")})});
  /* x labels: round values on a log axis; evenly thinned edges on a linear one */
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;var placed=[];
  function put(s2,X,align){var w=ctx.measureText(s2).width,l=align==="left"?X:align==="right"?X-w:X-w/2;l=Math.max(B.x,Math.min(B.x+B.w-w,l));for(var q=0;q<placed.length;q++)if(l<placed[q][1]+8*u&&l+w>placed[q][0]-8*u)return;placed.push([l,l+w]);ctx.textAlign="left";ctx.fillText(s2,l,y0+17*u)}
  if(LOG){var lt=logTicks(e[0],e[n]).filter(function(v){return v>=e[0]*.999&&v<=e[n]*1.001}),ll=logLabels(lt,s.fmt);lt.forEach(function(v,j){put(ll[j],xv(v),"center")})}
  else{var el=fmtAxis(e,s.fmt),mw=0;el.forEach(function(l){mw=Math.max(mw,ctx.measureText(l).width)});var every=Math.max(1,Math.ceil(n/Math.max(1,Math.floor((dx1-dx0)/(mw+14*u)))));
    for(i=0;i<=n;i+=every)put(el[i],xv(e[i]),i===0&&!extraLo?"left":i>=n&&!extraHi?"right":"center")}
  if(extraHi)put("more",x1,"right");if(extraLo)put("less",x0,"left");
  if(LOG){ctx.textAlign="right";ctx.fillStyle=th.mute;ctx.fillText("(log scale)",x1,y0+32*u)}
  /* markers; one beyond the drawn range becomes an edge arrow instead of vanishing (CH-08) */
  function mark(val,label,strong,row){if(!fin(val))return;var yT=B.y+(row?27:12)*u;
    if(val<e[0]||val>e[n]){F(ctx,strong?600:400,11.5*u,SANS);ctx.fillStyle=strong?th.ink:th.mute;var right=val>e[n];ctx.textAlign=right?"right":"left";halo(ctx,ell(ctx,right?label+" →":"← "+label,B.w*.6),right?x1:x0,yT,th,u);return}
    var X=xv(val);ctx.strokeStyle=strong?th.ink:th.mute;ctx.lineWidth=(strong?1.6:1.2)*u;ctx.setLineDash(strong?[]:[3*u,3*u]);ctx.beginPath();ctx.moveTo(X,y0);ctx.lineTo(X,B.y+(row?17:4)*u);ctx.stroke();ctx.setLineDash([]);
    F(ctx,strong?600:400,11.5*u,SANS);ctx.fillStyle=strong?th.ink:th.mute;var w=ctx.measureText(label).width,rt=X+6*u+w<=x1;ctx.textAlign=rt?"left":"right";halo(ctx,label,X+(rt?6:-6)*u,yT,th,u)}
  if(s.fenceHi!=null||s.fenceLo!=null){mark(s.median,"median "+fmt(s.median,s.fmt),true,0);if(s.fenceHi!=null)mark(s.fenceHi,"unusual above "+fmt(s.fenceHi,s.fmt),false,1);if(s.fenceLo!=null)mark(s.fenceLo,"unusual below "+fmt(s.fenceLo,s.fmt),false,1)}
  else{var a=s.median<=s.mean;mark(s.median,"median "+fmt(s.median,s.fmt),true,a?1:0);if(s.mean!=null)mark(s.mean,"average "+fmt(s.mean,s.fmt),false,a?0:1)}
  return hits;
};

DRAW.slope=function(ctx,s,B,th,u,t){
  var it=s.items||[],hits=[],mx=0,mn=Infinity;if(!it.length)return empty(ctx,B,th,u,"No groups to show");it.forEach(function(d){mx=Math.max(mx,d.a,d.b);mn=Math.min(mn,d.a,d.b)});
  F(ctx,400,12.5*u,SANS);var lw=0;it.forEach(function(d){F(ctx,d.hi?600:400,12.5*u,SANS);lw=Math.max(lw,ctx.measureText(d.label+"  00.0%").width)});lw=Math.min(lw,B.w*.42);
  var xl=B.x+46*u,xr=B.x+B.w-lw-10*u,y1=B.y+30*u,y0=B.y+B.h-10*u,pad=(mx-mn)*.08||1;mx+=pad;mn=Math.max(0,mn-pad);
  var ys=function(q){return y0-(q-mn)/(mx-mn)*(y0-y1)},k=ease(t);
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="left";ctx.fillText(ell(ctx,s.aLabel||"",B.w*.45),B.x,B.y+11*u);ctx.textAlign="right";ctx.fillText(ell(ctx,s.bLabel||"",B.w*.45),Math.min(B.x+B.w,Math.max(xr+ctx.measureText(s.bLabel||"").width/2,xr)),B.y+11*u);
  ctx.strokeStyle=th.rule;ctx.lineWidth=u;[xl,xr].forEach(function(x){ctx.beginPath();ctx.moveTo(x,y1-8*u);ctx.lineTo(x,y0+4*u);ctx.stroke()});
  function spread(key){var o=it.map(function(d,i){return {i:i,y:ys(d[key])}}).sort(function(a,b){return a.y-b.y}),min=16*u,j;for(j=1;j<o.length;j++)if(o[j].y<o[j-1].y+min)o[j].y=o[j-1].y+min;
    var over=o.length?o[o.length-1].y-(y0+4*u):0;if(over>0){o[o.length-1].y-=over;for(j=o.length-2;j>=0;j--)if(o[j].y>o[j+1].y-min)o[j].y=o[j+1].y-min}var r=[];o.forEach(function(x){r[x.i]=x.y});return r}
  var ly=spread("a"),ry=spread("b");
  it.slice().sort(function(a,b){return (a.hi?1:0)-(b.hi?1:0)}).forEach(function(d){
    var ya=ys(d.a),yb=ya+(ys(d.b)-ya)*k,xe=xl+(xr-xl)*k;ctx.strokeStyle=d.hi?th.accent:th.neutral;ctx.lineWidth=(d.hi?2.6:1.6)*u;ctx.beginPath();ctx.moveTo(xl,ya);ctx.lineTo(xe,yb);ctx.stroke();
    ctx.fillStyle=d.hi?th.accent:th.neutral;[[xl,ya],[xe,yb]].forEach(function(q){ctx.beginPath();ctx.arc(q[0],q[1],(d.hi?4.5:3.5)*u,0,7);ctx.fill();ctx.strokeStyle=th.paper;ctx.lineWidth=1.5*u;ctx.stroke()})});
  it.forEach(function(d,i){
    /* leader lines tie a displaced label back to its point (CH-17) */
    ctx.globalAlpha=k;ctx.strokeStyle=th.rule;ctx.lineWidth=u;if(Math.abs(ry[i]-4*u-ys(d.b))>3*u){ctx.beginPath();ctx.moveTo(xr+5*u,ys(d.b));ctx.lineTo(xr+9*u,ry[i]-4*u);ctx.stroke()}
    if(Math.abs(ly[i]-4*u-ys(d.a))>3*u){ctx.beginPath();ctx.moveTo(xl-5*u,ys(d.a));ctx.lineTo(xl-8*u,ly[i]-4*u);ctx.stroke()}ctx.globalAlpha=1;
    F(ctx,d.hi?600:400,11.5*u,MONO);ctx.fillStyle=d.hi?th.ink:th.mute;ctx.textAlign="right";ctx.fillText(pct(d.a),xl-9*u,ly[i]+4*u);
    ctx.textAlign="left";ctx.globalAlpha=k;F(ctx,d.hi?600:400,12.5*u,SANS);ctx.fillStyle=d.hi?th.ink:th.mute;txt(ctx,ell(ctx,pct(d.b)+"  "+d.label,lw),xr+10*u,ry[i]+4*u);ctx.globalAlpha=1;
    hits.push({x:xr,y:ry[i]-8*u,w:lw+10*u,h:16*u,tip:d.label+": "+pct(d.a)+" then "+pct(d.b)})});
  return hits;
};

/* ---------------- headline numbers (KPI tiles) ---------------- */
function cmpParts(kind,c,k){
  if(!c||!c.change)return null;var tx=String(c.change.text||"").replace(/^-/,"−")+(c.perDay?" per "+(c.per||"day"):""),rest;
  if(kind==="prev")rest="vs "+(c.label||"previous period");
  else if(kind==="yoy")rest="vs "+(c.label||"a year earlier");
  else if(kind==="ytd")rest="year to date vs "+((c.prev&&c.prev.label)||"last year");
  else rest="last 12 months vs the 12 before";
  var noise=kind==="prev"&&!!k.noise;if(noise)rest+=", within the usual range";
  return {strong:tx,rest:rest,noise:noise};
}
/* lays out one tile's lines for a width; draw=false only measures */
function kpiNameLine(k){return String(k.name||"").toUpperCase()+(k.period?"  ·  "+k.period:"")}
function kpiTile(ctx,k,X,Y,W,th,u,drawIt,split){
  var y=Y+6*u,P=10*u,w=W-2*P;
  if(drawIt){ctx.fillStyle=th.ink;ctx.fillRect(X+P,Y,Math.min(28*u,w),2*u)}
  F(ctx,500,11*u,MONO);y+=13*u;var nm=String(k.name||"").toUpperCase(),one=kpiNameLine(k),fits=!split&&ctx.measureText(one).width<=w;
  if(drawIt){ctx.fillStyle=th.mute;ctx.textAlign="left";txt(ctx,ell(ctx,fits?one:nm,w),X+P,y)}
  if(!fits&&k.period){y+=15*u;if(drawIt){F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.fillText(ell(ctx,k.period,w),X+P,y)}}
  var val=kval(k),sz=36;F(ctx,500,sz*u,SERIF);while(sz>18&&ctx.measureText(val).width>w){sz-=2;F(ctx,500,sz*u,SERIF)}
  y+=sz*u*.84*.95+8*u;if(drawIt){ctx.fillStyle=th.ink;ctx.fillText(val,X+P,y)}
  y+=6*u;
  [["prev",k.prev],["yoy",k.yoy],["ytd",k.ytd],["t12",k.t12]].forEach(function(pq){var c=cmpParts(pq[0],pq[1],k);if(!c)return;
    /* rich wrap: the change in bold, then the comparison in regular, word by word, at most 3 lines */
    var words=[];String(c.strong).split(" ").forEach(function(t){if(t)words.push({t:t,b:1})});c.rest.split(" ").forEach(function(t){if(t)words.push({t:t,b:0})});
    var lines=[[]],lw=0,sp;words.forEach(function(wd){F(ctx,wd.b?600:400,12.5*u,SANS);var ww=ctx.measureText(wd.t).width;sp=ctx.measureText(" ").width;
      if(lines[lines.length-1].length&&lw+sp+ww>w){lines.push([]);lw=0}var L0=lines[lines.length-1];wd.x=L0.length?lw+sp:0;wd.w=ww;lw=wd.x+ww;L0.push(wd)});
    if(lines.length>3){lines=lines.slice(0,3);var lastL=lines[2],lt=lastL[lastL.length-1];lt.t=lt.t+" …"}
    y+=17*u;
    if(drawIt)lines.forEach(function(L0,j){L0.forEach(function(wd){F(ctx,wd.b?600:400,12.5*u,SANS);ctx.fillStyle=wd.b?(c.noise?th.mute:th.ink):th.mute;ctx.textAlign="left";ctx.fillText(ell(ctx,wd.t,Math.max(8*u,w-wd.x)),X+P+wd.x,y+j*16*u)})});
    y+=(lines.length-1)*16*u+2*u});
  return y+10*u-Y;
}
function kpiLayout(ctx,tiles,W,u){
  var n=Math.min(4,tiles.length),cols=W/u>=620?n:Math.min(2,n),rows=Math.ceil(n/cols),tw=W/cols,h=0,i;
  /* name and period share a line only when they do so in every tile, so the values line up */
  F(ctx,500,11*u,MONO);var split=false;for(i=0;i<n;i++)if(ctx.measureText(kpiNameLine(tiles[i])).width>tw-20*u)split=true;
  for(i=0;i<n;i++)h=Math.max(h,kpiTile(ctx,tiles[i],0,0,tw,null,u,false,split));
  return {n:n,cols:cols,rows:rows,tw:tw,th:h,height:rows*h,split:split};
}
DRAW.kpis=function(ctx,s,B,th,u,t){
  var tiles=(s.tiles||[]).filter(Boolean),hits=[];if(!tiles.length)return [];
  var L=kpiLayout(ctx,tiles,B.w,u),h=Math.max(L.th,Math.min(B.h/L.rows,L.th*1.4));
  ctx.globalAlpha=Math.min(1,.2+t*.8);
  for(var i=0;i<L.n;i++){var cx=B.x+(i%L.cols)*L.tw,cy=B.y+Math.floor(i/L.cols)*h,k=tiles[i];
    if(i%L.cols){ctx.fillStyle=th.rule;ctx.fillRect(Math.round(cx),cy,Math.max(1,u),h-6*u)}
    if(i>=L.cols){ctx.fillStyle=th.rule;ctx.fillRect(cx,cy-2*u,L.tw,Math.max(1,u))}
    kpiTile(ctx,k,cx,cy+(i>=L.cols?6*u:0),L.tw,th,u,true,L.split);
    var tip=(k.name||"")+(k.period?", "+k.period:"")+": "+kval(k);
    [["prev",k.prev],["yoy",k.yoy],["ytd",k.ytd],["t12",k.t12]].forEach(function(pq){var c=cmpParts(pq[0],pq[1],k);if(c)tip+=". "+c.strong+" "+c.rest+(pq[1]&&fin(pq[1].value)&&pq[0]!=="ytd"&&pq[0]!=="t12"?" ("+fmt(pq[1].value,k.fmt)+")":"")});
    hits.push({x:cx,y:cy,w:L.tw,h:h,tip:tip})}
  ctx.globalAlpha=1;return hits;
};
function kpiHeight(tiles,w,u){if(!tiles||!tiles.length)return 0;var prev=MINPX;MINPX=u<1.5?13:0;var h=Math.ceil(kpiLayout(measurer(),tiles.filter(Boolean),w,u).height);MINPX=prev;return h}

/* ---------------- new chart forms (F10) ---------------- */
/* Pareto: ranked bars plus a running-total line with the 80% mark, drawn horizontally so names stay readable on phones */
DRAW.pareto=function(ctx,s,B,th,u,t){
  var it=s.items||[],n=it.length,hits=[],mx=0,mark=s.mark==null?.8:s.mark,k=ease(t);if(!n)return empty(ctx,B,th,u,"No groups to show");
  it.forEach(function(d){if(fin(d.value))mx=Math.max(mx,d.value)});
  function vt(d){return fmt(d.value,s.fmt)}
  F(ctx,500,12*u,MONO);var vw=0;it.forEach(function(d){vw=Math.max(vw,ctx.measureText(vt(d)).width)});
  var top=24*u,L=rowsLayout(ctx,it,B,u,top,4*u,{barH:11*u,maxRow:34}),tw=Math.max(54*u,Math.min(110*u,B.w*.22)),tx1=B.x+B.w-6*u,tx0=tx1-tw;
  var x0=L.stacked?B.x:B.x+L.lw+12*u,x1=tx0-vw-22*u,sc=(x1-x0)/(mx||1);
  var by=function(i){return L.stacked?L.barY(i):L.cy(i)-Math.max(6*u,Math.min(16*u,L.rowH*.5))/2},bh=function(){return L.stacked?L.barH:Math.max(6*u,Math.min(16*u,L.rowH*.5))};
  var last=L.rowTop[n-1]+(L.stacked?L.rowH[n-1]:L.rowH);
  /* running-total track: 0 to 100%, with the mark */
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="left";ctx.fillText("0",tx0,B.y+11*u);
  var mxp=tx0+tw*mark;F(ctx,600,11*u,MONO);ctx.fillStyle=th.accent;var ml=Math.round(mark*100)+"%",mw=ctx.measureText(ml).width;ctx.textAlign="left";ctx.fillText(ml,Math.min(tx1-mw,Math.max(tx0+ctx.measureText("0 ").width+4*u,mxp-mw/2)),B.y+11*u);
  ctx.strokeStyle=th.rule;ctx.lineWidth=u;ctx.beginPath();ctx.moveTo(tx0,B.y+17*u);ctx.lineTo(tx0,last);ctx.moveTo(tx1,B.y+17*u);ctx.lineTo(tx1,last);ctx.stroke();
  dashLine(ctx,mxp,B.y+15*u,mxp,last,th.accent,u,1.2);
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="right";ctx.fillText(ell(ctx,"running total",Math.max(0,tx0-x0-8*u)),tx0-10*u,B.y+11*u);
  var cy=function(i){return by(i)+bh(i)/2},pts=it.map(function(d,i){return [tx0+tw*Math.max(0,Math.min(100,d.cum||0))/100*k,cy(i)]});
  it.forEach(function(d,i){
    if(d.other&&i>0){ctx.fillStyle=th.rule;ctx.fillRect(B.x,L.rowTop[i],tx0-B.x-6*u,Math.max(1,u))}
    rowLabels(ctx,L,it,B,th,u,i,x0-12*u);
    var w=Math.max(1.5*u,(d.value||0)*sc*k);if(d.other)otherBar(ctx,x0,by(i),w,bh(i),th,u);else{ctx.fillStyle=d.hi?th.accent:th.neutral;bar(ctx,x0,by(i),w,bh(i),3*u,"right")}
    F(ctx,500,12*u,MONO);ctx.textAlign="left";ctx.fillStyle=th.ink;ctx.globalAlpha=k;halo(ctx,vt(d),x0+w+8*u,cy(i)+4.5*u,th,u);ctx.globalAlpha=1;
    hits.push({x:B.x,y:L.rowTop[i],w:B.w,h:L.stacked?L.rowH[i]:L.rowH,tip:d.label+": "+fmt(d.value,s.fmt)+(d.share!=null?", "+pct(d.share)+" of the total":"")+(d.cum!=null?", "+pct(d.cum)+" with every larger group":"")})});
  ctx.strokeStyle=th.mute;ctx.lineWidth=1.6*u;ctx.beginPath();pts.forEach(function(q,i){if(i)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1])});ctx.stroke();
  pts.forEach(function(q,i){ctx.beginPath();ctx.arc(q[0],q[1],3.2*u,0,7);ctx.fillStyle=it[i].hi?th.accent:th.paper;ctx.fill();ctx.strokeStyle=it[i].hi?th.paper:th.mute;ctx.lineWidth=1.3*u;ctx.stroke()});
  return hits;
};

/* Dot plot: group averages with 95% interval whiskers and n */
DRAW.dot=function(ctx,s,B,th,u,t){
  var it=(s.items||[]).filter(function(d){return fin(d.value)}),n=it.length,hits=[],lo=Infinity,hi=-Infinity,k=ease(t);if(!n)return empty(ctx,B,th,u,"No groups to show");
  it.forEach(function(d){[d.value,d.lo,d.hi].forEach(function(v){if(fin(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}})});if(s.ref&&fin(s.ref.value)){lo=Math.min(lo,s.ref.value);hi=Math.max(hi,s.ref.value)}
  var pad=(hi-lo)*.08||Math.abs(hi)*.1||1;lo-=pad;hi+=pad;
  F(ctx,400,11*u,MONO);var nt=function(d){return d.n!=null?"n "+Number(d.n).toLocaleString("en-US"):""},nw=0;it.forEach(function(d){nw=Math.max(nw,ctx.measureText(nt(d)).width)});
  F(ctx,500,11.5*u,MONO);var side=function(d){return fmt(d.value,s.fmt)+(d.n!=null?"  "+nt(d):"")},sw=0;it.forEach(function(d){sw=Math.max(sw,ctx.measureText(side(d)).width)});
  var top=s.ref?22*u:8*u,bot=44*u,L=rowsLayout(ctx,it.map(function(d){return {label:d.label,hl:d.hl,hi:d.hl}}),B,u,top,bot,{barH:12*u,maxRow:40,indent:sw+12*u});
  var px0=L.stacked?B.x+6*u:B.x+L.lw+16*u,px1=L.stacked?B.x+B.w-8*u:B.x+B.w-nw-14*u;
  var tk=ticks(lo,hi,Math.max(2,Math.min(5,Math.floor((px1-px0)/(80*u))))),tl=fmtAxis(tk,s.fmt);lo=tk[0];hi=tk[tk.length-1];
  var xs=function(v){return px0+(v-lo)/(hi-lo)*(px1-px0)},rowsBot=L.rowTop[n-1]+(L.stacked?L.rowH[n-1]:L.rowH),cy=function(i){return L.stacked?L.barY(i)+L.barH/2:L.cy(i)};
  ctx.strokeStyle=th.rule;ctx.lineWidth=u;F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;var lastR=-1e9;
  tk.forEach(function(v,i){var X=Math.round(xs(v))+.5;ctx.beginPath();ctx.moveTo(X,B.y+top-4*u);ctx.lineTo(X,rowsBot);ctx.stroke();var w=ctx.measureText(tl[i]).width,l=Math.max(B.x,Math.min(B.x+B.w-w,X-w/2));if(l>lastR+8*u){ctx.textAlign="left";ctx.fillText(tl[i],l,rowsBot+16*u);lastR=l+w}});
  if(s.ref&&fin(s.ref.value)){var rx=xs(s.ref.value);dashLine(ctx,rx,B.y+14*u,rx,rowsBot,th.ink,u);F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;var rl=s.ref.label||fmt(s.ref.value,s.fmt),rw=ctx.measureText(rl).width;ctx.textAlign="left";ctx.fillText(rl,Math.max(B.x,Math.min(B.x+B.w-rw,rx-rw/2)),B.y+9*u)}
  it.forEach(function(d,i){var y=cy(i),c=d.hl?th.accent:th.ink;
    rowLabels(ctx,L,it.map(function(q){return {label:q.label,hi:q.hl}}),B,th,u,i,px0-14*u);
    var mid=xs(d.value),a=fin(d.lo)?xs(d.lo):mid,b=fin(d.hi)?xs(d.hi):mid;a=mid+(a-mid)*k;b=mid+(b-mid)*k;
    ctx.strokeStyle=d.hl?th.accent:th.mute;ctx.lineWidth=1.6*u;ctx.beginPath();ctx.moveTo(a,y);ctx.lineTo(b,y);ctx.moveTo(a,y-5*u);ctx.lineTo(a,y+5*u);ctx.moveTo(b,y-5*u);ctx.lineTo(b,y+5*u);ctx.stroke();
    ctx.beginPath();ctx.arc(mid,y,(d.hl?5.5:4.5)*u,0,7);ctx.fillStyle=c;ctx.fill();ctx.strokeStyle=th.paper;ctx.lineWidth=1.5*u;ctx.stroke();
    F(ctx,d.hl?600:500,11.5*u,MONO);ctx.fillStyle=th.ink;var vs=fmt(d.value,s.fmt),vw=ctx.measureText(vs).width;ctx.globalAlpha=k;
    if(L.stacked){ctx.textAlign="right";ctx.fillText(vs,B.x+B.w-(d.n!=null?ctx.measureText("  "+nt(d)).width:0),L.rowTop[i]+L.lh-3*u);F(ctx,400,11.5*u,MONO);ctx.fillStyle=th.mute;if(d.n!=null)ctx.fillText("  "+nt(d),B.x+B.w,L.rowTop[i]+L.lh-3*u)}
    else if(b+8*u+vw<=px1+4*u){ctx.textAlign="left";boxed(ctx,vs,b+8*u,y+4*u,th,u)}else if(a-8*u-vw>=px0-2*u){ctx.textAlign="right";boxed(ctx,vs,a-8*u,y+4*u,th,u)}else{ctx.textAlign="center";boxed(ctx,vs,mid,y-8*u,th,u)}
    ctx.globalAlpha=1;if(!L.stacked){F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="right";ctx.fillText(nt(d),B.x+B.w,y+4*u)}
    hits.push({x:B.x,y:L.rowTop[i],w:B.w,h:L.stacked?L.rowH[i]:L.rowH,tip:d.label+": average "+fmt(d.value,s.fmt)+(fin(d.lo)&&fin(d.hi)?", likely range for the average (95%) "+fmt(d.lo,s.fmt)+" to "+fmt(d.hi,s.fmt):"")+(d.n!=null?", "+Number(d.n).toLocaleString("en-US")+" rows":""),px:mid,py:y})});
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="left";ctx.fillText(ell(ctx,"Dot: average. Line: likely range for the average (95%).",B.w),B.x,rowsBot+34*u);
  return hits;
};

/* deterministic jitter in [0,1) */
function jit(i){var x=Math.sin(i*12.9898+78.233)*43758.5453;return x-Math.floor(x)}
/* Strip plot: every value as a dot, unusual ones in the accent, the extreme rows labeled */
DRAW.strip=function(ctx,s,B,th,u,t){
  var vals=(s.values||[]).filter(fin),hits=[],k=ease(t),i;if(!vals.length)return empty(ctx,B,th,u,"No values to show");
  var npos=vals.filter(function(v){return v>0}).length,LOG=!!s.log&&npos>=vals.length*.95&&npos>1,dropped=LOG?vals.length-npos:0;if(LOG)vals=vals.filter(function(v){return v>0});
  var sv=vals.slice().sort(function(a,b){return a-b}),n=sv.length;
  var marks=(s.marks||[]).filter(function(m){return fin(m.value)&&(!LOG||m.value>0)}),lo=sv[0],hi=sv[n-1];marks.forEach(function(m){lo=Math.min(lo,m.value);hi=Math.max(hi,m.value)});
  var tk,tl,f;if(LOG){tk=logTicks(lo,hi);tl=logLabels(tk,s.fmt);f=function(v){return Math.log10(v)}}else{tk=ticks(lo,hi,Math.max(2,Math.min(6,Math.floor(B.w/(90*u)))));tl=fmtAxis(tk,s.fmt);f=function(v){return v}}
  var x0=B.x+8*u,x1=B.x+B.w-8*u,a0=f(tk[0]),a1=f(tk[tk.length-1]),xs=function(v){return x0+(f(v)-a0)/((a1-a0)||1)*(x1-x0)};
  var nm=Math.min(3,marks.length),labTop=B.y+4*u,rowH=15*u,bandTop=B.y+(nm?nm*rowH+14*u:12*u),bandBot=Math.max(bandTop+30*u,B.y+B.h-58*u),bm=(bandTop+bandBot)/2,axY=bandBot+12*u;
  /* quartile box and median behind the dots */
  var q=function(p){var h=(n-1)*p,l=Math.floor(h);return sv[l]+(h-l)*((sv[Math.min(n-1,l+1)])-sv[l])},q1=q(.25),q3=q(.75),md=q(.5);
  if(!LOG||q1>0){ctx.fillStyle=alpha(th.neutral,.2);ctx.fillRect(xs(q1),bandTop,Math.max(1,xs(q3)-xs(q1)),bandBot-bandTop)}
  var fl=s.fences&&fin(s.fences.lo)&&(!LOG||s.fences.lo>0)&&s.fences.lo>=tk[0]?s.fences.lo:null,fh=s.fences&&fin(s.fences.hi)&&s.fences.hi<=tk[tk.length-1]?s.fences.hi:null;
  [fl,fh].forEach(function(v){if(v!=null)dashLine(ctx,xs(v),bandTop-4*u,xs(v),bandBot+4*u,th.mute,u)});
  ctx.strokeStyle=th.ink;ctx.lineWidth=2*u;ctx.beginPath();ctx.moveTo(xs(md),bandTop);ctx.lineTo(xs(md),bandBot);ctx.stroke();
  var r=Math.max(1.8*u,Math.min(2.8*u,B.w/300)),da=dotAlpha(th,n),step=Math.max(1,Math.ceil(vals.length/2000));
  for(i=0;i<vals.length;i+=step){var v=vals[i];if(LOG&&v<=0)continue;var out=(fl!=null&&v<fl)||(fh!=null&&v>fh)||(s.fences&&fin(s.fences.hi)&&v>s.fences.hi)||(s.fences&&fin(s.fences.lo)&&v<s.fences.lo);
    ctx.fillStyle=out?alpha(th.accent,.9*k):alpha(th.ink,da*k);ctx.beginPath();ctx.arc(xs(v),bandTop+4*u+(bandBot-bandTop-8*u)*jit(i),r,0,7);ctx.fill()}
  /* axis */
  ctx.strokeStyle=th.rule;ctx.lineWidth=u;ctx.beginPath();ctx.moveTo(x0,axY-8*u);ctx.lineTo(x1,axY-8*u);ctx.stroke();
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;var lastR=-1e9;tk.forEach(function(v,j){var w=ctx.measureText(tl[j]).width,l=Math.max(B.x,Math.min(B.x+B.w-w,xs(v)-w/2));if(l>lastR+8*u){ctx.textAlign="left";ctx.fillText(tl[j],l,axY+8*u);lastR=l+w}});
  var legend="median "+fmt(md,s.fmt)+(fh!=null?" · unusual above "+fmt(fh,s.fmt):s.fences&&fin(s.fences.hi)?" · unusual above "+fmt(s.fences.hi,s.fmt):"")+(fl!=null?" · below "+fmt(fl,s.fmt):"")+(LOG?" · log scale":"")+(dropped?" · "+dropped+" at or below zero left out":"");
  F(ctx,400,11*u,MONO);ctx.textAlign="left";ctx.fillStyle=th.mute;para(ctx,legend,B.x,axY+26*u,B.w,14*u,3);
  /* labeled rows, placed in up to three lines above the band with leader lines */
  var used=[];marks.slice(0,nm).forEach(function(m,j){var X=xs(m.value),lab=fmt(m.value,s.fmt)+" · "+m.label;F(ctx,500,11.5*u,SANS);var maxW=B.w*.92,w=Math.min(ctx.measureText(lab).width,maxW),right=X>B.x+B.w/2,l=right?Math.max(B.x,X-w):Math.min(X,B.x+B.w-w),row=0;
    while(row<nm-1&&used.some(function(q){return q[0]===row&&l<q[2]+10*u&&l+w>q[1]-10*u}))row++;used.push([row,l,l+w]);
    var ty=labTop+rowH*(row+1)-3*u;ctx.strokeStyle=th.mute;ctx.lineWidth=u;ctx.beginPath();ctx.moveTo(X,ty+3*u);ctx.lineTo(X,bm-4*u);ctx.stroke();
    ctx.beginPath();ctx.arc(X,bm,4*u,0,7);ctx.strokeStyle=th.accent;ctx.lineWidth=1.8*u;ctx.stroke();
    ctx.fillStyle=th.ink;ctx.textAlign="left";halo(ctx,ell(ctx,lab,maxW),l,ty,th,u);hits.push({x:l,y:ty-12*u,w:w,h:16*u,tip:m.label+": "+fmt(m.value,s.fmt)})});
  hits.push({x:x0,y:bandTop,w:x1-x0,h:bandBot-bandTop,tip:n.toLocaleString("en-US")+(n===1?" value":" values")+". Median "+fmt(md,s.fmt)+", middle half "+fmt(q1,s.fmt)+" to "+fmt(q3,s.fmt)+"."});
  return hits;
};

/* Waterfall: start, the steps that moved it, end */
DRAW.waterfall=function(ctx,s,B,th,u,t){
  if(!s.start||!s.end||!fin(s.start.value)||!fin(s.end.value))return empty(ctx,B,th,u,"No change to show");
  var steps=(s.steps||[]).filter(function(d){return fin(d.delta)}),bars=[],lvl=s.start.value,i,k=ease(t),hits=[];
  bars.push({label:s.start.label,a:0,b:lvl,total:true,v:lvl});
  var big=-1;steps.forEach(function(d,j){if(big<0||Math.abs(d.delta)>Math.abs(steps[big].delta))big=j});
  steps.forEach(function(d,j){bars.push({label:d.label,a:lvl,b:lvl+d.delta,v:d.delta,hi:d.hi!=null?!!d.hi:j===big,other:!!d.other});lvl+=d.delta});
  bars.push({label:s.end.label,a:0,b:s.end.value,total:true,v:s.end.value});
  var levels=[];bars.forEach(function(b){if(!b.total)levels.push(b.a,b.b);else levels.push(b.b)});
  var mn=Math.min.apply(null,levels),mx=Math.max.apply(null,levels),floor=0,cut=false;
  /* when the totals dwarf the steps, the axis starts above zero and the total bars show a break */
  if(mn>0&&(mx-mn)<.5*mx){var span=mx-mn||mx*.1,tk0=ticks(mn-span*.35,mx+span*.12,4);floor=tk0[0];cut=floor>0}
  if(mn<0)floor=mn;
  if(B.w/(bars.length*u)<62)return waterfallRows(ctx,s,B,th,u,k,bars,floor,cut,mn,mx);
  var tk=ticks(Math.min(floor,mn<0?mn-(mx-mn)*.08:floor),mx+(mx-Math.min(floor,mn))*.1,nY(B,u,4,58)),tl=fmtAxis(tk,s.fmt),aw=axisW(ctx,tl,u);
  var x0=B.x+aw,x1=B.x+B.w-4*u,y0=B.y+B.h-36*u,y1=B.y+22*u,lo=tk[0],hi=tk[tk.length-1],ys=function(q){return y0-(q-lo)/(hi-lo)*(y0-y1)};
  var slot=(x1-x0)/bars.length,bw=Math.min(slot*.62,56*u);
  yAxis(ctx,tk,tl,th,u,ys,x0,x1);
  bars.forEach(function(b,j){var cx=x0+slot*(j+.5),a=b.total?Math.max(lo,Math.min(0,b.b)):b.a,bb=b.total?b.b:b.a+(b.b-b.a)*k,ya=ys(Math.max(lo,a)),yb=ys(bb),top=Math.min(ya,yb),h=Math.max(1.5*u,Math.abs(ya-yb));
    if(b.other)otherBar(ctx,cx-bw/2,top,bw,h,th,u);else{ctx.fillStyle=b.total?th.ink:b.hi?th.accent:b.v<0?th.neg:th.neutral;ctx.fillRect(cx-bw/2,top,bw,h)}
    if(b.total&&cut){ctx.strokeStyle=th.paper;ctx.lineWidth=2.5*u;ctx.beginPath();ctx.moveTo(cx-bw/2-2*u,y0-9*u);ctx.lineTo(cx+bw/2+2*u,y0-15*u);ctx.moveTo(cx-bw/2-2*u,y0-4*u);ctx.lineTo(cx+bw/2+2*u,y0-10*u);ctx.stroke()}
    if(j<bars.length-1){var nx=x0+slot*(j+1.5);ctx.strokeStyle=th.mute;ctx.lineWidth=u;ctx.setLineDash([2*u,2*u]);ctx.beginPath();ctx.moveTo(cx+bw/2,ys(b.b));ctx.lineTo(nx-bw/2,ys(b.b));ctx.stroke();ctx.setLineDash([])}
    var vs=b.total?fmt(b.v,s.fmt):signed(b.v,s.fmt);F(ctx,b.total||b.hi?600:400,b.total||b.hi?12*u:11*u,b.total||b.hi?SANS:MONO);ctx.fillStyle=b.total||b.hi?th.ink:th.mute;ctx.textAlign="center";ctx.globalAlpha=b.total?1:k;
    var up=b.total||b.v>=0;if(ctx.measureText(vs).width>slot-2*u&&Math.abs(b.v)>=1000){var cv=numLabel(b.v,s.fmt,1,Math.abs(b.v)>=1e9?1e9:Math.abs(b.v)>=1e6?1e6:1e3).replace(/\.0(?=[KMB])/,"");vs=b.total?cv:(b.v>0?"+"+cv:cv)}vs=ell(ctx,vs,slot+8*u);halo(ctx,vs,cx,up?top-6*u:top+h+14*u,th,u);ctx.globalAlpha=1;
    F(ctx,b.total||b.hi?600:400,11.5*u,SANS);ctx.fillStyle=b.total||b.hi?th.ink:th.mute;var L2=wrapN(ctx,b.label,slot-4*u,2);L2.forEach(function(l,q){txt(ctx,l,cx,y0+16*u+q*14*u)});
    hits.push({x:cx-slot/2,y:y1,w:slot,h:y0-y1,tip:b.label+": "+(b.total?fmt(b.v,s.fmt):signed(b.v,s.fmt)+" (from "+fmt(b.a,s.fmt)+" to "+fmt(b.b,s.fmt)+")")})});
  if(cut){F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="left";ctx.fillText(ell(ctx,"Axis starts at "+tl[0],B.w*.6),B.x,B.y+11*u)}
  return hits;
};

function shortVal(v,f,total){var a=Math.abs(v),cv=a>=1000?numLabel(v,f,1,a>=1e9?1e9:a>=1e6?1e6:1e3).replace(/\.0(?=[KMB])/,""):fmt(v,f);return total?cv:(v>0?"+"+cv:cv)}
function waterfallRows(ctx,s,B,th,u,k,bars,floor,cut,mn,mx){
  var n=bars.length,hits=[],top=cut?20*u:6*u,bot=26*u,rowH=Math.min(30*u,(B.h-top-bot)/n),bh=Math.min(16*u,rowH*.62);
  var lab=bars.map(function(b){return {label:b.label,hi:b.total||b.hi}});F(ctx,400,12.5*u,SANS);var lw=0;lab.forEach(function(d){F(ctx,d.hi?600:400,12.5*u,SANS);lw=Math.max(lw,ctx.measureText(String(d.label)).width)});lw=Math.min(lw,B.w*.3);
  var vals=bars.map(function(b){return shortVal(b.v,s.fmt,b.total)});F(ctx,500,11.5*u,MONO);var vw=0;vals.forEach(function(v){vw=Math.max(vw,ctx.measureText(v).width)});
  var x0=B.x+lw+10*u,x1=B.x+B.w-vw-10*u,tk=ticks(Math.min(floor,mn<0?mn-(mx-mn)*.08:floor),mx+(mx-Math.min(floor,mn))*.06,Math.max(2,Math.min(4,Math.floor((x1-x0)/(70*u))))),tl=fmtAxis(tk,s.fmt),lo=tk[0],hi=tk[tk.length-1];
  var xs=function(q){return x0+(q-lo)/(hi-lo)*(x1-x0)},yb=B.y+top+rowH*n;
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;var lastR=-1e9;tk.forEach(function(v,i){var X=Math.round(xs(v))+.5;ctx.strokeStyle=Math.abs(v)<1e-12?th.mute:th.rule;ctx.lineWidth=u;ctx.beginPath();ctx.moveTo(X,B.y+top-4*u);ctx.lineTo(X,yb);ctx.stroke();
    var w=ctx.measureText(tl[i]).width,l=Math.max(B.x,Math.min(B.x+B.w-w,X-w/2));if(l>lastR+8*u){ctx.textAlign="left";ctx.fillText(tl[i],l,yb+16*u);lastR=l+w}});
  if(cut){ctx.textAlign="left";ctx.fillText(ell(ctx,"Axis starts at "+tl[0],B.w),B.x,B.y+11*u)}
  bars.forEach(function(b,j){var cy=B.y+top+rowH*(j+.5),a=b.total?Math.max(lo,Math.min(0,b.b)):b.a,bb=b.total?b.b:b.a+(b.b-b.a)*k,xa=xs(Math.max(lo,a)),xb=xs(bb),l=Math.min(xa,xb),w=Math.max(1.5*u,Math.abs(xb-xa));
    F(ctx,lab[j].hi?600:400,12.5*u,SANS);ctx.fillStyle=b.total||b.hi?th.ink:th.mute;ctx.textAlign="right";txt(ctx,ell(ctx,b.label,lw),x0-10*u,cy+4.5*u);
    if(b.other)otherBar(ctx,l,cy-bh/2,w,bh,th,u);else{ctx.fillStyle=b.total?th.ink:b.hi?th.accent:b.v<0?th.neg:th.neutral;ctx.fillRect(l,cy-bh/2,w,bh)}
    if(b.total&&cut){ctx.strokeStyle=th.paper;ctx.lineWidth=2.5*u;ctx.beginPath();ctx.moveTo(x0+8*u,cy-bh/2-2*u);ctx.lineTo(x0+4*u,cy+bh/2+2*u);ctx.moveTo(x0+13*u,cy-bh/2-2*u);ctx.lineTo(x0+9*u,cy+bh/2+2*u);ctx.stroke()}
    if(j<n-1){ctx.strokeStyle=th.mute;ctx.lineWidth=u;ctx.setLineDash([2*u,2*u]);ctx.beginPath();ctx.moveTo(xs(b.b),cy+bh/2);ctx.lineTo(xs(b.b),cy+rowH-bh/2);ctx.stroke();ctx.setLineDash([])}
    F(ctx,b.total||b.hi?600:400,11.5*u,MONO);ctx.fillStyle=b.total||b.hi?th.ink:th.mute;ctx.textAlign="left";ctx.globalAlpha=b.total?1:k;boxed(ctx,vals[j],Math.max(xa,xb)+6*u,cy+4*u,th,u);ctx.globalAlpha=1;
    hits.push({x:B.x,y:cy-rowH/2,w:B.w,h:rowH,tip:b.label+": "+(b.total?fmt(b.v,s.fmt):signed(b.v,s.fmt)+" (from "+fmt(b.a,s.fmt)+" to "+fmt(b.b,s.fmt)+")")})});
  return hits;
}
/* the fill for a heat cell at shade k (0..1); shades where neither ink nor paper text reaches 4.5:1 are skipped */
function heatFill(th,k){function f(q){return mixHex(th.paper,th.accent,q)}function okq(q){var c=f(q);return Math.max(contrast(th.ink,c),contrast(th.paper,c))>=4.5}
  if(okq(k))return f(k);for(var d=.01;d<.5;d+=.01){if(k-d>=0&&okq(k-d))return f(k-d);if(k+d<=1&&okq(k+d))return f(k+d)}return f(k)}
/* Heatmap: one cell per row-column pair, darker for larger values; the outlined cell stands out most */
DRAW.heatmap=function(ctx,s,B,th,u,t){
  var R=s.rows||[],C=s.cols||[],cells=s.cells||[],hits=[],i,j,mx=0,k=ease(t);if(!R.length||!C.length)return empty(ctx,B,th,u,"No table to show");
  for(i=0;i<R.length;i++)for(j=0;j<C.length;j++){var c=cells[i]&&cells[i][j];if(c&&fin(c.value))mx=Math.max(mx,Math.abs(c.value))}
  F(ctx,400,12*u,SANS);var lw=0;R.forEach(function(r){lw=Math.max(lw,ctx.measureText(String(r)).width)});lw=Math.min(lw,B.w*(B.w/u<450?.3:.28));
  var gx=B.x+lw+10*u,cw=(B.x+B.w-gx)/C.length;F(ctx,500,11*u,SANS);var hl=C.map(function(c){return wrapN(ctx,c,cw-4*u,3)}),nh=Math.max.apply(null,hl.map(function(L){return L.length}));
  var cut=hl.some(function(L){return L.some(function(l){return /…$/.test(l)})}),rot=cut&&C.length>1,ang=40*Math.PI/180,rw=0;
  if(rot){C.forEach(function(c){rw=Math.max(rw,Math.min(ctx.measureText(String(c)).width,110*u))});nh=Math.ceil((rw*Math.sin(ang)+8*u)/(13*u))}
  var gy=B.y+nh*13*u+8*u,legH=30*u,ch=Math.min(44*u,(B.y+B.h-legH-gy)/R.length),hi=s.hi||[-1,-1];
  C.forEach(function(c,j){F(ctx,500,11*u,SANS);ctx.fillStyle=th.mute;
    if(rot){ctx.save();ctx.translate(gx+cw*(j+.5)+4*u,gy-6*u);ctx.rotate(ang);ctx.textAlign="right";txt(ctx,ell(ctx,c,110*u),0,0);ctx.restore()}
    else{ctx.textAlign="center";hl[j].forEach(function(l,q){txt(ctx,l,gx+cw*(j+.5),B.y+13*u*(q+1)-2*u+(nh-hl[j].length)*13*u)})}});
  var fs=Math.min(12*u,Math.max(9*u,cw/5.2));
  for(i=0;i<R.length;i++){var y=gy+ch*i;F(ctx,400,12*u,SANS);ctx.fillStyle=th.ink;ctx.textAlign="right";txt(ctx,ell(ctx,R[i],lw),gx-8*u,y+ch/2+4*u);
    for(j=0;j<C.length;j++){var c2=cells[i]&&cells[i][j],x=gx+cw*j,isHi=hi[0]===i&&hi[1]===j,val=c2&&fin(c2.value)?c2.value:null;
      var fill=val==null?th.paper:heatFill(th,(.06+.78*Math.abs(val)/(mx||1))*k);ctx.fillStyle=fill;ctx.fillRect(x+u,y+u,cw-2*u,ch-2*u);
      if(val==null){ctx.strokeStyle=th.rule;ctx.lineWidth=u;ctx.strokeRect(x+1.5*u,y+1.5*u,cw-3*u,ch-3*u)}
      var vs=val==null?"–":fmt(val,s.fmt);F(ctx,isHi?600:400,fs,MONO);
      if(ctx.measureText(vs).width<=cw-6*u){ctx.fillStyle=val==null?th.mute:contrast(th.ink,fill)>=contrast(th.paper,fill)?th.ink:th.paper;ctx.textAlign="center";ctx.fillText(vs,x+cw/2,y+ch/2+fs*.36)}
      hits.push({x:x,y:y,w:cw,h:ch,tip:R[i]+", "+C[j]+": "+vs+(c2&&c2.n!=null?" ("+Number(c2.n).toLocaleString("en-US")+(c2.n===1?" row)":" rows)"):"")})}}
  if(hi[0]>=0&&hi[1]>=0&&hi[0]<R.length&&hi[1]<C.length){ctx.strokeStyle=th.ink;ctx.lineWidth=2.5*u;ctx.strokeRect(gx+cw*hi[1]+1.25*u,gy+ch*hi[0]+1.25*u,cw-2.5*u,ch-2.5*u)}
  F(ctx,400,11*u,MONO);ctx.fillStyle=th.mute;ctx.textAlign="left";para(ctx,"Darker cells are larger."+(hi[0]>=0?" Outlined: furthest from what the totals predict.":""),B.x,gy+ch*R.length+14*u,B.w,13*u,2);
  return hits;
};

/* natural CSS height for a chart on the page, or null to keep the stylesheet height.
   w (the chart's CSS width) is optional; without it, phones are detected from the window width. */
function pageHeight(spec,lead,w){
  if(!spec)return null;if(w==null&&typeof root.innerWidth==="number"&&root.innerWidth<600)w=root.innerWidth-40;
  var narrow=w!=null&&w/1.06<450,m=measurer(),u=w!=null&&w<420?1.06:1.08,T=spec.type;
  function stacked(items,extra,barH){var prev=MINPX;MINPX=13;var h=stackedHeight(m,items,w,u,barH*u);MINPX=prev;return Math.ceil(h+extra*u+4)}
  if(T==="kpis")return kpiHeight(spec.tiles,w||900,u);
  if(T==="plate")return Math.round(Math.min(560,(w||460)*spec.h/spec.w));
  if(lead)return null;
  if(T==="hbar"){var a=Math.max(96,spec.items.length*34+(spec.ref?26:8));return narrow?Math.max(a,stacked(spec.items,(spec.ref?20:4)+4,12)):a}
  if(T==="pareto"){var p=Math.max(110,spec.items.length*30+30);return narrow?Math.max(p,stacked(spec.items,28,11)):p}
  if(T==="dot"){var d=Math.max(130,spec.items.length*38+(spec.ref?22:8)+44);return narrow?Math.max(d,stacked(spec.items,(spec.ref?22:8)+44,12)):d}
  if(T==="heatmap")return Math.max(150,(spec.rows||[]).length*(narrow?36:38)+(narrow?130:70));
  if(T==="strip")return 260;
  if(T==="waterfall"){var nb=(spec.steps||[]).length+2;return (w!=null?w:900)/(nb*u)<62?Math.max(200,Math.ceil(nb*30*u+50*u)):null}
  return null;
}
/* the height a chart needs on an export canvas of width w at unit u (CH-18), or null for "fill the space" */
function contentHeight(spec,w,u){
  if(!spec)return null;var T=spec.type,n=(spec.items||spec.rows||[]).length;
  if(T==="kpis")return kpiHeight(spec.tiles,w,u);
  if(T==="plate")return Math.min(w*spec.h/spec.w,spec.h*u*1.25);
  if(T==="hbar")return (n*40+(spec.ref?24:8))*u;
  if(T==="pareto")return (n*34+30)*u;
  if(T==="dot")return (n*40+(spec.ref?22:8)+48)*u;
  if(T==="heatmap")return (n*44+64)*u;
  return null;
}

/* ---------------- export pages ---------------- */
function canvas(w,h,th){var c=root.document.createElement("canvas");c.width=w;c.height=h;var x=c.getContext("2d");x.fillStyle=th.paper;x.fillRect(0,0,w,h);x.textBaseline="alphabetic";return {c:c,x:x}}
/* ---------------- brand kit on exports (letterhead, footer-controls) ----------------
   Everything here is a no-op when R.kit is absent, so default exports stay as they were (except the one credit). */
var MARKERS={"Internal":1,"Confidential":1,"Client confidential":1};
function kitOf(R){return R&&R.kit&&typeof R.kit==="object"?R.kit:null}
function logoOf(R,which){var k=kitOf(R),l=k&&k[which||"logo"];return l&&l.img&&l.w>0&&l.h>0?l:null}
function kitText(R,key,max){var k=kitOf(R),v=k&&typeof k[key]==="string"?k[key].replace(/[\u0000-\u001f\u007f]/g," ").trim():"";return v?graphemes(v).slice(0,max).join(""):""}
function markerOf(R){var k=kitOf(R);return k&&MARKERS[k.marker]?k.marker:""}
/* decoration that carries no text uses the exact brand color */
function deco(th){return th.brand||th.accent}
function prepLine(R){var by=R.by?"Prepared by "+R.by:"",pf=kitText(R,"preparedFor",60);return by&&pf?by+" for "+pf:by||(pf?"Prepared for "+pf:"")}
function rrect(x,X,Y,w,h,r){x.beginPath();x.moveTo(X+r,Y);x.lineTo(X+w-r,Y);x.arcTo(X+w,Y,X+w,Y+r,r);x.lineTo(X+w,Y+h-r);x.arcTo(X+w,Y+h,X+w-r,Y+h,r);x.lineTo(X+r,Y+h);x.arcTo(X,Y+h,X,Y+h-r,r);x.lineTo(X,Y+r);x.arcTo(X,Y,X+r,Y,r);x.closePath()}
/* the logo size for a box: sized by visual area, so a wide wordmark and a square mark look equally heavy */
function markSize(l,maxW,maxH){var ar=l.w/l.h,h=Math.min(maxH,maxH*Math.sqrt(1.6/ar)),w=h*ar;if(w>maxW){w=maxW;h=w/ar}return {w:w,h:h}}
/* draws R.kit.logo (or o.logo) in the box maxW x maxH whose top is Y; align left (X is the left edge), right (X is the right edge)
   or center. A logo that would vanish on the background (under about 2:1) gets a small plate. Returns {x,y,w,h} or null. */
function brandMark(x,R,th,X,Y,maxW,maxH,align,o){
  o=o||{};var l=o.logo||logoOf(R);if(!l||!(maxW>0&&maxH>0))return null;
  var bg=o.bg||th.paper,bl=lum(bg),ll=typeof l.lum==="number"?l.lum:(l.onDark?.85:.12),c=(Math.max(bl,ll)+.05)/(Math.min(bl,ll)+.05),plate=o.plate||c<(o.bg?2.5:2)||(bl<.2&&l.ink>.05);
  var pad=plate?Math.round(Math.min(maxH,maxW)*.14):0,s=markSize(l,maxW-2*pad,maxH-2*pad),bw=s.w+2*pad,bh=s.h+2*pad;
  var left=align==="right"?X-bw:align==="center"?X-bw/2:X,top=Y+(maxH-bh)/2;
  if(plate){x.fillStyle=ll>.4?(bl>.4?th.ink:"#16191d"):(bl<.4?"#ffffff":th.paper);rrect(x,left,top,bw,bh,Math.min(14,bh*.18));x.fill()}
  try{x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high"}catch(e){}
  try{x.drawImage(l.img,left+pad,top+pad,s.w,s.h)}catch(e){return null}
  return {x:left,y:top,w:bw,h:bh};
}
/* "Made with Skive A by" + the Krish & Co. logo, right-aligned at X with the text baseline at y. Returns the width used. */
function credit(x,th,X,y,size,lw){var Wg=root.Credit,t="Made with Skive A by";F(x,400,size,MONO);x.fillStyle=th.mute;x.textAlign="right";
  if(!Wg||!Wg.draw){x.fillText(t+" Krish & Co.",X,y);return x.measureText(t+" Krish & Co.").width}
  var s=Wg.size("full",lw);Wg.draw(x,"full",X-s.w,y-s.h*.62,s.w,Wg.colorFor(th));x.fillStyle=th.mute;x.textAlign="right";x.fillText(t,X-s.w-size*.7,y);return s.w+size*.7+x.measureText(t).width}
/* the diagonal DRAFT mark, drawn last */
function draft(x,R,th,W,H){var k=kitOf(R);if(!k||!k.draft)return;x.save();x.translate(W/2,H/2);x.rotate(-Math.atan2(H,W));F(x,600,Math.round(Math.min(W,H)*.24),SANS);x.fillStyle=alpha(th.ink,.06);x.textAlign="center";x.fillText("DRAFT",0,Math.min(W,H)*.08);x.restore()}
/* left and right footer text, credit on the last page; nothing changes on non-last pages when there is no kit */
function footLine(x,R,th,W,M,y,size,left,num,last,oldRight,reserve,lw){
  var k=kitOf(R);F(x,400,size,MONO);x.fillStyle=th.mute;
  if(!k&&!last){x.textAlign="left";x.fillText(ell(x,left,W-2*M-reserve),M,y);x.textAlign="right";x.fillText(oldRight,W-M,y);return}
  var ms=markerOf(R).toUpperCase(),used=last?credit(x,th,W-M,y,size,lw):0;
  function seg(t,bold){if(!t)return;F(x,bold?600:400,size,MONO);x.fillStyle=bold?th.ink:th.mute;x.textAlign="right";x.fillText(t,W-M-used,y);used+=x.measureText(t).width}
  /* right to left: credit, page number, then the label (in ink, so it reads as a label) */
  if(num){seg(used?"  ·  ":"");seg(num)}if(ms){seg(used?"  ·  ":"");seg(ms,true)}
  var ft=kitText(R,"footer",80);
  /* the footer line often already names the firm: then "· By" would repeat it */
  if(ft&&R.by&&ft.toLowerCase().indexOf(String(R.by).toLowerCase())>=0)left=left.replace("  ·  "+R.by,"");
  F(x,400,size,MONO);x.fillStyle=th.mute;x.textAlign="left";x.fillText(ell(x,(ft?ft+"  ·  ":"")+left,Math.max(60,W-2*M-used-size*2.5)),M,y)}
/* small running header on PDF pages after the first: the title beside the accent bar, the logo on the right */
function runHead(x,R,th,W,M){if(!kitOf(R))return;var m=brandMark(x,R,th,W-M,44,300,64,"right"),room=W-2*M-150-(m?m.w+40:0);
  F(x,400,20,MONO);x.fillStyle=th.mute;x.textAlign="left";if(room>80)txt(x,ell(x,R.title||"",room),M+150,95)}
/* cover page at the front of the page set (only with a kit): classic or band, "Prepared by X for Y", the date and a client logo */
function coverPage(R,size){
  var th=themeOf(R),k=kitOf(R)||{},W=size.W,H=size.H,M=110,o=canvas(W,H,th),x=o.x,band=k.cover==="band",y,cl=logoOf(R,"clientLogo"),b2=th.brand2;
  var tSize=band?112:124,title=R.title||"Untitled report";
  if(band){var bandH=Math.round(H*.46);x.fillStyle=deco(th);x.fillRect(0,0,W,bandH);if(b2){x.fillStyle=b2;x.fillRect(0,bandH,W,14)}
    var tc=th.onBrand||(contrast("#ffffff",deco(th))>=4.5?"#ffffff":th.ink);
    brandMark(x,R,th,M,120,Math.min(680,W-2*M),250,"left",{bg:deco(th)});
    F(x,400,tSize,SERIF);var L=wrap(x,title,W-2*M);while(L.length>3&&tSize>72){tSize-=8;F(x,400,tSize,SERIF);L=wrap(x,title,W-2*M)}
    var lh=tSize*1.02,n=Math.min(3,L.length),ty=bandH-90-(n-1)*lh;
    kicker(x,R.sample?"Sample report":"Report",M,ty-tSize*.95,th,24,tc,W-2*M);F(x,400,tSize,SERIF);x.fillStyle=tc;x.textAlign="left";para(x,title,M,ty,W-2*M,lh,3);
    y=bandH+150}
  else{brandMark(x,R,th,M,150,Math.min(700,W-2*M),250,"left");
    y=Math.round(H*.40);x.fillStyle=deco(th);x.fillRect(M,y-110,160,10);if(b2){x.fillStyle=b2;x.fillRect(M+172,y-110,60,10)}
    kicker(x,R.sample?"Sample report":"Report",M,y-30,th,24,th.accent,W-2*M);
    F(x,400,tSize,SERIF);x.fillStyle=th.ink;x.textAlign="left";y=para(x,title,M,y+tSize*.9,W-2*M,tSize*1.02,4)+40}
  var pl=prepLine(R);F(x,400,36,SANS);x.fillStyle=th.ink;x.textAlign="left";if(pl){txt(x,ell(x,pl,W-2*M),M,y);y+=56}
  F(x,400,30,SANS);x.fillStyle=th.mute;if(R.date){x.fillText(ell(x,R.date,W-2*M),M,y);y+=50}
  if(cl){var cy=Math.max(y+80,H-460);rule(x,M,cy,W-2*M,th);kicker(x,"Prepared for",M,cy+56,th,20,th.mute);brandMark(x,R,th,M,cy+86,560,170,"left",{logo:cl})}
  var mk=markerOf(R);rule(x,M,H-118,W-2*M,th);F(x,600,21,MONO);x.fillStyle=th.ink;x.textAlign="left";if(mk)x.fillText(mk.toUpperCase(),M,H-76);
  var ft=kitText(R,"footer",80);if(ft){F(x,400,21,MONO);x.fillStyle=th.mute;x.textAlign="right";x.fillText(ell(x,ft,W-2*M-(mk?400:0)),W-M,H-76)}
  draft(x,R,th,W,H);return o.c;
}
function kicker(x,text,X,Y,th,size,color,maxW){F(x,500,size,MONO);x.fillStyle=color||th.mute;x.textAlign="left";try{x.letterSpacing=(size*.08)+"px"}catch(e){}var s=String(text).toUpperCase();x.fillText(maxW?ell(x,s,maxW):s,X,Y);try{x.letterSpacing="0px"}catch(e){}}
function rule(x,X,Y,W,th,strong){x.fillStyle=strong?th.ink:th.rule;x.fillRect(X,Y,W,strong?3:2)}
/* page footer. The Krish & Co. credit appears once, on the last page; other pages keep "Made with Skive A" when there is
   no kit, and the user's footer line, label and page numbers when there is one */
function footer(x,R,th,W,H,M,page,pages){rule(x,M,H-118,W-2*M,th);var num=pages>1?"Page "+page+" of "+pages:"";
  footLine(x,R,th,W,M,H-76,21,R.title+(R.by?"  ·  "+R.by:"")+(R.filterText?"  ·  "+R.filterText:""),num,page===pages,(num?num+"  ·  ":"")+"Made with Skive A",520,180);draft(x,R,th,W,H)}
function sourceLine(R){var rows=R.rows||0,cols=R.columns||0;return (R.sample?"Sample data · ":"")+(R.source||"")+" · "+rows.toLocaleString("en-US")+(rows===1?" row":" rows")+" · "+cols+(cols===1?" column":" columns")+(R.filterText?" · "+R.filterText:"")}
function masthead(x,R,th,W,M,y,big){
  brandMark(x,R,th,W-M,y-(big?130:114),big?440:380,big?104:88,"right");
  kicker(x,sourceLine(R),M,y,th,22,null,W-2*M);y+=big?120:96;
  F(x,400,big?124:92,SERIF);x.fillStyle=th.ink;x.textAlign="left";y=para(x,R.title,M,y,W-2*M,big?122:92,big?3:2);
  F(x,400,27,SANS);x.fillStyle=th.mute;var pl=prepLine(R);x.fillText(ell(x,(pl?pl+"  ·  ":"")+(R.date||""),W-2*M),M,y-(big?50:36));return y+(big?10:6);
}
function claudeNote(x,text,X,y,W,th,size){ /* Claude-written text is always labeled */
  x.fillStyle=th.soft;var L;F(x,400,size,SANS);L=wrap(x,text,W-56);var h=L.length*size*1.45+70;x.fillRect(X,y,W,h);x.fillStyle=th.accent;x.fillRect(X,y,5,h);
  kicker(x,"Commentary written by AI",X+28,y+38,th,size*.62,th.ink);F(x,400,size,SANS);x.fillStyle=th.ink;L.forEach(function(l,i){x.fillText(l,X+28,y+38+size*1.45*(i+1))});return y+h;
}
/* the computed summary (F8): never labeled as written by AI */
function summaryList(R){return (R.summary||[]).filter(function(s){return typeof s==="string"&&s.trim()}).slice(0,4)}
function summaryBlock(x,R,th,X,y,W,size,maxLines,dry){
  var S=summaryList(R);if(!S.length)return y;var y0=y;if(!dry)kicker(x,"Summary (computed)",X,y+size*.75,th,size*.68,th.ink);y+=size*.75+size*1.55;
  S.forEach(function(s){F(x,400,size,SANS);var L=wrap(x,s,W-size*1.3);if(L.length>maxLines){L=L.slice(0,maxLines);L[maxLines-1]=ell(x,L[maxLines-1]+" …",W-size*1.3)}
    if(!dry){x.fillStyle=th.accent;x.fillRect(X,y-size*.42,size*.32,size*.32);x.fillStyle=th.ink;x.textAlign="left";L.forEach(function(l,i){txt(x,ell(x,l,W-size*1.3),X+size*1.3,y+i*size*1.4)})}
    y+=L.length*size*1.4+size*.45});
  return dry?y-y0:y;
}
function kpiBand(x,R,th,X,y,W,u){var tiles=(R.kpis||[]).filter(Boolean).slice(0,4);if(!tiles.length)return y;var h=kpiLayout(x,tiles,W,u).height;draw(x,{type:"kpis",tiles:tiles},{x:X,y:y,w:W,h:h},th,u,1);return y+h}
/* edited text (F8) wins over the computed text */
function ed(R,f){var e=R.edits&&R.edits[f.id]||{};return {headline:typeof e.headline==="string"&&e.headline.trim()?e.headline:f.headline||"",detail:typeof e.detail==="string"&&e.detail.trim()?e.detail:f.detail||""}}
function statOf(f){return f.stat||{value:"",label:""}}
function cavs(f){return (f.caveats||[]).filter(Boolean)}
function findingBlock(x,R,f,num,X,Y,W,H,th,o){ /* number, title, claim, chart; o.detail adds the paragraph */
  var y=Y,T=ed(R,f);kicker(x,(num===1?"Key finding":"Finding "+("0"+num).slice(-2))+"  ·  "+(f.title||""),X,y+20,th,o.k||19,num===1?th.accent:th.mute,W);y+=(o.hs||40)*1.15+18;
  F(x,400,o.hs||40,SERIF);x.fillStyle=th.ink;y=para(x,T.headline,X,y,W,(o.hs||40)*1.1,o.maxLines||3)-(o.hs||40)*.55;
  if(o.detail){F(x,400,o.ds||25,SANS);x.fillStyle=th.mute;y=para(x,T.detail,X,y+(o.ds||25)*1.5,W,(o.ds||25)*1.5,o.detailLines||5)-(o.ds||25)*.9}
  var bottom=Y+H,notes=[];if(o.caveats&&cavs(f).length)notes=cavs(f);
  var nh=0;if(notes.length){F(x,400,20,SANS);notes.forEach(function(n){nh+=wrap(x,"Note: "+n,W).length*29});nh+=16}
  var ch=bottom-y-24-nh,u=o.u||1.9,want=contentHeight(f.chart,W,u);if(want&&want<ch)ch=want;
  if(f.chart&&ch>120)draw(x,f.chart,{x:X,y:y+24,w:W,h:ch},th,u,1);
  if(notes.length){F(x,400,20,SANS);x.fillStyle=th.mute;var ny=bottom-nh+34;notes.forEach(function(n){ny=para(x,"Note: "+n,X,ny,W,29)})}
}
/* The book on one page: the lead's drawing and figure, its claim, two supporting facts, the question for the meeting and the
   source line with the limit most likely to matter. Used when the report is a book (R.book); the scope, units and labels are
   the ones the report uses, so the page never says more than the book does. */
/* a key figure is set smaller until it fits its column; it is never cut short */
function figure(x,t,X,Y,maxW,size,floor){F(x,400,size,SERIF);var w=x.measureText(String(t)).width;if(w>maxW){size=Math.max(floor||46,Math.floor(size*maxW/w*.985));F(x,400,size,SERIF)}x.fillText(ell(x,t,maxW),X,Y);return size}
function bookOnePager(R,size){
  var th=themeOf(R),W=size.W,H=size.H,M=110,o=canvas(W,H,th),x=o.x,fs=R.findings||[],lead=fs[0],y,full=W-2*M;
  x.fillStyle=deco(th);x.fillRect(M,84,120,8);
  y=masthead(x,R,th,W,M,150,false);rule(x,M,y,full,th,true);y+=40;
  var floorY=H-118-200,qH=0;if(R.question){F(x,400,52,SERIF);qH=52+62+58*Math.min(2,wrap(x,R.question,full).length)+4}
  if(lead){var T=ed(R,lead),st=statOf(lead);
    kicker(x,"Key finding  ·  "+(lead.title||""),M,y+10,th,20,th.accent,full);
    F(x,400,74,SERIF);x.fillStyle=th.ink;x.textAlign="left";y=para(x,T.headline,M,y+96,full,78,3);
    var colL=Math.round(full*.41),gap=64,cw=full-colL-gap,top=y+4,ph=lead.chart?Math.round(Math.min(H*.33,contentHeight(lead.chart,cw,2.2)||H*.3)):0,wideArt=lead.chart&&fs.length===1,dw=wideArt?full:colL;
    x.fillStyle=th.ink;figure(x,st.value,M,top+128,wideArt?full:colL,150,54);
    F(x,500,22,MONO);x.fillStyle=th.mute;var sy=para(x,st.label,M,top+176,dw,30,2);
    F(x,400,27,SANS);x.fillStyle=th.mute;var dy=para(x,T.detail,M,sy+24,dw,39,wideArt?6:Math.max(4,Math.floor((ph-250)/39)));
    /* nothing else to show: the drawing takes the width of the page */
    if(wideArt){ph=Math.round(Math.min(floorY-qH-dy-70,contentHeight(lead.chart,full,3)||H*.4));if(ph>200)draw(x,lead.chart,{x:M,y:dy+16,w:full,h:ph},th,2.6,1);else ph=0;y=dy+16+ph+34}
    else{if(lead.chart)draw(x,lead.chart,{x:M+colL+gap,y:top,w:cw,h:ph},th,2.2,1);y=Math.max(dy,top+ph)+34}}
  var sup=fs.slice(1,3);
  if(sup.length){rule(x,M,y,full,th);y+=52;kicker(x,sup.length===1?"One more fact":"Two more facts",M,y,th,20,th.ink);y+=18;
    /* one more fact sits beside its drawing; two stand over theirs, side by side, in whatever room the page has left */
    var solo=sup.length===1&&!!sup[0].chart,gw=solo?Math.round(full*.41):sup.length===1?full:(full-70)/2,bot=y,room;
    sup.forEach(function(f,i){var cx=M+i*(gw+70),T=ed(R,f),st=statOf(f);
      x.fillStyle=th.accent;x.textAlign="left";figure(x,st.value,cx,y+96,gw,96,46);
      F(x,500,20,MONO);x.fillStyle=th.mute;var ly=para(x,st.label,cx,y+136,gw,28,2);
      F(x,400,38,SERIF);x.fillStyle=th.ink;var hy=para(x,T.headline,cx,ly+34,gw,42,solo?5:4);
      if(solo&&T.detail){F(x,400,24,SANS);x.fillStyle=th.mute;hy=para(x,T.detail,cx,hy+2,gw,35,Math.max(1,Math.min(7,Math.floor((floorY-qH-hy-30)/35))))}bot=Math.max(bot,hy)});
    if(solo){var sw=full-gw-64,sh=Math.min(floorY-qH-y-46,contentHeight(sup[0].chart,sw,1.9)||H*.24);if(sh>=200){draw(x,sup[0].chart,{x:M+gw+64,y:y+14,w:sw,h:sh},th,1.9,1);bot=Math.max(bot,y+14+sh)}}
    else{room=floorY-qH-bot-44;if(sup.length===2&&room>=230&&sup.every(function(f){return f.chart})){var hs=sup.map(function(f){return Math.min(room,contentHeight(f.chart,gw,1.7)||room)}),hm=Math.max.apply(null,hs);
      sup.forEach(function(f,i){draw(x,f.chart,{x:M+i*(gw+70),y:bot+10,w:gw,h:hs[i]},th,1.7,1)});bot+=10+hm}}
    y=bot+18}
  if(R.question){rule(x,M,y,full,th);y+=52;kicker(x,"A question for the meeting",M,y,th,20,th.accent);
    F(x,400,52,SERIF);x.fillStyle=th.ink;x.textAlign="left";y=para(x,R.question,M,y+62,full,58,2)+4}
  var notes=H-118-200;if(y<notes)y=notes;rule(x,M,y,full,th);y+=44;
  kicker(x,"Source and limits",M,y,th,18,th.ink);F(x,400,21,SANS);x.fillStyle=th.mute;
  para(x,sourceLine(R)+". "+(R.limit||R.qualityText||""),M,y+38,full,30,3);
  footer(x,R,th,W,H,M,1,1);return o.c;
}
function onePager(R,size){
  if(R.book)return bookOnePager(R,size);
  var th=themeOf(R),W=size.W,H=size.H,M=110,o=canvas(W,H,th),x=o.x,fs=R.findings||[],y;
  x.fillStyle=deco(th);x.fillRect(M,84,120,8);
  y=masthead(x,R,th,W,M,150,false);rule(x,M,y,W-2*M,th,true);y+=30;
  var footY=H-118,half0=(W-2*M-70)/2;F(x,400,20,SANS);var nl=Math.min(6,Math.max(wrap(x,R.qualityText||"",half0).length,wrap(x,R.methodShort||"",half0).length)),notesH=Math.max(170,Math.min(290,110+nl*29));
  if((R.kpis||[]).length){y=kpiBand(x,R,th,M,y+6,W-2*M,1.9)+26}
  var sh=summaryBlock(x,R,th,M,y,W-2*M,25,2,true);if(sh){y=summaryBlock(x,R,th,M,y,W-2*M,25,2)+18}
  var hf=fs[0],rest=fs.slice(1,5),avail=footY-notesH-y;
  /* grid rows are at least 300 tall and the key finding at least 460; findings that do not fit are left to the page set */
  var want=Math.ceil(rest.length/2),r=want;while(r>0&&avail-r*450-46<440)r--;rest=rest.slice(0,r*2);
  var hh=r?Math.max(440,Math.min(660,avail-r*450-46)):avail-20;
  if(hf){
    var T=ed(R,hf),st=statOf(hf);
    kicker(x,"Key finding  ·  "+(hf.title||""),M,y+26,th,20,th.accent,W-2*M);
    F(x,400,68,SERIF);x.fillStyle=th.ink;var y2=para(x,T.headline,M,y+104,W-2*M,72,2);
    var top=y2-20,bh=y+hh-top;
    x.fillStyle=th.ink;figure(x,st.value,M,top+120,430,130,54);
    F(x,500,22,MONO);x.fillStyle=th.mute;var sy=para(x,st.label,M,top+162,420,30,2);
    F(x,400,25,SANS);x.fillStyle=th.mute;para(x,(R.notes&&R.notes[hf.id])||T.detail,M,sy+22,420,37,Math.max(2,Math.floor((top+bh-sy-30)/37)));
    if(hf.chart){var cw=W-2*M-480,chH=bh-20,want=contentHeight(hf.chart,cw,1.9);if(want&&want<chH)chH=want;draw(x,hf.chart,{x:M+480,y:top+10,w:cw,h:chH},th,1.9,1)}
    y+=hh+20;
  }
  if(rest.length){
    rule(x,M,y,W-2*M,th);y+=26;var gridTop=y;
    var rows=Math.ceil(rest.length/2),gw=(W-2*M-70)/2,gh=(footY-notesH-gridTop-(rows-1)*40)/rows;
    rest.forEach(function(f,i){var cx=M+(i%2)*(gw+70),cy=gridTop+Math.floor(i/2)*(gh+40);
      findingBlock(x,R,f,i+2,rest.length===1?M:cx,cy,rest.length===1?W-2*M:gw,gh,th,{hs:rows>1?36:42,maxLines:3,k:17,u:1.75})});
  }
  y=footY-notesH+20;rule(x,M,y,W-2*M,th);y+=44;
  var half=(W-2*M-70)/2;
  kicker(x,"Data quality",M,y,th,18,th.ink);kicker(x,"Method",M+half+70,y,th,18,th.ink);
  F(x,400,20,SANS);x.fillStyle=th.mute;para(x,R.qualityText||"",M,y+38,half,29,6);para(x,R.methodShort||"",M+half+70,y+38,half,29,6);
  footer(x,R,th,W,H,M,1,1);return o.c;
}
/* R.since: app.js inserts a "Since last edition" page right after the summary page, so the page count and the numbers printed on the
   pages after it include that page (the outline here still indexes the pages returned) */
function pageSet(R,size){
  var th=themeOf(R),W=size.W,H=size.H,M=110,pages=[],fs=R.findings||[],body=fs.slice(1),cov=!!kitOf(R),ex=R.since?1:0,np=(cov?1:0)+1+Math.ceil(body.length/2)+1+ex,o,x,y,outline=[];
  /* with a brand kit, a cover page comes first */
  if(cov){pages.push(coverPage(R,size));outline.push({title:"Cover",page:1})}
  /* page 1: the headline numbers, the summary and the key finding */
  outline.push({title:fs[0]?"Summary and key finding":"Summary",page:pages.length+1});
  o=canvas(W,H,th);x=o.x;x.fillStyle=deco(th);x.fillRect(M,84,120,8);
  y=masthead(x,R,th,W,M,170,true);rule(x,M,y,W-2*M,th,true);y+=40;
  if((R.kpis||[]).length){y=kpiBand(x,R,th,M,y,W-2*M,2)+36}
  if(summaryList(R).length){y=summaryBlock(x,R,th,M,y,W-2*M,27,2)+24}
  if(R.claude&&R.claude.summary){y=claudeNote(x,R.claude.summary,M,y,W-2*M,th,27)+44}
  if(fs[0]){var listH=fs.length>1?Math.min(6,fs.length-1)*64+120:0,fh=H-118-40-listH-y;
    if(fh<560&&fs.length>1){listH=Math.min(3,fs.length-1)*64+120;fh=H-118-40-listH-y}
    /* a crowded first page (headline numbers, summary, Claude note) drops the "also in this report" list before it squeezes the key chart: those findings follow on the next pages anyway */
    if(fh<720&&listH){listH=0;fh=H-118-40-y}
    findingBlock(x,R,fs[0],1,M,y,W-2*M,fh,th,{hs:64,maxLines:3,detail:true,ds:27,k:21,u:2.1,caveats:fh>900});y+=fh+30}
  if(fs.length>1&&(!fs[0]||listH)){rule(x,M,y,W-2*M,th);y+=52;kicker(x,"Also in this report",M,y,th,19,th.ink);y+=54;
    var room=Math.max(1,Math.floor((H-118-30-y)/64)+1);
    body.slice(0,Math.min(6,room)).forEach(function(f,i){F(x,500,22,MONO);x.fillStyle=th.accent;x.textAlign="left";x.fillText(("0"+(i+2)).slice(-2),M,y);F(x,400,34,SERIF);x.fillStyle=th.ink;txt(x,ell(x,ed(R,f).headline,W-2*M-80),M+70,y+2);y+=64})}
  footer(x,R,th,W,H,M,pages.length+1,np);pages.push(o.c);
  /* finding pages, two per page */
  for(var i=0;i<body.length;i+=2){o=canvas(W,H,th);x=o.x;x.fillStyle=deco(th);x.fillRect(M,84,120,8);runHead(x,R,th,W,M);
    var pair=body.slice(i,i+2),bh=(H-118-150-60)/2;
    pair.forEach(function(f,j){outline.push({title:"Finding "+("0"+(i+j+2)).slice(-2)+(f.title?": "+f.title:""),page:pages.length+1})});
    pair.forEach(function(f,j){var top=150+j*(bh+50);if(j){rule(x,M,top-36,W-2*M,th)}
      var note=R.claude&&R.claude.notes&&R.claude.notes[f.id],nh=0;
      if(note){F(x,400,23,SANS);nh=wrap(x,note,W-2*M-56).length*23*1.45+70+24;claudeNote(x,note,M,top+bh-nh+24-20,W-2*M,th,23)}
      findingBlock(x,R,f,i+j+2,M,top,W-2*M,bh-nh-(j?20:0),th,{hs:50,maxLines:2,detail:true,ds:25,detailLines:3,k:19,u:2,caveats:true})});
    footer(x,R,th,W,H,M,pages.length+1+ex,np);pages.push(o.c)}
  /* last page: about the data */
  outline.push({title:"About the data",page:pages.length+1});
  o=canvas(W,H,th);x=o.x;x.fillStyle=deco(th);x.fillRect(M,84,120,8);runHead(x,R,th,W,M);
  kicker(x,"About the data",M,170,th,21,th.accent);F(x,400,76,SERIF);x.fillStyle=th.ink;x.fillText("What went into this report",M,270);
  F(x,400,25,SANS);x.fillStyle=th.mute;y=para(x,sourceLine(R)+". "+pct(R.filled)+" of cells are filled."+(R.time?" Dates run from "+R.time.from+" to "+R.time.to+".":""),M,330,W-2*M,38)+20;
  rule(x,M,y,W-2*M,th,true);y+=44;
  var cx=[M,M+520,M+740,M+930],heads=["Column","Type","Filled","Summary"];heads.forEach(function(h,i){kicker(x,h,cx[i],y,th,17,th.mute)});y+=22;rule(x,M,y,W-2*M,th);y+=40;
  var prof=R.profile||[],maxRows=Math.min(prof.length,22);
  prof.slice(0,maxRows).forEach(function(c){F(x,500,23,SANS);x.fillStyle=c.excluded?th.mute:th.ink;x.textAlign="left";txt(x,ell(x,c.name,490),cx[0],y);
    F(x,400,21,MONO);x.fillStyle=th.mute;x.fillText(c.excluded?"left out":c.type,cx[1],y);x.fillText(pct(100*c.present/c.n),cx[2],y);x.fillText(ell(x,colSummary(c),W-M-cx[3]),cx[3],y);y+=20;x.fillStyle=th.rule;x.fillRect(M,y,W-2*M,1);y+=34});
  if(prof.length>maxRows){F(x,400,21,SANS);x.fillStyle=th.mute;x.fillText("And "+(prof.length-maxRows)+" more columns.",M,y);y+=40}
  y+=30;kicker(x,"Data quality",M,y,th,18,th.ink);F(x,400,22,SANS);x.fillStyle=th.mute;y=para(x,R.qualityLong||"",M,y+40,W-2*M,33,Math.max(3,Math.floor((H-118-260-y)/33)))+30;
  if(y<H-118-170){kicker(x,"Method",M,y,th,18,th.ink);F(x,400,22,SANS);x.fillStyle=th.mute;para(x,R.methodText||"",M,y+40,W-2*M,33,Math.floor((H-118-40-y)/33)-1)}
  footer(x,R,th,W,H,M,np,np);pages.push(o.c);
  /* bookmarks for PDF.build(pages, {outline: pages.outline}); pages count from 1 */
  pages.outline=outline;return pages;
}
function colSummary(c){
  /* what a column means decides whether a total is said at all */
  if(c.stats&&c.means&&c.means.split!=null)return c.means.how;      /* a middle or a highest across currencies compares nothing */
  if(c.stats&&c.means&&!c.means.adds)return c.means.how+", "+(c.means.latest?"latest "+c.means.latest+", ":"")+"median "+fmt(c.stats.median,c.fmt)+", range "+fmt(c.stats.min,c.fmt)+" to "+fmt(c.stats.max,c.fmt);
  if(c.stats)return (c.agg==="sum"?"total "+fmt(c.stats.sum,c.fmt)+", ":"")+"median "+fmt(c.stats.median,c.fmt)+", range "+fmt(c.stats.min,c.fmt)+" to "+fmt(c.stats.max,c.fmt);
  if(c.type==="date")return c.min+" to "+c.max;
  if(c.type==="category")return c.distinct+" values, most common "+(c.top&&c.top[0]?c.top[0].label:"");
  if(c.type==="id")return "identifier, not analyzed";if(c.type==="text")return "free text, not analyzed";return "";
}
/* one chart as an image; its height follows the content for row-based charts (CH-18) */
function chartImage(R,f){
  var th=themeOf(R),W=1600,M=80,u=2.2,cw=W-2*M,m=measurer();
  F(m,400,54,SERIF);var hl=wrap(m,ed(R,f).headline,cw).slice(0,2).length,y0=170+(hl-1)*60,want=contentHeight(f.chart,cw,u),H=1000;
  if(want)H=Math.max(560,Math.min(1000,Math.round(y0-10+want+130)));
  var o=canvas(W,H,th),x=o.x;
  var lg=brandMark(x,R,th,W-M,30,300,56,"right");
  kicker(x,f.title||"",M,96,th,22,th.accent,lg?cw-lg.w-40:cw);F(x,400,54,SERIF);x.fillStyle=th.ink;var y=para(x,ed(R,f).headline,M,170,cw,60,2);
  if(f.chart)draw(x,f.chart,{x:M,y:y-10,w:cw,h:H-y-120},th,u,1);
  F(x,400,20,MONO);x.fillStyle=th.mute;
  if(!kitOf(R)){x.textAlign="left";x.fillText(ell(x,"Source: "+sourceLine(R),W-2*M-300),M,H-52);x.textAlign="right";x.fillText("Made with Skive A",W-M,H-52)}
  else{var mk=markerOf(R),ft=kitText(R,"footer",80),rt=[ft,mk?mk.toUpperCase():""].filter(Boolean).join("  ·  ");x.textAlign="right";var rw=rt?Math.min(x.measureText(rt).width,cw*.5):0;if(rt)x.fillText(ell(x,rt,rw+1),W-M,H-52);x.textAlign="left";x.fillText(ell(x,"Source: "+sourceLine(R),W-2*M-(rw?rw+40:0)),M,H-52)}
  draft(x,R,th,W,H);return o.c;
}
/* slide footer: the credit once, on the last slide */
function slideFoot(x,R,th,W,H,M,num,total){rule(x,M,H-112,W-2*M,th);
  footLine(x,R,th,W,M,H-70,20,R.title+(R.by?"  ·  "+R.by:"")+"  ·  "+(R.date||"")+(R.sample?"  ·  Sample data":"")+(R.filterText?"  ·  "+R.filterText:""),num+" / "+total,num===total,num+" / "+total+"  ·  Skive A",360,170);draft(x,R,th,W,H)}
/* the logo in the top-right corner of a slide */
function slideMark(x,R,th,W,M){brandMark(x,R,th,W-M,36,300,70,"right")}
/* 16:9 slide for one finding */
function slide(R,f,num,total,label){
  var th=themeOf(R),W=1920,H=1080,M=96,o=canvas(W,H,th),x=o.x,T=ed(R,f),st=statOf(f);
  x.fillStyle=deco(th);x.fillRect(M,70,110,8);slideMark(x,R,th,W,M);
  kicker(x,(label===1?"Key finding":"Finding "+("0"+label).slice(-2))+"  ·  "+(f.title||""),M,138,th,22,label===1?th.accent:th.mute,W-2*M);
  F(x,400,74,SERIF);x.fillStyle=th.ink;var y=para(x,T.headline,M,228,W-2*M,78,2)-30,bot=H-150,cw=540;
  x.fillStyle=th.ink;figure(x,st.value,M,y+132,cw,132,56);
  F(x,500,21,MONO);x.fillStyle=th.mute;var sy=para(x,st.label,M,y+176,cw,29,2);
  F(x,400,26,SANS);x.fillStyle=th.mute;sy=para(x,T.detail,M,sy+26,cw,38,Math.max(2,Math.floor((bot-sy-70)/38)));
  var cv=cavs(f);if(cv[0]&&sy+70<bot){F(x,400,20,SANS);x.fillStyle=th.mute;para(x,"Note: "+cv[0],M,sy+16,cw,28,Math.floor((bot-sy-16)/28))}
  if(f.chart){var bw=W-2*M-cw-70,bh=bot-y-30,want=contentHeight(f.chart,bw,2),by=y+20;if(want&&want<bh){by+=Math.min(60,(bh-want)/2);bh=want}draw(x,f.chart,{x:M+cw+70,y:by,w:bw,h:bh},th,2,1)}
  slideFoot(x,R,th,W,H,M,num,total);return o.c;
}
/* title slide: title, by, date and the headline numbers */
function titleSlide(R,total){
  var th=themeOf(R),W=1920,H=1080,M=96,o=canvas(W,H,th),x=o.x,tiles=(R.kpis||[]).filter(Boolean).slice(0,4);
  x.fillStyle=deco(th);x.fillRect(M,70,110,8);brandMark(x,R,th,W-M,34,440,90,"right");kicker(x,sourceLine(R),M,138,th,22,null,W-2*M);
  F(x,400,tiles.length?104:124,SERIF);x.fillStyle=th.ink;x.textAlign="left";var y=para(x,R.title||"Untitled report",M,tiles.length?280:330,W-2*M,tiles.length?108:128,tiles.length?2:3);
  F(x,400,30,SANS);x.fillStyle=th.mute;var pl=prepLine(R);x.fillText(ell(x,(pl?pl+"  ·  ":"")+(R.date||""),W-2*M),M,y-40);
  if(tiles.length){var u=2.1,h=kpiLayout(x,tiles,W-2*M,u).height,ty=Math.max(y+30,H-150-h-20);rule(x,M,ty-30,W-2*M,th,true);draw(x,{type:"kpis",tiles:tiles},{x:M,y:ty,w:W-2*M,h:h},th,u,1)}
  slideFoot(x,R,th,W,H,M,1,total);return o.c;
}
/* summary slide: the computed bullets, then Claude's labeled summary when there is one */
function summarySlide(R,num,total){
  var th=themeOf(R),W=1920,H=1080,M=96,o=canvas(W,H,th),x=o.x;
  x.fillStyle=deco(th);x.fillRect(M,70,110,8);slideMark(x,R,th,W,M);kicker(x,"Summary",M,138,th,22,th.accent);
  F(x,400,74,SERIF);x.fillStyle=th.ink;x.textAlign="left";x.fillText("In brief",M,240);
  var y=300;if(summaryList(R).length)y=summaryBlock(x,R,th,M,y,W-2*M,36,2)+20;
  if(R.claude&&R.claude.summary&&y<H-360)claudeNote(x,R.claude.summary,M,y,W-2*M,th,28);
  slideFoot(x,R,th,W,H,M,num,total);return o.c;
}
/* R.since: app.js inserts a "Since last edition" slide after the title slide, so the total and later numbers count it */
function slides(R){
  var fs=R.findings||[],hasSum=summaryList(R).length||(R.claude&&R.claude.summary),ex=R.since?1:0,total=1+ex+(hasSum?1:0)+fs.length,out=[titleSlide(R,total)];
  if(hasSum)out.push(summarySlide(R,2+ex,total));
  fs.forEach(function(f,i){out.push(slide(R,f,out.length+1+ex,total,i+1))});return out;
}
/* email-width summary: one tall image, 600 px wide at 2x */
function emailImage(R){
  var th=themeOf(R),W=1200,M=64,o=canvas(W,7000,th),x=o.x,fs=R.findings||[],y;
  x.fillStyle=deco(th);x.fillRect(M,56,90,7);brandMark(x,R,th,W-M,28,300,62,"right");kicker(x,sourceLine(R),M,116,th,18,null,W-2*M-80);
  F(x,400,72,SERIF);x.fillStyle=th.ink;y=para(x,R.title,M,196,W-2*M,74,3);
  F(x,400,22,SANS);x.fillStyle=th.mute;var pl=prepLine(R);x.fillText(ell(x,(pl?pl+"  ·  ":"")+(R.date||""),W-2*M),M,y-28);y+=8;rule(x,M,y,W-2*M,th,true);y+=36;
  if((R.kpis||[]).length){y=kpiBand(x,R,th,M,y,W-2*M,1.7)+30}
  if(summaryList(R).length){y=summaryBlock(x,R,th,M,y,W-2*M,23,3)+24}
  if(R.claude&&R.claude.summary)y=claudeNote(x,R.claude.summary,M,y,W-2*M,th,23)+40;
  if(fs[0]){var f=fs[0],T=ed(R,f);kicker(x,"Key finding  ·  "+(f.title||""),M,y+14,th,17,th.accent,W-2*M);F(x,400,52,SERIF);x.fillStyle=th.ink;y=para(x,T.headline,M,y+78,W-2*M,56,4)-6;
    F(x,400,23,SANS);x.fillStyle=th.mute;y=para(x,T.detail,M,y,W-2*M,34,5);if(f.chart){var ch=contentHeight(f.chart,W-2*M,1.9)||460;ch=Math.min(560,Math.max(200,ch));draw(x,f.chart,{x:M,y:y,w:W-2*M,h:ch},th,1.9,1);y+=ch+20}}
  if(fs.length>1){rule(x,M,y,W-2*M,th);y+=50;kicker(x,"Also in this report",M,y,th,17,th.ink);y+=22;
    fs.slice(1).forEach(function(f,i){var T=ed(R,f);y+=40;F(x,500,19,MONO);x.fillStyle=th.accent;x.textAlign="left";x.fillText(("0"+(i+2)).slice(-2),M,y);F(x,400,33,SERIF);x.fillStyle=th.ink;var y2=para(x,T.headline,M+56,y+2,W-2*M-56,38,3);
      F(x,400,20,SANS);x.fillStyle=th.mute;y=para(x,T.detail,M+56,y2-6,W-2*M-56,29,3)-12})}
  y+=30;rule(x,M,y,W-2*M,th);y+=44;kicker(x,"Data quality",M,y,th,16,th.ink);F(x,400,19,SANS);x.fillStyle=th.mute;y=para(x,R.qualityText||"",M,y+34,W-2*M,28,5)+8;
  rule(x,M,y,W-2*M,th);var cw2=credit(x,th,W-M,y+44,17,150),mk=markerOf(R),ft=kitText(R,"footer",80);F(x,400,17,MONO);x.fillStyle=th.mute;x.textAlign="left";
  x.fillText(ell(x,[mk?mk.toUpperCase():"",ft,"Computed from all "+(R.rows||0).toLocaleString("en-US")+" rows"+(R.filterText?" · "+R.filterText:"")].filter(Boolean).join("  ·  "),W-2*M-cw2-30),M,y+44);y+=84;
  var out=root.document.createElement("canvas");out.width=W;out.height=Math.min(7000,Math.round(y));var ox=out.getContext("2d");ox.fillStyle=th.paper;ox.fillRect(0,0,W,out.height);ox.drawImage(o.c,0,0);
  if(kitOf(R)&&kitOf(R).draft)for(var dy=0;dy<out.height;dy+=1600)(function(top){ox.save();ox.translate(0,top);draft(ox,R,th,W,Math.min(1600,out.height-top));ox.restore()})(dy);
  o.c.width=o.c.height=0;return out;
}

root.Charts={folioComparison:folioComparison,probe:probe,pageHeight:pageHeight,contentHeight:contentHeight,THEMES:THEMES,LIGHT:LIGHT,TOKENS:TOKENS,themeOf:themeOf,draw:draw,paintFinal:paintFinal,
  onePager:onePager,pageSet:pageSet,coverPage:coverPage,brandMark:brandMark,markSize:markSize,chartImage:chartImage,slides:slides,emailImage:emailImage,
  SIZES:{letter:{W:1700,H:2200,name:"US Letter"},a4:{W:1654,H:2339,name:"A4"}},
  colSummary:colSummary,wrap:wrap,CHECKS:CHECKS,auditTheme:auditTheme,deriveTheme:deriveTheme,colorName:colorName,oklch:oklch,lchHex:lchHex,normHex:normHex,ell:ell,graphemes:graphemes,isRTL:isRTL,fmtAxis:fmtAxis,fmtPair:fmtPair,ticks:ticks,logTicks:logTicks,kpiHeight:kpiHeight,contrast:contrast,heatFill:heatFill,dotAlpha:dotAlpha,
  SERIF:SERIF,SANS:SANS,MONO:MONO};
if(typeof module!=="undefined"&&module.exports)module.exports=root.Charts;
})(typeof self!=="undefined"?self:globalThis);
