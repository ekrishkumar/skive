/* Skive A logo intake: reads a logo file on the device and proposes brand colors from it. Nothing leaves the device.
   Brand.readLogo(file, {removeWhiteBox}) -> Promise of {img, w, h, png, onDark, lum, hasWhiteBox, whiteBoxRemoved, palette, suggestions, type}
     img          a canvas (long side at most 800 px), trimmed of transparent margins, ready for Charts.brandMark
     png          Uint8Array PNG (about 150 KB at most) for storage and for Office files
     onDark       true when the logo is light and needs a dark plate
     palette      [{hex, share, L, C, h, name, score}] colors found in the logo, best first
     suggestions  three proposed kits [{brand, secondary, label, fromLogo, tokens, notes}]
   Brand.restore(pngBytesOrDataURL) -> Promise of the same logo shape (no palette), for a saved logo.
   Brand.wordmark(text, {color, font}) -> a logo made from a company name, for people without a logo file.
   Pure parts (also module.exports for node tests): extractPalette, trimBox, floodCorners, hasWhiteBox, imageSize, svgSize, tone, suggest.
   Safety: SVG is only ever decoded through an <img> from a blob URL, never put into the page as markup. Files over 5 MB
   or 40 megapixels are refused before decoding, and a canvas the browser marks as unreadable (tainted) is refused too. */
(function(root){
"use strict";
var MAXB=5*1024*1024,MAXPX=40e6,LONG=800,SAMPLE=160,PNGMAX=150*1024;

/* ---------------- color math (OKLab) ---------------- */
function lin(c){c/=255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)}
function gam(c){c=Math.max(0,Math.min(1,c));c=c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055;return Math.round(Math.max(0,Math.min(255,c*255)))}
function lab(r,g,b){r=lin(r);g=lin(g);b=lin(b);
  var l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]}
function labHex(L,A,B){var l=Math.pow(L+.3963377774*A+.2158037573*B,3),m=Math.pow(L-.1055613458*A-.0638541728*B,3),s=Math.pow(L-.0894841775*A-1.291485548*B,3);
  return "#"+[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(function(c){return ("0"+gam(c).toString(16)).slice(-2)}).join("")}
function relLum(r,g,b){return .2126*lin(r)+.7152*lin(g)+.0722*lin(b)}
function Ch(){return root.Charts||null}
function nameOf(hex){var C=Ch();return C&&C.colorName?C.colorName(hex):"color"}

/* ---------------- pure pixel functions (RGBA arrays, row-major) ---------------- */
/* the box of pixels with alpha above minA, or null when nothing is opaque */
function trimBox(px,w,h,minA){minA=minA==null?12:minA;var x0=w,y0=h,x1=-1,y1=-1,x,y;
  for(y=0;y<h;y++)for(x=0;x<w;x++)if(px[(y*w+x)*4+3]>minA){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  return x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1}}
function nearWhite(px,i,tol){return px[i+3]>200&&px[i]>=255-tol&&px[i+1]>=255-tol&&px[i+2]>=255-tol}
/* true when all four corners are opaque near-white: the logo sits on a white rectangle */
function hasWhiteBox(px,w,h,tol){tol=tol==null?24:tol;if(w<2||h<2)return false;return [0,w-1,(h-1)*w,(h-1)*w+w-1].every(function(p){return nearWhite(px,p*4,tol)})}
/* clears (alpha 0) the near-white pixels connected to the four corners only, so letter holes keep their white.
   Edge pixels that are partly white are faded rather than cut, which keeps anti-aliased edges smooth. Returns the count cleared. */
function floodCorners(px,w,h,tol){tol=tol==null?24:tol;var seen=new Uint8Array(w*h),st=[],n=0;
  [0,w-1,(h-1)*w,(h-1)*w+w-1].forEach(function(p){if(nearWhite(px,p*4,tol)){st.push(p);seen[p]=1}});
  while(st.length){var p=st.pop(),i=p*4;px[i+3]=0;n++;var x=p%w,y=(p-x)/w;
    [[x-1,y],[x+1,y],[x,y-1],[x,y+1]].forEach(function(q){if(q[0]<0||q[1]<0||q[0]>=w||q[1]>=h)return;var k=q[1]*w+q[0];if(seen[k])return;seen[k]=1;
      var j=k*4;if(nearWhite(px,j,tol))st.push(k);
      else if(px[j+3]>0){var m=Math.min(px[j],px[j+1],px[j+2]);if(m>150){px[j+3]=Math.round(px[j+3]*Math.min(1,(255-m)/(255-150)))}}})}
  return n}
/* colors in a logo: k-means (k=6) in OKLab over opaque pixels, leaving out near-white, near-black and gray;
   ranked by pixel share x (0.3 + chroma). Returns [{hex, share, L, C, h, name, score}] best first. */
function extractPalette(px,w,h,opts){opts=opts||{};var K=opts.k||6,pts=[],total=0,i,j;
  for(i=0;i<w*h;i++){var a=px[i*4+3];if(a<128)continue;total++;var o=lab(px[i*4],px[i*4+1],px[i*4+2]),c=Math.sqrt(o[1]*o[1]+o[2]*o[2]);
    if(o[0]>.93||o[0]<.18||c<.035)continue;pts.push(o)}
  if(!pts.length||!total)return [];
  /* start from the fullest bins of a coarse OKLab grid, at least 0.08 apart, so the result never depends on chance */
  var bins={};pts.forEach(function(p){var k=Math.round(p[0]/.06)+","+Math.round(p[1]/.03)+","+Math.round(p[2]/.03);(bins[k]=bins[k]||{n:0,s:[0,0,0]}).n++;var b=bins[k];b.s[0]+=p[0];b.s[1]+=p[1];b.s[2]+=p[2]});
  var bl=Object.keys(bins).map(function(k){var b=bins[k];return {n:b.n,c:[b.s[0]/b.n,b.s[1]/b.n,b.s[2]/b.n],k:k}}).sort(function(a,b){return b.n-a.n||(a.k<b.k?-1:1)});
  function d2(p,q){var x=p[0]-q[0],y=p[1]-q[1],z=p[2]-q[2];return x*x+y*y+z*z}
  var cen=[];for(i=0;i<bl.length&&cen.length<K;i++){if(cen.every(function(c){return d2(c,bl[i].c)>.0064}))cen.push(bl[i].c.slice())}
  var asg=new Int32Array(pts.length);
  for(var it=0;it<12;it++){var sum=cen.map(function(){return [0,0,0,0]}),moved=0;
    for(i=0;i<pts.length;i++){var best=0,bd=Infinity;for(j=0;j<cen.length;j++){var d=d2(pts[i],cen[j]);if(d<bd){bd=d;best=j}}if(asg[i]!==best)moved++;asg[i]=best;var s=sum[best];s[0]+=pts[i][0];s[1]+=pts[i][1];s[2]+=pts[i][2];s[3]++}
    cen=cen.map(function(c,k){var s=sum[k];return s[3]?[s[0]/s[3],s[1]/s[3],s[2]/s[3],s[3]]:[c[0],c[1],c[2],0]});if(!moved&&it)break}
  /* merge near twins, drop specks under 1% of the colored pixels */
  var cl=cen.filter(function(c){return c[3]>0}).sort(function(a,b){return b[3]-a[3]}),out=[];
  cl.forEach(function(c){var t=out.filter(function(o){return d2(o,c)<.0025})[0];if(t){var n=t[3]+c[3];for(var q=0;q<3;q++)t[q]=(t[q]*t[3]+c[q]*c[3])/n;t[3]=n}else out.push(c.slice())});
  var res=out.filter(function(c){return c[3]>=pts.length*.02}).map(function(c){var C=Math.sqrt(c[1]*c[1]+c[2]*c[2]),hh=Math.atan2(c[2],c[1])*180/Math.PI,share=c[3]/total,hex=labHex(c[0],c[1],c[2]);
    return {hex:hex,share:Math.round(share*1e4)/1e4,L:Math.round(c[0]*1e3)/1e3,C:Math.round(C*1e3)/1e3,h:Math.round((hh<0?hh+360:hh)*10)/10,name:nameOf(hex),score:share*(.3+C),n:c[3]}}).sort(function(a,b){return b.n-a.n});
  /* a lighter or darker step of a bigger color (edge blends, tints) is not a separate brand color */
  res=res.filter(function(c,i){return !res.slice(0,i).some(function(p){var dh=Math.abs(p.h-c.h);dh=Math.min(dh,360-dh);return p.C>.06&&c.C>.04&&dh<10&&c.n<p.n*.25})});
  return res.map(function(c){delete c.n;return c}).sort(function(a,b){return b.score-a.score})}
/* how light the logo is: mean relative luminance of its opaque pixels and whether it needs a dark plate */
function tone(px,w,h){var s=0,n=0,light=0,dark=null,dn=0;for(var i=0;i<w*h;i++){var a=px[i*4+3];if(a<128)continue;var L=relLum(px[i*4],px[i*4+1],px[i*4+2]);s+=L;n++;if(L>.6)light++;
    if(L<.08){dn++;if(!dark)dark=[0,0,0];dark[0]+=px[i*4];dark[1]+=px[i*4+1];dark[2]+=px[i*4+2]}}
  /* ink: share of near-black pixels, so dark lettering beside a bright mark still gets a plate on dark paper */
  var lum=n?s/n:0;return {lum:Math.round(lum*1e3)/1e3,ink:n?Math.round(dn/n*1e3)/1e3:0,onDark:n>0&&light/n>.6,dark:dn>n*.05?"#"+dark.map(function(c){return ("0"+Math.round(c/dn).toString(16)).slice(-2)}).join(""):null}}
/* the tone of the mark itself: when the logo sits on an opaque white box (four near-white corners), the box is left out (a copy is
   flood-filled from the corners), so a dark mark on a white box is not taken for a light logo that needs a dark plate */
function toneMark(px,w,h){if(!hasWhiteBox(px,w,h))return tone(px,w,h);var cp=new (px.constructor||Uint8Array)(px.length);for(var i=0;i<px.length;i++)cp[i]=px[i];
  floodCorners(cp,w,h);var t=tone(cp,w,h);if(!t.lum&&!t.ink&&!t.onDark)t=tone(px,w,h);t.box=true;return t}
/* three proposed kits from a palette; fills in from the logo's dark ink, then built-in colors, when the logo has fewer colors */
function suggest(palette,darkHex){var C=Ch(),P=(palette||[]).slice(0,3).map(function(p){return p.hex}),out=[];
  function add(b,s,fromLogo){if(out.some(function(o){return o.brand===b&&o.secondary===s}))return;var k={brand:b,secondary:s||null,fromLogo:fromLogo,label:nameOf(b)+(s?" and "+nameOf(s):"")};
    if(C&&C.deriveTheme){var d=C.deriveTheme({brand:b,secondary:s||undefined});k.tokens=d.tokens;k.notes=d.notes}out.push(k)}
  if(P[0])add(P[0],P[1],true);if(P[1])add(P[1],P[0],true);if(P[2])add(P[2],P[0],true);
  if(out.length<3&&P[0]&&darkHex&&darkHex!==P[0])add(darkHex,P[0],true);
  if(out.length<3&&darkHex&&!P[0])add(darkHex,null,true);
  /* built-in ideas only when the logo itself gives fewer than two colors (they are marked fromLogo:false and shown apart) */
  if(out.length<2)["#0b7d86","#8f2d7a","#c23b22","#1d4e89"].forEach(function(h){if(out.length<3)add(h,null,false)});
  return out.slice(0,3)}

/* ---------------- file headers: pixel size before decoding ---------------- */
function u16(b,i){return (b[i]<<8)|b[i+1]}function u32(b,i){return ((b[i]<<24)>>>0)+((b[i+1]<<16)|(b[i+2]<<8)|b[i+3])}function le16(b,i){return b[i]|(b[i+1]<<8)}function le24(b,i){return b[i]|(b[i+1]<<8)|(b[i+2]<<16)}
/* {type, w, h} from PNG, JPEG, GIF, WebP or BMP bytes; {type:"svg"} for SVG text; null when unknown */
function imageSize(b){if(!b||b.length<12)return null;
  if(b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47)return b.length>=24?{type:"png",w:u32(b,16),h:u32(b,20)}:null;
  if(b[0]===0xFF&&b[1]===0xD8){var i=2;while(i+9<b.length){if(b[i]!==0xFF){i++;continue}var m=b[i+1];if(m===0xD8||m===0x01||(m>=0xD0&&m<=0xD7)||m===0xFF){i+=m===0xFF?1:2;continue}
      if((m>=0xC0&&m<=0xC3)||(m>=0xC5&&m<=0xC7)||(m>=0xC9&&m<=0xCB)||(m>=0xCD&&m<=0xCF))return {type:"jpeg",w:u16(b,i+7),h:u16(b,i+5)};i+=2+u16(b,i+2)}return {type:"jpeg",w:0,h:0}}
  if(b[0]===0x47&&b[1]===0x49&&b[2]===0x46)return {type:"gif",w:le16(b,6),h:le16(b,8)};
  if(b[0]===0x42&&b[1]===0x4D&&b.length>=26)return {type:"bmp",w:Math.abs(b[18]|(b[19]<<8)|(b[20]<<16)|(b[21]<<24)),h:Math.abs(b[22]|(b[23]<<8)|(b[24]<<16)|(b[25]<<24))};
  if(b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[3]===0x46&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50&&b.length>=30){var f=String.fromCharCode(b[12],b[13],b[14],b[15]);
    if(f==="VP8X")return {type:"webp",w:le24(b,24)+1,h:le24(b,27)+1};if(f==="VP8L")return {type:"webp",w:1+(((b[22]&0x3F)<<8)|b[21]),h:1+(((b[24]&0xF)<<10)|(b[23]<<2)|((b[22]&0xC0)>>6))};
    if(f==="VP8 ")return {type:"webp",w:le16(b,26)&0x3FFF,h:le16(b,28)&0x3FFF};return {type:"webp",w:0,h:0}}
  if(b.length>=12&&b[4]===0x66&&b[5]===0x74&&b[6]===0x79&&b[7]===0x70){var br=String.fromCharCode(b[8],b[9],b[10],b[11]);if(/^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(br))return {type:"heic",w:0,h:0};if(/^avi[fs]$/.test(br))return {type:"avif",w:0,h:0}}
  var head="";for(var k=0;k<Math.min(b.length,1024);k++)head+=String.fromCharCode(b[k]);if(/<svg[\s>]/i.test(head)||/^\s*(<\?xml|<!--|<svg)/i.test(head)&&/<svg/i.test(head))return {type:"svg"};
  /* XML text with a long prolog (a license comment, an old Illustrator DOCTYPE with entities): look for <svg in the first 64 KB */
  if(/^(\xEF\xBB\xBF)?\s*<[?!a-z]/i.test(head)){var more=head;for(;k<Math.min(b.length,65536);k++)more+=String.fromCharCode(b[k]);if(/<svg[\s>]/i.test(more))return {type:"svg"}}
  return null}
/* width and height of SVG text, from width/height (px) or the viewBox; null when neither says */
function svgSize(t){var m=/<svg\b[^>]*>/i.exec(String(t||""));if(!m)return null;var tag=m[0];
  function at(n){var r=new RegExp("\\s"+n+"\\s*=\\s*[\"']([^\"']*)[\"']","i").exec(tag);return r?r[1]:null}
  var vb=at("viewBox"),w=parseFloat(at("width")),h=parseFloat(at("height")),pct=/%/.test(at("width")||"")||/%/.test(at("height")||"");
  if(vb){var v=vb.trim().split(/[\s,]+/).map(Number);if(v.length===4&&v[2]>0&&v[3]>0){if(!pct&&w>0&&h>0)return {w:w,h:h};if(!pct&&w>0)return {w:w,h:w*v[3]/v[2]};if(!pct&&h>0)return {w:h*v[2]/v[3],h:h};return {w:v[2],h:v[3]}}}
  return !pct&&w>0&&h>0?{w:w,h:h}:null}

/* ---------------- browser: decode, measure, trim, encode ---------------- */
function fail(msg){var e=new Error(msg);e.friendly=true;return Promise.reject(e)}
function mk(w,h){var c=root.document.createElement("canvas");c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c}
function free(c){try{c.width=c.height=0}catch(e){}}
function bytesOf(file){if(file.arrayBuffer)return file.arrayBuffer().then(function(a){return new Uint8Array(a)});
  return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(new Uint8Array(r.result))};r.onerror=function(){rej(new Error("The file could not be read."))};r.readAsArrayBuffer(file)})}
function imgFrom(blob){return new Promise(function(res,rej){var u=root.URL.createObjectURL(blob),im=new root.Image();im.decoding="async";
  im.onload=function(){res({src:im,w:im.naturalWidth,h:im.naturalHeight,done:function(){root.URL.revokeObjectURL(u)}})};im.onerror=function(){root.URL.revokeObjectURL(u);rej(new Error("decode"))};im.src=u})}
function decode(blob,type){
  if(type!=="svg"&&typeof root.createImageBitmap==="function")return root.createImageBitmap(blob).then(function(bm){return {src:bm,w:bm.width,h:bm.height,done:function(){try{bm.close()}catch(e){}}}},function(){return imgFrom(blob)});
  return imgFrom(blob)}
/* the direct route first: toBlob waits for the browser to fall idle, which a busy page may not do for seconds */
function pngOf(cv){return new Promise(function(res,rej){var p=null;try{p=fromDataURL(cv.toDataURL("image/png"))}catch(e){if(!cv.toBlob)return rej(e)}
  if(p&&p.length)return res(p);if(!cv.toBlob)return rej(new Error("encode"));
  cv.toBlob(function(b){if(!b)return rej(new Error("encode"));(b.arrayBuffer?b.arrayBuffer():new Response(b).arrayBuffer()).then(function(a){res(new Uint8Array(a))},rej)},"image/png")})}
function fromDataURL(u){var k=String(u).indexOf("base64,");if(k<0)return null;var s=root.atob(String(u).slice(k+7)),o=new Uint8Array(s.length);for(var i=0;i<s.length;i++)o[i]=s.charCodeAt(i);return o}
function dataURL(png){var s="";for(var i=0;i<png.length;i+=8192)s+=String.fromCharCode.apply(null,png.subarray(i,i+8192));return "data:image/png;base64,"+root.btoa(s)}
/* PNG bytes at most PNGMAX: re-encodes smaller until it fits (photographic or noisy logos compress badly); refused when even the
   smallest size does not fit, so a stored logo is never larger than what is read back */
function smallPNG(cv){return pngOf(cv).then(function(p){if(p.length<=PNGMAX)return p;var L=Math.max(cv.width,cv.height),sizes=[600,420,300,200,150,100].filter(function(s){return s<L});
  function next(i){if(i>=sizes.length)return fail("This logo is too detailed to keep (a photo or texture). Use a simpler PNG, SVG or JPEG of the logo.");
    var k=sizes[i]/L,c=mk(cv.width*k,cv.height*k),x=c.getContext("2d");x.imageSmoothingQuality="high";x.drawImage(cv,0,0,c.width,c.height);
    return pngOf(c).then(function(q){free(c);return q.length<=PNGMAX?q:next(i+1)})}
  return next(0)})}
/* a logo shape from a canvas of the trimmed logo */
function finish(cv,extra){var x=cv.getContext("2d"),px=x.getImageData(0,0,cv.width,cv.height).data,t=toneMark(px,cv.width,cv.height);
  var o={img:cv,w:cv.width,h:cv.height,onDark:t.onDark,lum:t.lum,ink:t.ink};for(var k in extra)o[k]=extra[k];
  return smallPNG(cv).then(function(p){o.png=p;return o})}
var EXT=/\.(png|jpe?g|webp|gif|svg|bmp)$/i;
function readLogo(file,opts){opts=opts||{};
  if(!file||typeof file.size!=="number")return fail("Choose an image file.");
  if(file.size>MAXB)return fail("This image is larger than 5 MB. Use a smaller PNG or JPEG.");
  if(/heic|heif/i.test(file.type||"")||/\.(heic|heif)$/i.test(file.name||""))return fail("iPhone photos (HEIC) can't be read here. Use PNG or JPEG.");
  if(!root.document||!root.document.createElement)return fail("Logos can only be read in a browser.");
  var info,t0;
  return bytesOf(file).then(function(b){
    info=imageSize(b);if(!info)return fail(EXT.test(file.name||"")?"This image could not be read. Use PNG or JPEG.":"This doesn't look like an image. Use PNG, JPEG, WebP or SVG.");
    if(info.type==="heic"||info.type==="avif")return fail("This image format can't be read here. Use PNG or JPEG.");
    if(info.w*info.h>MAXPX)return fail("This image is too large to read on this device (over 40 megapixels). Use a smaller copy.");
    var svgText=null;if(info.type==="svg"){svgText="";for(var i=0;i<b.length;i+=8192)svgText+=String.fromCharCode.apply(null,b.subarray(i,i+8192));
      try{svgText=new root.TextDecoder("utf-8").decode(b)}catch(e){}}
    var blob=new root.Blob([b],{type:info.type==="svg"?"image/svg+xml":"image/"+info.type});
    return decode(blob,info.type).then(function(d){t0=d;return d},function(){return fail(info.type==="svg"?"This SVG could not be drawn. Save it as PNG and try again.":"This image could not be decoded. Use PNG or JPEG.")}).then(function(d){
      var w=d.w,h=d.h;if(info.type==="svg"){var s=svgSize(svgText);if(s){w=s.w;h=s.h}if(!(w>0&&h>0)){w=LONG;h=LONG}}
      if(!(w>0&&h>0)){d.done();return fail("This image has no size. Use PNG or JPEG.")}
      var k=info.type==="svg"?LONG/Math.max(w,h):Math.min(1,LONG/Math.max(w,h)),cv=mk(w*k,h*k),x=cv.getContext("2d");
      x.imageSmoothingQuality="high";x.drawImage(d.src,0,0,cv.width,cv.height);d.done();
      var img;try{img=x.getImageData(0,0,cv.width,cv.height);cv.toDataURL("image/png").slice(0,8)}catch(e){free(cv);return fail("This image can't be used here (the browser blocks reading it). Save it as PNG and try again.")}
      var px=img.data,box0=hasWhiteBox(px,cv.width,cv.height),removed=false;
      if(box0&&opts.removeWhiteBox){floodCorners(px,cv.width,cv.height);x.putImageData(img,0,0);removed=true}
      var tb=trimBox(px,cv.width,cv.height);if(!tb){free(cv);return fail("This image looks empty.")}
      var out=cv;if(tb.w<cv.width||tb.h<cv.height){out=mk(tb.w,tb.h);out.getContext("2d").drawImage(cv,tb.x,tb.y,tb.w,tb.h,0,0,tb.w,tb.h);free(cv)}
      /* palette from a small copy */
      var sk=Math.min(1,SAMPLE/Math.max(out.width,out.height)),sm=mk(out.width*sk,out.height*sk),sx=sm.getContext("2d");sx.drawImage(out,0,0,sm.width,sm.height);
      var sp=sx.getImageData(0,0,sm.width,sm.height).data,pal=extractPalette(sp,sm.width,sm.height),tn=toneMark(sp,sm.width,sm.height);free(sm);
      return finish(out,{hasWhiteBox:box0,whiteBoxRemoved:removed,palette:pal,suggestions:suggest(pal,tn.dark),type:info.type,small:Math.max(w,h)<300&&info.type!=="svg"})})})}
/* a saved logo (PNG bytes or a data URL) back to the logo shape */
/* saved logos are at most LONG px; anything over RESTMAX on a side (a small, highly compressible PNG with huge dimensions, for example
   in a shared team kit) is refused before decoding, and the canvas is never larger than LONG */
var RESTMAX=2000;
function restore(src){if(!src)return fail("No logo.");var b=typeof src==="string"?fromDataURL(src):src,info=b&&imageSize(b);if(!info||info.type!=="png")return fail("The saved logo could not be read.");
  if(!(info.w>0&&info.h>0)||info.w>RESTMAX||info.h>RESTMAX)return fail("The saved logo is too large to use.");
  return decode(new root.Blob([b],{type:"image/png"}),"png").then(function(d){var k=Math.min(1,LONG/Math.max(d.w,d.h)),cv=mk(d.w*k,d.h*k),x=cv.getContext("2d");x.imageSmoothingQuality="high";x.drawImage(d.src,0,0,cv.width,cv.height);d.done();
    var px=x.getImageData(0,0,cv.width,cv.height).data,t=toneMark(px,cv.width,cv.height);return {img:cv,w:cv.width,h:cv.height,png:b,onDark:t.onDark,lum:t.lum,ink:t.ink,hasWhiteBox:!!t.box}})}
/* a long name goes on two lines, broken at the space nearest the middle, so the wordmark stays readable in a small logo box */
function wordLines(text){text=String(text);if(text.length<=18)return [text];var best=-1,mid=text.length/2;
  for(var i=1;i<text.length-1;i++)if(text.charAt(i)===" "&&(best<0||Math.abs(i-mid)<Math.abs(best-mid)))best=i;
  return best<0?[text]:[text.slice(0,best).trim(),text.slice(best+1).trim()]}
/* a simple wordmark from a company name (untrusted text, drawn with fillText only) */
function wordmark(text,o){o=o||{};text=String(text==null?"":text).replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,40);if(!text)return fail("Type a company name.");
  var C=Ch(),font=o.font||(C?C.SERIF:"Georgia,serif"),size=120,lh=Math.round(size*1.12),L=wordLines(text),cv=mk(10,10),x=cv.getContext("2d");x.font="600 "+size+"px "+font;
  var w=Math.ceil(Math.max.apply(null,L.map(function(l){return x.measureText(l).width})))+16;
  cv.width=Math.min(1600,w);cv.height=Math.round(size*1.25)+lh*(L.length-1);x=cv.getContext("2d");x.font="600 "+size+"px "+font;x.fillStyle=o.color||"#16191d";x.textBaseline="alphabetic";
  L.forEach(function(l,i){var sc=Math.min(1,(cv.width-16)/Math.max(1,x.measureText(l).width));x.save();x.translate(8,size+i*lh);x.scale(sc,1);x.fillText(l,0,0);x.restore()});
  var px=x.getImageData(0,0,cv.width,cv.height).data,tb=trimBox(px,cv.width,cv.height),out=cv;
  if(tb){out=mk(tb.w+4,tb.h+4);out.getContext("2d").drawImage(cv,tb.x,tb.y,tb.w,tb.h,2,2,tb.w,tb.h);free(cv)}
  return finish(out,{wordmark:true,palette:[],suggestions:[]})}

var API={readLogo:readLogo,restore:restore,wordmark:wordmark,dataURL:dataURL,fromDataURL:fromDataURL,
  extractPalette:extractPalette,trimBox:trimBox,floodCorners:floodCorners,hasWhiteBox:hasWhiteBox,imageSize:imageSize,svgSize:svgSize,tone:tone,toneMark:toneMark,suggest:suggest,wordLines:wordLines,
  LIMITS:{bytes:MAXB,pixels:MAXPX,long:LONG,png:PNGMAX,restore:RESTMAX}};
root.Brand=API;
if(typeof module!=="undefined"&&module.exports)module.exports=API;
})(typeof self!=="undefined"?self:globalThis);
