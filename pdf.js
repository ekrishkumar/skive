/* Skive A PDF writer: one page per canvas, each page a JPEG image (DCTDecode), PDF 1.4.
   PDF.build(canvases, {size:'letter'|'a4'|'slide', title, author, subject, keywords, outline, quality}) -> Blob (application/pdf)
     subject   a short description (Info /Subject); keywords: a string or an array of strings (Info /Keywords)
     outline   bookmarks: [{title, page, children?:[{title, page}]}], page counted from 1; entries pointing past the last page
               are left out. Charts.pageSet returns pages.outline in this shape.
   PDF.bytes(...) -> Uint8Array, the same file, for tests.
   A canvas is anything with width, height and toDataURL("image/jpeg", q), or {width, height, jpeg:Uint8Array}.
   Pages use the chosen paper size. A landscape canvas gets a landscape page. When a canvas's shape differs
   from the paper, the page keeps the paper width and takes the canvas's height, so no blank bands appear. */
(function(root){
"use strict";
var SIZES={letter:[612,792],a4:[595.28,841.89],slide:[960,540]};

function b64(s){
  if(typeof atob==="function"){var bin=atob(s),o=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)o[i]=bin.charCodeAt(i);return o}
  return new Uint8Array(Buffer.from(s,"base64"));
}
/* reads width and height from a JPEG's SOF marker; null when the bytes are not a JPEG */
function jpegInfo(b){
  if(!b||b.length<4||b[0]!==0xFF||b[1]!==0xD8)return null;var i=2;
  while(i+9<b.length){if(b[i]!==0xFF){i++;continue}var m=b[i+1];if(m===0xD8||m===0x01||(m>=0xD0&&m<=0xD7)){i+=2;continue}
    var len=(b[i+2]<<8)|b[i+3];
    if((m>=0xC0&&m<=0xC3)||(m>=0xC5&&m<=0xC7)||(m>=0xC9&&m<=0xCB)||(m>=0xCD&&m<=0xCF))return {h:(b[i+5]<<8)|b[i+6],w:(b[i+7]<<8)|b[i+8],comps:b[i+9]};
    i+=2+len}
  return null;
}
function jpegOf(cv,q){
  var bytes=cv.jpeg;
  if(!bytes){var url=cv.toDataURL("image/jpeg",q),k=url.indexOf("base64,");if(k<0)throw new Error("This canvas could not be turned into an image.");bytes=b64(url.slice(k+7))}
  var info=jpegInfo(bytes);if(!info)throw new Error("The page image is not a JPEG.");
  /* the page shape follows the canvas; the image keeps the JPEG size */
  return {bytes:bytes,w:info.w,h:info.h,comps:info.comps,pw:cv.width||info.w,ph:cv.height||info.h};
}
/* PDF text string: plain ASCII in parentheses, anything else as UTF-16BE hex with a byte order mark */
function pdfText(s){
  s=String(s==null?"":s);
  if(/^[\x20-\x7e]*$/.test(s))return "("+s.replace(/([\\()])/g,"\\$1")+")";
  var h="FEFF";for(var i=0;i<s.length;i++)h+=("000"+s.charCodeAt(i).toString(16).toUpperCase()).slice(-4);return "<"+h+">";
}
function pdfDate(d){function p(n){return (n<10?"0":"")+n}return "D:"+d.getUTCFullYear()+p(d.getUTCMonth()+1)+p(d.getUTCDate())+p(d.getUTCHours())+p(d.getUTCMinutes())+p(d.getUTCSeconds())+"Z"}
function clip(s,n){s=String(s==null?"":s).replace(/[\u0000-\u001f\u007f]/g," ");return s.length>n?s.slice(0,n-1)+"…":s}
/* valid bookmarks, flattened in object order: {flat:[{i,n,title,page,parent,kids}], top:[indexes], count} */
function outlineItems(list,nPages){var flat=[],top=[];
  function okItem(o){return o&&typeof o==="object"&&String(o.title==null?"":o.title).trim()&&Math.floor(+o.page)===+o.page&&o.page>=1&&o.page<=nPages}
  (Array.isArray(list)?list:[]).forEach(function(o){if(!okItem(o))return;var it={i:flat.length,title:String(o.title),page:+o.page,parent:-1,kids:[]};flat.push(it);top.push(it.i);
    (Array.isArray(o.children)?o.children:[]).forEach(function(c){if(!okItem(c))return;var ch={i:flat.length,title:String(c.title),page:+c.page,parent:it.i,kids:[]};flat.push(ch);it.kids.push(ch.i)})});
  return {flat:flat,top:top,count:flat.length,length:flat.length}}
function num(v){return String(Math.round(v*100)/100)}
function ascii(s){var o=new Uint8Array(s.length);for(var i=0;i<s.length;i++)o[i]=s.charCodeAt(i)&255;return o}

function bytes(canvases,opts){
  opts=opts||{};var list=[].concat(canvases||[]).filter(Boolean);if(!list.length)throw new Error("There are no pages to save.");
  var base=SIZES[opts.size]||SIZES.letter,q=opts.quality==null?.9:opts.quality,chunks=[],len=0,offs=[],nObj=0;
  function put(x){var b=typeof x==="string"?ascii(x):x;chunks.push(b);len+=b.length}
  function obj(n,body){offs[n]=len;put(n+" 0 obj\n");if(typeof body==="string")put(body);else body();put("\nendobj\n")}
  var pages=list.map(function(cv){return jpegOf(cv,q)});
  /* objects: 1 catalog, 2 page tree, 3 info, then per page: page, content, image, then the outline (bookmarks) */
  var first=4,kids=pages.map(function(_,i){return (first+3*i)+" 0 R"});nObj=first+3*pages.length-1;
  var ol=outlineItems(opts.outline,pages.length),olRoot=ol.length?nObj+1:0;if(ol.length){nObj=olRoot+ol.count;ol.flat.forEach(function(it){it.n=olRoot+1+it.i})}
  put("%PDF-1.4\n%âãÏÓ\n");
  obj(1,"<< /Type /Catalog /Pages 2 0 R"+(olRoot?" /Outlines "+olRoot+" 0 R /PageMode /UseOutlines":"")+" /ViewerPreferences << /DisplayDocTitle true >> >>");
  obj(2,"<< /Type /Pages /Kids ["+kids.join(" ")+"] /Count "+pages.length+" >>");
  var kw=Array.isArray(opts.keywords)?opts.keywords.filter(function(k){return k!=null&&String(k).trim()}).map(String).join(", "):opts.keywords;
  obj(3,"<< /Title "+pdfText(opts.title||"Skive A report")+(opts.author?" /Author "+pdfText(opts.author):"")+(opts.subject?" /Subject "+pdfText(clip(opts.subject,500)):"")+(kw?" /Keywords "+pdfText(clip(kw,500)):"")+" /Creator (Skive A, Krish Kumar) /Producer (Skive A) /CreationDate ("+pdfDate(opts.date||new Date())+") >>");
  pages.forEach(function(p,i){
    var pw=base[0],ph=base[1];if(p.pw>p.ph&&pw<ph){var t=pw;pw=ph;ph=t}
    var asp=p.pw/p.ph;if(Math.abs(pw/ph-asp)>.01)ph=pw/asp;
    var pn=first+3*i,cn=pn+1,im=pn+2,content="q "+num(pw)+" 0 0 "+num(ph)+" 0 0 cm /Im0 Do Q";
    obj(pn,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+num(pw)+" "+num(ph)+"] /Resources << /XObject << /Im0 "+im+" 0 R >> >> /Contents "+cn+" 0 R >>");
    obj(cn,"<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream");
    obj(im,function(){put("<< /Type /XObject /Subtype /Image /Width "+p.w+" /Height "+p.h+" /ColorSpace "+(p.comps===1?"/DeviceGray":p.comps===4?"/DeviceCMYK":"/DeviceRGB")+" /BitsPerComponent 8 /Filter /DCTDecode /Length "+p.bytes.length+" >>\nstream\n");put(p.bytes);put("\nendstream")});
  });
  /* bookmarks: one root, then each item; children follow their parent */
  if(olRoot){var flat=ol.flat;
    obj(olRoot,"<< /Type /Outlines /First "+flat[ol.top[0]].n+" 0 R /Last "+flat[ol.top[ol.top.length-1]].n+" 0 R /Count "+ol.count+" >>");
    flat.forEach(function(it){var sib=it.parent<0?ol.top:flat[it.parent].kids,k=sib.indexOf(it.i);
      obj(it.n,"<< /Title "+pdfText(clip(it.title,200))+" /Parent "+(it.parent<0?olRoot:flat[it.parent].n)+" 0 R"+(k>0?" /Prev "+flat[sib[k-1]].n+" 0 R":"")+(k<sib.length-1?" /Next "+flat[sib[k+1]].n+" 0 R":"")+
        (it.kids.length?" /First "+flat[it.kids[0]].n+" 0 R /Last "+flat[it.kids[it.kids.length-1]].n+" 0 R /Count "+it.kids.length:"")+" /Dest ["+(first+3*(it.page-1))+" 0 R /Fit] >>")})}
  var xref=len,x="xref\n0 "+(nObj+1)+"\n0000000000 65535 f \n";
  for(var n=1;n<=nObj;n++)x+=("0000000000"+offs[n]).slice(-10)+" 00000 n \n";
  put(x+"trailer\n<< /Size "+(nObj+1)+" /Root 1 0 R /Info 3 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  var out=new Uint8Array(len),o=0;chunks.forEach(function(c){out.set(c,o);o+=c.length});return out;
}
function build(canvases,opts){return new Blob([bytes(canvases,opts)],{type:"application/pdf"})}

root.PDF={build:build,bytes:bytes,jpegInfo:jpegInfo,SIZES:SIZES};
if(typeof module!=="undefined"&&module.exports)module.exports=root.PDF;
})(typeof self!=="undefined"?self:globalThis);
