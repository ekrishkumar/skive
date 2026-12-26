/* Skive A plates: the left page of each spread, drawn from the computed facts of one state (second edition).
   Every renderer is a pure function of the spread's data: it returns SVG text and nothing else, so the same drawing serves
   the book, the single page, the one-pager and tests in Node. No renderer knows a company, an industry or a sample.
   Marks that move between states carry data-k and a CSS transform, so the page can animate only what changed.
   Text from files is always escaped. */
(function(root){
"use strict";
var EA=root.EA||{};
var GOLD="#f5d18e",IVORY="#fff2d4",INK="#202a2e",W=370,uid=0,T=1,Z=1;
/* T is how much taller than its usual shape a drawing is asked to be: a left page with room to spare spreads its rows and lengthens its columns.
   Lettering keeps its size, and at 1 every drawing is exactly what the exports use.
   Z is how much larger the lettering is set where the whole drawing is shown small, on a phone. */
function thick(h){return h*Math.min(T,1.55)}

var UI="-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif",BOOK="'Folio Title','Instrument Serif','Iowan Old Style',Baskerville,Georgia,serif",MONO="ui-monospace,'SFMono-Regular',Consolas,'Liberation Mono',monospace";
var STOCK={forest:"#15303d",rust:"#7a321f",plum:"#4b2b46",brown:"#4d3a27",navy:"#172f4a",burgundy:"#672335",green:"#123545"};
var MINUS="\u2212";
function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function r1(x){return Math.round(x*10)/10}
function P(){return EA.book&&EA.book._p}
function show(v,f,dp){var p=P();return p?p.show(v,f,dp):String(v)}
function signed(v,f,dp){var p=P();return p?p.signed(v,f,dp):(v>0?"+":"")+v}
function clipTo(s,px,size,face){s=String(s==null?"":s);size=size||12;if(wide(s,size,face)<=px)return s;var n=s.length;while(n>2&&wide(s.slice(0,n),size,face)+size*Z*.7>px)n--;return s.slice(0,n).replace(/[\s,;:.\u00b7-]+$/,"")+"\u2026"}
/* short axis numbers: $45.5K, 1.2M */
function compact(v,f){
  if(f&&f.scale){var g={},k0;for(k0 in f)if(k0!=="scale"&&k0!=="word")g[k0]=f[k0];return compact(v*({k:1e3,m:1e6,bn:1e9})[f.scale],g)}
  var a=Math.abs(v),s,sym=f&&f.t==="currency"?(f.sym||"$"):"",suf=f&&f.suffix?f.suffix:f&&f.t==="percent"?"%":"";
  if(a>=1e9)s=r1(a/1e9)+"B";else if(a>=1e6)s=r1(a/1e6)+"M";else if(a>=1e4)s=Math.round(a/1e3)+"K";else if(a>=1e3)s=r1(a/1e3)+"K";else s=String(a>=100?Math.round(a):r1(a));
  return (v<0&&a>0?MINUS:"")+sym+s+suf;
}
function tx(x,y,s,o){o=o||{};return '<text x="'+r1(x)+'" y="'+r1(y)+'" font-family="'+(o.f==="book"?BOOK:o.f==="mono"?MONO:UI)+'" font-size="'+(Z===1?o.s||12:r1((o.s||12)*Z))+'"'+(o.a?' text-anchor="'+o.a+'"':'')+' fill="'+(o.c||IVORY)+'"'+(o.o!=null?' opacity="'+o.o+'"':'')+(o.w?' font-weight="'+o.w+'"':'')+(o.i?' font-style="italic"':'')+(o.ls?' letter-spacing="'+o.ls+'"':'')+(o.f==="book"||o.num?' style="font-variant-numeric:tabular-nums lining-nums"':'')+(o.x||"")+'>'+esc(s)+'</text>'}
/* small capitals, except a unit whose case matters: kWh, mW, (ml) */
function upper(s){return String(s==null?"":s).replace(/\([^)]*\)|[^\s(]+/g,function(t){return t[0]==="("||t.length<=5&&/[a-z][A-Z]/.test(t)?t:t.toUpperCase()})}
function caps(x,y,s,o){o=o||{};return tx(x,y,upper(s),{f:"mono",s:o.s||9.5,a:o.a,c:o.c||GOLD,o:o.o,ls:"1.2",w:600})}
function ln(x1,y1,x2,y2,o){o=o||{};return '<line x1="'+r1(x1)+'" y1="'+r1(y1)+'" x2="'+r1(x2)+'" y2="'+r1(y2)+'" stroke="'+(o.c||IVORY)+'" stroke-width="'+(o.w||1)+'"'+(o.o!=null?' opacity="'+o.o+'"':'')+(o.d?' stroke-dasharray="'+o.d+'"':'')+(o.cap?' stroke-linecap="round"':'')+'/>'}
function rc(x,y,w,h,o){o=o||{};return '<rect x="'+r1(x)+'" y="'+r1(y)+'" width="'+r1(Math.max(0,w))+'" height="'+r1(Math.max(0,h))+'" fill="'+(o.fill||"none")+'"'+(o.c?' stroke="'+o.c+'" stroke-width="'+(o.w||1)+'"':'')+(o.o!=null?' opacity="'+o.o+'"':'')+(o.rx?' rx="'+o.rx+'"':'')+(o.d?' stroke-dasharray="'+o.d+'"':'')+(o.k?' data-k="'+esc(o.k)+'"':'')+(o.x||"")+'/>'}
function ci(x,y,r,o){o=o||{};return '<circle cx="'+r1(x)+'" cy="'+r1(y)+'" r="'+r+'" fill="'+(o.fill||"none")+'"'+(o.c?' stroke="'+o.c+'" stroke-width="'+(o.w||1.5)+'"':'')+(o.o!=null?' opacity="'+o.o+'"':'')+'/>'}
/* a mark placed by transform, so a change of place can be animated */
function at(k,x,y,inner,op){return '<g data-k="'+esc(k)+'" style="transform:translate('+r1(x)+'px,'+r1(y)+'px)"'+(op!=null?' opacity="'+op+'"':'')+'>'+inner+'</g>'}
function open0(r){return '<circle r="'+(r||5)+'" fill="none" stroke="'+IVORY+'" stroke-width="1.6"/>'}
function solid0(r,c){return '<circle r="'+(r||5.5)+'" fill="'+(c||GOLD)+'"/>'}
function wrap(h,body,id){return '<svg viewBox="0 0 '+W+' '+Math.round(h)+'" xmlns="http://www.w3.org/2000/svg" role="img" focusable="false"><defs><pattern id="h'+id+'" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path stroke="'+GOLD+'" stroke-width="2" d="M0 0V5"/></pattern><pattern id="g'+id+'" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><path stroke="'+IVORY+'" stroke-width="1" d="M0 0V4" opacity=".7"/></pattern></defs>'+body+'</svg>'}
/* the two ends of a scale, written closely enough to be told apart: £26,800 to £27,120, never £27K to £27K */
function scaleEnds(a,z,f,dp){var x=compact(a,f),y=compact(z,f),r=Math.abs(z-a);if(x!==y&&r>=.1*Math.max(Math.abs(a),Math.abs(z)))return [x,y];var d=r>=20?0:r>=2?Math.min(1,dp||0):dp||0;return [fixed(a,f,d),fixed(z,f,d)]}
function fixed(v,f,dp){if(!f||f.t==="percent"||f.t==="currency"||f.scale||dp==null)return show(v,f,dp);return (v<0?MINUS:"")+grouped(Math.abs(v).toFixed(dp))+(f.suffix||"")}
/* thousands are marked in the whole part only: 1,234.5678 */
function grouped(s){var p=s.split(".");p[0]=p[0].replace(/\B(?=(\d{3})+(?!\d))/g,",");return p.join(".")}
/* how wide a run of text is: letter widths measured in the interface font, and for the book face the widest of the faces it may fall back to
   (an exported picture has no web fonts), so a label that fits here fits everywhere */
var EM=(function(){
  function table(rows){var t={};rows.forEach(function(r){for(var i=0;i<r[1].length;i++)t[r[1][i]]=r[0]});return t}
  return {ui:table([[.27,"ijl|"],[.29," I"],[.31,"',.:;\u00b7\u2019"],[.33,"!/\\"],[.37,"ft"],[.39,"()[]{}"],[.42,"r"],[.46,"1\u201c\u201d"],[.5,"\"*-\u00b0`"],[.53,"?s"],[.55,"Jkvxyz"],[.57,"_ac"],[.59,"7FLenu\u2013\u00e9"],[.61,"2ETho"],[.63,"5Ybdgpq"],
    [.65,"#$+034689<=>PS^~\u00a3\u20ac\u00a5\u2212\u00d7\u00f7\u00b1\u2265\u2264"],[.67,"BKRVZ"],[.69,"AX"],[.73,"&C"],[.75,"DHNU"],[.77,"G"],[.8,"OQw"],[.84,"\u00bd\u2026"],[.9,"Mm\u2014"],[.96,"@\u2192%W"]]),
    book:table([[.24,"'"],[.3," ,.:;ijl\u00b7\u2019"],[.35,"!\"-IJft\u00b0"],[.42,"()[]{}r"],[.46,"*/\\csz\u201c\u201d"],[.5,"1?_`aegvxy|"],[.57,"57Sko"],[.59,"#$23469bdhpqu\u20ac"],[.62,"0\u00308EFLPTYZn\u00a3\u00a5"],[.66,"BCV"],[.72,"AGKRX"],[.79,"DHNOQUw"],
    [.84,"&+<=>~\u2212\u00d7\u00f7\u00b1\u2265\u2264\u2013"],[.9,"%Mm"],[1.02,"@W\u2014\u2192\u2026"]])}})();
function wide(s,size,f){s=String(s==null?"":s);size*=Z;if(f==="mono")return s.length*(size*.6+1.2);var t=EM[f==="book"?"book":"ui"],n=0;for(var i=0;i<s.length;i++)n+=t[s[i]]||.62;return n*size}
/* a name in its column: on one line where it fits, else on two, and only then cut */
function named(y,s,px,o){
  s=String(s==null?"":s);var sz=o.s||12.5,k=o.w===700||o.w===600?1.06:1;if(wide(s,sz)*k<=px)return tx(14,y+4,s,o);
  var z=Math.min(sz,11),w=s.split(/\s+/),a="",i=0;while(i<w.length&&wide((a?a+" ":"")+w[i],z)*k<=px){a+=(a?" ":"")+w[i];i++}
  if(i>=w.length)return tx(14,y+4,s,Object.assign({},o,{s:z}));if(!a)return tx(14,y+4,clipTo(s,px/k,sz),o);var p=Object.assign({},o,{s:z});return tx(14,y+4-5.5*Z,a,p)+tx(14,y+4+6*Z,clipTo(w.slice(i).join(" "),px/k,z),p)}
function lines(names,px,s){return names.some(function(x){return wide(x,s||12.5)*1.03>px})}
/* names on the left and figures on the right take the width they need; the drawing gets what is between them */
function fit(names,figs,o){
  var lw=0,vw=0;names.forEach(function(s){lw=Math.max(lw,wide(s,o.ls||12.5)*1.07)});if(o.mid)lw=Math.max(lw,wide("and "+o.mid+" more between",10.5)*1.04);figs.forEach(function(s,i){vw=Math.max(vw,wide(s,i===0?o.big:o.small,"book")*1.03)});
  var x1=Math.min(o.x1,356-vw-(o.pad||10)),x0=Math.max(o.x0,Math.min(o.max||166,14+lw+(o.gap||10)));if(x1-x0<112)x0=Math.max(o.x0,x1-112);return {x0:x0,x1:x1,lab:x0-14-(o.gap||10)+2}}
/* labels under an axis: marks {x,s,w}; the first and last are always set, the others only where they clear their neighbours */
function axis(m,y,size,x0,x1,o){
  var n=m.length,b="",box=[],put=function(i,a){var w=wide(m[i].s,size),l=a==="start"?m[i].x:a==="end"?m[i].x-w:m[i].x-w/2;if(l<x0-1){l=x0;a="start"}else if(l+w>x1+1){l=x1-w;a="start"}if(box.some(function(r){return l<r[1]+7&&l+w>r[0]-7}))return false;box.push([l,l+w]);b+=tx(a==="start"?l:a==="end"?l+w:m[i].x,y,m[i].s,Object.assign({s:size,a:a==="start"?null:a,o:.85},o||{},m[i].o||{}));return true};
  if(!n)return "";put(n-1,n>1?"end":"middle");if(n>1)put(0,"start");
  m.map(function(q,i){return i}).filter(function(i){return m[i].first}).forEach(function(i){if(i&&i<n-1)put(i,"middle")});
  for(var i=1;i<n-1;i++)if(!m[i].first)put(i,"middle");return b}
function nice(x){if(!(x>0))return 1;var k=Math.pow(10,Math.floor(Math.log10(x))),m=x/k;return (m<=1?1:m<=2?2:m<=2.5?2.5:m<=5?5:10)*k}

/* ---------------- 1. paired positions: a balance on two dates ---------------- */
/* the next round number up, near enough that the drawing keeps its room */
function snug(x){if(!(x>0))return 1;var k=Math.pow(10,Math.floor(Math.log10(x)+1e-9)),m=x/k,s=[1,1.2,1.5,2,2.5,3,4,5,6,8,10];for(var i=0;i<s.length;i++)if(m<=s[i]+1e-9)return s[i]*k;return 10*k}
function paired(p,C){
  var rows=p.rows.slice(),more=0;if(rows.length>7){rows.sort(function(a,b){return Math.abs(b.d||0)-Math.abs(a.d||0)});more=rows.length-7;rows=rows.slice(0,7)}
  var F=fit(rows.map(function(r){return r.label}),rows.map(function(r){return r.d==null?"":signed(r.d,p.fmt,p.dp)}),{x0:96,x1:292,big:17,small:17,ls:13.4,max:150}),x0=F.x0,x1=F.x1,max=Math.max(p.max||0,1e-9),X=function(v){return x0+Math.max(0,v)/max*(x1-x0)},f=p.fmt,dp=p.dp,rh=(rows.length>5?38:46)*T,y0=50,b="",sa=0,sb=0,any=false,bare=f&&f.suffix&&rows.some(function(r){return wide(show(Math.max(r.a||0,r.b||0),f,dp),11.5)>46}),V=function(v){return show(v,bare?Object.assign({},f,{suffix:""}):f,dp)};
  b+=caps(x0,18,"0",{a:"middle",c:IVORY,o:.7})+tx(Math.min(x1,356-wide(show(max,f,dp),9.5,"mono")/2),18,show(max,f,dp),{f:"mono",s:9.5,a:"middle",c:IVORY,o:.7});
  b+=ln(x0,24,x0,y0+rows.length*rh-rh/2,{o:.22})+ln(x1,24,x1,y0+rows.length*rh-rh/2,{o:.22});
  p.rows.forEach(function(r){if(r.aside)any=true;else if(r.d!=null){sa+=r.a;sb+=r.b}});
  rows.forEach(function(r,i){var y=y0+i*rh,xa=X(r.a),xb=X(r.b),op=r.aside?.3:1;
    /* a row on only one of the two dates: its one mark is drawn and the other end is left open, because no row is not a zero */
    if(r.d==null){var first=r.b==null,xo=first?xa:xb,v=first?r.a:r.b;b+=tx(14,y+4,clipTo(r.label,F.lab*.95,13),{s:13,w:600})+ln(x0,y,x1,y,{o:.3,d:"2 5"})+tx(xo,first?y+18:y-10,V(v),{s:first?10.5:11.5,a:"middle",c:first?IVORY:GOLD,o:first?.8:1,w:first?null:600,num:1})+
      tx(356,y+4,"no row",{s:11,a:"end",i:1,o:.9})+tx(356,y+17,clipTo(first?p.b.label:p.a.label,60,10),{s:10,a:"end",o:.75})+at((first?"a":"b")+r.label,xo,y,first?open0(5):solid0(5.5));return}
    b+='<g opacity="'+op+'">'+tx(14,y+4,clipTo(r.label,F.lab*.95,13),{s:13,w:600})+(r.aside?tx(14,y+17,"set aside",{s:10.5,i:1,o:.9}):"")+ln(x0,y,x1,y,{o:.3})+ln(xa,y,xb,y,{c:GOLD,w:2})+
      tx(xa,y+18,V(r.a),{s:10.5,a:"middle",o:.8,num:1})+tx(xb,y-10,V(r.b),{s:11.5,a:"middle",c:GOLD,w:600,num:1})+
      tx(356,y+5,signed(r.d,f,dp),{f:"book",s:17,a:"end",c:r.d>=0?GOLD:IVORY})+'</g>';
    b+=at("a"+r.label,xa,y,open0(5),op)+at("b"+r.label,xb,y,solid0(5.5),op)});
  var yb=y0+rows.length*rh-6;
  if(more)b+=tx(14,yb,"and "+more+" more, in the numbers",{s:10.5,i:1,o:.8}),yb+=14;
  b+=ln(14,yb,356,yb,{c:GOLD,o:.7})+ln(14,yb+3,356,yb+3,{c:GOLD,o:.7});
  var ta=any?sa:p.a.total,tb=any?sb:p.b.total;
  var tl=any?"Without the one set aside":p.partial?"On both dates":"All together",tv=show(ta,f,dp)+" \u2192 "+show(tb,f,dp),td=signed(tb-ta,f,dp),wd=wide(td,19,"book"),xe=Math.min(238,356-wd-12),long=14+wide(tl,12)*1.08+12>xe-wide(tv,16,"book"),ts=long?Math.min(16,16*(356-wd*1.06-36)/wide(tv,16,"book")):16;
  b+=tx(14,yb+(long?20:24),tl,{s:12,w:600});if(long)yb+=20;
  b+=tx(long?14:xe,yb+24,tv,{f:"book",s:r1(ts),a:long?null:"end"})+tx(356,yb+24,td,{f:"book",s:19,a:"end",c:GOLD,w:600});
  b+=at("lg1",150,yb+46,open0(4)+tx(9,4,p.a.label,{s:11}))+at("lg2",238,yb+46,solid0(4.5)+tx(9,4,p.b.label,{s:11}));
  return {h:yb+58,body:b};
}
/* ---------------- 2. stacks: activity by period ---------------- */
function stacks(p,C){
  var per=p.periods.slice(-8),n=per.length,share=p.mode==="share",f=p.fmt,dp=p.dp,H=150*T,base=56+H,max=Math.max.apply(null,per.map(function(x){return x.total}).concat([1e-9])),groups=p.groups.slice(),rest=0;
  /* more groups than there are ways to draw them: the four largest are drawn, and the others together, so no style stands for two groups */
  if(groups.length>5){var sum={};per.forEach(function(q){q.parts.forEach(function(t){sum[t.label]=(sum[t.label]||0)+(t.value||0)})});
    var big=groups.slice().sort(function(a,b){return (sum[b]||0)-(sum[a]||0)}).slice(0,4);rest=groups.length-4;var other=rest+" others";groups=groups.filter(function(g){return big.indexOf(g)>=0}).concat([other]);
    per=per.map(function(q){var o=0,ps=[];q.parts.forEach(function(t){if(big.indexOf(t.label)>=0)ps.push(t);else o+=t.value||0});ps.sort(function(a,b){return groups.indexOf(a.label)-groups.indexOf(b.label)});return Object.assign({},q,{parts:ps.concat(o>0?[{label:other,value:o}]:[])})})}
  var slot=(W-40)/n,cw=Math.min(86,slot-16),b="",fills=[GOLD,"url(#h"+C.id+")",IVORY,GOLD,"none"],ops=[1,1,.55,.28,.8],edge=function(g){return g===1?GOLD:g===4?IVORY:null};
  /* "week 14", "week 15": the shared word goes on its own line above the number */
  var labs=per.map(function(q){return String(q.label)}),size=[12,11,10.5,10].filter(function(z){return labs.every(function(l){return wide(l,z)<=slot-3})})[0]||0,two=!size,cut=labs.map(function(l){var m=/^(.*\S)\s+(\S+(?:\s\d{1,2})?)$/.exec(l);return m?[m[1],m[2]]:[l,""]}),dy=two?12:0;
  b+=ln(20,base,350,base,{o:.5});
  per.forEach(function(q,i){var cx=20+slot*(i+.5),h=share?H:q.total/max*H,y=base,parts=q.parts.filter(function(t){return t.value>0});
    parts.forEach(function(t){var gi=Math.max(0,groups.indexOf(t.label)),ph=q.total>0?t.value/q.total*h:0,wd=share?Math.round(100*t.value/q.total)+"%":show(t.value,f,dp);y-=ph;
      b+=rc(cx-cw/2,y,cw,ph,{fill:fills[gi],o:ops[gi],c:edge(gi),w:1,k:"s"+i+"."+gi});
      if(ph>=15&&wide(wd,10)*1.06<=cw)b+=tx(cx,y+ph/2+4,wd,{s:wide(wd,11.5)*1.06<=cw?11.5:10,a:"middle",c:gi===0||gi===2?INK:IVORY,w:700,num:1,x:gi===1?' stroke="rgba(30,14,8,.75)" stroke-width="3" paint-order="stroke"':""})});
    var tt=share?"100%":show(q.total,f,dp),ts=share?13:Math.min(18,18*(slot-3)/wide(tt,18,"book"));
    b+=tx(cx,base-h-8,tt,{f:"book",s:r1(ts),a:"middle",c:GOLD,o:share?.8:1})+(two?tx(cx,base+15,clipTo(cut[i][0],slot-3,10),{s:10,a:"middle",o:.85})+tx(cx,base+27,clipTo(cut[i][1],slot-3,10.5),{s:10.5,a:"middle"}):tx(cx,base+17,labs[i],{s:size,a:"middle"}));
    if(share)b+=tx(cx,base+31+dy,show(q.total,f,dp),{s:10,a:"middle",o:.75,num:1})});
  var ly=base+(share?50:38)+dy,lx=20;
  groups.forEach(function(g,gi){var t=clipTo(g,130,11),wd=22+wide(t,11);if(lx+wd>356){lx=20;ly+=17}
    b+=rc(lx,ly-9,10,10,{fill:fills[gi],o:ops[gi],c:edge(gi)})+tx(lx+15,ly,t,{s:11});lx+=wd+10});
  if(p.gaps&&p.gaps.length)b+=tx(185,ly+18,"No rows between "+clipTo(p.gaps[0],190,10.5)+": left as a gap, not a zero",{s:10.5,a:"middle",i:1,o:.85}),ly+=18;
  return {h:ly+12,body:b};
}
/* ---------------- 3. typeset: the values as written ---------------- */
function typeset(p,C){
  var head=p.head||[],rows=(p.rows||[]).slice(0,12),more=(p.rows||[]).length-rows.length,nc=Math.max(1,head.length-1),fs=rows.length<=4?30:rows.length<=8?21:15,b="",xs=[],dropped=0;
  /* figures must never run into each other: when the values are long, the latest columns are kept at a size that reads, and the plate says so */
  var chars=1;rows.forEach(function(r){for(var c=1;c<r.length;c++)chars=Math.max(chars,String(r[c]==null?"":r[c]).length)});
  var fit=Math.max(1,Math.floor(220/(chars*15*.52+10)));
  if(nc>fit){dropped=nc-fit;head=[head[0]].concat(head.slice(1+dropped));rows=rows.map(function(r){return [r[0]].concat(r.slice(1+dropped))});nc=fit}
  var pitch=Math.min(96,220/nc);fs=Math.max(13,Math.min(fs,nc>1?(pitch-10)/(chars*.52):fs));var rh=fs+16;
  for(var j=0;j<nc;j++)xs.push(342-(nc-1-j)*pitch);
  /* the label column takes whatever the value columns leave: mono caps run about 6.9px a letter, the figures about half their size */
  var hw=Math.min(80,String(head[1]||"").length*6.9*Z),vw=0;rows.forEach(function(r){vw=Math.max(vw,String(r[1]==null?"":r[1]).length*fs*.5)});
  var lw=Math.max(64,xs[0]-vw-28-12),hl=Math.max(40,xs[0]-hw-28-10);
  var hc=head.slice(1).map(String),yr=hc.map(function(s){var m=/^(.*[^\s,])[,\s]+((?:19|20)\d\d)$/.exec(s);return m?[m[1],m[2]]:null});
  if(nc>1&&yr.every(function(x){return x&&x[1]===yr[0][1]}))hc=yr.map(function(x){return x[0]});
  /* "2025-W01" beside "2025-W02": the year once is enough when it is the same, and it goes above the week when it is not */
  var wk=hc.map(function(s){return /^((?:19|20)\d\d)[ \-\/]?((?:w|wk|week)[ \-]?\d{1,2}|q[1-4])$/i.exec(s)});if(nc>1&&wk.every(Boolean))hc=wk.map(function(m){return m[1]===wk[0][1]&&wk[nc-1][1]===m[1]?m[2]:m[1]+" "+m[2]});
  var room1=(nc>1?pitch:80)-8,cells=hc.map(function(s){if(wide(s,9.5,"mono")<=room1)return [s];var m=/^(.*[^\s,])[,\s]+(\S+)$/.exec(s);if(m&&wide(m[1],9.5,"mono")<=room1+4&&wide(m[2],9.5,"mono")<=room1+4)return [m[1],m[2]];
    /* a date in a narrow column goes a size smaller before it loses its day or its year */
    return m&&wide(m[1],8.2,"mono")<=room1+5&&wide(m[2],8.2,"mono")<=room1+5?[m[1],m[2],8.2]:[clipTo(s,room1,9.5,"mono")]}),two=cells.some(function(c){return c.length>1});
  /* two headings cut to the same letters say nothing: their ends are kept instead */
  cells=cells.map(function(c,i){return c.length===1&&c[0]!==hc[i]&&cells.some(function(d,k){return k!==i&&d.length===1&&d[0]===c[0]})?["\u2026"+hc[i].slice(-Math.max(2,Math.floor(room1/6.9)-1))]:c});
  b+=caps(28,26,clipTo(head[0]||"",hl,9.5,"mono"),{c:GOLD});xs.forEach(function(x,j){var c=cells[j]||[""];if(c.length>1)b+=caps(x,15,c[0],{a:"end",c:GOLD,s:c[2]||undefined})+caps(x,27,c[1],{a:"end",c:GOLD,s:c[2]||undefined});else b+=caps(x,two?27:26,c[0],{a:"end",c:GOLD})});
  b+=ln(28,36,342,36,{c:GOLD,o:.6});
  /* "Reed Lagoon \u00b7 Teal" in a narrow column: the first part once, small, above the rows it covers, so the part that differs is never the part cut off */
  var two9=rows.map(function(r){var s=String(r[0]==null?"":r[0]),k=s.indexOf(" \u00b7 ");return k>0?[s.slice(0,k),s.slice(k+3)]:null}),tight=rows.some(function(r){return wide(r[0],15)*1.02>lw})&&two9.every(Boolean);
  rows.forEach(function(r,i){var y=36+(i+1)*rh-8;if(tight){var new9=!i||two9[i-1][0]!==two9[i][0];if(new9)b+=tx(28,y-12.5,clipTo(two9[i][0],lw,9.5),{s:9.5,o:.8,c:GOLD});b+=tx(28,y+(new9?1.5:0),clipTo(two9[i][1],lw,14),{s:14})}else b+=tx(28,y,clipTo(r[0],lw,15),{s:15});xs.forEach(function(x,j){b+=tx(x,y,r[j+1]==null?"":r[j+1],{f:"book",s:fs,a:"end"})});b+=ln(28,y+10,342,y+10,{o:.2})});
  var yb=36+rows.length*rh+14;
  if(more>0)b+=tx(185,yb,"and "+more+" more rows",{s:11,a:"middle",i:1,o:.8}),yb+=16;
  b+=tx(185,yb+6,p.note||"As written.",{f:"book",s:15,a:"middle",i:1,o:.9});
  if(dropped)b+=tx(185,yb+24,"The latest "+nc+" of "+(nc+dropped)+" columns; the rest are in the numbers behind this plate.",{s:10.5,a:"middle",i:1,o:.8}),yb+=18;
  return {h:yb+22,body:b};
}
/* ---------------- 4. tracks: rates by group, a pooled rate and the mix behind it ---------------- */
function tracks(p,C){
  var G=p.groups.slice(0,6),x0=104,x1=330,X=function(v){return x0+Math.max(0,Math.min(100,v))/100*(x1-x0)},b="",y=46;
  [0,50,100].forEach(function(v){b+=caps(X(v),18,v+"%",{a:"middle",c:IVORY,o:.7})+ln(X(v),24,X(v),30,{o:.4})});
  G.forEach(function(g){b+=tx(14,y+4,clipTo(g.label,84,12.5),{s:12.5})+ln(x0,y,x1,y,{o:.3})+ln(X(g.a),y,X(g.b),y,{c:GOLD,w:1.6})+
      tx(X(g.b),y-9,Math.round(g.b)+"%",{s:11,a:"middle",c:GOLD,w:600,num:1})+tx(X(g.a),y+17,Math.round(g.a)+"%",{s:10,a:"middle",o:.75,num:1})+
      at("ta"+g.label,X(g.a),y,open0(4.5))+at("tb"+g.label,X(g.b),y,solid0(5));y+=38*T});
  if(p.pooled){y+=8;b+=tx(14,y+4,"All together",{s:12.5,w:700})+ln(x0,y,x1,y,{w:6,o:.2,cap:1})+ln(X(p.pooled.a),y,X(p.pooled.b),y,{c:GOLD,w:3});
    b+=tx(X(p.pooled.a),y+20,Math.round(p.pooled.a)+"%",{s:11,a:"middle",o:.8,num:1})+tx(X(p.pooled.b),y+(p.scenario?20:-12),(p.scenario?"observed ":"")+Math.round(p.pooled.b)+"%",{s:11.5,a:"middle",c:GOLD,w:700,num:1});
    b+=at("pa",X(p.pooled.a),y,open0(6.5))+at("pb",X(p.pooled.b),y,solid0(7));
    if(p.scenario)b+=at("sc",X(p.scenario.value),y,'<path d="M0 -8 8 0 0 8 -8 0Z" fill="'+IVORY+'" stroke="'+INK+'" stroke-width="1"/>')+tx(X(p.scenario.value),y-13,p.scenario.label,{s:11.5,a:"middle",w:700});
    y+=40}
  else{y+=2;b+=ln(x0,y,x1,y,{o:.25,d:"2 5"})+tx(14,y+4,"All together",{s:12.5,o:.6})+tx((x0+x1)/2,y+18,"no pooled rate: the counts are not in the sheet",{s:10.5,a:"middle",i:1,o:.85});y+=34}
  if(p.mix){b+=caps(14,y+2,"How the "+(p.base||"cases")+" split",{c:GOLD});y+=12;
    var held=p.scenario&&p.scenario.hold!=="rates";[[p.periods[0],"wa"],[p.periods[1],held?"wa":"wb"]].forEach(function(row,ri){var x=x0;b+=tx(14,y+12,clipTo(row[0]+(ri&&held?" (held)":""),84,11.5),{s:11.5});
      G.forEach(function(g,gi){var w=(g[row[1]]||0)/100*(x1-x0);b+=rc(x,y,w,16,{fill:gi%2?"url(#h"+C.id+")":GOLD,o:gi>1?.5:1,c:GOLD,w:.8,k:"m"+ri+"."+gi});
        if(w>34)b+=tx(x+w/2,y+12,clipTo(g.label,w-6,10.5),{s:10.5,a:"middle",c:gi%2?IVORY:INK,w:700,x:gi%2?' stroke="rgba(20,12,18,.75)" stroke-width="3" paint-order="stroke"':""});x+=w});y+=24})}
  b+=at("lg1",150,y+14,open0(4)+tx(9,4,p.periods[0],{s:11}))+at("lg2",238,y+14,solid0(4.5)+tx(9,4,p.periods[1],{s:11}));
  return {h:y+28,body:b};
}
/* ---------------- 5. dots: groups on one scale from zero, with a reference ---------------- */
function dots(p,C){
  var items=p.items.slice(0,9),f=p.fmt||{t:"percent"},dp=p.dp!=null?p.dp:1,F=fit(items.map(function(x){return x.label}),items.map(function(x){return x.text||fixed(x.value,f,dp)}),{x0:100,x1:306,big:16,small:14.5,pad:14,gap:12}),x0=F.x0,x1=F.x1,top=p.ref?34:26,max=0;
  items.forEach(function(x){max=Math.max(max,x.hi!=null?x.hi:x.value)});if(p.ref)max=Math.max(max,p.ref.value);
  /* a share never runs past 100%, so its scale does not either */
  if(p.max)max=f.t==="percent"&&p.max<100?Math.min(100,nice(Math.max(max,p.max))):f.t==="percent"?Math.max(max,p.max):snug(max*1.01);else if(f.t==="percent"&&max<=100)max=p.ref?Math.min(100,nice(max*1.04)):100;else max=snug(max*1.01);
  var X=function(v){return x0+Math.max(0,v)/max*(x1-x0)},b="",rh=(items.length>6?27:33)*T,y=top+20;
  b+=caps(x0,top,"0",{a:"middle",c:IVORY,o:.7})+tx(x1,top,compact(max,f),{f:"mono",s:9.5,a:"middle",c:IVORY,o:.7});
  items.forEach(function(x,i){var yy=y+i*rh,hl=p.hl?x.label===p.hl:i===0&&!!p.ref;
    b+=named(yy,x.label,F.lab,{s:12.5,w:hl?700:400})+ln(x0,yy,x1,yy,{o:.28});
    if(x.lo!=null&&x.hi!=null)b+=ln(X(x.lo),yy,X(x.hi),yy,{c:GOLD,w:hl?4:3,o:.55,cap:1});
    b+=at("d"+x.label,X(x.value),yy,solid0(hl?6:4.5,hl?GOLD:IVORY))+tx(356,yy+4,x.text||fixed(x.value,f,dp),{f:"book",s:hl?16:14,a:"end",c:hl?GOLD:IVORY})});
  var yb=y+items.length*rh-rh/2+6;
  if(p.ref){var xr=X(p.ref.value);b+=at("ref",xr,0,ln(0,top+6,0,yb,{c:IVORY,d:"3 3",o:.9})+tx(0,top-12,clipTo(p.ref.label,150,10.5),{s:10.5,a:xr>230?"end":"middle",w:600}));
    var h0=items.filter(function(x){return p.hl?x.label===p.hl:false})[0];if(h0&&p.gap!=null){var ya=y+items.indexOf(h0)*rh+13,xa=X(h0.value);
      b+='<path d="M'+r1(xr)+' '+(ya-4)+'V'+ya+'H'+r1(xa)+'V'+(ya-4)+'" fill="none" stroke="'+GOLD+'" stroke-width="1.2"/>'+tx(xa>=xr?xr+5:xr-5,ya+12,"gap "+fixed(p.gap,f,dp),{s:10.5,a:xa>=xr?null:"end",c:GOLD,w:600})}}
  return {h:yb+16,body:b};
}
/* ---------------- 6. meter: use from a running total ---------------- */
function meter(p,C){
  var pts=p.points.slice(0,40),n=pts.length,t0=pts[0].t,t1=pts[n-1].t,x0=30,x1=338,yt=40,y0=yt+136*T,max=Math.max.apply(null,pts.map(function(q){return q.v}).concat([1e-9]));
  /* A reading is a position, not a length. When the readings sit far above zero (a lifetime counter), a zero-based scale would press every
     rise and fall into one flat line, so the scale starts just below the lowest reading and the plate says where it starts. */
  var min=Math.min.apply(null,pts.map(function(q){return q.v})),base=min>0&&(max-min)<.5*max?Math.max(0,min-(max-min)*.25):0;
  var X=function(q,i){return t1>t0?x0+(q.t-t0)/(t1-t0)*(x1-x0):x0+i/(Math.max(1,n-1))*(x1-x0)},Y=function(v){return y0-(v-base)/((max-base)||1)*(y0-yt)},b="",f=p.fmt,dp=p.dp,lastLab=-99,lastInc=-99;
  var lw=0;pts.forEach(function(q){lw=Math.max(lw,String(show(q.v,f,dp)).length*5.7*Z+8)});
  b+=ln(x0-8,y0,x1+8,y0,{o:.5,d:base?"3 3":null})+(base?tx(x0-8,14,"scale starts at "+show(Math.round(base),f,0)+", not zero",{s:10,a:"start",i:1,o:.8}):caps(x0-10,y0+4,"0",{a:"end",c:IVORY,o:.7}));
  /* the words beside a drop need the room to their left, so no rise is labelled there */
  var resetX=[];p.steps.slice(0,n-1).forEach(function(s,i){if(s.kind==="reset")resetX.push(X(pts[i+1],i+1))});
  p.steps.slice(0,n-1).forEach(function(s,i){var a=pts[i],c=pts[i+1],xa=X(a,i),xb=X(c,i+1),ya=Y(a.v),yb=Y(c.v);
    if(s.kind==="reset"){b+=ln(xb,ya,xb,yb,{d:"2 4",o:.75})+ln(xa,ya,xb,ya,{o:.35,d:"2 4"})+tx(xb-5,(ya+yb)/2,p.dropLabel||"drop",{s:10.5,a:"end",i:1})+tx(xb-5,(ya+yb)/2+13,p.dropNote||"unexplained",{s:10,a:"end",o:.75})}
    else{var gap=s.kind==="gap";b+=ln(xa,ya,xb,ya,{c:GOLD,w:gap?1.4:2,d:gap?"4 4":null,o:gap?.8:1})+ln(xb,ya,xb,yb,{c:GOLD,w:gap?1.4:2.4,d:gap?"4 4":null});
      /* a rise is labelled where there is room for it; every rise is in the ledger beside the plate */
      if((n<=6||xb-lastInc>=46)&&Math.abs(ya-yb)>=11&&!resetX.some(function(rx){return xb>rx-104&&xb<rx+4})){b+=tx(xb+5,(ya+yb)/2+4,signed(s.delta,f,dp),{s:11.5,c:GOLD,w:700,num:1});lastInc=xb}
      if(gap&&xb-xa>=70)b+=tx((xa+xb)/2,ya-7,"nothing recorded",{s:10,a:"middle",i:1,o:.85})}});
  /* readings are labelled where they turn (first, last, either side of a drop), then wherever a label still fits */
  var key={},lab={},placed=[];key[0]=key[n-1]=1;p.steps.slice(0,n-1).forEach(function(s2,i){if(s2.kind==="reset"){key[i]=1;key[i+1]=1}});
  function fits(x){return placed.every(function(o){return Math.abs(o-x)>=Math.max(40,lw)})}
  pts.forEach(function(q,i){if(key[i]){var x=X(q,i);if(fits(x)||i===0||i===n-1){lab[i]=1;placed.push(x)}}});
  pts.forEach(function(q,i){if(!lab[i]){var x=X(q,i);if(fits(x)){lab[i]=1;placed.push(x)}}});
  pts.forEach(function(q,i){var x=X(q,i),y=Y(q.v);b+=at("r"+i,x,y,solid0(4,IVORY))+(lab[i]?tx(i===0||i===n-1?x+(i?4:-4):x+2,i===0&&n>12&&base?y+17:y-9,show(q.v,f,dp),{s:10.5,a:i===0?"start":i===n-1||n>12?"end":"middle",num:1,o:.9}):"")});
  b+=axis(pts.map(function(q,i){return {x:X(q,i),s:q.label,first:lab[i]}}),y0+16,10.5,x0-12,x1+14);
  b+=ln(14,y0+30,356,y0+30,{c:GOLD,o:.6})+tx(14,y0+52,p.foot?p.foot[0]:"Use counted",{s:12,w:600})+tx(356,y0+53,p.foot?clipTo(p.foot[1],200,20*.9):(p.floor?"\u2265 ":"")+show(p.total,f,dp)+(p.unit?" "+p.unit:""),{f:"book",s:20,a:"end",c:GOLD,w:600});
  return {h:y0+64,body:b};
}
/* ---------------- 7. ledger columns: one signed column per currency, each on its own scale ---------------- */
function ledgercols(p,C){
  var cols=p.columns.slice(0,4),n=cols.length,cw=(W-28)/n,mid=112,half=58,b="",runs=1;
  cols.forEach(function(c,i){var x=14+cw*i,cx=x+cw/2,room=Math.floor((cw-26)/3),ent=c.entries,per=1;
    /* more entries than fit side by side: runs of them share a bar, and the note under the drawing says so */
    if(ent.length>room){per=Math.ceil(ent.length/room);var bins=[];ent.forEach(function(e,j){var k=Math.floor(j/per),o=bins[k]||(bins[k]={id:"",value:0,up:0,dn:0});if(e.value>=0)o.up+=e.value;else o.dn+=e.value});ent=[];bins.forEach(function(o){ent.push({id:"",value:o.up,dn:o.dn})});runs=Math.max(runs,per)}
    var many=ent.length>8||ent.length>3&&(cw-26)/ent.length<22,gap=many?Math.min(3,(cw-26)/ent.length*.3):8,m=Math.max.apply(null,ent.map(function(e){return Math.max(Math.abs(e.value),Math.abs(e.dn||0))}).concat([1e-9])),bw=many?(cw-26)/ent.length-gap:Math.min(28,(cw-26)/Math.max(1,ent.length)-6);
    if(i)b+=ln(x,22,x,226,{o:.3,d:"1 5"});
    b+=caps(cx,26,c.code,{a:"middle",s:12})+ln(x+12,mid,x+cw-12,mid,{o:.55});
    ent.forEach(function(e,j){var ex=cx+(j-(ent.length-1)/2)*(bw+gap),h=Math.abs(e.value)/m*half,up=e.value>=0;if(e.dn)b+=rc(ex-bw/2,mid,bw,Math.abs(e.dn)/m*half,{c:GOLD,w:bw>5?1.4:.8,fill:"url(#h"+C.id+")"});if(!h&&e.dn)return;
      b+=rc(ex-bw/2,up?mid-h:mid,bw,h,up?{fill:GOLD}:{c:GOLD,w:bw>5?1.4:.8,fill:"url(#h"+C.id+")"});if(!many&&String(e.id==null?"":e.id).length*5.8<=bw+6)b+=tx(ex,up?mid+13:mid-6,e.id,{f:"mono",s:9.5,a:"middle",o:.75})});
    if(many){var top=null,low=null;ent.forEach(function(e,j){var ex=cx+(j-(ent.length-1)/2)*(bw+gap);if(e.value>0&&(!top||e.value>top.v))top={v:e.value,x:ex};var dn=e.dn||(e.value<0?e.value:0);if(dn<0&&(!low||dn<low.v))low={v:dn,x:ex}});
      if(per===1)[top,low].forEach(function(z){if(!z)return;var s=show(z.v,c.fmt,p.dp),w=wide(s,11)/2+2;b+=tx(Math.max(x+4+w,Math.min(x+cw-4-w,z.x)),z.v>0?mid-Math.abs(z.v)/m*half-6:mid+Math.abs(z.v)/m*half+14,s,{s:11,w:700,a:"middle",num:1})})}
    var got=[];(many?[]:ent).map(function(e,j){return {e:e,x:cx+(j-(ent.length-1)/2)*(bw+gap),h:Math.abs(e.value)/m*half}}).sort(function(a,b9){return b9.h-a.h}).forEach(function(z){var s=show(z.e.value,c.fmt,p.dp),w=wide(s,11)/2+2,up=z.e.value>=0,y=up?mid-z.h-6:mid+z.h+14;if(z.x-w<x+3||z.x+w>x+cw-3||got.some(function(g){return Math.abs(g.x-z.x)<g.w+w+2&&Math.abs(g.y-y)<13})||ent.some(function(e,j){var x2=cx+(j-(ent.length-1)/2)*(bw+gap),h2=Math.abs(e.value)/m*half;return x2!==z.x&&Math.abs(x2-z.x)<w+bw/2&&(e.value>=0)===up&&h2>z.h+1}))return;got.push({x:z.x,y:y,w:w});b+=tx(z.x,y,s,{s:11,a:"middle",num:1,w:600})});
    b+=ln(x+12,196,x+cw-12,196,{c:GOLD,o:.6})+tx(cx,213,c.entries.some(function(e){return e.value<0})?"net":"total",{s:10.5,a:"middle",o:.8})+tx(cx,236,show(c.net,c.fmt,p.dp),{f:"book",s:r1(Math.min(22,22*(cw-12)/wide(show(c.net,c.fmt,p.dp),22,"book"))),a:"middle",c:GOLD,w:600})});
  b+=tx(185,256,runs>1?"each bar adds up "+runs+" entries in a row; no combined total":"no combined total",{s:10.5,a:"middle",i:1,o:.85});
  return {h:264,body:b};
}
/* ---------------- 8. keys: what a join would do ---------------- */
function keys(p,C){
  var roll=p.mode==="rollup",order=p.left.map(function(x){return x.key}),L={},R={},b="";p.left.forEach(function(x){L[x.key]=x});p.right.forEach(function(x){R[x.key]=x;if(order.indexOf(x.key)<0)order.push(x.key)});
  order=order.slice(0,9);var rh=order.length>6?27:34,y0=52,xl=132,xr=238,sq=9;
  b+=caps(xl,22,"this table",{a:"end"})+caps(xr,22,clipTo(p.other,110,9.5,"mono"),{a:"start"})+caps(185,22,clipTo(p.key,70,9.5,"mono"),{a:"middle",c:IVORY,o:.7});
  order.forEach(function(k,i){var y=y0+i*rh,l=L[k],r=R[k],nl=l?(roll?1:Math.min(4,l.n)):0,nr=r?(roll?1:Math.min(4,r.n)):0,many=p.many.indexOf(k)>=0&&!roll,a,c;
    for(a=0;a<nl;a++)for(c=0;c<nr;c++)b+=ln(xl-a*(sq+3)+1,y,xr+c*(sq+3)-1,y+(many?(a-c)*3:0),{c:many?GOLD:IVORY,w:many?1.5:1,o:many?1:.5});
    for(a=0;a<nl;a++)b+=rc(xl-a*(sq+3)-sq,y-sq/2,sq,sq,{fill:GOLD,k:"l"+k+a});
    for(c=0;c<nr;c++)b+=rc(xr+c*(sq+3),y-sq/2,sq,sq,{fill:IVORY,k:"r"+k+c});
    if(!l)b+=rc(xl-sq,y-sq/2,sq,sq,{c:IVORY,w:1,o:.4,d:"2 2"});if(!r)b+=rc(xr,y-sq/2,sq,sq,{c:IVORY,w:1,o:.4,d:"2 2"});
    var lx=xl-Math.max(1,nl)*(sq+3)-6,rx=xr+Math.max(1,nr)*(sq+3)+4;
    b+=tx(lx,y+4,k+(l&&l.amount!=null?"  "+show(l.amount,p.fmt,p.dp):""),{s:11.5,a:"end",o:l?1:.5,num:1})+(roll&&l&&l.n>1?tx(xl-sq/2,y-8,String(l.n),{s:9.5,a:"middle",o:.8}):"");
    b+=tx(rx,y+4,r?(roll?r.n+(r.n===1?" row":" rows"):k):"no match",{s:11.5,o:r?1:.6,i:r?0:1})+(!l?tx(lx,y+4,"",{}):"");
    if(many)b+=tx(185,y-9,l.n+" \u00d7 "+r.n+" = "+(l.n*r.n)+" rows",{s:10.5,a:"middle",c:GOLD,w:700})});
  var yb=y0+order.length*rh;
  b+=ln(14,yb-6,356,yb-6,{c:GOLD,o:.6})+tx(185,yb+13,roll?"one row per key: nothing repeats":p.many.length?"gold links: rows a join would repeat":"each key matches at most one row on one side",{s:11,a:"middle",i:1});
  return {h:yb+26,body:b};
}
/* ---------------- 9. register: every record as an index line ---------------- */
function markFor(i){return i===0?solid0(4.5):i===1?open0(4):i===2?'<path d="M-4.5 4.5 0 -4.5 4.5 4.5Z" fill="'+GOLD+'"/>':i===3?'<rect x="-4" y="-4" width="8" height="8" fill="none" stroke="'+IVORY+'" stroke-width="1.5"/>':'<path d="M-4 0h8" stroke="'+IVORY+'" stroke-width="1.6"/>'}
function register(p,C,loc){
  var b="",y=26,counts=p.counts.slice(0,4),ix={};counts.forEach(function(c,i){ix[c.label]=i});
  /* a plain list: the entries themselves, one line each, with nothing counted */
  if(p.plain&&loc&&loc.records&&loc.records.length){var rs=loc.records.slice(0,11),two=rs.some(function(r){return r.cells[1]}),left=loc.records.length+(loc.more||0)-rs.length;
    b+=caps(14,y-6,clipTo(loc.head[0]||"",150,9.5,"mono"),{})+(two?caps(356,y-6,clipTo(loc.head[1]||"",150,9.5,"mono"),{a:"end"}):"")+ln(14,y,356,y,{c:GOLD,o:.6});y+=19;
    rs.forEach(function(r){b+=tx(14,y,clipTo(r.cells[0],two?150:320,12.5),{s:12.5,c:GOLD})+(two?tx(356,y,clipTo(r.cells[1]||"",176,12),{s:12,a:"end"}):"")+ln(14,y+7,356,y+7,{o:.16});y+=22});
    if(left>0){b+=tx(14,y,"and "+left+" more",{s:10.5,i:1,o:.8});y+=16}
    return {h:y+4,body:b}}
  if(loc&&loc.records&&loc.records.length){var recs=loc.records.slice(0,12);
    b+=caps(34,y-6,loc.head[0]||"",{})+caps(356,y-6,clipTo(p.statusName,90,9.5,"mono"),{a:"end"})+ln(14,y,356,y,{c:GOLD,o:.6});y+=19;
    var sIdx=loc.head.indexOf(p.statusName);
    recs.forEach(function(r){var si=r.status?ix[r.status]:null,rest=r.cells.slice(1).filter(function(c,j){return c&&j+1!==sIdx}).join(" \u00b7 ").replace(/\s+/g," "),gp=(r.gaps||[]).slice(0,2);
      b+=at("k"+y,22,y-4,si==null?'<path d="M-4 0h8" stroke="'+IVORY+'" stroke-width="1.4" opacity=".7"/>':markFor(si))+tx(34,y,clipTo(r.cells[0],52,11),{f:"mono",s:11,c:GOLD})+tx(92,y,clipTo(rest,196,11.5),{s:11.5})+
        tx(356,y,r.status?clipTo(r.status,64,10.5):"blank",{s:10.5,a:"end",o:r.status?.85:.6,i:r.status?0:1});
      if(gp.length){y+=13;b+=tx(92,y,clipTo("no "+gp.join(", no "),240,10),{s:10,i:1,o:.75})}
      b+=ln(14,y+7,356,y+7,{o:.16});y+=21});
    /* what is left out is counted from the lines drawn here, not from the list that was handed over */
    var rest9=(loc.more||0)+loc.records.length-recs.length;if(rest9>0)b+=tx(34,y,"and "+rest9+" more",{s:10.5,i:1,o:.8}),y+=16}
  else{counts.forEach(function(c,i){b+=at("c"+i,22,y,markFor(i))+tx(34,y+4,clipTo(c.label,220,12.5),{s:12.5})+tx(356,y+5,String(c.n),{f:"book",s:17,a:"end",c:GOLD});y+=26})}
  y+=6;b+=ln(14,y,356,y,{c:GOLD,o:.6});y+=20;var x=22;
  counts.forEach(function(c,i){var lab=clipTo(c.label,96,10.5)+" "+c.n,wd=16+lab.length*5.9;if(x+wd>356){x=22;y+=18}b+=at("g"+i,x,y-4,markFor(i))+tx(x+10,y,lab,{s:10.5});x+=wd+12});
  if(p.blank){if(x+70>356){x=22;y+=18}b+=at("gb",x,y-4,markFor(9))+tx(x+10,y,"blank "+p.blank,{s:10.5,i:1})}
  return {h:y+16,body:b};
}
/* ---------------- 10. rows: the sheet as entered, with exact copies bracketed ---------------- */
function cutTo(s,n){s=String(s);return s.length<=n?s:s.slice(0,n-1).replace(/\s+$/,"")+"\u2026"}
function rowsPlate(p,C,loc){
  var b="",y=26;
  if(loc&&loc.records&&loc.records.length){var recs=loc.records.slice(0,13),x0=34,GAPX=9,keep=loc.keep>=0?loc.keep:-1,fs=11,pick=null,j;
    /* whole columns only: as many as fit, in the sheet's order, always with the one the total is taken from */
    var need=function(j,z){var m=0;recs.forEach(function(r){m=Math.max(m,Math.min(20,String(r.cells[j]||"").length))});return Math.max(m*z*.605,Math.min(14,String(loc.head[j]).length)*6.6)+GAPX};
    [11,10.4,9.8].some(function(z){var used=keep>=0?need(keep,z):0,got=keep>=0?[keep]:[];for(var j2=0;j2<loc.head.length&&got.length<5;j2++){if(j2===keep)continue;var w=need(j2,z);if(used+w<=322+GAPX){used+=w;got.push(j2)}}got.sort(function(a,b){return a-b});if(!pick||got.length>pick.length){pick=got;fs=z}return got.length>=Math.min(5,loc.head.length)});
    var wd=pick.map(function(j){return need(j,fs)}),tot=wd.reduce(function(a,b){return a+b},0),pad=Math.max(0,Math.min(16,(322+GAPX-tot)/Math.max(1,pick.length))),xs=[],acc=x0,nc=pick.length;for(j=0;j<nc;j++){xs.push(acc);acc+=wd[j]+pad}
    for(j=0;j<nc;j++)b+=caps(xs[j],y-6,clipTo(loc.head[pick[j]],wd[j]+pad-GAPX+3,9,"mono"),{s:9});b+=ln(14,y,356,y,{c:GOLD,o:.6});y+=17;
    var firstY={},lastFirst=null;
    recs.forEach(function(r,ri){var faint=r.copy&&p.aside;if(r.first)firstY[ri]=y,lastFirst=y;
      for(j=0;j<nc;j++)b+=tx(xs[j],y,cutTo(r.cells[pick[j]]||"",20),{f:"mono",s:fs,c:r.copy||r.first?GOLD:IVORY,o:faint?.35:1,w:r.copy?700:400});
      if(faint)b+=ln(x0-2,y-4,352,y-4,{c:GOLD,o:.7});
      if(r.copy&&lastFirst!=null)b+='<path d="M26 '+(lastFirst-4)+'H18V'+(y-4)+'H26" fill="none" stroke="'+GOLD+'" stroke-width="1.4"/>'+tx(12,(lastFirst+y)/2-4,"=",{s:12,a:"middle",c:GOLD,w:700});
      b+=ln(34,y+6,356,y+6,{o:.14});y+=18});
    if(loc.more)b+=tx(34,y,"and "+loc.more+" more rows",{s:10.5,i:1,o:.8}),y+=16}
  y+=4;b+=ln(14,y,356,y,{c:GOLD,o:.6});
  b+=tx(14,y+21,"As entered",{s:12,w:p.aside?400:700,o:p.aside?.7:1})+tx(356,y+22,show(p.total,p.fmt,p.dp),{f:"book",s:18,a:"end",c:p.aside?IVORY:GOLD,o:p.aside?.7:1});
  b+=tx(14,y+43,p.copies===1?"Copy set aside":"Copies set aside",{s:12,w:p.aside?700:400,o:p.aside?1:.7})+tx(356,y+44,show(p.without,p.fmt,p.dp),{f:"book",s:18,a:"end",c:p.aside?GOLD:IVORY,o:p.aside?1:.7});
  return {h:y+56,body:b};
}
/* ---------------- 11. positions: one mark per record, by whether and when it was recorded ---------------- */
function positions(p,C,loc){
  var b="",y=20,t=p.counts;
  if(loc&&loc.grid&&loc.grid.length){var per=loc.perRow,cs=Math.min(17,(W-64)/per),x0=(W-per*cs)/2+cs/2+10,sec=null,r=Math.max(2.4,cs*.34),ill=loc.layout==="illustrative";
    if(ill){b+='<path d="M'+(x0-cs)+' '+(y+4)+'Q185 '+(y-10)+' '+(x0+per*cs)+' '+(y+4)+'" fill="none" stroke="'+GOLD+'" stroke-width="1.5" opacity=".8"/>'+caps(185,y+16,"front \u00b7 illustrative layout",{a:"middle",s:8.5});y+=32}
    loc.grid.forEach(function(g){if(g.section!==sec){if(sec!==null)y+=7;sec=g.section;if(sec){b+=caps(x0-cs/2-18,y+2,clipTo(sec,150,8.5),{s:8.5,c:IVORY,o:.75});y+=11}}
      b+=tx(x0-cs/2-10,y+3.5,g.label,{f:"mono",s:9.5,a:"end",o:.7});
      g.cells.forEach(function(c){var x=x0+(c.n-1)*cs,dim=p.focus!=null&&c.c!==p.focus,st=c.v==null?0:(p.cut!=null&&c.v>p.cut?1:2),k="p"+g.label+c.n;
        b+=st===2?'<circle data-k="'+k+'" class="pg" cx="'+r1(x)+'" cy="'+r1(y)+'" r="'+r1(r)+'" fill="'+GOLD+'" opacity="'+(dim?.16:1)+'"/>':
           st===1?'<circle data-k="'+k+'" class="pg" cx="'+r1(x)+'" cy="'+r1(y)+'" r="'+r1(r-.6)+'" fill="none" stroke="'+GOLD+'" stroke-width="1.5" opacity="'+(dim?.16:1)+'"/>':
                  '<circle data-k="'+k+'" class="pg" cx="'+r1(x)+'" cy="'+r1(y)+'" r="'+r1(Math.max(1.2,r-1.6))+'" fill="none" stroke="'+IVORY+'" stroke-width="1" opacity="'+(dim?.12:.62)+'"/>'});
      y+=cs+1.5});
    y+=6}
  else{(p.byClass||[]).forEach(function(c){var x=104,w=230,tot=Math.max(1,c.total);b+=tx(14,y+10,clipTo(c.label,84,12),{s:12});
      b+=rc(x,y,w*c.rec/tot,13,{fill:GOLD})+rc(x+w*c.rec/tot,y,w*c.later/tot,13,{c:GOLD,w:1.4})+rc(x+w*(c.rec+c.later)/tot,y,w*c.never/tot,13,{c:IVORY,w:1,o:.6,d:"2 2"})+tx(356,y+10,c.never+" of "+c.total,{s:10.5,a:"end",num:1});y+=24});y+=4}
  b+=ln(14,y,356,y,{c:GOLD,o:.6});y+=19;
  var lg=[[solid0(4.5),p.cut!=null?"recorded by then":"recorded",t.rec]];if(p.cut!=null)lg.push(['<circle r="4" fill="none" stroke="'+GOLD+'" stroke-width="1.5"/>',"recorded later",t.later]);lg.push(['<circle r="3.2" fill="none" stroke="'+IVORY+'" stroke-width="1" opacity=".75"/>',"no record",t.never]);
  var sw=(W-28)/lg.length;lg.forEach(function(l,i){b+=at("lg"+i,22+sw*i,y-4,l[0])+tx(32+sw*i,y,l[1],{s:10.5})+tx(32+sw*i,y+19,String(l[2]),{f:"book",s:19,c:GOLD})});
  return {h:y+30,body:b};
}
/* ---------------- 12. clock: supply against use on the sheet's own clock ---------------- */
function stepPath(v,X,Y){var d="";for(var i=0;i<v.length;i++){d+=(i?"L":"M")+r1(X(i))+" "+r1(Y(v[i]))+"H"+r1(X(i+1))}return d}
function clock(p,C){
  var n=p.labels.length,x0=30,x1=350,X=function(i){return x0+i/n*(x1-x0)},b="",i;
  function ticks(y){var out="",step=Math.max(1,Math.round(n/4));for(var j=0;j<=n;j+=step)out+=ln(X(j),y,X(j),y+4,{o:.5})+tx(X(j),y+15,j<n?p.labels[j]:"",{s:9.5,a:j===0?"start":"middle",o:.8});return out}
  if(p.separate){var y=18;p.tracks.slice(0,5).forEach(function(t){var m=Math.max.apply(null,t.values.concat([1e-9])),base=y+46,Y=function(v){return base-v/m*34};
      b+=caps(x0,y+6,clipTo(t.label,150,9.5,"mono"),{c:t.role==="unknown"?IVORY:GOLD})+(t.role==="unknown"?tx(350,y+6,"role not stated",{s:10,a:"end",i:1}):tx(350,y+6,t.role==="supply"?"source":"load",{s:10,a:"end",o:.8}))+ln(x0,base,x1,base,{o:.35})+
        '<path d="'+stepPath(t.values,X,Y)+'" fill="none" stroke="'+(t.role==="supply"?GOLD:IVORY)+'" stroke-width="1.5"'+(t.role==="unknown"?' stroke-dasharray="3 2"':'')+'/>'+tx(x0-4,Y(m)+4,compact(m,{}),{s:9,a:"end",o:.7});y=base+14});
    b+=ticks(y-12);return {h:y+12,body:b}}
  var top=30,base=148,m=nice(Math.max.apply(null,p.supply.concat(p.demand).concat([1e-9]))),Y=function(v){return base-v/m*(base-top)},cov=p.supply.map(function(s,j){return Math.min(s,p.demand[j])});
  b+=caps(x0-4,top+4,compact(m,{}),{a:"end",c:IVORY,o:.7,s:9})+caps(x0-4,base+3,"0",{a:"end",c:IVORY,o:.7,s:9})+tx(x0+2,top-10,p.unit||"",{s:9.5,o:.75})+ln(x0,base,x1,base,{o:.5});
  b+='<path d="'+stepPath(cov,X,Y)+'V'+base+'H'+x0+'Z" fill="url(#h'+C.id+')" opacity=".5"/>';
  b+='<path d="'+stepPath(p.supply,X,Y)+'" fill="none" stroke="'+GOLD+'" stroke-width="1.8"/><path d="'+stepPath(p.demand,X,Y)+'" fill="none" stroke="'+IVORY+'" stroke-width="1.5"/>';
  if(p.block&&p.start!=null){var bw=X(p.block.len)-X(0);b+=at("blk",X(p.start),top-4,'<path d="M0 6V0H'+r1(bw)+'V6" fill="none" stroke="'+IVORY+'" stroke-width="1.4"/>'+tx(bw/2,-5,p.start===p.block.i0?"as run":"moved here",{s:10,a:"middle",w:600}))}
  b+=ticks(base);
  var st=178,sb=214,gm=Math.max.apply(null,p.gap.concat([m*.2,1e-9]));b+=caps(x0,st-3,"shortfall",{c:IVORY,s:9});
  for(i=0;i<n;i++)if(p.gap[i]>0)b+=rc(X(i),sb-p.gap[i]/gm*(sb-st-6),X(1)-X(0)+.3,p.gap[i]/gm*(sb-st-6),{fill:IVORY,o:.92});
  b+=ln(x0,sb,x1,sb,{o:.5});var y2=sb;
  if(p.soc){var cm=Math.max(p.cap||0,1e-9);y2=sb+34;b+=caps(x0,sb+13,"in the store, of "+compact(p.cap,{})+" "+(p.eUnit||""),{c:IVORY,s:9});
    b+='<path d="'+stepPath(p.soc,X,function(v){return y2-v/cm*16})+'V'+y2+'H'+x0+'Z" fill="'+GOLD+'" opacity=".55"/>'+ln(x0,y2,x1,y2,{o:.5})}
  var ly=y2+20;b+=ln(22,ly-4,40,ly-4,{c:GOLD,w:1.8})+tx(45,ly,clipTo(p.supplyName||"supply",70,10.5),{s:10.5})+ln(128,ly-4,146,ly-4,{w:1.5})+tx(151,ly,"use",{s:10.5})+rc(188,ly-10,14,11,{fill:"url(#h"+C.id+")",o:.6})+tx(207,ly,"covered",{s:10.5})+rc(266,ly-10,10,11,{fill:IVORY})+tx(281,ly,"shortfall",{s:10.5});
  return {h:ly+12,body:b};
}
/* ---------------- 13. plan: each line against its own plan ---------------- */
/* the same plan with its names on the left: for names too long to stand under columns */
function planAcross(p,C){
  var f=p.fmt,diff=p.mode==="diff",src=p.items.slice().sort(function(a,b){return b.diff-a.diff}),rows=src,more=0,b="";
  if(src.length>9){var big=src.slice().sort(function(a,b){return Math.abs(b.diff)-Math.abs(a.diff)}).slice(0,9);rows=src.filter(function(x){return big.indexOf(x)>=0});more=src.length-rows.length}
  var all={label:"All "+src.length,plan:p.total.plan,diff:p.total.diff,pct:p.total.pct,all:true},L=rows.concat([all]);
  function say(c){return !(c.plan>0)?"no plan":diff?(c.diff===0?"0":(c.diff>0?"+":MINUS)+show(Math.abs(c.diff),f,p.dp)):Math.round(c.pct)+"%"}
  var F=fit(L.map(function(c){return c.label}),L.map(say),{x0:104,x1:300,big:15,small:14,max:170}),x0=F.x0,x1=F.x1,rh=(lines(L.map(function(c){return c.label}),F.lab)?30:25)*T,y=40,mxo=1e-9,mxu=0,mxp=105;
  L.forEach(function(c){if(!(c.plan>0))return;mxo=Math.max(mxo,c.diff);mxu=Math.max(mxu,-c.diff);mxp=Math.max(mxp,Math.min(250,c.pct))});
  var zx=diff?x0+(x1-x0)*mxu/(mxu+mxo):x0,sc=diff?(x1-x0)/(mxu+mxo):(x1-x0)/mxp,x100=x0+100*sc,yb=y+L.length*rh+(more?16:0)-rh/2+6;
  if(diff){if(mxo>1e-9)b+=caps(Math.min(zx+4,322),18,"over",{c:IVORY,o:.75,s:8.5});if(mxu>0)b+=caps(Math.max(zx-4,48),18,"under",{a:"end",c:IVORY,o:.75,s:8.5})}
  L.forEach(function(c,i){
    if(c.all){if(more){b+=tx(14,y+2,"and "+more+" more",{s:10.5,i:1,o:.8});y+=16}b+=ln(14,y-rh/2,356,y-rh/2,{o:.3,d:"1 5"})}
    b+=named(y,c.label,F.lab,{s:12.5,w:c.all?700:400});
    if(c.plan>0){var v=diff?c.diff:Math.min(mxp,c.pct),w=Math.abs(v)*sc,up=c.diff>0;
      if(!diff)b+=rc(x0,y-thick(7),x100-x0,thick(14),{c:IVORY,w:1,o:.3});
      b+=rc(diff&&v<0?zx-w:zx,y-thick(7),Math.max(w,.8),thick(14),diff&&v<0?{c:GOLD,w:1.3,fill:"url(#h"+C.id+")",k:"r"+i}:{fill:c.all?IVORY:GOLD,o:diff||up||c.all?1:.55,k:"r"+i})}
    b+=tx(356,y+5,say(c),{f:"book",s:c.all?15:14,a:"end",c:c.diff>0||c.all?GOLD:IVORY,i:c.plan>0?0:1});y+=rh});
  b+=diff?ln(zx,24,zx,yb,{o:.7}):ln(x100,24,x100,yb,{c:IVORY,d:"5 3",o:.95})+tx(x100,18,"100%",{s:10.5,a:"middle"});
  return {h:yb+12,body:b};
}
function planPlate(p,C){
  var src=p.items,plain=!p.loose&&!src.some(function(x){return x.commit||x.pending}),n0=Math.min(8,src.length)+1;
  if(plain&&src.some(function(x){return String(x.label).length*5.6*Z>(W-36)/n0}))return planAcross(p,C);
  var items=src,left=0;if(src.length>8){var big=src.slice().sort(function(a,b){return Math.abs(b.diff)-Math.abs(a.diff)}).slice(0,8);items=src.filter(function(x){return big.indexOf(x)>=0});left=src.length-items.length}
  var all={label:"All",plan:p.total.plan,value:p.total.value,diff:p.total.diff,pct:p.total.pct,actual:0,commit:0,pending:0,all:true},f=p.fmt,b="";
  src.forEach(function(x){all.actual+=x.actual;all.commit+=x.commit;all.pending+=x.pending});
  var cols=items.concat([all]),n=cols.length,slot=(W-36)/n,cw=Math.min(34,slot-12),X=function(i){return 22+slot*(i+.5)+(i===n-1?4:0)},tilt=items.some(function(x){return String(x.label).length*5.6*Z>slot});
  function labels(y){var out="";cols.forEach(function(c,i){out+=tilt?'<g transform="translate('+r1(X(i)+3)+' '+y+') rotate(-32)">'+tx(0,0,clipTo(c.label,Math.min(66,(X(i)-2)/.85),10.5),{s:10.5,a:"end",w:c.all?700:400})+'</g>':tx(X(i),y+4,clipTo(c.label,slot-2,10.5),{s:10.5,a:"middle",w:c.all?700:400})});return out}
  b+=ln(X(n-1)-slot/2-1,30,X(n-1)-slot/2-1,p.mode==="diff"?206+132*(T-1):206+154*(T-1),{o:.3,d:"1 5"});
  if(p.mode==="diff"){var zy=118+66*(T-1),dz=132*(T-1),m=Math.max.apply(null,cols.map(function(c){return Math.abs(c.diff)}).concat([1e-9])),hh=66*T;
    b+=ln(16,zy,354,zy,{o:.7})+caps(16,34,"over plan",{c:IVORY,o:.75,s:8.5})+caps(16,206+dz,"under plan",{c:IVORY,o:.75,s:8.5});
    cols.forEach(function(c,i){var h=Math.abs(c.diff)/m*hh,up=c.diff>0;if(c.plan<=0&&!c.all){b+=tx(X(i),zy-8,"no plan",{s:9.5,a:"middle",i:1});return}
      b+=rc(X(i)-cw/2,up?zy-h:zy,cw,h,up?{fill:c.all?IVORY:GOLD,k:"v"+i}:{c:GOLD,w:1.4,fill:"url(#h"+C.id+")",k:"v"+i})+tx(X(i),up?zy-h-6:zy+h+13,c.diff===0?"0":(c.diff>0?"+":MINUS)+compact(Math.abs(c.diff),f),{s:cols.length>6?9.5:10.5,a:"middle",w:700,num:1,c:up?GOLD:IVORY})});
    b+=labels(dz+(tilt?232:222));if(left)b+=tx(354,dz+(tilt?276:250),"and "+left+" more, in the total",{s:10.5,i:1,a:"end",o:.8});return {h:dz+(tilt?268:240)+(left?16:0),body:b}}
  var y100=100+54*(T-1),base=y100+100*T,px=(base-y100)/100,cap=154;
  cols.forEach(function(c,i){var x=X(i)-cw/2;if(c.plan<=0){b+=tx(X(i),base-8,"no plan",{s:9.5,a:"middle",i:1});return}
    var pa=100*c.actual/c.plan,pc2=100*c.commit/c.plan,pp=100*c.pending/c.plan,tot=pa+pc2+pp,k=tot>cap?cap/tot:1,ha=pa*px*k,hc=pc2*px*k,hp=pp*px*k,over=tot>100+1e-9;
    b+=rc(x,y100,cw,base-y100,{c:IVORY,w:1,o:.4});
    b+=rc(x,base-ha,cw,ha,{fill:GOLD,k:"a"+i});
    if(hc>0)b+=rc(x,base-ha-hc,cw,hc,{fill:"url(#h"+C.id+")",c:GOLD,w:1,k:"c"+i});
    if(hp>0)b+=rc(x,base-ha-hc-hp,cw,hp,{c:IVORY,w:1.2,d:"3 2",fill:"url(#g"+C.id+")",k:"p"+i});
    if(p.loose&&!c.all){var lv=100*(p.loose.values[src.indexOf(c)]||0)/c.plan*px;if(lv>0)b+=rc(x+cw+3,base-lv,Math.max(5,cw*.32),lv,{fill:"url(#h"+C.id+")",c:GOLD,w:1})}
    if(p.loose&&c.all){var lt=100*p.loose.total/c.plan*px;b+=rc(x+cw+3,base-lt,Math.max(5,cw*.32),lt,{fill:"url(#h"+C.id+")",c:GOLD,w:1})}
    var ty=base-(ha+hc+hp)-6,cross=ty>y100-3&&ty<y100+11,inn=cross&&!hc&&!hp&&ha>24&&cw>=22;
    b+=tx(X(i),inn?base-ha+13:cross?y100-6:ty,Math.round(tot)+"%",{s:slot<40?(over?10.5:10):over?12:10.5,a:"middle",w:over?800:inn?700:500,c:inn?INK:over?IVORY:GOLD,num:1})});
  b+=ln(16,y100,354,y100,{c:IVORY,d:"5 3",o:.95})+ln(16,base,354,base,{o:.5})+labels(base+(tilt?14:12));
  var ly=base+(tilt?66:36),nm=p.names||{},lx=18;b+=ln(lx,ly-4,lx+16,ly-4,{c:IVORY,d:"5 3"})+tx(lx+21,ly,"100% of plan",{s:10.5});lx+=98;
  [[{fill:GOLD},nm.actual||"actual",true],[{fill:"url(#h"+C.id+")",c:GOLD},(nm.commit||"")+(p.loose?" (not placed)":""),p.stage!=="inv"||!!p.loose],[{c:IVORY,d:"3 2",fill:"url(#g"+C.id+")"},nm.pending||"",p.stage==="req"]].forEach(function(l){if(!l[2]||!l[1])return;var lab=clipTo(l[1],130,10.5);b+=rc(lx,ly-9,11,10,l[0])+tx(lx+15,ly,lab,{s:10.5});lx+=24+lab.length*5.7*Z});
  if(left){ly+=17;b+=tx(18,ly,"and "+left+" more, counted in \u201cAll\u201d",{s:10.5,i:1,o:.8})}
  return {h:ly+12,body:b};
}
/* ---------------- 14. signed: which parts moved, around one zero ---------------- */
function signedPlate(p,C){
  var either=(p.either||[]).slice(0,2),items=p.items.slice(0,7-either.length),f=p.fmt,m=0,net=0,sumAll=0,span=0;p.items.forEach(function(x){m=Math.max(m,Math.abs(x.d));sumAll+=x.d;if(!x.aside)net+=x.d});either.forEach(function(x){span+=x.v;m=Math.max(m,x.v)});m=Math.max(m,Math.abs(sumAll),Math.abs(net+span),Math.abs(net-span),1e-9);
  var neg=either.length>0||p.items.some(function(x){return x.d<0})||sumAll<0,zx=neg?150:14,hw=neg?112:250,rh=(items.length+either.length>5?36:42)*T,bh=thick(13),y0=40,b="",D=function(d){return d/m*hw};
  if(neg)b+=caps(zx,18,"0",{a:"middle",c:IVORY,o:.75});
  items.forEach(function(x,i){b+=ln(zx,y0+i*rh+3,zx,y0+i*rh+11+bh,{o:.7})});
  items.forEach(function(x,i){var y=y0+i*rh,w=Math.abs(D(x.d)),up=x.d>=0,op=x.aside?.28:1;
    b+='<g opacity="'+op+'">'+tx(14,y,clipTo(x.label+(x.aside?"  (set aside)":""),250,12.5),{s:12.5,w:i===0?700:400})+
      rc(up?zx:zx-w,y+7,w,bh,up?{fill:GOLD,k:"s"+x.label}:{c:GOLD,w:1.4,fill:"url(#h"+C.id+")",k:"s"+x.label})+tx(356,y+1,signed(x.d,f),{f:"book",s:15,a:"end",c:up?GOLD:IVORY})+'</g>'});
  either.forEach(function(x,j){var y=y0+(items.length+j)*rh,w=Math.abs(D(x.v));b+=ln(zx,y+3,zx,y+24,{o:.7})+tx(14,y,clipTo(x.label,190,12.5),{s:12.5})+rc(zx,y+7,w,13,{c:GOLD,w:1.2,d:"3 3"})+rc(zx-w,y+7,w,13,{c:GOLD,w:1.2,d:"3 3"})+tx(356,y+1,"\u00b1"+show(x.v,f),{f:"book",s:15,a:"end",c:IVORY})});
  var yb=y0+(items.length+either.length)*rh-8,wn=Math.abs(D(net));
  b+=ln(14,yb,356,yb,{c:GOLD,o:.6})+ln(14,yb+3,356,yb+3,{c:GOLD,o:.6})+tx(14,yb+22,"Net",{s:12.5,w:700});
  if(either.length){var lo=net-span,hi=net+span,x0=zx+(lo<0?-1:1)*Math.abs(D(lo)),x1=zx+(hi<0?-1:1)*Math.abs(D(hi));b+=rc(Math.min(x0,x1),yb+29,Math.abs(x1-x0),9,{c:IVORY,w:1.2,d:"3 3"})+tx(356,yb+24,either.length===1?signed(lo,f)+" or "+signed(hi,f):"not settled",{f:"book",s:16,a:"end",c:GOLD,w:600})}
  else b+=at("net",net>=0?zx:zx-wn,yb+29,'<rect width="'+r1(wn)+'" height="9" fill="'+IVORY+'"/>')+tx(356,yb+24,signed(net,f),{f:"book",s:19,a:"end",c:GOLD,w:600});
  b+=ln(zx,yb+26,zx,yb+41,{o:.6});
  /* the two sides and their totals share one line where they fit, and take two where they do not */
  var said=clipTo(p.from.label,160,10.5)+(p.versus?" against ":" \u2192 ")+clipTo(p.to.label,160,10.5),sums=show(p.from.value,f)+(p.versus?" against ":" \u2192 ")+show(p.to.value,f),two=wide(said,10.5)+wide(sums,10.5)>326;
  b+=tx(14,yb+60,said,{s:10.5,o:.85})+tx(two?14:356,yb+(two?75:60),sums,{s:10.5,a:two?"start":"end",o:.85,num:1});
  return {h:yb+(two?85:70),body:b};
}
/* ---------------- 15. ridges: two years, month by month, from zero ---------------- */
function seg(v,X,Y){var d="",pen=false;for(var i=0;i<v.length;i++){if(v[i]==null){pen=false;continue}d+=(pen?"L":"M")+r1(X(i))+" "+r1(Y(v[i]));pen=true}return d}
function ridges(p,C){
  var cur=p.cur.values,base=p.base?p.base.values:null,n=cur.length,vals=cur.concat(base||[]).filter(function(v){return v!=null}),m=nice(Math.max.apply(null,vals.concat([1e-9]))*1.02),x0=38,x1=346,top=40,by=top+168*T;
  var X=function(i){return n>1?x0+i/(n-1)*(x1-x0):(x0+x1)/2},Y=function(v){return by-v/m*(by-top)},b="",f=p.fmt,id=C.id;
  function first(v){for(var i=0;i<v.length;i++)if(v[i]!=null)return i;return 0}function last(v){for(var i=v.length-1;i>=0;i--)if(v[i]!=null)return i;return 0}
  function block(v,fill,stroke,lineC,lw){var d=seg(v,X,Y);if(!d)return "";var a=first(v),z=last(v),out='<path d="'+d+'L'+r1(X(z))+' '+by+'H'+r1(X(a))+'Z" fill="'+fill+'"/>';
    for(var k=1;k<=26;k++)out+='<path transform="translate(0 '+r1(k*5.5*T)+')" d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width=".65" opacity="'+r1(.75-k*.022)+'"/>';return out+'<path d="'+d+'" fill="none" stroke="'+lineC+'" stroke-width="'+lw+'"/>'}
  b+='<defs><clipPath id="c'+id+'"><rect x="'+(x0-2)+'" y="0" width="'+(x1-x0+4)+'" height="'+by+'"/></clipPath></defs>';
  [0,m/2,m].forEach(function(v){b+=ln(x0,Y(v),x1,Y(v),{o:.3})+tx(x0-6,Y(v)+4,compact(v,f),{s:10.5,a:"end",o:.8,num:1})});
  b+='<g clip-path="url(#c'+id+')">'+block(cur,"rgba(255,242,212,.2)","#f1dc9c",GOLD,2.3)+(base?block(base,"rgba(8,16,20,.5)","#fff2d4","#cfe2e4",1.5):"")+'</g>';
  var hi=p.hi!=null&&cur[p.hi]!=null?p.hi:null,step=n>8?2:1;
  for(var i=0;i<n;i++)if(i===hi||((n-1-i)%step===0&&(hi==null||Math.abs(i-hi)>1||step===1)))b+=tx(X(i),by+17,clipTo(p.months[i],34,11),{s:11,a:"middle",c:i===hi?GOLD:IVORY,w:i===hi?700:400,o:i===hi?1:.85});
  if(hi!=null){b+=at("probe",X(hi),0,ln(0,Y(cur[hi])-16,0,by,{o:.9})+'<circle cy="'+r1(Y(cur[hi]))+'" r="5" fill="'+GOLD+'" stroke="'+INK+'" stroke-width="1.5"/>'+(base&&base[hi]!=null?'<circle cy="'+r1(Y(base[hi]))+'" r="4.5" fill="#cfe2e4" stroke="'+INK+'" stroke-width="1.5"/>':""))}
  var ly=by+38;b+=ln(96,ly-4,116,ly-4,{c:GOLD,w:2.3})+tx(121,ly,p.cur.label,{s:11});if(base)b+=ln(196,ly-4,216,ly-4,{c:"#cfe2e4",w:1.5})+tx(221,ly,p.base.label,{s:11});
  return {h:ly+12,body:b};
}
/* ---------------- 16. field: one hundred marks for a share, and the value it carries ---------------- */
function field(p,C){
  var b="",cs=20*Math.min(T,1.5),x0=(W-10*cs)/2+cs/2,y0=22,lit=Math.max(0,Math.min(100,p.lit));
  for(var i=0;i<100;i++){var cx=x0+(i%10)*cs,cy=y0+Math.floor(i/10)*cs,on=i<lit;
    b+='<path data-k="f'+i+'" class="pg" d="M'+cx+' '+(cy-7)+'Q'+(cx+7)+' '+cy+' '+cx+' '+(cy+7)+'Q'+(cx-7)+' '+cy+' '+cx+' '+(cy-7)+'Z" fill="'+(on?GOLD:"none")+'" stroke="'+(on?GOLD:IVORY)+'" stroke-width="1" opacity="'+(on?1:.3)+'"/>'}
  var y=y0+10*cs+2;b+=tx(185,y+6,lit+" of 100 "+clipTo(p.unit||"",80,11)+": "+clipTo(p.group,150,11),{s:11,a:"middle",w:600});
  y+=37;var xs=[58,185,312],st=p.stage;b+=ln(xs[0],y,xs[2],y,{o:.3})+ln(xs[0],y,xs[st],y,{c:GOLD,w:2});
  xs.forEach(function(x,j){var on=j===st,past=j<st;b+=at("v"+j,x,y,on?solid0(6):past?solid0(4,GOLD):open0(4))+
      tx(x,y+24,show(p.steps[j],p.fmt,2),{f:"book",s:on?20:15,a:"middle",c:on?GOLD:IVORY,o:on||past?1:.6,w:on?600:400})+tx(x,y-12,clipTo(p.labels[j],104,10.5),{s:10.5,a:"middle",o:on?1:.7,w:on?700:400})});
  return {h:y+36,body:b};
}
/* ---------------- 17. marks: how few account for how much ---------------- */
function marks(p,C){
  var n=Math.min(p.n,160),cols=n<=24?8:n<=60?12:n<=112?16:20,cs=Math.min(24*T,(W-56)/cols),x0=(W-cols*cs)/2+cs/2,y0=24,b="",r=Math.max(2.5,cs*.33);
  for(var i=0;i<n;i++){var on=i<p.lit;b+='<circle data-k="e'+i+'" class="pg" cx="'+r1(x0+(i%cols)*cs)+'" cy="'+r1(y0+Math.floor(i/cols)*cs)+'" r="'+r1(on?r:r-.7)+'" fill="'+(on?GOLD:"none")+'" stroke="'+(on?GOLD:IVORY)+'" stroke-width="1.2" opacity="'+(on?1:.45)+'"/>'}
  var y=y0+Math.ceil(n/cols)*cs+4;if(p.n>n)b+=tx(185,y,"first "+n+" of "+p.n+" shown",{s:10,a:"middle",i:1,o:.8}),y+=14;
  b+=tx(185,y+6,p.lit+" of "+p.n+" "+clipTo(p.noun?P()?P().nounP(p.noun,2):p.noun:"",250,11.5),{s:11.5,a:"middle",w:600});
  y+=30;var bx=40,bw=290,sh=Math.max(0,Math.min(100,p.share));
  b+=rc(bx,y,bw,14,{c:IVORY,w:1,o:.5})+at("fill",bx,y,'<rect data-w="1" width="'+r1(bw*sh/100)+'" height="14" fill="'+GOLD+'"/>')+ln(bx+bw*.8,y-5,bx+bw*.8,y+19,{d:"3 2",o:.9})+tx(bx+bw*.8,y-9,"80%",{s:10,a:"middle",o:.85})+
    tx(bx,y+31,"0",{s:10,o:.7})+tx(bx+bw,y+31,"100%",{s:10,a:"end",o:.7})+tx(185,y+34+(Z-1)*14,show(sh,{t:"percent"},1)+" of "+clipTo(p.measure||"the total",120,12),{f:"book",s:17,a:"middle",c:GOLD});
  return {h:y+46,body:b};
}
/* ---------------- 18. receipt: a rate shown on a specimen amount ---------------- */
function zig(x,y,w,n){var d="M"+x+" "+y,t=w/n;for(var i=0;i<n;i++)d+="l"+r1(t/2)+" 5l"+r1(t/2)+" -5";return '<path d="'+d+'Z" fill="#f2e4c4"/>'}
function receipt(p,C){
  var b="",cur=p.cur,ink=INK,y=38,L=92,R=278;
  var z0=Z;Z=1;b+='<g transform="rotate(-2.5 185 84)"><rect x="70" y="14" width="230" height="142" fill="#f2e4c4"/>'+zig(70,156,230,20)+
    tx(185,y,"SPECIMEN",{f:"mono",s:10,a:"middle",c:ink,ls:"2.5",w:600})+tx(185,y+14,clipTo(p.group,170,11),{s:11,a:"middle",c:ink,w:600})+
    tx(L,y+40,"Illustrative amount",{f:"mono",s:11,c:ink})+tx(R,y+40,show(p.base,cur,0),{f:"mono",s:11,a:"end",c:ink})+ln(L,y+48,R,y+48,{c:"#7c6646",d:"3 3"})+
    tx(L,y+66,clipTo(P()?P().cap(p.rateName||"rate"):"Rate",86,11)+" "+show(p.rate,{t:"percent"},2),{f:"mono",s:11,c:ink})+tx(R,y+66,MINUS+show(p.off,cur,2),{f:"mono",s:11,a:"end",c:"#8a3a22",w:700})+ln(L,y+74,R,y+74,{c:"#7c6646",d:"3 3"})+
    tx(L,y+96,"Left",{f:"mono",s:12,c:ink,w:700})+tx(R,y+97,show(p.net,cur,2),{f:"book",s:22,a:"end",c:ink,w:700})+'</g>';Z=z0;
  var items=p.items.slice(0,6),x0=104,x1=316,m=0;items.forEach(function(x){m=Math.max(m,x.hi!=null?x.hi:x.value)});m=nice(Math.max(m,p.overall)*1.05);var X=function(v){return x0+v/m*(x1-x0)},yy=196;
  b+=caps(x0,yy-12,"0",{a:"middle",c:IVORY,o:.7,s:9})+caps(x1,yy-12,compact(m,{t:"percent"}),{a:"middle",c:IVORY,o:.7,s:9});
  items.forEach(function(x,i){var y2=yy+i*24*T;b+=tx(14,y2+4,clipTo(x.label,84,12),{s:12,w:x.on?700:400})+ln(x0,y2,x1,y2,{o:.28})+(x.lo!=null?ln(X(x.lo),y2,X(x.hi),y2,{c:GOLD,w:3,o:.55,cap:1}):"")+
      at("d"+x.label,X(x.value),y2,solid0(x.on?6:4.2,x.on?GOLD:IVORY))+tx(356,y2+4,show(x.value,{t:"percent"},2),{s:11.5,a:"end",c:x.on?GOLD:IVORY,w:x.on?700:400,num:1})});
  var ye=yy+items.length*24*T-8;b+=ln(X(p.overall),yy-8,X(p.overall),ye,{d:"3 3",o:.9})+tx(X(p.overall),ye+13,"all rows "+show(p.overall,{t:"percent"},1),{s:10.5,a:"middle",w:600});
  return {h:ye+24,body:b};
}
/* ---------------- 19. bars: lengths from zero ---------------- */
function bars(p,C){
  var v=p.values,n=v.length,f=p.fmt,b="",hi=p.hi||[],i;
  if(p.horizontal){var its=[];for(i=0;i<Math.min(n,9);i++)its.push(i);var mx=Math.max.apply(null,v.map(Math.abs).concat([1e-9])),F=fit(its.map(function(i){return p.labels[i]}),its.map(function(i){return show(v[i],f,p.dp)}),{x0:108,x1:292,big:16,small:14.5}),x0=F.x0,x1=F.x1,y=30,rh=its.length>6?lines(its.map(function(i){return p.labels[i]}),F.lab)?29:26:31;rh*=T;
    its.forEach(function(i){var w=Math.abs(v[i])/mx*(x1-x0),on=hi.indexOf(i)>=0;b+=named(y,p.labels[i],F.lab,{s:12.5,w:on?700:400})+rc(x0,y-thick(7),w,thick(14),{fill:GOLD,o:on?1:.5,k:"b"+i})+tx(356,y+5,show(v[i],f,p.dp),{f:"book",s:on?16:14,a:"end",c:on?GOLD:IVORY});y+=rh});
    b+=ln(x0,18,x0,y-rh/2,{o:.5});var left=n-its.length+(p.more>0?p.more:0);if(left>0)b+=tx(14,y+2,"and "+left+" more",{s:10.5,i:1,o:.8}),y+=14;return {h:y+4,body:b}}
  var mn=Math.min.apply(null,v.concat([0])),mxv=Math.max.apply(null,v.concat([1e-9])),top=38,bot=top+(mn<0?140:158)*T,zy=mn<0?top+(bot-top)*mxv/(mxv-mn):bot,sc=mn<0?(bot-top)/(mxv-mn):(bot-top)/mxv,slot=(W-44)/n,bw=Math.min(40,slot*.64),tilt=!p.edges&&p.labels.some(function(l){return String(l).length*5.8*Z>slot});
  b+=ln(18,zy,352,zy,{o:.6});
  var ns=n>8?9.5:10.5,full=null,lw9=0,vw9=0;for(i=0;i<n;i++){lw9=Math.max(lw9,wide(p.labels[i],11)*1.04);vw9=Math.max(vw9,wide(compact(v[i],f),ns))}
  /* set larger for a phone, twelve months still keep their names whole: the lettering gives a little instead */
  var ls9=Z>1&&!tilt&&lw9>slot-2?r1(Math.max(8,11*(slot-2)/lw9)):11;if(n<=12)[p.dp,0].some(function(d,j){if(j&&!(f&&f.t==="currency"))return false;var a=v.map(function(x){return show(x,f,d)});if(a.every(function(s){return wide(s,ns)*1.07<=slot-4})){full=a;return true}return false});if(Z>1&&!full&&n<=12&&vw9>slot-4)ns=r1(Math.max(7.5,ns*(slot-4)/vw9));
  var part=p.part||[],ry0=p.ref&&p.ref.value!=null?zy-p.ref.value*sc:null,late=[];
  for(i=0;i<n;i++){var cx=22+slot*(i+.5),h=Math.abs(v[i])*sc,up=v[i]>=0,on=hi.indexOf(i)>=0;
    /* a period the rows only partly cover is an outline, so it is not read as a short one */
    if(up&&part.indexOf(i)>=0)b+=rc(cx-bw/2+.6,zy-h+.6,Math.max(1,bw-1.2),Math.max(1,h-.6),{c:GOLD,w:1.2,d:"3 2",fill:"none",k:"b"+i});
    else b+=rc(cx-bw/2,up?zy-h:zy,bw,h,up?{fill:GOLD,o:on||!hi.length?1:.45,k:"b"+i}:{c:GOLD,w:1.3,fill:"url(#h"+C.id+")",k:"b"+i});
    var yt=up?zy-h-6:zy+h+13,cs=full?full[i]:compact(v[i],f);if(n<=12&&ry0!=null&&Math.abs(ry0-(yt-4))<8)late.push([cx,yt,cs,ns,on]);else if(n<=12)b+=tx(cx,yt,cs,{s:ns,a:"middle",num:1,w:on?700:400,c:on?GOLD:IVORY});
    b+=tilt?'<g transform="translate('+r1(cx+3)+' '+(bot+13)+') rotate(-32)">'+tx(0,0,clipTo(p.labels[i],Math.min(62,(cx+1)/.85),10.5),{s:10.5,a:"end"})+'</g>':p.edges?"":tx(cx,bot+16,clipTo(p.labels[i],slot-2,ls9),{s:ls9,a:"middle",w:on?700:400})}
  if(p.edges)b+=axis((p.below?[{x:22+slot*.5,s:"less"}]:[]).concat(p.edges.map(function(s,i){return {x:22+slot*(i+(p.below?1:0)),s:s}}),p.above?[{x:22+slot*(n-.5),s:"more"}]:[]),bot+16,10.5,6,364);
  var hb=bot+(tilt?52:28);if(ry0!=null){b+=ln(18,ry0,352,ry0,{d:"4 3",o:.85})+ln(18,hb+4,42,hb+4,{d:"4 3",o:.85})+tx(48,hb+8,clipTo(p.ref.label||"",290,10.5),{s:10.5});hb+=18}
  late.forEach(function(a){var w=wide(a[2],a[3])*1.05;b+=rc(a[0]-w/2-2,a[1]-a[3]+.5,w+4,a[3]+2,{fill:C.stock,o:.9})+tx(a[0],a[1],a[2],{s:a[3],a:"middle",num:1,w:a[4]?700:400,c:a[4]?GOLD:IVORY})});
  return {h:hb,body:b};
}
/* ---------------- 20. first-edition charts, redrawn in the same hand ---------------- */
function linePlate(s,C){
  var v=s.values,n=v.length,vals=v.filter(function(x){return x!=null}),m=nice(Math.max.apply(null,vals.concat([1e-9]))*1.02),lo=Math.min.apply(null,vals.concat([0])),x0=40,x1=346,top=34,by=top+156*T,f=s.fmt||{};
  var X=function(i){return n>1?x0+i/(n-1)*(x1-x0):(x0+x1)/2},Y=function(x){return by-(x-Math.min(0,lo))/(m-Math.min(0,lo))*(by-top)},b="",d=seg(v,X,Y);
  [Math.min(0,lo),m].forEach(function(t){b+=ln(x0,Y(t),x1,Y(t),{o:.3})+tx(x0-6,Y(t)+4,compact(t,f),{s:10.5,a:"end",o:.8})});
  b+='<path d="'+d+'" fill="none" stroke="'+GOLD+'" stroke-width="2.2"/>';
  var hi=s.hi!=null&&v[s.hi]!=null?s.hi:n-1;if(v[hi]!=null)b+=at("pt",X(hi),Y(v[hi]),solid0(5))+tx(Math.min(X(hi),330),Y(v[hi])-10,show(v[hi],f),{s:11.5,a:"end",c:GOLD,w:700});
  var step=Math.max(1,Math.ceil(n/6));for(var i=0;i<n;i+=step)b+=tx(X(i),by+16,clipTo(s.labels[i],46,10.5),{s:10.5,a:i===0?"start":"middle",o:.85});
  return {h:by+28,body:b};
}
/* two figures from each row: where they fall together, and the straight line that fits them best */
function scatterPlate(s,C){
  var ok=function(z){return typeof z==="number"&&z===z&&isFinite(z)},p=(s.pts||[]).filter(function(t){return ok(t[0])&&ok(t[1])});if(p.length<3)return null;
  function rng(k){var v=p.map(function(t){return t[k]}).sort(function(a,b){return a-b}),n=v.length,a=v[0],z=v[n-1],trim=n>=60;if(trim){var lo=v[Math.floor(.01*n)],hi=v[Math.min(n-1,Math.ceil(.99*n))];if(z-a>1.8*(hi-lo)&&hi>lo){a=lo;z=hi}}var d=(z-a)||Math.abs(z)||1;return {a:a>=0&&a-d*.06<0?0:a-d*.06,z:z+d*.06,lo:a,hi:z}}
  var A=rng(0),B=rng(1),yf=s.yfmt||{t:"number"},yl=s.yLabel||"",need=function(){return Math.max(wide(compact(B.lo,yf),10),wide(compact(B.hi,yf),10))*1.04+9};
  /* a unit too long for the margin is said once, beside the name */
  if(need()>44&&yf.suffix){yl=yl.replace(/\s*\([^)]*\)\s*$/,"")+", "+yf.suffix.trim();yf={t:"number"}}
  var x0=Math.max(44,Math.min(78,need())),x1=350,top=40,by=top+164*T,X=function(v){return x0+(v-A.a)/(A.z-A.a)*(x1-x0)},Y=function(v){return by-(v-B.a)/(B.z-B.a)*(by-top)},b="",out=0,r=p.length>200?2:p.length>60?2.6:3.6;
  b+=ln(x0,by,x1,by,{o:.55})+ln(x0,top-4,x0,by,{o:.35})+tx(14,20,clipTo(yl,250,11.5)+" \u2191",{s:11.5,w:600})+tx(x1,by+33,clipTo(s.xLabel||"",250,11.5)+" \u2192",{s:11.5,w:600,a:"end"});
  b+=tx(x0-5,Y(B.lo)+4,compact(B.lo,yf),{s:10,a:"end",o:.85,num:1})+tx(x0-5,Y(B.hi)+4,compact(B.hi,yf),{s:10,a:"end",o:.85,num:1})+tx(X(A.lo),by+16,compact(A.lo,s.xfmt),{s:10,a:"middle",o:.85,num:1})+tx(X(A.hi),by+16,compact(A.hi,s.xfmt),{s:10,a:"middle",o:.85,num:1});
  p.forEach(function(t){if(t[0]<A.a||t[0]>A.z||t[1]<B.a||t[1]>B.z){out++;return}b+='<circle cx="'+r1(X(t[0]))+'" cy="'+r1(Y(t[1]))+'" r="'+r+'" fill="'+IVORY+'" opacity="'+(p.length>200?.4:.68)+'"/>'});
  if(s.fit&&ok(s.fit.slope)&&ok(s.fit.intercept)&&!s.fit.space){var fy=function(x){return s.fit.intercept+s.fit.slope*x},xa=A.lo,xb=A.hi,cut=function(x){var y=fy(x);if(y<B.a||y>B.z){var t=y<B.a?B.a:B.z;return s.fit.slope?(t-s.fit.intercept)/s.fit.slope:x}return x};xa=cut(xa);xb=cut(xb);if(xb>xa)b+=ln(X(xa),Y(fy(xa)),X(xb),Y(fy(xb)),s.fits?{c:IVORY,w:1.6,d:"5 4",o:.8}:{c:GOLD,w:2.4})}
  (s.fits||[]).slice(0,5).forEach(function(g){var y0=g.intercept+g.slope*g.lo,y1=g.intercept+g.slope*g.hi;if(!ok(y0)||!ok(y1))return;var cl=function(v){return Math.max(B.a,Math.min(B.z,v))};b+=ln(X(Math.max(A.a,g.lo)),Y(cl(y0)),X(Math.min(A.z,g.hi)),Y(cl(y1)),{c:GOLD,w:2.4})});
  var h=by+42;if(out){b+=tx(14,h+4,out+(out===1?" point lies":" points lie")+" beyond the edges.",{s:10.5,i:1,o:.8});h+=14}
  return {h:h,body:b}}
/* every value on one line, the unusual ones picked out and named */
function stripPlate(s,C){
  var v=s.values.filter(function(x){return x===x}),lo=Math.min.apply(null,v),hi=Math.max.apply(null,v),x0=24,x1=346,f=s.fmt||{t:"number"},b="",span=hi-lo||1,X=function(x){return x0+(x-lo)/span*(x1-x0)},M=(s.marks||[]).slice(0,3),F=s.fences||{},mid=(lo+hi)/2,L=M.filter(function(m){return F.lo!=null&&m.value<F.lo||F.lo==null&&m.value<mid}),R=M.filter(function(m){return L.indexOf(m)<0}),n=Math.max(1,L.length,R.length),both=L.length&&R.length,y=56+n*15+16;
  b+=ln(x0,y,x1,y,{o:.5})+tx(x0,y+22,compact(lo,f),{s:10.5,a:"start",o:.85})+tx(x1,y+22,compact(hi,f),{s:10.5,a:"end",o:.85});
  function fence(val,word,on){if(!on||!(val>lo&&val<hi))return;var x=X(val),t=word+" "+compact(val,f),w=wide(t,10)/2;b+=ln(x,30,x,y+8,{d:"2 4",o:.7})+tx(Math.max(14+w,Math.min(356-w,x)),24,t,{s:10,a:"middle",i:1,o:.85})}
  var xl=F.lo>lo&&L.length?X(F.lo):-1,xh=F.hi<hi&&R.length?X(F.hi):-1;if(xl>=0&&xh>=0&&xh-xl<150)xl=-1;fence(F.lo,"unusual below",xl>=0);fence(F.hi,"unusual above",xh>=0);
  var marked={};M.forEach(function(m){marked[m.value]=1});
  v.forEach(function(x,i){b+=at("s"+i,X(x),y,marked[x]?solid0(5):solid0(3.5,IVORY))});
  function names(a,left){a.forEach(function(m,i){var val=show(m.value,f),room=(both?160:300)-wide(val,11)-8,t=clipTo(m.label,room,11)+"  "+val,w=wide(t,11)*1.08+6,x=left?x0-6:x1+4;b+=rc(left?x-3:x-w,y-25-i*15,w,14,{fill:C.stock||"none"})+tx(x,y-14-i*15,t,{s:11,a:left?null:"end",c:GOLD,w:700})})}
  names(L,true);names(R,false);
  return {h:y+40,body:b};
}
function legacy(s,C){
  if(!s||!s.type)return null;
  /* how the values are spread: one bar per range, the range that holds the median picked out */
  if(s.type==="hist"&&s.counts&&s.edges){var mi=-1;s.counts.forEach(function(c,i){if(s.median>=s.edges[i]&&s.median<s.edges[i+1])mi=i});
    var bl=s.below>0?1:0,ab=s.above>0?1:0,lb=s.counts.map(function(c,i){return compact(s.edges[i],s.fmt)+"\u2013"+compact(s.edges[i+1],s.fmt)});if(bl)lb.unshift("less");if(ab)lb.push("more");
    return bars({labels:lb,edges:s.edges.map(function(e){return compact(e,s.fmt)}),below:bl,above:ab,values:(bl?[s.below]:[]).concat(s.counts,ab?[s.above]:[]),hi:mi>=0?[mi+bl]:[],fmt:{t:"number"}},C)}
  if(s.type==="scatter"&&s.pts)return scatterPlate(s,C);
  if(s.type==="strip"&&s.values&&s.values.length)return stripPlate(s,C);
  if(s.type==="hbar"&&s.items)return bars({horizontal:true,labels:s.items.map(function(x){return x.label}),values:s.items.map(function(x){return x.value}),hi:s.items.map(function(x,i){return x.hi?i:-1}).filter(function(i){return i>=0}),fmt:s.fmt},C);
  if(s.type==="pareto"&&s.items){var it=s.items.slice(0,8);return bars({horizontal:true,labels:it.map(function(x){return x.label}),values:it.map(function(x){return x.value}),hi:[0],fmt:s.fmt},C)}
  if(s.type==="col"&&s.values)return bars({labels:s.labels,values:s.values,hi:s.hi||[],ref:s.ref&&typeof s.ref==="object"?s.ref:null,fmt:s.fmt},C);
  if(s.type==="line"&&s.values)return linePlate(s,C);
  if(s.type==="dot"&&s.items)return dots({items:s.items,ref:s.ref,fmt:s.fmt,dp:s.fmt&&s.fmt.t==="percent"?1:2},C);
  if(s.type==="slope"&&s.items){var mx=0;s.items.forEach(function(x){mx=Math.max(mx,x.a,x.b)});var sa=0,sb=0;s.items.forEach(function(x){sa+=x.a;sb+=x.b});
    return paired({rows:s.items.map(function(x){return {label:x.label,a:x.a,b:x.b,d:x.b-x.a}}),a:{label:s.aLabel||"before",total:sa},b:{label:s.bLabel||"after",total:sb},max:mx,fmt:s.fmt||{t:"number"},dp:null},C)}
  if(s.type==="waterfall"&&s.steps)return signedPlate({items:s.steps.map(function(x){return {label:x.label,d:x.delta}}),from:s.start||{label:"",value:0},to:s.end||{label:"",value:0},fmt:s.fmt||{t:"number"}},C);
  return null;
}

/* ---------------- 21. span: things on one scale, each with its range when it has one ---------------- */
/* a label's box, so that no two labels are ever set on top of each other: the first clear place offered is used, and with none the label is left to the ledger */
function room(){var boxes=[];return {hold:function(x,y,w,h){boxes.push([x,y,x+w,y+h])},put:function(s,size,spots,o){var w=String(s).length*size*Z*.56;
  for(var i=0;i<spots.length;i++){var a=spots[i][2]||"start",x=spots[i][0],y=spots[i][1],l=a==="middle"?x-w/2:a==="end"?x-w:x,t=y-size*.85;if(l<8||l+w>W-6)continue;
    if(boxes.every(function(q){return l+w<q[0]-3||l>q[2]+3||t+size<q[1]-1||t>q[3]+1})){boxes.push([l,t,l+w,t+size]);return (o&&(o.bg||o.over!=null&&o.over>t-1&&o.over<t+size+2)?rc(l-1,t,w+2,size+2,{fill:o.bg||o.paper,o:.88}):"")+tx(x,y,s,Object.assign({s:size,a:a==="start"?null:a},o))}}return ""}}}
/* where a scale of positions starts: at zero when that still keeps the marks apart, else just under the lowest, and the plate says so */
function scaleOf(lo,hi){var d=hi-lo||Math.abs(hi)||1;if(lo<0&&hi>0)return {a:lo-d*.06,z:hi+d*.06,cross:true};if(lo>=0&&d>=.45*hi)return {a:0,z:hi*1.03||1,zero:true};if(hi<=0&&d>=.45*-lo)return {a:lo*1.03,z:0,zero:true};return {a:lo-d*.12,z:hi+d*.08}}
function span(p,C){
  var items=p.items.slice(0,9),f=p.fmt||{t:"number"},dp=p.dp,F=fit(items.map(function(x){return x.label}),items.map(function(x){return fixed(x.value,f,dp)}),{x0:122,x1:296,big:17,small:15.5,pad:14,mid:p.mid}),x0=F.x0,x1=F.x1,lo=Infinity,hi=-Infinity,b="",rh=(items.length>6?27:33)*T,y=48;
  items.forEach(function(x){lo=Math.min(lo,x.lo!=null?x.lo:x.value);hi=Math.max(hi,x.hi!=null?x.hi:x.value)});if(p.ref){lo=Math.min(lo,p.ref.value);hi=Math.max(hi,p.ref.value)}
  var K=scaleOf(lo,hi),X=function(v){return x0+(v-K.a)/((K.z-K.a)||1)*(x1-x0)},rows=[],n=items.length,cut=p.mid?5:-1;
  items.forEach(function(x,i){if(i===cut){rows.push({y:y,gap:true});y+=25}rows.push({y:y,x:x,i:i});y+=rh});var yb=y-rh/2+4;
  if(K.zero||K.cross)b+=ln(X(0),26,X(0),yb,{o:.55})+caps(X(0),18,"0",{a:"middle",c:IVORY,o:.75});
  if(p.ref){var xr=X(p.ref.value);b+=ln(xr,30,xr,yb,{d:"3 3",o:.8})+tx(xr>250?W-14:xr<120?14:xr,yb+15,clipTo(p.ref.label,170,11),{s:11,a:xr>250?"end":xr<120?null:"middle",w:600})}
  rows.forEach(function(r){if(r.gap){b+=tx(14,r.y+1,"and "+p.mid+" more between",{s:10.5,i:1,o:.8});return}
    var x=r.x,edge=r.i===0||r.i===n-1;b+=named(r.y,x.label,F.lab,{s:12.5,w:r.i===0?700:400})+ln(x0,r.y,x1,r.y,{o:.22});
    if(x.lo!=null&&x.hi!=null&&x.hi>x.lo)b+=ln(X(x.lo),r.y,X(x.hi),r.y,{c:GOLD,w:5,o:.42,cap:1});
    b+=at("p"+x.label,X(x.value),r.y,solid0(r.i===0?6:5,edge?GOLD:IVORY))+tx(356,r.y+5,fixed(x.value,f,dp),{f:"book",s:r.i===0?17:15,a:"end",c:edge?GOLD:IVORY})});
  var h=yb+(p.ref?24:8);if(!K.zero&&!K.cross){b+=tx(14,h+8,"The scale runs from "+scaleEnds(K.a,K.z,f,dp)[0]+" to "+scaleEnds(K.a,K.z,f,dp)[1]+", not from zero.",{s:10.5,i:1,o:.8});h+=16}
  return {h:h+4,body:b};
}
/* ---------------- 22. path: one reading per date, with its average, highest and lowest ---------------- */
function path(p,C){
  var pts=p.points,n=pts.length,f=p.fmt||{t:"number"},dp=p.dp,x0=26,x1=344,top=46,by=top+150*T,lo=Infinity,hi=-Infinity,b="",i,R=room();pts.forEach(function(q){lo=Math.min(lo,q.v);hi=Math.max(hi,q.v)});
  var K=p.zero&&lo>=0?{a:0,z:hi*1.03||1,zero:true}:scaleOf(lo,hi);
  /* the lowest reading is written under its point, so the floor is far enough below it */
  if(!K.zero&&!K.cross&&hi>lo){K.a=Math.min(K.a,lo-(hi-lo)*.17);if(lo>=0&&K.a<=0){K.a=0;K.zero=true}}
  var t0=pts[0].t,t1=pts[n-1].t,X=function(q){return t1>t0?x0+(q.t-t0)/(t1-t0)*(x1-x0):x0},Y=function(v){return by-(v-K.a)/((K.z-K.a)||1)*(by-top)},gaps=[],mid,d="",area="",pen=false,start=0;
  for(i=1;i<n;i++)gaps.push(pts[i].t-pts[i-1].t);mid=gaps.slice().sort(function(a,c){return a-c})[Math.floor(gaps.length/2)]||1;
  function close(j){if(j>start)area+="M"+r1(X(pts[start]))+" "+by+pts.slice(start,j+1).map(function(q){return "L"+r1(X(q))+" "+r1(Y(q.v))}).join("")+"L"+r1(X(pts[j]))+" "+by+"Z"}
  pts.forEach(function(q,j){if(j&&gaps[j-1]>3.2*mid){close(j-1);start=j;pen=false}d+=(pen?"L":"M")+r1(X(q))+" "+r1(Y(q.v));pen=true});close(n-1);
  if(K.zero)b+='<path d="'+area+'" fill="'+GOLD+'" opacity=".13"/>';
  b+=ln(x0-8,by,x1+6,by,{o:.5,d:K.zero?null:"3 3"});if(K.cross)b+=ln(x0-8,Y(0),x1+6,Y(0),{o:.5})+tx(x0-10,Y(0)-4,"0",{s:10,o:.7});
  b+='<path d="'+d+'" fill="none" stroke="'+GOLD+'" stroke-width="'+(n>90?1.5:2.1)+'" stroke-linejoin="round"/>';
  R.hold(x0-8,by-1.5,x1-x0+14,3);
  var ya=p.avg==null?null:Y(p.avg);if(ya!=null)b+=ln(x0-8,ya,x1+6,ya,{d:"4 4",o:.75});
  var last=pts[n-1],H=pts.filter(function(q){return q.t===p.hi})[0]||null,L=pts.filter(function(q){return q.t===p.lo})[0]||null,M=p.mark!=null?pts.filter(function(q){return q.t===p.mark})[0]:null;
  function lab(q,below,o){if(!q)return "";var x=X(q),y=Y(q.v),up=[[x,y-10,"middle"],[x+8,y-6,"start"],[x-8,y-6,"end"],[x-11,y-7,"end"],[x+11,y-7,"start"],[Math.min(x+8,W-8),y-12,"end"]],dn=[[x,y+17,"middle"],[x+8,y+14,"start"],[x-8,y+14,"end"],[x-11,y+15,"end"],[x+11,y+15,"start"],[Math.min(x+8,W-8),y+19,"end"]];return R.put(show(q.v,f,dp),11.5,below?dn.concat(up):up.concat(dn),Object.assign({over:ya,paper:C.stock,x:' paint-order="stroke" stroke="'+C.stock+'" stroke-width="3.2" stroke-linejoin="round"'},o))}
  /* the readings that the sentence names are labelled first; the rest find room or stay in the ledger */
  b+=at("last",X(last),Y(last.v),solid0(5.5));R.hold(X(last)-6,Y(last.v)-6,12,12);
  if(M){b+=at("mark",X(M),Y(M.v),'<circle r="5.5" fill="'+INK+'" stroke="'+IVORY+'" stroke-width="1.8"/>');R.hold(X(M)-6,Y(M.v)-6,12,12)}
  [H,L].forEach(function(z){if(z&&z!==last&&z!==M)R.hold(X(z)-4,Y(z.v)-4,8,8)});
  b+=lab(last,last===L,{c:GOLD,w:700,num:1})+(M?lab(M,M===L,{w:700,num:1}):"");
  if(H&&H!==last&&H!==M)b+=ci(X(H),Y(H.v),3.6,{fill:IVORY})+lab(H,false,{num:1});if(L&&L!==last&&L!==M)b+=ci(X(L),Y(L.v),3.6,{fill:IVORY})+lab(L,true,{num:1});
  /* where the line itself is not */
  if(ya!=null){var free=function(l,r,t,bt){for(var j=0;j<n;j++){var xj=X(pts[j]),yj=Y(pts[j].v);if(xj>=l-3&&xj<=r+3&&yj>t-2&&yj<bt+2)return false;if(j){var xi=X(pts[j-1]),yi=Y(pts[j-1].v);if(xj>=l&&xi<=r&&Math.max(yi,yj)>t&&Math.min(yi,yj)<bt)return false}}return true},aw=wide("average "+p.avgText,10.5)*1.02,av=[];
  [-5,13].forEach(function(dy){for(var s=0;s<=8;s++){var l=x0-6+(x1+4-x0+6-aw)*s/8;av.push({l:l,t:ya+dy-9,b:ya+dy+3,y:ya+dy})}});var open=av.filter(function(z){return free(z.l,z.l+aw,z.t,z.b)});
  b+=R.put("average "+p.avgText,10.5,(open.length?open:av).map(function(z){return [z.l,z.y,"start"]}),{i:1,o:.95,bg:open.length?null:C.stock})}
  b+=tx(x0-8,by+17,pts[0].label,{s:10.5,o:.85})+tx(x1+6,by+17,last.label,{s:10.5,a:"end",c:GOLD,w:600});
  if(H&&H!==last&&H!==pts[0]){var xh=X(H),wh=wide(H.label,10)/2;if(xh-wh>x0-8+wide(pts[0].label,10.5)+7&&xh+wh<x1+6-wide(last.label,10.5)*1.06-7)b+=tx(xh,by+17,H.label,{s:10,a:"middle",o:.7})+ln(xh,by,xh,by+5,{o:.5})}
  var h=by+30;if(!K.zero&&!K.cross){b+=tx(x0-8,h+4,"The scale starts at "+scaleEnds(K.a,K.z,f,dp)[0]+", not at zero.",{s:10.5,i:1,o:.8});h+=14}
  return {h:h,body:b};
}

/* ---------------- 24. moves: how far each one went, up or down, from no change ---------------- */
function moves(p,C){
  var items=p.items.slice(0,9),f=p.fmt,m=1e-9,neg=false,pos=false,b="",rh=(items.length>6?27:32)*T,y=46,cut=p.mid?5:-1;
  items.forEach(function(x){m=Math.max(m,Math.abs(x.d));if(x.d<0)neg=true;if(x.d>0)pos=true});
  var F=fit(items.map(function(x){return x.label}),items.map(function(x){return signed(x.d,f,p.dp)}),{x0:96,x1:292,big:15,small:15,max:160,mid:p.mid}),x0=F.x0,x1=F.x1,zx=neg&&pos?x0+(x1-x0)*.5:neg?x1:x0,hw=neg&&pos?(x1-x0)*.5:x1-x0,rows=[];
  items.forEach(function(x,i){if(i===cut){rows.push({y:y,gap:true});y+=25}rows.push({y:y,x:x,i:i});y+=rh});var yb=y-rh/2+4;
  b+=ln(zx,28,zx,yb,{o:.7})+caps(zx,20,"no change",{a:zx>=x1?"end":zx<=x0?null:"middle",c:IVORY,o:.75});
  rows.forEach(function(r){if(r.gap){b+=tx(14,r.y+1,"and "+p.mid+" more between",{s:10.5,i:1,o:.8});return}
    var d=r.x.d,w=Math.abs(d)/m*hw,up=d>=0;b+=named(r.y,r.x.label,F.lab,{s:12.5,w:r.i===0||r.i===items.length-1?700:400})+
      rc(up?zx:zx-w,r.y-thick(7),Math.max(w,.8),thick(14),up?{fill:GOLD,k:"m"+r.x.label}:{c:GOLD,w:1.3,fill:"url(#h"+C.id+")",k:"m"+r.x.label})+tx(356,r.y+5,signed(d,f,p.dp),{f:"book",s:15,a:"end",c:up?GOLD:IVORY})});
  if(p.avg!=null){var xa=zx+p.avg/m*hw;if(Math.abs(p.avg)<=m)b+=ln(xa,30,xa,yb,{d:"3 3",o:.8});b+=tx(14,yb+16,"Average change",{s:12,w:600})+tx(356,yb+17,signed(p.avg,f,p.adp),{f:"book",s:17,a:"end",c:GOLD,w:600});return {h:yb+26,body:b}}
  return {h:yb+8,body:b};
}
var TYPES={moves:moves,paired:paired,stacks:stacks,typeset:typeset,tracks:tracks,dots:dots,meter:meter,ledgercols:ledgercols,keys:keys,register:register,rows:rowsPlate,positions:positions,clock:clock,plan:planPlate,signed:signedPlate,ridges:ridges,field:field,marks:marks,receipt:receipt,bars:bars,span:span,path:path};
/* render(finding, stateKey, overlayKey) -> {svg, h, type, stock} or null when the spread has no drawing */
function render(f,key,overlay,tall,big){
  var bk=f&&f.book;if(!bk)return null;var st=bk.states[key]||bk.states[bk.initial];if(!st)return null;
  var p=st.plate||{},type=p.as||bk.plate&&bk.plate.type,C={id:++uid,stock:STOCK[bk.plate.stock]||STOCK.forest},out=null;
  if(overlay&&bk.overlays&&bk.overlays[overlay]&&bk.overlays[overlay].plate){p=Object.assign({},p,bk.overlays[overlay].plate)}
  T=tall>1?Math.min(2.5,tall):1;Z=big>1?Math.min(1.4,big):1;
  try{out=type==="chart"?legacy(bk.chart||f.chart,C):TYPES[type]?TYPES[type](p,C,bk.local||null):null}catch(e){T=Z=1;if(typeof console!=="undefined"&&console.warn)console.warn("Skive A plate",type,e);out=null}
  T=Z=1;if(!out)return null;
  return {svg:wrap(out.h,out.body,C.id),h:Math.round(out.h),type:type,stock:STOCK[bk.plate.stock]||STOCK.forest};
}
/* the same drawing on its stock, as a standalone image for exports */
function standalone(f,key,opts){
  var r=render(f,key);if(!r)return null;opts=opts||{};var pad=opts.pad!=null?opts.pad:18,w=W+pad*2,h=r.h+pad*2;
  var inner=r.svg.replace(/^<svg[^>]*>/,"").replace(/<\/svg>$/,"");
  return {svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" width="'+w*(opts.scale||2)+'" height="'+h*(opts.scale||2)+'"><rect width="'+w+'" height="'+h+'" fill="'+r.stock+'"/><g transform="translate('+pad+' '+pad+')">'+inner+'</g></svg>',w:w,h:h,stock:r.stock};
}
/* what the drawing shows, in words: a view with its own drawing may carry its own line */
function captionOf(bk,key){var st=bk.states[key]||bk.states[bk.initial],p=st&&st.plate||{};return p.cap||(p.as&&p.as!==bk.plate.type?({bars:"Lengths from zero, largest first.",dots:"One track each, from zero.",path:"One point per period. The dashed line is the rate over all rows.",span:"One mark each, on one scale."})[p.as]||"":bk.plate.caption)||""}
var api={render:render,captionOf:captionOf,standalone:standalone,STOCK:STOCK,types:Object.keys(TYPES).concat(["chart"]),W:W,GOLD:GOLD,IVORY:IVORY};
root.Plates=api;
if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof self!=="undefined"?self:globalThis);
