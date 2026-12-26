/* Skive A Office files: PowerPoint (.pptx) as slide pictures or as an editable, brand-mastered deck (optionally with
   native charts), a PowerPoint template (.potx), an Office theme (.thmx), the numbers as Excel (.xlsx), and reading the
   brand out of a company template. Hand-written OOXML, packaged with the zip writer in the vendored SheetJS build
   (XLSX.CFB), so no other library is needed. Loaded only when the Export sheet opens; needs window.XLSX
   (vendor/xlsx.core.min.js) loaded first. window.Office in the page, module.exports in node.
     Office.pptxPictures(R, slides)    slides: [{png, w, h, alt, note?}] in the order of Charts.slides(R)
     Office.pptxEditable(R, opts)      opts.charts "pictures" | "native", opts.chartPngs[findingIndex] = {png, w, h, alt},
                                       opts.about (default true), opts.font "office" | "skive" (default R.kit.font)
     Office.potx(R), Office.thmx(R), Office.xlsxNumbers(R)          all return Uint8Array
     Office.readTemplate(bytes)        {colors, fonts, logo, notes}; throws Error with a plain .message on bad input
     Office.notesFor(R, i)             speaker notes; i = -1 title, -2 summary, -3 about, >= 0 finding index
     Office.xmlText(s, attr)           the one escape helper: escapes &<>"' and drops characters XML 1.0 forbids
   User text is untrusted: every value goes through xmlText, and template XML is only read, never put in the page. */
(function(root){
"use strict";
var NS={a:"http://schemas.openxmlformats.org/drawingml/2006/main",r:"http://schemas.openxmlformats.org/officeDocument/2006/relationships",p:"http://schemas.openxmlformats.org/presentationml/2006/main",
  c:"http://schemas.openxmlformats.org/drawingml/2006/chart",pr:"http://schemas.openxmlformats.org/package/2006/relationships",ct:"http://schemas.openxmlformats.org/package/2006/content-types"};
var RT="http://schemas.openxmlformats.org/officeDocument/2006/relationships/",O="application/vnd.openxmlformats-officedocument.";
var CT={pres:O+"presentationml.presentation.main+xml",potx:O+"presentationml.template.main+xml",slide:O+"presentationml.slide+xml",layout:O+"presentationml.slideLayout+xml",
  master:O+"presentationml.slideMaster+xml",notes:O+"presentationml.notesSlide+xml",nmaster:O+"presentationml.notesMaster+xml",theme:O+"theme+xml",tmgr:O+"themeManager+xml",
  presProps:O+"presentationml.presProps+xml",viewProps:O+"presentationml.viewProps+xml",tableStyles:O+"presentationml.tableStyles+xml",app:O+"extended-properties+xml",
  core:"application/vnd.openxmlformats-package.core-properties+xml",chart:O+"drawingml.chart+xml",rels:"application/vnd.openxmlformats-package.relationships+xml",xlsx:O+"spreadsheetml.sheet"};
var XMLH='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
var W=1920,H=1080,M=96,SW=12192000,SH=6858000; /* slides are laid out in the 1920 x 1080 px space of charts.js; 6350 EMU per px */
var LEDGER={name:"Ledger",desk:"#e3e2dc",paper:"#fbfbf8",ink:"#16191d",mute:"#5b6065",rule:"#d9d8d1",neutral:"#8b9097",accent:"#c23b22",soft:"#f7e4dd",neg:"#5c6066",onAccent:"#ffffff",dark:false};
var FONTSETS={office:{major:"Georgia",minor:"Arial"},skive:{major:"Spectral",minor:"IBM Plex Sans"}};
var LIM={file:60*1024*1024,entries:4000,total:600*1024*1024,xml:16*1024*1024,media:24*1024*1024};
var FLD="{5C1D3A9E-7B2F-4E61-A8D4-0F3B6C2E9A17}",NOGRID="{2D5ABB26-0587-4C30-8999-92F81FD0307C}";

/* ---------------- small helpers ---------------- */
function XL(){var x=root.XLSX;if(!x&&typeof require==="function"){try{x=require("./vendor/xlsx.core.min.js")}catch(e){x=null}}
  if(!x||!x.CFB||!x.utils)throw new Error("The spreadsheet library (vendor/xlsx.core.min.js) is not loaded.");return x}
function CH(){return root.Charts||null}
function ENG(){return root.Engine||(root.EA&&root.EA.Engine)||null}
function fin(v){return typeof v==="number"&&isFinite(v)}
function E(px){return Math.max(0,Math.round(px*6350))}
function fmt(v,f){var e=ENG();if(e&&e.fmt)try{return e.fmt(v,f)}catch(x){}return fin(v)?String(Math.round(v*100)/100):"n/a"}
function pct(v){var e=ENG();if(e&&e.pct)try{return e.pct(v)}catch(x){}return fin(v)?Math.round(v)+"%":"n/a"}
/* the one escape helper for every value written into XML: drops characters XML 1.0 forbids (C0 controls other than tab,
   line feed and carriage return, U+FFFE, U+FFFF, unpaired surrogates), then escapes; attr also encodes line breaks and tabs */
var BAD=/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
function xmlText(s,attr){s=String(s==null?"":s).replace(/\r\n?/g,"\n").replace(BAD,"").replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g,function(m){return m.length===2?m:""});
  s=s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
  return attr?s.replace(/\n/g,"&#10;").replace(/\t/g,"&#9;"):s}
function clip(s,n){s=String(s==null?"":s);return s.length>n?s.slice(0,n-1)+"…":s}
function utf8(s){if(typeof TextEncoder!=="undefined")return new TextEncoder().encode(s);var u=unescape(encodeURIComponent(s)),o=new Uint8Array(u.length);for(var i=0;i<u.length;i++)o[i]=u.charCodeAt(i);return o}
function fromUtf8(b){if(typeof TextDecoder!=="undefined")return new TextDecoder("utf-8").decode(b);var s="";for(var i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);try{return decodeURIComponent(escape(s))}catch(e){return s}}
function u8(b){return b instanceof Uint8Array?b:b&&b.buffer?new Uint8Array(b.buffer,b.byteOffset||0,b.byteLength):new Uint8Array(b||0)}
function hex6(h,dflt){var m=/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(h||"").trim());if(!m)return dflt||"000000";var x=m[1];if(x.length===3)x=x.replace(/(.)/g,"$1$1");return x.toUpperCase()}
function rgbOf(h){var n=parseInt(hex6(h),16);return [n>>16,n>>8&255,n&255]}
function mixHex(a,b,k){a=rgbOf(a);b=rgbOf(b);return "#"+[0,1,2].map(function(i){return ("0"+Math.round(a[i]+(b[i]-a[i])*k).toString(16)).slice(-2)}).join("")}
function lum(h){return rgbOf(h).map(function(c){c/=255;return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4)}).reduce(function(s,c,i){return s+c*[.2126,.7152,.0722][i]},0)}
function contrast(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
var RTL_CH=/[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
function isRTL(s){var C=CH();if(C&&C.isRTL)return C.isRTL(s);var m=/[A-Za-zÀ-ʯͰ-ϿЀ-ӿ֐-ࣿיִ-﷿ﹰ-ﻼ]/.exec(String(s));return !!(m&&RTL_CH.test(m[0]))}
function imgType(b){b=u8(b);if(b.length>8&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47)return "png";if(b.length>3&&b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF)return "jpeg";return null}
function isoNow(){return new Date().toISOString().replace(/\.\d+Z$/,"Z")}

/* ---------------- theme and fonts ---------------- */
/* dark themes print with their light export palette; a kit is light paper only */
function tokensOf(R){R=R||{};var k=R.kit;if(k&&k.tokens&&!k.tokens.dark)return k.tokens;var C=CH();
  if(C&&C.themeOf){try{var th=C.themeOf({theme:R.theme,light:true,lightExport:true});if(th&&!th.dark)return th}catch(e){}}return LEDGER}
function fontsOf(R,o){var k=(o&&o.font)||(R&&R.kit&&R.kit.font)||"office";return FONTSETS[k]||FONTSETS.office}
function themeName(R,T){return "Skive A "+clip((T&&T.name)||"Ledger",60)}
var FMTSCHEME='<a:fmtScheme name="Skive A"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="50000"/></a:schemeClr></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="80000"/></a:schemeClr></a:solidFill></a:fillStyleLst>'+
  '<a:lnStyleLst>'+[6350,12700,19050].map(function(w){return '<a:ln w="'+w+'" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>'}).join("")+'</a:lnStyleLst>'+
  '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'+
  '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/></a:schemeClr></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="90000"/></a:schemeClr></a:solidFill></a:bgFillStyleLst></a:fmtScheme>';
/* dk1=ink, lt1=paper, dk2=mute, lt2=desk, accent1=accent, accent2=neutral, accent3=neg, accent4=brand, accent5=soft, accent6=accent mixed with ink */
function themeXml(R,F){var T=tokensOf(R),nm=xmlText(themeName(R,T),1),c=function(k,v,d){return '<a:'+k+'><a:srgbClr val="'+hex6(v,d)+'"/></a:'+k+'>'};
  return XMLH+'<a:theme xmlns:a="'+NS.a+'" name="'+nm+'"><a:themeElements><a:clrScheme name="'+nm+'">'+c("dk1",T.ink,"16191D")+c("lt1",T.paper,"FBFBF8")+c("dk2",T.mute,"5B6065")+c("lt2",T.desk,"E3E2DC")+
    c("accent1",T.accent,"C23B22")+c("accent2",T.neutral,"8B9097")+c("accent3",T.neg||T.mute,"5C6066")+c("accent4",T.brand||T.accent,"C23B22")+c("accent5",T.soft,"F7E4DD")+c("accent6",mixHex(T.accent||"#c23b22",T.ink||"#16191d",.4))+
    c("hlink",T.accent,"C23B22")+c("folHlink",T.mute,"5B6065")+'</a:clrScheme><a:fontScheme name="'+xmlText(F.major+" and "+F.minor,1)+'"><a:majorFont><a:latin typeface="'+xmlText(F.major,1)+'"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>'+
    '<a:minorFont><a:latin typeface="'+xmlText(F.minor,1)+'"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>'+FMTSCHEME+'</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>'}

/* ---------------- zip packaging ---------------- */
function u16(b,i){return b[i]|b[i+1]<<8}
function u32(b,i){return (b[i]|b[i+1]<<8|b[i+2]<<16|b[i+3]<<24)>>>0}
/* SheetJS writes DOS date 0 (month 0), which some readers reject: stamp 1980-01-01 00:00 in every header */
function fixDates(b){var n=b.length,e=-1,i;for(i=n-22;i>=Math.max(0,n-65557);i--)if(u32(b,i)===0x06054b50){e=i;break}if(e<0)return b;
  var cnt=u16(b,e+10),p=u32(b,e+16);for(i=0;i<cnt&&p+46<=n&&u32(b,p)===0x02014b50;i++){b[p+12]=0;b[p+13]=0;b[p+14]=0x21;b[p+15]=0;var lo=u32(b,p+42);
    if(lo+30<=n&&u32(b,lo)===0x04034b50){b[lo+10]=0;b[lo+11]=0;b[lo+12]=0x21;b[lo+13]=0}p+=46+u16(b,p+28)+u16(b,p+30)+u16(b,p+32)}return b}
function zip(files){var C=XL().CFB,cfb=C.utils.cfb_new();files.forEach(function(f){C.utils.cfb_add(cfb,f[0],typeof f[1]==="string"?utf8(f[1]):u8(f[1]))});
  return fixDates(u8(C.write(cfb,{fileType:"zip",type:"array",compression:true})))}
function Pkg(){this.f=[];this.ov={};this.def={rels:CT.rels,xml:"application/xml"}}
Pkg.prototype.add=function(path,data,ct){this.f.push([path,data]);if(ct)this.ov["/"+path]=ct;return this};
Pkg.prototype.bin=function(path,bytes){var ext=path.split(".").pop().toLowerCase();this.def[ext]=ext==="png"?"image/png":ext==="jpeg"?"image/jpeg":ext==="xlsx"?CT.xlsx:"application/octet-stream";this.f.push([path,u8(bytes)]);return this};
Pkg.prototype.build=function(){var t=XMLH+'<Types xmlns="'+NS.ct+'">',k;for(k in this.def)t+='<Default Extension="'+k+'" ContentType="'+this.def[k]+'"/>';
  for(k in this.ov)t+='<Override PartName="'+xmlText(k,1)+'" ContentType="'+this.ov[k]+'"/>';return zip([["[Content_Types].xml",t+'</Types>']].concat(this.f))};
function rels(L){return XMLH+'<Relationships xmlns="'+NS.pr+'">'+L.map(function(r){return '<Relationship Id="'+r[0]+'" Type="'+(r[1].indexOf("http")===0?r[1]:RT+r[1])+'" Target="'+xmlText(r[2],1)+'"/>'}).join("")+'</Relationships>'}
function relsPath(p){var i=p.lastIndexOf("/");return p.slice(0,i)+"/_rels/"+p.slice(i+1)+".rels"}
function docProps(P,R,o,nSlides,nNotes){
  var d=(o&&o.created)||isoNow();
  P.add("docProps/core.xml",XMLH+'<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'+
    '<dc:title>'+xmlText(clip(R.title||"Untitled report",250))+'</dc:title>'+(R.filterText?'<dc:subject>'+xmlText(clip(R.filterText,250))+'</dc:subject>':'')+'<dc:creator>'+xmlText(clip(R.by||"",120))+'</dc:creator><cp:lastModifiedBy>'+xmlText(clip(R.by||"",120))+'</cp:lastModifiedBy>'+
    '<dcterms:created xsi:type="dcterms:W3CDTF">'+d+'</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">'+d+'</dcterms:modified></cp:coreProperties>',CT.core);
  P.add("docProps/app.xml",XMLH+'<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><TotalTime>0</TotalTime><PresentationFormat>Widescreen</PresentationFormat><Slides>'+nSlides+'</Slides><Notes>'+nNotes+'</Notes><Application>Skive A, Krish Kumar</Application></Properties>',CT.app);
  P.add("_rels/.rels",rels([["rId1","officeDocument","ppt/presentation.xml"],["rId2","http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties","docProps/core.xml"],["rId3","extended-properties","docProps/app.xml"]]),null);
}

/* ---------------- text measuring (canvas in the page, a width table in node) ---------------- */
var MEAS=null;
function measurer(){if(MEAS!==null)return MEAS;MEAS=false;try{var d=root.document,c=d&&d.createElement&&d.createElement("canvas"),x=c&&c.getContext&&c.getContext("2d");if(x&&typeof x.measureText==="function")MEAS=x}catch(e){}return MEAS}
function cwid(ch){if(" ".indexOf(ch)>=0)return .28;if("ilj.,;:!|'`".indexOf(ch)>=0)return .3;if("ftr()[]-/".indexOf(ch)>=0)return .4;if("mwMW@%".indexOf(ch)>=0)return .92;
  if(ch>="A"&&ch<="Z")return .7;if(ch>="0"&&ch<="9")return .58;return ch.charCodeAt(0)>0x2E7F?1:.54}
/* widths are padded 8% so boxes stay generous when the viewer's font differs */
function textW(s,px,fam,spc){s=String(s);var m=measurer(),w;if(m){m.font=px+'px "'+fam+'", sans-serif';w=m.measureText(s).width}else{w=0;for(var i=0;i<s.length;i++)w+=cwid(s.charAt(i))*px}return (w+(spc||0)*s.length)*1.08}
function nLines(t,px,fam,maxW,caps,spc){var n=0;String(t==null?"":t).split("\n").forEach(function(par){if(caps)par=par.toUpperCase();var ws=par.split(/\s+/).filter(Boolean),line=0,sp=textW(" ",px,fam,spc);n++;
  ws.forEach(function(w){var ww=textW(w,px,fam,spc);if(line&&line+sp+ww>maxW){n++;line=0}if(ww>maxW){n+=Math.ceil(ww/maxW)-1;line=ww%maxW}else line=line?line+sp+ww:ww})});return n}
function fitW(t,px,fam,maxW,caps,spc){t=String(t);var s=caps?t.toUpperCase():t;if(textW(s,px,fam,spc)<=maxW)return t;var lo=0,hi=t.length;while(lo<hi){var m=(lo+hi+1)>>1;if(textW((caps?t.slice(0,m).toUpperCase():t.slice(0,m))+"…",px,fam,spc)<=maxW)lo=m;else hi=m-1}return t.slice(0,lo).replace(/\s+$/,"")+"…"}

/* ---------------- DrawingML pieces ---------------- */
function clr(c,mods){return '<a:schemeClr val="'+c+'"'+(mods?'>'+mods+'</a:schemeClr>':'/>')}
function fill(c,mods){return '<a:solidFill>'+clr(c,mods)+'</a:solidFill>'}
function alphaM(a){return a!=null&&a<1?'<a:alpha val="'+Math.round(a*100000)+'"/>':""}
var RULE='<a:lumMod val="88000"/>'; /* the rule color: desk (bg2), a step darker */
function rPr(r){var sz=Math.max(100,Math.min(400000,Math.round((r.px||20)*50)));
  return '<a:rPr lang="en-US" sz="'+sz+'" b="'+(r.b?1:0)+'"'+(r.i?' i="1"':'')+(r.caps?' cap="all"':'')+(r.spc?' spc="'+Math.round(r.spc*50)+'"':'')+' dirty="0">'+fill(r.clr||"tx1",r.mods||alphaM(r.alpha))+
    '<a:latin typeface="'+(r.mj?"+mj-lt":"+mn-lt")+'"/><a:cs typeface="'+(r.mj?"+mj-cs":"+mn-cs")+'"/></a:rPr>'}
function runsX(L){return L.map(function(r){return String(r.t==null?"":r.t).split("\n").map(function(t,i){return (i?'<a:br>'+rPr(r)+'</a:br>':'')+(t?'<a:r>'+rPr(r)+'<a:t>'+xmlText(t)+'</a:t></a:r>':'')}).join("")}).join("")}
/* p: {runs, algn, ln (line spacing, 1 = single), bef/aft (px), bu {clr, ind}, rtl, fld (a slide number field run)} */
function paraX(p){var text=p.runs.map(function(r){return r.t}).join(""),rtl=p.rtl!=null?p.rtl:isRTL(text),algn=p.algn||(rtl?"r":"l"),last=p.runs[p.runs.length-1]||p.fld||{px:20};
  var pp='<a:pPr marL="'+(p.bu?E(p.bu.ind):0)+'" indent="'+(p.bu?-E(p.bu.ind):0)+'" algn="'+algn+'"'+(rtl?' rtl="1"':'')+'>'+(p.ln?'<a:lnSpc><a:spcPct val="'+Math.round(p.ln*100000)+'"/></a:lnSpc>':'')+
    '<a:spcBef><a:spcPts val="'+Math.round((p.bef||0)*50)+'"/></a:spcBef>'+(p.aft?'<a:spcAft><a:spcPts val="'+Math.round(p.aft*50)+'"/></a:spcAft>':'')+
    (p.bu?'<a:buClr>'+clr(p.bu.clr||"accent1")+'</a:buClr><a:buSzPct val="60000"/><a:buFont typeface="Arial"/><a:buChar char="&#9632;"/>':'<a:buNone/>')+'</a:pPr>';
  var fl=p.fld?'<a:fld id="'+FLD+'" type="slidenum">'+rPr(p.fld)+'<a:t>'+xmlText(p.fld.t)+'</a:t></a:fld>':'';
  return '<a:p>'+pp+(p.fldFirst?fl+runsX(p.runs):runsX(p.runs)+fl)+'<a:endParaRPr lang="en-US" sz="'+Math.round((last.px||20)*50)+'" dirty="0"/></a:p>'}
function xfrm(o){return '<a:xfrm'+(o.rot?' rot="'+o.rot+'"':'')+'><a:off x="'+E(o.x)+'" y="'+E(o.y)+'"/><a:ext cx="'+E(o.w)+'" cy="'+E(o.h)+'"/></a:xfrm>'}
var GRP='<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
/* a shape tree builder: ids are unique within one slide, master or layout */
function Tree(){this.id=2;this.x=""}
Tree.prototype.text=function(o){var id=this.id++,ins=o.ins==null?0:o.ins,ph=o.ph;
  this.x+='<p:sp><p:nvSpPr><p:cNvPr id="'+id+'" name="'+xmlText(o.name||"Text "+id,1)+'"/>'+(ph?'<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph'+(ph.type?' type="'+ph.type+'"':'')+(ph.sz?' sz="'+ph.sz+'"':'')+(ph.idx!=null?' idx="'+ph.idx+'"':'')+'/></p:nvPr>':'<p:cNvSpPr txBox="1"/><p:nvPr/>')+'</p:nvSpPr>'+
    '<p:spPr>'+(o.noXfrm?'':xfrm(o)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'+(o.fill?fill(o.fill,o.fillMods):'<a:noFill/>'))+'</p:spPr>'+
    '<p:txBody><a:bodyPr'+(o.rot?' rot="0"':'')+' wrap="'+(o.nowrap?"none":"square")+'" lIns="'+E(ins)+'" tIns="'+E(ins)+'" rIns="'+E(ins)+'" bIns="'+E(ins)+'" anchor="'+(o.anchor||"t")+'" rtlCol="0">'+(ph?'<a:normAutofit/>':o.auto===false?'<a:noAutofit/>':'<a:spAutoFit/>')+'</a:bodyPr><a:lstStyle/>'+
    (o.paras&&o.paras.length?o.paras.map(paraX).join(""):'<a:p><a:endParaRPr lang="en-US" dirty="0"/></a:p>')+'</p:txBody></p:sp>';return id};
Tree.prototype.rect=function(o){var id=this.id++;this.x+='<p:sp><p:nvSpPr><p:cNvPr id="'+id+'" name="'+xmlText(o.name||"Shape "+id,1)+'"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>'+xfrm(o)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'+fill(o.fill,o.mods)+'<a:ln><a:noFill/></a:ln></p:spPr></p:sp>';return id};
Tree.prototype.pic=function(o){var id=this.id++;this.x+='<p:pic><p:nvPicPr><p:cNvPr id="'+id+'" name="'+xmlText(o.name||"Picture "+id,1)+'" descr="'+xmlText(clip(o.alt||"",1500),1)+'"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>'+
  '<p:blipFill><a:blip r:embed="'+o.rid+'"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>'+xfrm(o)+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';return id};
Tree.prototype.frame=function(o,graphic){var id=this.id++;this.x+='<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="'+id+'" name="'+xmlText(o.name||"Frame "+id,1)+'"'+(o.alt?' descr="'+xmlText(clip(o.alt,1500),1)+'"':'')+'/><p:cNvGraphicFramePr>'+(o.table?'<a:graphicFrameLocks noGrp="1"/>':'')+'</p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>'+
  '<p:xfrm><a:off x="'+E(o.x)+'" y="'+E(o.y)+'"/><a:ext cx="'+E(o.w)+'" cy="'+E(o.h)+'"/></p:xfrm><a:graphic>'+graphic+'</a:graphic></p:graphicFrame>';return id};
function fit(w,h,bx,by,bw,bh){var s=Math.min(bw/(w||1),bh/(h||1)),cw=(w||1)*s,ch=(h||1)*s;return {x:bx+(bw-cw)/2,y:by+Math.min(60,(bh-ch)/2),w:cw,h:ch}}
function partXml(tag,inner,attrs){return XMLH+'<p:'+tag+' xmlns:a="'+NS.a+'" xmlns:r="'+NS.r+'" xmlns:p="'+NS.p+'"'+(attrs||"")+'>'+inner+'</p:'+tag+'>'}
var CLRMAP='bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';
function lvl(n,o){return '<a:lvl'+n+'pPr marL="'+(o.marL||0)+'" indent="'+(o.ind||0)+'" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">'+(o.ln?'<a:lnSpc><a:spcPct val="'+o.ln+'"/></a:lnSpc>':'')+'<a:spcBef><a:spcPts val="'+(o.bef||0)+'"/></a:spcBef>'+
  (o.bu?'<a:buClr>'+clr("accent1")+'</a:buClr><a:buSzPct val="60000"/><a:buFont typeface="Arial"/><a:buChar char="&#9632;"/>':'<a:buNone/>')+
  '<a:defRPr sz="'+o.sz+'" kern="1200">'+fill(o.c||"tx1")+'<a:latin typeface="+'+(o.mj?"mj":"mn")+'-lt"/><a:ea typeface="+'+(o.mj?"mj":"mn")+'-ea"/><a:cs typeface="+'+(o.mj?"mj":"mn")+'-cs"/></a:defRPr></a:lvl'+n+'pPr>'}
var TXSTYLES='<p:txStyles><p:titleStyle>'+lvl(1,{sz:3100,mj:1,ln:100000})+'</p:titleStyle><p:bodyStyle>'+lvl(1,{sz:2000,marL:342900,ind:-342900,bef:1000,bu:1})+lvl(2,{sz:1800,marL:685800,ind:-342900,bef:500,bu:1,c:"tx2"})+lvl(3,{sz:1600,marL:1028700,ind:-342900,bef:500,bu:1,c:"tx2"})+
  '</p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr>'+lvl(1,{sz:1800})+'</p:otherStyle></p:txStyles>';
var BG='<p:bg><p:bgPr>'+fill("bg1")+'<a:effectLst/></p:bgPr></p:bg>';

/* ---------------- report text (shared with the PDF and the text summary through the same rules) ---------------- */
function ed(R,f){var e=R.edits&&R.edits[f.id]||{};return {headline:typeof e.headline==="string"&&e.headline.trim()?e.headline:f.headline||"",detail:typeof e.detail==="string"&&e.detail.trim()?e.detail:f.detail||""}}
function cavs(f){return (f.caveats||[]).filter(function(c){return typeof c==="string"&&c})}
function kval(k){return k&&k.snapshot&&typeof k.text==="string"&&k.text?k.text:fmt(k.value,k.fmt)}
function cmpParts(kind,c,k){if(!c||!c.change)return null;var tx=String(c.change.text||"").replace(/^-/,"−")+(c.perDay?" per "+(c.per||"day"):""),rest;
  if(kind==="prev")rest="vs "+(c.label||"previous period");else if(kind==="yoy")rest="vs "+(c.label||"a year earlier");else if(kind==="ytd")rest="year to date vs "+((c.prev&&c.prev.label)||"last year");else rest="last 12 months vs the 12 before";
  var noise=kind==="prev"&&!!k.noise;if(noise)rest+=", within the usual range";return {strong:tx,rest:rest,noise:noise}}
function kpiParts(k){var o=[];[["prev",k.prev],["yoy",k.yoy],["ytd",k.ytd],["t12",k.t12]].forEach(function(q){var c=cmpParts(q[0],q[1],k);if(c)o.push(c)});return o}
function summaryLines(R){return (R.summary||[]).filter(function(s){return typeof s==="string"&&s.trim()})}
function hasSummary(R){return summaryLines(R).length>0||!!(R.claude&&R.claude.summary)}
function sourceLine(R){var rows=R.rows||0,cols=R.columns||0;return (R.sample?"Sample data · ":"")+(R.source||"")+" · "+rows.toLocaleString("en-US")+(rows===1?" row":" rows")+" · "+cols+(cols===1?" column":" columns")+(R.filterText?" · "+R.filterText:"")}
function byLine(R){var k=R.kit||{},pf=k.preparedFor?String(k.preparedFor).slice(0,60):"";return (R.by?"Prepared by "+R.by+(pf?" for "+pf:"")+"  ·  ":pf?"Prepared for "+pf+"  ·  ":"")+(R.date||"")}
function methodLine(f){var t=f.test;if(!t||!t.name)return "";var nm=String(t.name),c=f.conf==="clear"?"a clear result":f.conf==="likely"?"likely, not chance":"could be chance";
  return "Method: tested with "+(/^[aeiou]/i.test(nm)?"an ":"a ")+nm+(/test$/i.test(nm)?"":" test")+(fin(t.q)?" (adjusted p "+(t.q<.001?"below 0.001":t.q.toFixed(3))+")":"")+"; "+c+"."}
function notesFor(R,i){R=R||{};var L=[],fs=R.findings||[],cl=R.claude||null;
  if(i===-1){L.push(R.title||"Untitled report");var by=byLine(R);if(by)L.push(by);L.push(sourceLine(R));
    var ks=(R.kpis||[]).filter(function(k){return k&&k.name!=null}).slice(0,4);if(ks.length){L.push("","Headline numbers");ks.forEach(function(k){L.push("- "+[k.name+(k.period?", "+k.period:"")+": "+kval(k)].concat(kpiParts(k).map(function(c){return c.strong+" "+c.rest})).join("; "))})}}
  else if(i===-2){var S=summaryLines(R);if(S.length){L.push("Summary (computed)");S.forEach(function(s){L.push("- "+s)})}if(cl&&cl.summary){if(L.length)L.push("");L.push("Summary (written by AI from the computed figures)",String(cl.summary))}}
  else if(i===-3){L.push("About the data",sourceLine(R)+".");if(R.time&&R.time.from)L.push("Dates run from "+R.time.from+" to "+R.time.to+".");if(R.qualityLong)L.push("","Data quality",R.qualityLong);if(R.methodText)L.push("","Method",R.methodText)}
  else{var f=fs[i];if(!f)return "";var T=ed(R,f);L.push((i===0?"Key finding: ":"Finding "+(i+1)+": ")+T.headline);if(T.detail)L.push(T.detail);cavs(f).forEach(function(c){L.push("Note: "+c)});
    var m=methodLine(f);if(m)L.push(m);var n=cl&&cl.notes&&cl.notes[f.id];if(n)L.push("","So what (written by AI): "+n)}
  return L.join("\n")}

/* ---------------- notes master and notes slides ---------------- */
function notesMasterXml(){var t=new Tree();
  t.x+='<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="381000" y="685800"/><a:ext cx="6096000" cy="3429000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700">'+fill("tx1")+'</a:ln></p:spPr></p:sp>'+
    '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Notes</a:t></a:r></a:p></p:txBody></p:sp>';
  return partXml("notesMaster",'<p:cSld>'+BG+'<p:spTree>'+GRP+t.x+'</p:spTree></p:cSld><p:clrMap '+CLRMAP+'/><p:notesStyle>'+lvl(1,{sz:1200})+'</p:notesStyle>')}
function notesXml(text){var paras=String(text||"").split("\n").map(function(l){return paraX({runs:[{t:l,px:24,clr:"tx1"}]})}).join("");
  return partXml("notes",'<p:cSld><p:spTree>'+GRP+'<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>'+
    '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>'+(paras||'<a:p><a:endParaRPr lang="en-US"/></a:p>')+'</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>')}

/* ---------------- the package around the slides ----------------
   D = {master:{xml, rels:[[type,target]]}, layouts:[{xml, rels}], slides:[{xml, rels, notes, layout}], charts:[{xml, xlsx}], media:{name:bytes}, template} */
function assemble(R,D,o){var P=new Pkg(),F=fontsOf(R,o),th=themeXml(R,F),ns=D.slides.length,pr=[],k;
  for(k in D.media)P.bin("ppt/media/"+k,D.media[k]);
  P.add("ppt/theme/theme1.xml",th,CT.theme);
  var mr=D.layouts.map(function(_,i){return ["rId"+(i+1),"slideLayout","../slideLayouts/slideLayout"+(i+1)+".xml"]});mr.push(["rId"+(D.layouts.length+1),"theme","../theme/theme1.xml"]);
  (D.master.rels||[]).forEach(function(r,i){mr.push(["rId"+(D.layouts.length+2+i),r[0],r[1]])});
  P.add("ppt/slideMasters/slideMaster1.xml",D.master.xml,CT.master).add("ppt/slideMasters/_rels/slideMaster1.xml.rels",rels(mr));
  D.layouts.forEach(function(L,i){var lr=[["rId1","slideMaster","../slideMasters/slideMaster1.xml"]];(L.rels||[]).forEach(function(r,j){lr.push(["rId"+(j+2),r[0],r[1]])});
    P.add("ppt/slideLayouts/slideLayout"+(i+1)+".xml",L.xml,CT.layout).add("ppt/slideLayouts/_rels/slideLayout"+(i+1)+".xml.rels",rels(lr))});
  if(ns){P.add("ppt/theme/theme2.xml",th,CT.theme).add("ppt/notesMasters/notesMaster1.xml",notesMasterXml(),CT.nmaster).add("ppt/notesMasters/_rels/notesMaster1.xml.rels",rels([["rId1","theme","../theme/theme2.xml"]]))}
  D.slides.forEach(function(s,i){var n=i+1,sr=[["rId1","slideLayout","../slideLayouts/slideLayout"+(s.layout||1)+".xml"],["rId2","notesSlide","../notesSlides/notesSlide"+n+".xml"]];
    (s.rels||[]).forEach(function(r,j){sr.push(["rId"+(j+3),r[0],r[1]])});
    P.add("ppt/slides/slide"+n+".xml",s.xml,CT.slide).add("ppt/slides/_rels/slide"+n+".xml.rels",rels(sr));
    P.add("ppt/notesSlides/notesSlide"+n+".xml",notesXml(s.notes),CT.notes).add("ppt/notesSlides/_rels/notesSlide"+n+".xml.rels",rels([["rId1","notesMaster","../notesMasters/notesMaster1.xml"],["rId2","slide","../slides/slide"+n+".xml"]]))});
  (D.charts||[]).forEach(function(c,i){var n=i+1;P.add("ppt/charts/chart"+n+".xml",c.xml,CT.chart).add("ppt/charts/_rels/chart"+n+".xml.rels",rels([["rId1","package","../embeddings/Microsoft_Excel_Worksheet"+n+".xlsx"]]));P.bin("ppt/embeddings/Microsoft_Excel_Worksheet"+n+".xlsx",c.xlsx)});
  pr.push(["rId1","slideMaster","slideMasters/slideMaster1.xml"]);var rid=2,sl="";
  D.slides.forEach(function(_,i){pr.push(["rId"+rid,"slide","slides/slide"+(i+1)+".xml"]);sl+='<p:sldId id="'+(256+i)+'" r:id="rId'+rid+'"/>';rid++});
  var nm="";if(ns){pr.push(["rId"+rid,"notesMaster","notesMasters/notesMaster1.xml"]);nm='<p:notesMasterIdLst><p:notesMasterId r:id="rId'+rid+'"/></p:notesMasterIdLst>';rid++}
  pr.push(["rId"+(rid++),"presProps","presProps.xml"],["rId"+(rid++),"viewProps","viewProps.xml"],["rId"+(rid++),"theme","theme/theme1.xml"],["rId"+(rid++),"tableStyles","tableStyles.xml"]);
  P.add("ppt/presentation.xml",partXml("presentation",'<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'+nm+(sl?'<p:sldIdLst>'+sl+'</p:sldIdLst>':'')+
    '<p:sldSz cx="'+SW+'" cy="'+SH+'"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr>'+lvl(1,{sz:1800})+'</p:defaultTextStyle>',' saveSubsetFonts="1"'),D.template?CT.potx:CT.pres);
  P.add("ppt/_rels/presentation.xml.rels",rels(pr));
  P.add("ppt/presProps.xml",partXml("presentationPr",""),CT.presProps);
  P.add("ppt/viewProps.xml",partXml("viewPr",'<p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/>'),CT.viewProps);
  P.add("ppt/tableStyles.xml",XMLH+'<a:tblStyleLst xmlns:a="'+NS.a+'" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>',CT.tableStyles);
  docProps(P,R,o,ns,ns);return P.build()}
function masterXml(tree,nLayouts){var ids="";for(var i=0;i<nLayouts;i++)ids+='<p:sldLayoutId id="'+(2147483649+i)+'" r:id="rId'+(i+1)+'"/>';
  return partXml("sldMaster",'<p:cSld>'+BG+'<p:spTree>'+GRP+tree.x+'</p:spTree></p:cSld><p:clrMap '+CLRMAP+'/><p:sldLayoutIdLst>'+ids+'</p:sldLayoutIdLst>'+TXSTYLES)}
function layoutXml(name,type,tree,hide){return partXml("sldLayout",'<p:cSld name="'+xmlText(name,1)+'"><p:spTree>'+GRP+tree.x+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>',' type="'+type+'" preserve="1"'+(hide?' showMasterSp="0"':''))}
function slideXml(tree){return partXml("sld",'<p:cSld><p:spTree>'+GRP+tree.x+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>')}

/* ---------------- PowerPoint, step 1: one full-bleed picture per slide ---------------- */
function pptxPictures(R,slides){R=R||{};slides=(slides||[]).filter(function(s){return s&&s.png});
  var mt=new Tree();mt.text({name:"Title Placeholder 1",ph:{type:"title"},x:M,y:120,w:W-2*M,h:160,paras:[{runs:[{t:"Title",px:62,mj:1}]}]});
  var lt=new Tree(),D={master:{xml:masterXml(mt,1)},layouts:[{xml:layoutXml("Picture","blank",lt)}],slides:[],media:{}},sum=hasSummary(R);
  slides.forEach(function(s,i){var ext=imgType(s.png)||"png",name="slide"+(i+1)+"."+ext,t=new Tree();D.media[name]=s.png;
    t.pic({name:"Slide picture "+(i+1),alt:s.alt||("Slide "+(i+1)),rid:"rId3",x:0,y:0,w:W,h:H});
    var ni=typeof s.note==="number"?s.note:i===0?-1:sum&&i===1?-2:i-1-(sum?1:0);if(ni>=(R.findings||[]).length)ni=-3;
    D.slides.push({xml:slideXml(t),rels:[["image","../media/"+name]],notes:notesFor(R,ni)})});
  return assemble(R,D,{})}

/* ---------------- PowerPoint, step 2: editable, brand-mastered deck ---------------- */
function Deck(R,o){this.R=R;this.o=o||{};this.T=tokensOf(R);this.F=fontsOf(R,this.o);this.kit=R.kit||null;this.media={};this.charts=[];this.nm=0}
Deck.prototype.addMedia=function(bytes,base){var ext=imgType(bytes);if(!ext)return null;var name=base+(++this.nm)+"."+ext;this.media[name]=bytes;return "../media/"+name};
Deck.prototype.logoBox=function(logo,maxW,maxH){var w=logo.w||1,h=logo.h||1,s=Math.min(maxW/w,maxH/h);return {w:w*s,h:h*s}};
/* kicker: small capitals in the body font, letter-spaced like the canvas kicker */
function kick(t,px,c){return {t:t,px:px,clr:c||"tx2",caps:1,spc:px*.08}}
Deck.prototype.footer=function(t,num,total,last){var R=this.R,k=this.kit,F=this.F,px=19.5;
  var foot=k&&k.footer?String(k.footer).slice(0,80):R.title+(R.by?"  ·  "+R.by:"")+"  ·  "+(R.date||"")+(R.sample?"  ·  Sample data":"")+(R.filterText?"  ·  "+R.filterText:"");
  /* the last slide carries the one credit: "Made with Skive A by" and the Krish & Co. logo (R.credit), left of the number */
  var c=last&&R.credit&&R.credit.png&&imgType(R.credit.png)?R.credit:null,lh=46,lw=c?lh*(c.w||114)/(c.h||40):0,tail=k?(k.marker?"  ·  "+k.marker:""):last?"":"  ·  Skive A";
  var right=Math.max(140,Math.ceil(textW(total+" / "+total+tail,px,F.minor))+16),ctext=last?(c?"Made with Skive A by":"Made with Skive A"):"",tw=last?Math.ceil(textW(ctext,px,F.minor))+12:0;
  var lx=W-M-right-28-lw,cx=lx-(c?14:0)-tw,fw=Math.max(200,(last?cx-28:W-M-right-28)-M);
  t.text({name:"Footer",ph:{type:"ftr",sz:"quarter",idx:11},x:M,y:H-100,w:fw,h:40,paras:[{runs:[{t:fitW(foot,px,F.minor,fw),px:px,clr:"tx2"}],rtl:false,algn:"l"}]});
  /* the placeholder holds only the number field (Keynote replaces a slide number placeholder with its own number and drops other
     text), and " / total · Skive A" or the marker sits in its own box just right of it */
  var tt=" / "+total+tail,ttw=Math.ceil(textW(tt,px,F.minor)/1.08)+2;
  t.text({name:"Slide Number",ph:{type:"sldNum",sz:"quarter",idx:12},x:W-M-ttw-110,y:H-100,w:110,h:40,paras:[{runs:[],fld:{t:String(num),px:px,clr:"tx2"},algn:"r",rtl:false}]});
  t.text({name:"Slide count",x:W-M-ttw,y:H-100,w:ttw,h:40,auto:false,nowrap:1,paras:[{runs:[{t:tt,px:px,clr:"tx2"}],algn:"l",rtl:false}]});
  if(!last)return [];var cr=[];
  if(c){var p=this.addMedia(c.png,"credit");cr.push(["image",p]);t.pic({name:"Krish & Co.",alt:"Krish & Co.",rid:"@credit",x:lx,y:H-107,w:lw,h:lh})}
  t.text({name:"Credit",x:cx,y:H-100,w:tw,h:40,auto:false,paras:[{runs:[{t:ctext,px:px,clr:"tx2"}],algn:"r",rtl:false}]});return cr};
/* the master: logo, brand stripe, footer rule, placeholders and the DRAFT watermark live here, so added slides are branded */
Deck.prototype.master=function(){var t=new Tree(),k=this.kit,mrels=[],F=this.F;
  t.text({name:"Title Placeholder 1",ph:{type:"title"},x:M,y:172,w:W-2*M,h:170,paras:[{runs:[{t:"Click to edit the title",px:62,mj:1}]}]});
  t.text({name:"Text Placeholder 2",ph:{type:"body",idx:1},x:M,y:360,w:W-2*M,h:520,paras:[{runs:[{t:"Click to edit the text",px:40}]}]});
  t.text({name:"Footer Placeholder 3",ph:{type:"ftr",sz:"quarter",idx:11},x:M,y:H-100,w:W-2*M-440,h:40,paras:[{runs:[{t:"",px:19.5,clr:"tx2"}]}]});
  t.text({name:"Slide Number Placeholder 4",ph:{type:"sldNum",sz:"quarter",idx:12},x:W-M-440,y:H-100,w:440,h:40,paras:[{runs:[],fld:{t:"‹#›",px:19.5,clr:"tx2"},algn:"r"}]});
  /* DRAFT: a pale solid color rather than transparency, which some apps ignore; first in the tree, so it sits behind everything */
  if(k&&k.draft)t.text({name:"Draft watermark",x:(W-1500)/2,y:(H-420)/2,w:1500,h:420,rot:-1800000,auto:false,anchor:"ctr",paras:[{runs:[{t:"DRAFT",px:330,mj:1,clr:"bg1",mods:'<a:lumMod val="93000"/>',b:1}],algn:"ctr",rtl:false}]});
  this.decor(t,mrels,false);
  return {xml:masterXml(t,4).replace(/r:embed="@(\w+)"/g,function(_,n){return 'r:embed="rId'+(6+mrels.findIndex(function(r){return r[2]===n}))+'"'}),rels:mrels.map(function(r){return [r[0],r[1]]})}};
/* stripe in the exact brand color (decoration, no text), footer rule, logo top right (on a plate when it is a light logo) */
Deck.prototype.decor=function(t,rl,band){var k=this.kit,T=this.T;
  if(band)t.rect({name:"Brand band",x:0,y:0,w:W,h:150,fill:"accent4"});else t.rect({name:"Brand stripe",x:M,y:70,w:110,h:8,fill:"accent4"});
  t.rect({name:"Footer rule",x:M,y:H-112,w:W-2*M,h:2,fill:"bg2",mods:RULE});
  var lg=k&&k.logo&&k.logo.png&&imgType(k.logo.png)?k.logo:null;
  if(lg){var b=this.logoBox(lg,300,band?84:70),x=W-M-b.w,y=band?(150-b.h)/2:44,p=this.logoPath||(this.logoPath=this.addMedia(lg.png,"logo"));
    /* on the band, a plate when the logo would vanish on the brand color (same rule as charts.js brandMark with a bg) */
    var ll=typeof lg.lum==="number"?lg.lum:(lg.onDark?.85:.12),bl=band?lum(T.brand||T.accent||"#c23b22"):1,
      plate=band?((Math.max(bl,ll)+.05)/(Math.min(bl,ll)+.05)<2.5||(bl<.2&&lg.ink>.05)):lg.onDark;
    if(plate)t.rect({name:"Logo plate",x:x-14,y:y-10,w:b.w+28,h:b.h+20,fill:band&&ll<=.4?"bg1":"tx1"});
    rl.push(["image",p,"logo"]);t.pic({name:"Logo",alt:(T.name&&T.name!=="Your brand"?T.name+" logo":"Logo"),rid:"@logo",x:x,y:y,w:b.w,h:b.h})}};
Deck.prototype.layouts=function(){var self=this,k=this.kit,band=k&&k.cover==="band",out=[];
  function base(t){t.text({name:"Footer Placeholder",ph:{type:"ftr",sz:"quarter",idx:11},x:M,y:H-100,w:W-2*M-440,h:40,paras:[{runs:[{t:"",px:19.5,clr:"tx2"}]}]});
    t.text({name:"Slide Number Placeholder",ph:{type:"sldNum",sz:"quarter",idx:12},x:W-M-440,y:H-100,w:440,h:40,paras:[{runs:[],fld:{t:"‹#›",px:19.5,clr:"tx2"},algn:"r"}]})}
  function fix(xml,rl){return xml.replace(/r:embed="@(\w+)"/g,function(_,n){return 'r:embed="rId'+(2+rl.findIndex(function(r){return r[2]===n}))+'"'})}
  var t=new Tree(),rl=[];if(band)this.decor(t,rl,true);
  t.text({name:"Title 1",ph:{type:"ctrTitle"},x:M,y:band?230:190,w:W-2*M,h:240,paras:[{runs:[{t:"Report title",px:87,mj:1}]}]});
  t.text({name:"Subtitle 2",ph:{type:"subTitle",idx:1},x:M,y:band?480:440,w:W-2*M,h:60,paras:[{runs:[{t:"Prepared by",px:30,clr:"tx2"}]}]});base(t);
  out.push({xml:fix(layoutXml("Title","title",t,band),rl),rels:rl.map(function(r){return [r[0],r[1]]})});
  t=new Tree();t.text({name:"Title 1",ph:{type:"title"},x:M,y:172,w:W-2*M,h:90,paras:[{runs:[{t:"In brief",px:62,mj:1}]}]});
  t.text({name:"Text 2",ph:{type:"body",idx:1},x:M,y:290,w:W-2*M,h:600,paras:[{runs:[{t:"Summary point",px:36}],bu:{ind:46}}]});base(t);out.push({xml:layoutXml("Summary","obj",t)});
  t=new Tree();t.text({name:"Title 1",ph:{type:"title"},x:M,y:172,w:W-2*M,h:170,paras:[{runs:[{t:"Finding headline",px:62,mj:1}]}]});base(t);out.push({xml:layoutXml("Finding","titleOnly",t)});
  t=new Tree();t.text({name:"Title 1",ph:{type:"title"},x:M,y:172,w:W-2*M,h:90,paras:[{runs:[{t:"What went into this report",px:64,mj:1}]}]});base(t);out.push({xml:layoutXml("About","titleOnly",t)});
  return out};
Deck.prototype.finish=function(t,rl,note,layout){var xml=slideXml(t).replace(/r:embed="@(\w+)"|r:id="@(\w+)"/g,function(m,a,b){var n=a||b,i=rl.findIndex(function(r){return r[2]===n});return (a?'r:embed="rId':'r:id="rId')+(3+i)+'"'});
  return {xml:xml,rels:rl.map(function(r){return [r[0],r[1]]}),notes:note,layout:layout}};
function tag(rl,type,target){var n="r"+rl.length;rl.push([type,target,n]);return "@"+n}
Deck.prototype.titleSlide=function(num,total,last){var R=this.R,F=this.F,k=this.kit,t=new Tree(),rl=[],band=k&&k.cover==="band",logoW=k&&k.logo&&!band?330:0;
  var tiles=(R.kpis||[]).filter(function(x){return x&&x.name!=null&&(fin(x.value)||x.snapshot)}).slice(0,4),y0=band?178:112;
  t.text({name:"Source",x:M,y:y0,w:W-2*M-logoW,h:32,auto:false,paras:[{runs:[kick(fitW(sourceLine(R),21,F.minor,W-2*M-logoW,1,1.7),21)],rtl:false}]});
  var title=R.title||"Untitled report",tpx=tiles.length?87:104,maxL=tiles.length?2:3;while(tpx>52&&nLines(title,tpx,F.major,W-2*M)>maxL)tpx-=6;
  var tl=nLines(title,tpx,F.major,W-2*M),ty=band?240:200,th=tl*tpx*1.18+12;
  t.text({name:"Title",ph:{type:"ctrTitle"},x:M,y:ty,w:W-2*M,h:th,paras:[{runs:[{t:title,px:tpx,mj:1}],ln:.98}]});
  var by=byLine(R),byY=ty+th+18,cl=k&&k.clientLogo&&k.clientLogo.png&&imgType(k.clientLogo.png)?k.clientLogo:null,cw=0;
  if(cl){var b=this.logoBox(cl,260,64),p=this.addMedia(cl.png,"client");cw=b.w+40;t.pic({name:"Client logo",alt:k.preparedFor?k.preparedFor+" logo":"Client logo",rid:tag(rl,"image",p),x:W-M-b.w,y:byY-8,w:b.w,h:b.h})}
  if(by)t.text({name:"Prepared by",ph:{type:"subTitle",idx:1},x:M,y:byY,w:W-2*M-cw,h:50,paras:[{runs:[{t:by,px:30,clr:"tx2"}]}]});
  if(tiles.length){var n=tiles.length,tw=(W-2*M)/n,inner=tw-42,self=this,hs=tiles.map(function(x){return self.tileH(x,inner)}),hh=Math.max.apply(null,hs),top=Math.max(byY+110,H-150-20-hh);
    t.rect({name:"Rule",x:M,y:top-30,w:W-2*M,h:3,fill:"tx1"});
    tiles.forEach(function(x,i){var X=M+i*tw;if(i)t.rect({name:"Tile divider",x:X,y:top,w:2,h:hh-12,fill:"bg2",mods:RULE});t.rect({name:"Tile mark",x:X+21,y:top,w:59,h:4,fill:"tx1"});
      /* one direction for the whole tile (left to right, like the canvas tile), so a right-to-left measure name does not split the tile apart */
      var paras=[{runs:[kick(x.name+(x.period?"  ·  "+x.period:""),22)],bef:0,rtl:false,algn:"l"},{runs:[{t:kval(x),px:63,mj:1}],bef:6,ln:.95,rtl:false,algn:"l"}];
      kpiParts(x).forEach(function(c){paras.push({runs:[{t:c.strong,px:25,b:1,clr:c.noise?"tx2":"tx1"},{t:" "+c.rest,px:25,clr:"tx2"}],bef:5,ln:.95,rtl:false,algn:"l"})});
      t.text({name:"Headline number "+(i+1),x:X+21,y:top+16,w:inner,h:hh-16,paras:paras})})}
  rl=rl.concat(this.footerRels(t,num,total,!!last));return this.finish(t,rl,notesFor(R,-1),1)};
Deck.prototype.tileH=function(x,w){var F=this.F,h=16+nLines(x.name+(x.period?"  ·  "+x.period:""),22,F.minor,w,1,1.76)*22*1.2+6+63*1.14;
  kpiParts(x).forEach(function(c){h+=5+nLines(c.strong+" "+c.rest,25,F.minor,w)*25*1.14});return h+18};
Deck.prototype.footerRels=function(t,num,total,last){var cr=this.footer(t,num,total,last),out=[];cr.forEach(function(r){out.push([r[0],r[1],"credit"])});return out};
Deck.prototype.summarySlide=function(num,total,last){var R=this.R,F=this.F,t=new Tree(),rl=[],S=summaryLines(R),cl=R.claude&&R.claude.summary?String(R.claude.summary):"";
  t.text({name:"Kicker",x:M,y:112,w:W-2*M,h:32,auto:false,paras:[{runs:[kick("Summary",21,"accent1")],rtl:false}]});
  t.text({name:"Title",ph:{type:"title"},x:M,y:172,w:W-2*M,h:90,paras:[{runs:[{t:"In brief",px:62,mj:1}]}]});
  var y=290,bot=H-150,cpx=28,ch=0,bw=W-2*M-46;if(cl){var c0=cpx;while(c0>20&&nLines(cl,c0,F.minor,W-2*M-80)*c0*1.4+90>(S.length?380:bot-y))c0-=2;cpx=c0;ch=nLines(cl,cpx,F.minor,W-2*M-80)*cpx*1.4+96}
  if(S.length){var room=bot-y-(cl?ch+30:0),px=36;while(px>20&&S.reduce(function(s,l){return s+nLines(l,px,F.minor,bw)*px*1.3+px*.5},0)>room)px-=2;
    var h=S.reduce(function(s,l){return s+nLines(l,px,F.minor,bw)*px*1.3+px*.5},0)+10;
    t.text({name:"Summary points",ph:{type:"body",idx:1},x:M,y:y,w:W-2*M,h:h,paras:S.map(function(l){return {runs:[{t:l,px:px}],bu:{ind:46,clr:"accent1"},bef:px*.5,ln:1.05}})});y+=h+30}
  if(cl){t.rect({name:"Commentary background",x:M,y:y,w:W-2*M,h:ch,fill:"accent5"});t.rect({name:"Commentary bar",x:M,y:y,w:6,h:ch,fill:"accent1"});
    t.text({name:"Commentary written by AI",x:M+34,y:y+26,w:W-2*M-68,h:ch-40,paras:[{runs:[kick("Commentary written by AI",17,"tx1")],rtl:false},{runs:[{t:cl,px:cpx}],bef:10,ln:1.1}]})}
  rl=rl.concat(this.footerRels(t,num,total,last));return this.finish(t,rl,notesFor(R,-2),2)};
Deck.prototype.findingSlide=function(f,i,num,total,last){var R=this.R,F=this.F,t=new Tree(),rl=[],T=ed(R,f),st=f.stat||{},cw=540,o=this.o;
  t.text({name:"Kicker",x:M,y:112,w:W-2*M,h:32,auto:false,paras:[{runs:[kick(fitW((i===0?"Key finding":"Finding "+("0"+(i+1)).slice(-2))+"  ·  "+(f.title||""),21,F.minor,W-2*M,1,1.7),21,i===0?"accent1":"tx2")]}]});
  var hpx=62;while(hpx>40&&nLines(T.headline,hpx,F.major,W-2*M)>2)hpx-=4;var hl=nLines(T.headline,hpx,F.major,W-2*M),hh=hl*hpx*1.2*1.02+10;
  t.text({name:"Headline",ph:{type:"title"},x:M,y:172,w:W-2*M,h:hh,paras:[{runs:[{t:T.headline,px:hpx,mj:1}],ln:1.02}]});
  var y=172+hh+26,bot=H-150,top=y;
  if(st.value){var spx=111;while(spx>60&&textW(String(st.value),spx,F.major)>cw)spx-=6;t.text({name:"Big number",x:M,y:y,w:cw,h:spx*1.2,paras:[{runs:[{t:String(st.value),px:spx,mj:1}],ln:.9}]});y+=spx*1.1+8;
    if(st.label){var ll=Math.min(3,nLines(st.label,20,F.minor,cw,1,1.6));t.text({name:"Big number label",x:M,y:y,w:cw,h:ll*20*1.3+6,paras:[{runs:[kick(st.label,20)]}]});y+=ll*20*1.3+24}}
  var cv=cavs(f),dpx=26,room=bot-y;if(T.detail){while(dpx>16&&nLines(T.detail,dpx,F.minor,cw)*dpx*1.45>room-(cv[0]?60:0))dpx-=2;var dh=nLines(T.detail,dpx,F.minor,cw)*dpx*1.45+8;
    t.text({name:"Detail",x:M,y:y,w:cw,h:Math.min(dh,Math.max(60,bot-y)),paras:[{runs:[{t:T.detail,px:dpx,clr:"tx2"}],ln:1.2}]});y+=dh+14}
  if(cv[0]){var npx=Math.min(20,dpx),nl=nLines("Note: "+cv[0],npx,F.minor,cw);if(y+nl*npx*1.4<=bot+20)t.text({name:"Note",x:M,y:y,w:cw,h:nl*npx*1.4+6,paras:[{runs:[{t:"Note: "+cv[0],px:npx,clr:"tx2"}],ln:1.15}]})}
  var bx=M+cw+70,bw=W-2*M-cw-70,by=top+4,bh=bot-by,pic=(o.chartPngs||[])[i],alt=(pic&&pic.alt)||((f.title||"Chart")+": "+T.headline),done=false;
  if(f.chart&&o.charts==="native"){
    if(f.chart.type==="heatmap"){var tb=heatTable(f.chart,bw,bh,this.T,F);if(tb){t.frame({name:"Heatmap table",x:bx,y:by,w:bw,h:Math.min(bh,tb.h),table:1,alt:alt},tb.xml);done=true}}
    else{var nc=nativeChart(f.chart,f,this.T);if(nc){this.charts.push(nc);t.frame({name:"Chart",x:bx,y:by,w:bw,h:bh,alt:alt},'<a:graphicData uri="'+NS.c+'"><c:chart xmlns:c="'+NS.c+'" r:id="'+tag(rl,"chart","../charts/chart"+this.charts.length+".xml")+'"/></a:graphicData>');done=true}}}
  if(!done&&pic&&pic.png&&imgType(pic.png)){var p=this.addMedia(pic.png,"chart"),b=fit(pic.w,pic.h,bx,by,bw,bh);t.pic({name:"Chart",alt:alt,rid:tag(rl,"image",p),x:b.x,y:b.y,w:b.w,h:b.h})}
  rl=rl.concat(this.footerRels(t,num,total,last));return this.finish(t,rl,notesFor(R,i),3)};
Deck.prototype.aboutSlide=function(num,total,last){var R=this.R,F=this.F,t=new Tree(),rl=[];
  t.text({name:"Kicker",x:M,y:112,w:W-2*M,h:32,auto:false,paras:[{runs:[kick("About the data",21,"accent1")],rtl:false}]});
  t.text({name:"Title",ph:{type:"title"},x:M,y:172,w:W-2*M,h:90,paras:[{runs:[{t:"What went into this report",px:64,mj:1}]}]});
  var line=sourceLine(R)+". "+(fin(R.filled)?pct(R.filled)+" of cells are filled.":"")+(R.time&&R.time.from?" Dates run from "+R.time.from+" to "+R.time.to+".":""),lpx=24,ll=nLines(line,lpx,F.minor,W-2*M);
  t.text({name:"Source",x:M,y:286,w:W-2*M,h:ll*lpx*1.35+8,paras:[{runs:[{t:line,px:lpx,clr:"tx2"}],ln:1.1}]});
  /* rows grow with their text: the column name is kept to one line, the summary may wrap; rows are added only while the table
     and the "more columns" line still fit above the footer, and that line goes under the table's real bottom */
  var y=286+ll*lpx*1.35+30,prof=R.profile||[],rh=40,lim=H-150-y-10,C=CH(),cols=[424,200,170,W-2*M-794],sum=function(c){try{return C&&C.colSummary?C.colSummary(c):""}catch(e){return ""}};
  var data=[],hs=[],used=rh;for(var r=0;r<prof.length;r++){var c=prof[r],row=[fitW(String(c.name),19,F.minor,cols[0]-16-24),c.excluded?"left out":String(c.type||""),c.n?pct(100*c.present/c.n):"",clip(sum(c),160)];
    var h=Math.max(rh,Math.min(3,nLines(row[3],19,F.minor,cols[3]-16))*19*1.25+14),room=lim-(r<prof.length-1?40:0);if(used+h>room)break;data.push(row);hs.push(h);used+=h}
  var rows=prof.slice(0,data.length),more=prof.length-rows.length;
  if(rows.length){var tb=tableXml([["Column","Type","Filled","Summary"]].concat(data),cols,[rh].concat(hs),{head:1,px:19,F:F,muted:rows.map(function(c){return !!c.excluded})});
    t.frame({name:"About the data table",x:M,y:y,w:W-2*M,h:used,table:1,alt:"Columns in the data: type, how much is filled, and a summary"},tb);y+=used+14;
    if(more>0)t.text({name:"More columns",x:M,y:y,w:W-2*M,h:34,paras:[{runs:[{t:"And "+more+" more columns.",px:20,clr:"tx2"}]}]})}
  rl=rl.concat(this.footerRels(t,num,total,last));return this.finish(t,rl,notesFor(R,-3),4)};
/* a native table with no table style: hairline rules under each row, header in small capitals */
function tcell(text,o){var b=o.bold,cl=o.clr||"tx1";
  return '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>'+paraX({runs:[o.head?kick(text,o.px*.85,"tx2"):{t:text,px:o.px,clr:cl,b:b}],algn:o.algn})+'</a:txBody><a:tcPr marL="'+E(o.padL==null?8:o.padL)+'" marR="'+E(8)+'" marT="'+E(4)+'" marB="'+E(4)+'" anchor="ctr">'+
    '<a:lnL w="0"><a:noFill/></a:lnL><a:lnR w="0"><a:noFill/></a:lnR>'+(o.box?'<a:lnT w="'+E(3)+'">'+fill("tx1")+'</a:lnT><a:lnB w="'+E(3)+'">'+fill("tx1")+'</a:lnB>':'<a:lnT w="0"><a:noFill/></a:lnT><a:lnB w="'+E(o.head?2.5:1.5)+'">'+fill(o.head?"tx1":"bg2",o.head?"":RULE)+'</a:lnB>')+
    (o.fill?fill(o.fill,o.fillMods):'<a:noFill/>')+'</a:tcPr></a:tc>'}
function tableXml(rows,cols,rh,o){var x='<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="'+(o.head?1:0)+'" bandRow="0"><a:tableStyleId>'+NOGRID+'</a:tableStyleId></a:tblPr><a:tblGrid>'+cols.map(function(w){return '<a:gridCol w="'+E(w)+'"/>'}).join("")+'</a:tblGrid>';
  rows.forEach(function(r,i){x+='<a:tr h="'+E(rh.length?rh[i]:rh)+'">'+r.map(function(v,j){var c=o.cell?o.cell(i,j):{};return tcell(v,{px:c.px||o.px,head:o.head&&i===0,clr:c.clr||(o.muted&&i>0&&o.muted[i-1]?"tx2":j?"tx2":"tx1"),bold:c.bold!=null?c.bold:(j===0&&i>0&&!o.cell),fill:c.fill,fillMods:c.fillMods,algn:c.algn,box:c.box,padL:c.padL})}).join("")+'</a:tr>'});
  return x+'</a:tbl></a:graphicData>'}
/* heatmap as a shaded native table: tints of accent1, text in ink or paper by contrast, the outlined cell boxed */
function heatTable(s,bw,bh,T,F){var R=s.rows||[],C=s.cols||[],cells=s.cells||[],mx=0,i,j;if(!R.length||!C.length||R.length>16||C.length>10)return null;
  for(i=0;i<R.length;i++)for(j=0;j<C.length;j++){var c=cells[i]&&cells[i][j];if(c&&fin(c.value))mx=Math.max(mx,Math.abs(c.value))}
  var lw=Math.min(bw*.3,260),cw=(bw-lw)/C.length,rh=Math.max(34,Math.min(64,(bh-70)/(R.length+1))),px=Math.max(14,Math.min(20,cw/6)),hi=s.hi||[-1,-1];
  var rows=[[""].concat(C.map(String))].concat(R.map(function(r,i){return [String(r)].concat(C.map(function(_,j){var c=cells[i]&&cells[i][j];return c&&fin(c.value)?fmt(c.value,s.fmt):"–"}))}));
  var xml=tableXml(rows,[lw].concat(C.map(function(){return cw})),rh,{head:1,px:px,cell:function(r,c){if(r===0)return {algn:c?"ctr":"l",px:px*.9};if(c===0)return {clr:"tx1",bold:0};
    var cc=cells[r-1]&&cells[r-1][c-1],v=cc&&fin(cc.value)?cc.value:null;if(v==null)return {clr:"tx2",bold:0,algn:"ctr"};var q=.06+.78*Math.abs(v)/(mx||1),hex=mixHex(T.paper,T.accent,q);
    return {fill:"accent1",fillMods:'<a:lumMod val="'+Math.round(q*100000)+'"/><a:lumOff val="'+Math.round((1-q)*100000)+'"/>',clr:contrast(T.ink,hex)>=contrast(T.paper,hex)?"tx1":"bg1",bold:hi[0]===r-1&&hi[1]===c-1?1:0,algn:"ctr",box:hi[0]===r-1&&hi[1]===c-1}}});
  return {xml:xml,h:rh*(R.length+1)}}
function pptxEditable(R,opts){R=R||{};var o=opts||{},d=new Deck(R,o),fs=R.findings||[],sum=hasSummary(R),about=o.about!==false,total=1+(sum?1:0)+fs.length+(about?1:0),out=[],n=1;
  var mst=d.master(),lays=d.layouts();
  out.push(d.titleSlide(n++,total,total===1));if(sum)out.push(d.summarySlide(n++,total,n>total));
  fs.forEach(function(f,i){out.push(d.findingSlide(f,i,n++,total,n>total))});if(about)out.push(d.aboutSlide(n++,total,true));
    return assemble(R,{master:mst,layouts:lays,slides:out,media:d.media,charts:d.charts},o)}
/* the template: master and layouts in the brand, no data slides */
function potx(R){R=R||{};var d=new Deck(R,{});var mst=d.master(),lays=d.layouts();return assemble(R,{master:mst,layouts:lays,slides:[],media:d.media,template:true},{})}
/* an Office theme: theme/theme/themeManager.xml -> theme1.xml */
function thmx(R){R=R||{};var P=new Pkg();P.add("theme/theme/themeManager.xml",XMLH+'<a:themeManager xmlns:a="'+NS.a+'"/>',CT.tmgr).add("theme/theme/theme1.xml",themeXml(R,fontsOf(R,{})),CT.theme)
  .add("theme/theme/_rels/themeManager.xml.rels",rels([["rId1","theme","theme1.xml"]])).add("_rels/.rels",rels([["rId1","officeDocument","theme/theme/themeManager.xml"]]));return P.build()}

/* ---------------- the tables behind the charts (one source for Excel and native charts) ---------------- */
function maxAbs(a){var m=0;a.forEach(function(v){if(fin(v))m=Math.max(m,Math.abs(v))});return m}
function allInt(a){return a.every(function(v){return !fin(v)||Math.abs(v-Math.round(v))<1e-9})}
function symQ(f){var s=f&&f.sym!=null?String(f.sym):"$";return s?'"'+s.replace(/"/g,"")+'"':""}
function sufQ(f){var s=(f&&f.scale?(f.word?({k:" thousand",m:" million",bn:" billion"})[f.scale]:f.scale):"")+(f&&typeof f.suffix==="string"?f.suffix:"");return s?'"'+s.replace(/"/g,"")+'"':""}
/* durations are stored in seconds: written as Excel time (days, [h]:mm:ss) when none is negative and the largest is a minute or more,
   else as seconds with the unit in the format, so no number is ever shown without its unit (Excel cannot show a negative time) */
var DURF="[h]:mm:ss",DURS0='#,##0" s"',DURS1='#,##0.0" s"';
function durSec(vals){return allInt(vals)?DURS0:DURS1}
/* the cell format keeps full precision; the display format (axes, labels) is compact like the canvas axis */
function cellFmt(f,vals){f=f||{};var t=f.t||"number";if(t==="percent"||t==="share")return '0.0"%"';if(t==="count")return "#,##0"+sufQ(f);
  if(t==="duration"){vals=(vals||[]).filter(fin);return vals.some(function(v){return v<0})||maxAbs(vals)<60?durSec(vals):DURF}
  var mx=maxAbs(vals),b=allInt(vals)?"#,##0":t==="currency"||mx<1000?"#,##0.00":"#,##0.0";return (t==="currency"?symQ(f):"")+b+sufQ(f)}
/* z: the column's cell format, for durations (DURF means the values are days) */
function dispFmt(f,mx,z){f=f||{};var t=f.t||"number";if(t==="percent"||t==="share")return mx>=10?'0"%"':'0.0"%"';
  if(t==="duration")return z===DURF?(mx*24>=1?"[h]:mm":"[m]:ss"):mx>=10?DURS0:DURS1;var p=t==="currency"?symQ(f):"",s=sufQ(f);
  if(f.scale)return p+(mx>=100?"#,##0":mx>=10?"#,##0.0":"#,##0.00")+s;
  if(mx>=1e9)return p+'#,##0.0,,,"B"'+s;if(mx>=1e6)return p+'#,##0.0,,"M"'+s;if(mx>=1e4)return p+'#,##0,"K"'+s;if(mx>=100||t==="count")return p+"#,##0"+s;if(mx>=10)return p+"#,##0.0"+s;return p+"#,##0.00"+s}
var PCT='0.0"%"',CNT="#,##0";
/* dataOf(spec) -> {head:[...], rows:[[...]], z:[format per column]}: exactly the numbers each chart draws */
function dataOf(s,f){s=s||{};var t=s.type,F=s.fmt,v,z;
  function out(head,rows,z){return durDays({head:head,rows:rows,z:z})}
  /* a book plate stays a picture; its data sheet is the table behind the view the report uses, as the book shows it */
  if(t==="plate"){var pt=s.table;return pt&&pt.rows&&pt.rows.length?{head:pt.head.map(String),rows:pt.rows.map(function(r){return r.map(function(c){return c==null?"":String(c)})}),z:pt.head.map(function(){return null}),text:true}:null}
  if(t==="line"){v=s.values||[];return out(["Period","Value","Incomplete"],(s.labels||[]).map(function(l,i){return [String(l),fin(v[i])?v[i]:null,s.partial&&s.partial[i]?"yes":""]}),[null,cellFmt(F,v),null])}
  if(t==="hbar"||t==="dot"||t==="pareto"){var it=(s.items||[]).filter(Boolean);v=it.map(function(d){return d.value});z=cellFmt(F,v);
    if(t==="dot")return out(["Group","Average","Low (95%)","High (95%)","Rows"],it.map(function(d){return [String(d.label),fin(d.value)?d.value:null,fin(d.lo)?d.lo:null,fin(d.hi)?d.hi:null,fin(d.n)?d.n:null]}),[null,z,z,z,CNT]);
    if(t==="pareto")return out(["Group","Value","Share","Running share"],it.map(function(d){return [String(d.label),fin(d.value)?d.value:null,fin(d.share)?d.share:null,fin(d.cum)?d.cum:null]}),[null,z,PCT,PCT]);
    var sh=it.some(function(d){return fin(d.share)}),nn=it.some(function(d){return fin(d.n)}),hd=["Group","Value"],zz=[null,z];if(sh){hd.push("Share");zz.push(PCT)}if(nn){hd.push("Rows");zz.push(CNT)}
    return out(hd,it.map(function(d){var r=[String(d.label),fin(d.value)?d.value:null];if(sh)r.push(fin(d.share)?d.share:null);if(nn)r.push(fin(d.n)?d.n:null);return r}),zz)}
  if(t==="col"){v=s.values||[];return out([(s.head&&s.head[0])||"Group",(s.head&&s.head[1])||"Value"],(s.labels||[]).map(function(l,i){return [String(l),fin(v[i])?v[i]:null]}),[null,cellFmt(F,v)])}
  if(t==="hist"){var e=s.edges||[],c=s.counts||[],r=[],ez=cellFmt(F,e);if(s.below)r.push(["below "+fmt(e[0],F),s.below,null,e[0]]);c.forEach(function(n,i){r.push([fmt(e[i],F)+" to "+fmt(e[i+1],F),n,e[i],e[i+1]])});
    if(s.above)r.push(["above "+fmt(e[e.length-1],F),s.above,e[e.length-1],null]);return out(["Range","Rows","From","To"],r,[null,CNT,ez,ez])}
  if(t==="slope")return out(["Group",String(s.aLabel||"Before"),String(s.bLabel||"After")],(s.items||[]).map(function(d){return [String(d.label),fin(d.a)?d.a:null,fin(d.b)?d.b:null]}),[null,PCT,PCT]);
  if(t==="scatter"){var p=capPts(s.pts||[]);return out([String(s.xLabel||"x"),String(s.yLabel||"y")],p,[cellFmt(s.xfmt,p.map(function(q){return q[0]})),cellFmt(s.yfmt,p.map(function(q){return q[1]}))])}
  if(t==="waterfall"){var lvl=s.start&&fin(s.start.value)?s.start.value:0,w=[[String(s.start&&s.start.label||"Start"),null,lvl]];(s.steps||[]).forEach(function(d){if(!fin(d.delta))return;lvl+=d.delta;w.push([String(d.label),d.delta,lvl])});
    w.push([String(s.end&&s.end.label||"End"),null,s.end&&fin(s.end.value)?s.end.value:lvl]);z=cellFmt(F,w.map(function(r){return r[2]}));return out(["Step","Change","Running total"],w,[null,z,z])}
  if(t==="heatmap"){var C=s.cols||[],all=[];var rows=(s.rows||[]).map(function(rl,i){return [String(rl)].concat(C.map(function(_,j){var c=s.cells&&s.cells[i]&&s.cells[i][j];var x=c&&fin(c.value)?c.value:null;all.push(x);return x}))});
    z=cellFmt(F,all);return out([""].concat(C.map(String)),rows,[null].concat(C.map(function(){return z})))}
  if(t==="strip"){v=(s.values||[]).filter(fin).slice(0,5000);return out(["Value"],v.map(function(x){return [x]}),[cellFmt(F,v)])}
  return null}
/* seconds to days in the [h]:mm:ss columns; if any of them holds a negative value, they all stay seconds */
function durDays(D){var dc=[];D.z.forEach(function(q,j){if(q===DURF)dc.push(j)});if(!dc.length)return D;
  var neg=D.rows.some(function(r){return dc.some(function(j){return fin(r[j])&&r[j]<0})});
  dc.forEach(function(j){if(neg){D.z[j]=durSec(D.rows.map(function(r){return r[j]}));return}D.rows.forEach(function(r){if(fin(r[j]))r[j]=r[j]/86400})});return D}
function durV(v,z){return z===DURF&&fin(v)?v/86400:v}
function capPts(p){p=p.filter(function(q){return q&&fin(q[0])&&fin(q[1])});if(p.length<=2000)return p.map(function(q){return [q[0],q[1]]});var o=[],n=p.length;for(var i=0;i<2000;i++){var q=p[Math.floor(i*n/2000)];o.push([q[0],q[1]])}return o}
/* a workbook from rows with a number format per column; strings stay strings (never formulas) */
function sheetOf(aoa,zcols){var X=XL(),ws=X.utils.aoa_to_sheet(aoa.map(function(r){return r.map(function(v){return v===""?null:v})}));
  aoa.forEach(function(r,i){r.forEach(function(v,j){var a=X.utils.encode_cell({r:i,c:j}),c=ws[a];if(!c)return;if(typeof v==="number"&&zcols[i]&&zcols[i][j])c.z=zcols[i][j];if(typeof v==="string"){c.t="s";delete c.f}})});
  /* column widths from the content (characters), so the file opens readable */
  var wch=[];aoa.forEach(function(r,i){if(i===0&&r.length===1&&aoa.length>2&&aoa[1].length===0)return;r.forEach(function(v,j){var n=v==null?0:typeof v==="number"?12:String(v).length;wch[j]=Math.max(wch[j]||8,Math.min(60,n+2))})});
  ws["!cols"]=wch.map(function(w){return {wch:w||8}});return ws}
function bookBytes(sheets){var X=XL(),wb=X.utils.book_new();sheets.forEach(function(s){X.utils.book_append_sheet(wb,s[1],s[0])});return fixDates(u8(X.write(wb,{bookType:"xlsx",type:"array",compression:true})))}

/* ---------------- PowerPoint, step 3: native charts ---------------- */
function colL(i){var s="";i++;while(i>0){var m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s}
function ref(c,r0,r1){return "Sheet1!$"+colL(c)+"$"+r0+(r1!=null?":$"+colL(c)+"$"+r1:"")}
function strRef(f,a){return '<c:strRef><c:f>'+f+'</c:f><c:strCache><c:ptCount val="'+a.length+'"/>'+a.map(function(v,i){return '<c:pt idx="'+i+'"><c:v>'+xmlText(v)+'</c:v></c:pt>'}).join("")+'</c:strCache></c:strRef>'}
function numRef(f,a,fc){return '<c:numRef><c:f>'+f+'</c:f><c:numCache><c:formatCode>'+xmlText(fc||"General")+'</c:formatCode><c:ptCount val="'+a.length+'"/>'+a.map(function(v,i){return fin(v)?'<c:pt idx="'+i+'"><c:v>'+v+'</c:v></c:pt>':''}).join("")+'</c:numCache></c:numRef>'}
function txRef(f,name){return '<c:tx>'+strRef(f,[name])+'</c:tx>'}
function lnX(c,wpt,dash,mods){return '<a:ln w="'+Math.round(wpt*12700)+'" cap="rnd">'+fill(c,mods)+(dash?'<a:prstDash val="dash"/>':'')+'<a:round/></a:ln>'}
function spF(c,mods){return '<c:spPr>'+fill(c,mods)+'<a:ln><a:noFill/></a:ln></c:spPr>'}
function txPr(pt,c,b){return '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="'+Math.round(pt*100)+'" b="'+(b?1:0)+'">'+fill(c||"tx2")+'<a:latin typeface="+mn-lt"/><a:cs typeface="+mn-cs"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>'}
var FLAGS=function(o){return '<c:showLegendKey val="0"/><c:showVal val="'+(o.val===0?0:1)+'"/><c:showCatName val="0"/><c:showSerName val="'+(o.ser?1:0)+'"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>'+(o.sep?'<c:separator>'+xmlText(o.sep)+'</c:separator>':'')};
function dLbl(i,o){return '<c:dLbl><c:idx val="'+i+'"/>'+(o.fc?'<c:numFmt formatCode="'+xmlText(o.fc,1)+'" sourceLinked="0"/>':'')+'<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'+txPr(o.pt||11,o.c||"tx1",o.b)+(o.pos?'<c:dLblPos val="'+o.pos+'"/>':'')+FLAGS(o)+'</c:dLbl>'}
function dLbls(o,per){return '<c:dLbls>'+(per||"")+(o.off?'<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>':
  '<c:numFmt formatCode="'+xmlText(o.fc||"General",1)+'" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'+txPr(o.pt||11,o.c||"tx1",o.b)+(o.pos?'<c:dLblPos val="'+o.pos+'"/>':'')+FLAGS(o))+'</c:dLbls>'}
function dPtBar(i,c){return '<c:dPt><c:idx val="'+i+'"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/>'+spF(c)+'</c:dPt>'}
var AXLN='<c:spPr><a:noFill/>'+lnX("bg2",.75,0,'<a:lumMod val="75000"/>')+'</c:spPr>',NOLN='<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>',GRID='<c:majorGridlines><c:spPr>'+lnX("bg2",.5,0,RULE)+'</c:spPr></c:majorGridlines>';
function axTitle(t){return '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1100" b="0">'+fill("tx2")+'</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1100" b="0">'+fill("tx2")+'<a:latin typeface="+mn-lt"/></a:rPr><a:t>'+xmlText(clip(t,80))+'</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>'}
function catAx(id,cross,pos,o){o=o||{};return '<c:catAx><c:axId val="'+id+'"/><c:scaling><c:orientation val="'+(o.rev?"maxMin":"minMax")+'"/></c:scaling><c:delete val="'+(o.del?1:0)+'"/><c:axPos val="'+pos+'"/><c:numFmt formatCode="General" sourceLinked="1"/>'+
  '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="'+(o.low?"low":"nextTo")+'"/>'+(o.del?NOLN:AXLN)+txPr(o.pt||11,"tx2")+'<c:crossAx val="'+cross+'"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>'}
function valAx(id,cross,pos,fc,o){o=o||{};return '<c:valAx><c:axId val="'+id+'"/><c:scaling>'+(o.log?'<c:logBase val="10"/>':'')+'<c:orientation val="minMax"/>'+(fin(o.max)?'<c:max val="'+o.max+'"/>':'')+(fin(o.min)?'<c:min val="'+o.min+'"/>':'')+'</c:scaling><c:delete val="'+(o.del?1:0)+'"/><c:axPos val="'+pos+'"/>'+(o.grid?GRID:'')+(o.title?axTitle(o.title):'')+
  '<c:numFmt formatCode="'+xmlText(fc,1)+'" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'+(o.line?AXLN:NOLN)+txPr(11,"tx2")+'<c:crossAx val="'+cross+'"/>'+(o.crossMax?'<c:crosses val="max"/>':'<c:crosses val="autoZero"/>')+'<c:crossBetween val="'+(o.mid?"midCat":"between")+'"/></c:valAx>'}
function chartSpace(plot,o){return XMLH+'<c:chartSpace xmlns:c="'+NS.c+'" xmlns:a="'+NS.a+'" xmlns:r="'+NS.r+'"><c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>'+plot+'<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>'+
  (o.legend?'<c:legend><c:legendPos val="t"/><c:overlay val="0"/>'+txPr(11,"tx2")+'</c:legend>':'')+'<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'+txPr(11,"tx2")+'<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>'}
function textOn(fillHex,T){return contrast(T.ink,fillHex)>=contrast(T.paper,fillHex)?"tx1":"bg1"}
/* nativeChart(spec, finding, tokens) -> {xml, xlsx, type} or null when the chart type stays a picture */
function nativeChart(s,f,T){s=s||{};T=T||LEDGER;var t=s.type,D=dataOf(s,f),name=String((f&&f.cols&&f.cols[0])||"Value"),xml=null,extra=null;if(!D||!D.rows.length)return null;
  if(/^(hbar|col|line|pareto)$/.test(t))D={head:[D.head[0],name].concat(D.head.slice(2)),rows:D.rows,z:D.z};
  /* pareto: the highlighted bars are their own series (columns E and F), because Keynote ignores per-bar colors in a bar and line chart */
  if(t==="pareto"){var pit=(s.items||[]).filter(Boolean);D={head:D.head.concat(["Largest","Others"]),rows:D.rows.map(function(r,i){var h=pit[i]&&pit[i].hi;return r.concat([h?r[1]:null,h?null:r[1]])}),z:D.z.concat([D.z[1],D.z[1]])}}
  /* long category names are clipped (Keynote neither wraps nor shrinks category labels, so they would run out of the chart frame
     across the slide text); the clipped name is in column A so Edit Data matches the chart, and the full name is kept in its own column */
  var LC={hbar:36,col:28,pareto:28}[t];if(LC&&D.rows.some(function(r){return String(r[0]).length>LC})){D.head=D.head.concat(["Full label"]);D.z=D.z.concat([null]);
    D.rows=D.rows.map(function(r){return [clip(String(r[0]),LC)].concat(r.slice(1),[String(r[0])])})}
  var n=D.rows.length,A=function(c){return D.rows.map(function(r){return r[c]})},labels=A(0).map(String),X0=2,X1=n+1;
  /* per-point colors as separate series: Keynote ignores or misapplies c:dPt fills, so highlighted, negative and ordinary bars are each
     their own series (overlap 100, blank elsewhere), backed by their own workbook columns. G: [{k, name, color, lab}] in drawing order.
     Not for horizontal bars: Keynote ignores c:overlap when barDir is "bar" (checked in Keynote, 2026-12-15), so split series there come out
     thin and off their labels. hbar keeps one series with per-point fills, which PowerPoint shows exactly. */
  function split(vals,cls,G,fmtc,labOf){var used=G.filter(function(g){return cls.some(function(c){return c===g.k})});
    if(used.length<2){var g0=used[0]||G[0];return {one:1,color:g0.color,lab:labOf(g0)}}
    var base=D.head.length,ser="";used.forEach(function(g,j){var col=base+j,v=vals.map(function(x,i){return cls[i]===g.k&&fin(x)?x:null});
      D.head=D.head.concat([g.name]);D.z=D.z.concat([fmtc]);D.rows.forEach(function(r,i){r[col]=v[i]});
      ser+='<c:ser><c:idx val="'+j+'"/><c:order val="'+j+'"/>'+txRef(ref(col,1),g.name)+spF(g.color)+'<c:invertIfNegative val="0"/>'+dLbls(labOf(g))+
        '<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(col,X0,X1),v,fmtc)+'</c:val></c:ser>'});
    return {ser:ser,overlap:'<c:overlap val="100"/>'}}
  if(t==="hbar"||t==="col"){if(n>60)return null;var it=t==="hbar"?(s.items||[]).filter(Boolean):null,vals=A(1),fc=dispFmt(s.fmt,maxAbs(vals),D.z[1]),hiIdx=t==="hbar"?it.map(function(d,i){return d.hi?i:-1}):(s.hi||[]);
    var lab=t==="hbar"||n<=14,cls=vals.map(function(v,i){return hiIdx.indexOf(i)>=0?"hi":fin(v)&&v<0?"neg":"base"});
    var G=[{k:"base",name:name,color:"accent2"},{k:"neg",name:name+" (below zero)",color:"accent3"},{k:"hi",name:name+" (highlighted)",color:"accent1",b:1}],
      labOf=function(g){return lab?{fc:fc,pos:"outEnd",pt:11,b:g.b}:{off:1}},dp="";
    if(t==="hbar"){cls.forEach(function(c,i){if(c!=="base")dp+=dPtBar(i,c==="hi"?"accent1":"accent3")});var sp={one:1,color:"accent2",lab:labOf(G[0])}}
    else sp=split(vals,cls,G,D.z[1],labOf);
    xml=chartSpace('<c:barChart><c:barDir val="'+(t==="hbar"?"bar":"col")+'"/><c:grouping val="clustered"/><c:varyColors val="0"/>'+(sp.one?'<c:ser><c:idx val="0"/><c:order val="0"/>'+txRef(ref(1,1),name)+spF(sp.color)+'<c:invertIfNegative val="0"/>'+dp+
      dLbls(sp.lab)+'<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(1,X0,X1),vals,D.z[1])+'</c:val></c:ser>':sp.ser)+'<c:gapWidth val="'+(t==="hbar"?50:70)+'"/>'+(sp.overlap||"")+'<c:axId val="111"/><c:axId val="222"/></c:barChart>'+
      catAx(111,222,t==="hbar"?"l":"b",{rev:t==="hbar",low:1})+valAx(222,111,t==="hbar"?"b":"l",fc,{del:t==="hbar",grid:t!=="hbar"}),{})}
  else if(t==="hist"){var cnt=A(1),ek=D.z[2]===DURF?86400:1,hcls=D.rows.map(function(r){var lo=fin(r[2])?r[2]*ek:null,hi2=fin(r[3])?r[3]*ek:null,unusual=(fin(s.fenceLo)&&hi2!=null&&hi2<=s.fenceLo)||(fin(s.fenceHi)&&lo!=null&&lo>=s.fenceHi);
      return r[2]==null||r[3]==null?"open":unusual?"odd":"base"});
    var hs=split(cnt,hcls,[{k:"base",name:"Rows",color:"accent2"},{k:"open",name:"Rows (open-ended range)",color:"tx2"},{k:"odd",name:"Rows (unusual range)",color:"accent1"}],CNT,function(){return n<=12?{fc:CNT,pos:"outEnd"}:{off:1}});
    xml=chartSpace('<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>'+(hs.one?'<c:ser><c:idx val="0"/><c:order val="0"/>'+txRef(ref(1,1),"Rows")+spF(hs.color)+'<c:invertIfNegative val="0"/>'+
      dLbls(hs.lab)+'<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(1,X0,X1),cnt,CNT)+'</c:val></c:ser>':hs.ser)+'<c:gapWidth val="8"/>'+(hs.overlap||"")+'<c:axId val="111"/><c:axId val="222"/></c:barChart>'+
      catAx(111,222,"b",{})+valAx(222,111,"l",CNT,{grid:1}),{})}
  else if(t==="line"){var lv=A(1),from=s.from==null?0:Math.max(0,s.from),to=s.hi==null?n-1:Math.min(n-1,s.hi),dl="",ok=function(i){return i>=0&&i<n&&fin(lv[i])};
    for(var i=0;i<n;i++){var dash=(i>0&&(i<=from||i>to))||!!(s.partial&&s.partial[i]),solo=ok(i)&&!ok(i-1)&&!ok(i+1);
      if(dash||solo)dl+='<c:dPt><c:idx val="'+i+'"/>'+(solo?'<c:marker><c:symbol val="circle"/><c:size val="6"/>'+spF(dash?"tx2":"accent1")+'</c:marker>':'')+'<c:bubble3D val="0"/><c:spPr>'+lnX(dash?"tx2":"accent1",dash?1.5:2.25,dash)+'</c:spPr></c:dPt>'}
    var lfc=dispFmt(s.fmt,maxAbs(lv),D.z[1]);
    xml=chartSpace('<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/>'+txRef(ref(1,1),name)+'<c:spPr>'+lnX("accent1",2.25)+'</c:spPr><c:marker><c:symbol val="none"/></c:marker>'+dl+
      '<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(1,X0,X1),lv,D.z[1])+'</c:val><c:smooth val="0"/></c:ser><c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>'+
      catAx(111,222,"b",{low:1})+valAx(222,111,"l",lfc,{grid:1,min:s.zero?0:null}),{})}
  else if(t==="pareto"){if(n>40)return null;var pv=A(1),pc=A(3),pfc=dispFmt(s.fmt,maxAbs(pv),D.z[1]),pd="";(s.items||[]).filter(Boolean).forEach(function(d,i){if(d.other)pd+=dPtBar(i,"bg2")});
    xml=chartSpace('<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/>'+txRef(ref(4,1),"Largest")+spF("accent1")+'<c:invertIfNegative val="0"/>'+
      '<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(4,X0,X1),A(4),D.z[1])+'</c:val></c:ser>'+
      '<c:ser><c:idx val="2"/><c:order val="2"/>'+txRef(ref(5,1),"Others")+spF("accent2")+'<c:invertIfNegative val="0"/>'+pd+
      '<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(5,X0,X1),A(5),D.z[1])+'</c:val></c:ser><c:gapWidth val="50"/><c:overlap val="100"/><c:axId val="111"/><c:axId val="222"/></c:barChart>'+
      '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/><c:ser><c:idx val="1"/><c:order val="1"/>'+txRef(ref(3,1),"Running share")+'<c:spPr>'+lnX("tx1",1.75)+'</c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/>'+spF("tx1")+'</c:marker>'+
      '<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(3,X0,X1),pc,PCT)+'</c:val><c:smooth val="0"/></c:ser><c:marker val="1"/><c:axId val="333"/><c:axId val="444"/></c:lineChart>'+
      catAx(111,222,"b",{})+valAx(222,111,"l",pfc,{grid:1})+catAx(333,444,"b",{del:1})+valAx(444,333,"r",'0"%"',{min:0,max:100,crossMax:1}),{legend:1})}
  else if(t==="slope"){if(n>6)return null; /* Keynote places end labels with no collision avoidance, so more items stay a picture */var cats=[D.head[1],D.head[2]],ss="",its=(s.items||[]).filter(Boolean);
    D.rows.forEach(function(r,i){var hi=its[i]&&its[i].hi,c=hi?"accent1":"accent2",row=i+2;
      ss+='<c:ser><c:idx val="'+i+'"/><c:order val="'+i+'"/>'+txRef(ref(0,row),String(r[0]))+'<c:spPr>'+lnX(c,hi?3:2)+'</c:spPr><c:marker><c:symbol val="circle"/><c:size val="7"/>'+spF(c)+'</c:marker>'+
        dLbls({off:1},dLbl(0,{fc:PCT,pos:"l",c:hi?"tx1":"tx2",b:hi})+dLbl(1,{fc:PCT,pos:"r",ser:1,sep:"  ",c:hi?"tx1":"tx2",b:hi}))+
        '<c:cat>'+strRef("Sheet1!$B$1:$C$1",cats)+'</c:cat><c:val>'+numRef("Sheet1!$B$"+row+":$C$"+row,[r[1],r[2]],PCT)+'</c:val><c:smooth val="0"/></c:ser>'});
    xml=chartSpace('<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>'+ss+'<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>'+catAx(111,222,"t",{})+valAx(222,111,"l",'0"%"',{del:1}),{})}
  else if(t==="scatter"){var xs=A(0),ys=A(1),lg=function(a){var mn=Math.min.apply(null,a),mx=Math.max.apply(null,a);return !!s.log&&mn>0&&mx/mn>=20},lx=lg(xs),ly=lg(ys),fitS="",fz=null;
    if(s.fit&&fin(s.fit.slope)&&fin(s.fit.intercept)){var inLog=s.fit.space==="log10",x0=Math.min.apply(null,xs),x1=Math.max.apply(null,xs),pts=[],N=inLog||lx?24:1;
      for(var k=0;k<=N;k++){var fx=lx?Math.pow(10,Math.log10(x0)+(Math.log10(x1)-Math.log10(x0))*k/N):x0+(x1-x0)*k/N,fy=inLog?(fx>0?Math.pow(10,s.fit.intercept+s.fit.slope*Math.log10(fx)):NaN):s.fit.intercept+s.fit.slope*fx;if(fin(fy)&&(!ly||fy>0))pts.push([fx,fy])}
      if(pts.length>1){fz=pts;fitS='<c:ser><c:idx val="1"/><c:order val="1"/>'+txRef("Sheet1!$D$1","Fitted line")+'<c:spPr>'+lnX("accent1",2.25)+'</c:spPr><c:marker><c:symbol val="none"/></c:marker><c:xVal>'+numRef(ref(3,2,pts.length+1),pts.map(function(q){return q[0]}),D.z[0])+'</c:xVal><c:yVal>'+numRef(ref(4,2,pts.length+1),pts.map(function(q){return q[1]}),D.z[1])+'</c:yVal><c:smooth val="0"/></c:ser>'}}
    var a2=.45;
    xml=chartSpace('<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/>'+txRef(ref(1,1),String(D.head[1]))+'<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="'+(n>300?4:5)+'"/><c:spPr>'+fill("tx1",alphaM(a2))+'<a:ln><a:noFill/></a:ln></c:spPr></c:marker>'+
      '<c:xVal>'+numRef(ref(0,X0,X1),xs,D.z[0])+'</c:xVal><c:yVal>'+numRef(ref(1,X0,X1),ys,D.z[1])+'</c:yVal><c:smooth val="0"/></c:ser>'+fitS+'<c:axId val="111"/><c:axId val="222"/></c:scatterChart>'+
      valAx(111,222,"b",dispFmt(s.xfmt,maxAbs(xs),D.z[0]),{title:s.xLabel,log:lx,line:1,mid:1})+valAx(222,111,"l",dispFmt(s.yfmt,maxAbs(ys),D.z[1]),{title:s.yLabel,log:ly,grid:1,mid:1}),{});
    if(fz)extra=function(aoa,zz){aoa[0][3]="Fitted line";aoa[0][4]="Fitted y";fz.forEach(function(q,i){var r=aoa[i+1]||(aoa[i+1]=[null,null]);r[3]=q[0];r[4]=q[1];(zz[i+1]=zz[i+1]||[])[3]=D.z[0];zz[i+1][4]=D.z[1]})}}
  else if(t==="waterfall"){var lv2=[],steps=D.rows.slice(1,-1),st0=D.rows[0][2],en=D.rows[n-1][2];if(!fin(st0)||!fin(en))return null;
    var lvl=st0;lv2.push(st0,en);steps.forEach(function(r){lv2.push(lvl);lvl+=r[1];lv2.push(lvl)});var mn=Math.min.apply(null,lv2),mx=Math.max.apply(null,lv2);
    if(mn<0)return null; /* the running total crosses zero (or stays below it): the stacked trick would mislead, so the picture is used */
    var floor=null;if(mn>0&&(mx-mn)<.5*mx){var span=mx-mn||mx*.1,v0=mn-span*.35,step=Math.pow(10,Math.floor(Math.log10(span)));floor=Math.max(0,Math.floor(v0/step)*step)}
    /* highlighted steps follow DRAW.waterfall: d.hi when given, else the largest move */
    var base=[],tot=[],rise=[],fall=[],stp=(s.steps||[]).filter(function(x){return fin(x.delta)}),bj=-1,his={};lvl=st0;base.push(null);tot.push(st0);rise.push(null);fall.push(null);
    stp.forEach(function(x,j){if(bj<0||Math.abs(x.delta)>Math.abs(stp[bj].delta))bj=j});stp.forEach(function(x,j){if(x.hi!=null?!!x.hi:j===bj)his[j+1]=1});
    steps.forEach(function(r){var d=r[1],a=lvl,b=lvl+d;base.push(Math.min(a,b));tot.push(null);rise.push(d>0?d:null);fall.push(d<0?-d:null);lvl=b});
    base.push(null);tot.push(en);rise.push(null);fall.push(null);
    /* the highlighted step is its own series (Keynote ignores per-point fills and labels): a highlighted rise or fall moves out of Rise or Fall */
    var riseH=rise.map(function(v,k){return his[k]&&fin(v)?v:null}),fallH=fall.map(function(v,k){return his[k]&&fin(v)?v:null});
    rise=rise.map(function(v,k){return his[k]?null:v});fall=fall.map(function(v,k){return his[k]?null:v});
    var any=function(a){return a.some(fin)},wcols=[["Base",base],["Total",tot],["Rise",rise],["Fall",fall]].concat(any(riseH)?[["Highlighted rise",riseH]]:[],any(fallH)?[["Highlighted fall",fallH]]:[]);
    var wfc=dispFmt(s.fmt,Math.max(Math.abs(mx),Math.abs(mn)),D.z[1]),dfc=dispFmt(s.fmt,maxAbs(steps.map(function(r){return r[1]})),D.z[1]);
    var onA=textOn(T.accent,T),onN=textOn(T.neutral,T),onG=textOn(T.neg||T.mute,T),onI=textOn(T.ink,T);
    function wser(i,col,nm,vals,c,lab,on,b){
      return '<c:ser><c:idx val="'+i+'"/><c:order val="'+i+'"/>'+txRef(ref(col,1),nm)+(c?spF(c):'<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>')+'<c:invertIfNegative val="0"/>'+(lab?dLbls({fc:lab,pos:"inEnd",c:on,b:b}):dLbls({off:1}))+
        '<c:cat>'+strRef(ref(0,X0,X1),labels)+'</c:cat><c:val>'+numRef(ref(col,X0,X1),vals,D.z[1])+'</c:val></c:ser>'}
    var hser="",hc=7;if(any(riseH))hser+=wser(4,hc++,"Highlighted rise",riseH,"accent1","\\+"+dfc,onA,1);if(any(fallH))hser+=wser(5,hc++,"Highlighted fall",fallH,"accent1","\\-"+dfc,onA,1);
    xml=chartSpace('<c:barChart><c:barDir val="col"/><c:grouping val="stacked"/><c:varyColors val="0"/>'+wser(0,3,"Base",base,null,null)+wser(1,4,"Total",tot,"tx1",wfc,onI,1)+wser(2,5,"Rise",rise,"accent2","\\+"+dfc,onN)+wser(3,6,"Fall",fall,"accent3","\\-"+dfc,onG)+hser+
      '<c:gapWidth val="55"/><c:overlap val="100"/><c:axId val="111"/><c:axId val="222"/></c:barChart>'+catAx(111,222,"b",{low:1})+valAx(222,111,"l",wfc,{grid:1,min:floor}),{});
    extra=function(aoa,zz){wcols.forEach(function(w,j){aoa[0][3+j]=w[0];w[1].forEach(function(v,i){aoa[i+1][3+j]=fin(v)?v:null;(zz[i+1]=zz[i+1]||[])[3+j]=D.z[1]})})}}
  if(!xml)return null;
  var aoa=[D.head.slice()].concat(D.rows.map(function(r){return r.slice()})),zz=aoa.map(function(r,i){return i?D.z.slice():[]});if(extra)extra(aoa,zz);
  aoa=aoa.map(function(r){var o=[];for(var j=0;j<r.length;j++)o.push(r[j]===undefined?null:r[j]);return o});
  return {xml:xml,xlsx:bookBytes([["Sheet1",sheetOf(aoa,zz)]]),type:t}}

/* ---------------- Excel: the computed numbers ---------------- */
function sheetName(s,used){var b=String(s).replace(/[\[\]:*?\/\\]/g," ").replace(/^'+|'+$/g,"").replace(/\s+/g," ").trim().slice(0,31)||"Sheet",n=b,i=2;while(used[n.toLowerCase()]){var suf=" ("+(i++)+")";n=b.slice(0,31-suf.length)+suf}used[n.toLowerCase()]=1;return n}
function xlsxNumbers(R){R=R||{};var used={},sheets=[],fs=R.findings||[],idx=[];
  fs.forEach(function(f,i){var D=f.chart&&dataOf(f.chart,f);if(!D||!D.rows.length)return;var nm=sheetName(("0"+(i+1)).slice(-2)+" "+(f.title||"Finding"),{});idx.push([i,D,nm])});
  var readme=[["Title",R.title||"Untitled report"],["Prepared by",R.by||""]].concat(R.kit&&R.kit.preparedFor?[["Prepared for",String(R.kit.preparedFor).slice(0,60)]]:[]).concat([["Date",R.date||""],["Source",R.source||""],["Rows",fin(R.rows)?R.rows:null],["Columns",fin(R.columns)?R.columns:null]]);
  if(R.filterText)readme.push(["Filter",R.filterText]);if(R.sample)readme.push(["Sample data","yes, invented"]);
  readme.push([],["Sheet","What it holds"],["KPIs","The headline numbers"]);
  var names={};sheetName("README",used);sheetName("KPIs",used);idx.forEach(function(x){x[2]=sheetName(x[2],used);names[x[0]]=x[2]});var colsName=sheetName("Columns",used);
  idx.forEach(function(x){var f=fs[x[0]];readme.push([x[2],ed(R,f).headline])});readme.push([colsName,"Every column: type, how much is filled, summary"],[],["Method",R.methodText||""],[],["Made with Skive A","Every figure was computed in the browser."]);
  sheets.push(["README",sheetOf(readme,[])]);
  var kh=[["Measure","Period","Value","Compared with","Value then","Change"]],kz=[[]];(R.kpis||[]).filter(function(k){return k&&k.name!=null}).slice(0,8).forEach(function(k){var z=cellFmt(k.fmt,[k.value].concat([k.prev,k.yoy,k.ytd,k.t12].map(function(c){return c&&(c.prev&&fin(c.prev.value)?c.prev.value:c.value)})));
    kh.push([String(k.name),String(k.period||""),fin(k.value)?durV(k.value,z):kval(k),"","",""]);kz.push([null,null,z]);
    [["prev",k.prev],["yoy",k.yoy],["ytd",k.ytd],["t12",k.t12]].forEach(function(q){var c=q[1];if(!c||!c.change)return;var then=q[0]==="ytd"||q[0]==="t12"?(c.prev&&c.prev.value):c.value,lab=q[0]==="ytd"||q[0]==="t12"?(c.prev&&c.prev.label):c.label;
      kh.push(["","","",String(lab||""),fin(then)?durV(then,z):null,String(c.change.text||"")]);kz.push([null,null,null,null,z])})});
  sheets.push(["KPIs",sheetOf(kh,kz)]);
  idx.forEach(function(x){var D=x[1],f=fs[x[0]],aoa=[[ed(R,f).headline],[],D.head].concat(D.rows),zz=[[],[],[]].concat(D.rows.map(function(){return D.z}));sheets.push([x[2],sheetOf(aoa,zz)])});
  var C=CH(),pc=[["Column","Type","Filled (%)","Summary","Total","Median","Lowest","Highest"]],pz=[[]];(R.profile||[]).forEach(function(c){var st=c.means&&c.means.split!=null?{}:c.stats||{},adds=c.agg==="sum"&&!(c.means&&!c.means.adds),z=cellFmt(c.fmt,[st.median,st.min,st.max].concat(adds?[st.sum]:[]));
    pc.push([String(c.name),c.excluded?"left out":String(c.type||""),c.n?100*c.present/c.n:null,C&&C.colSummary?(function(){try{return C.colSummary(c)}catch(e){return ""}})():"",adds&&fin(st.sum)?durV(st.sum,z):null,fin(st.median)?durV(st.median,z):null,fin(st.min)?durV(st.min,z):null,fin(st.max)?durV(st.max,z):null]);pz.push([null,null,PCT,null,z,z,z,z])});
  sheets.push([colsName,sheetOf(pc,pz)]);
  return bookBytes(sheets)}

/* ---------------- reading a company template (.pptx or .potx) ---------------- */
function fail(msg){var e=new Error(msg);e.plain=true;return e}
function zipIndex(b){var n=b.length,e=-1,i;if(n<22)throw fail("That file is not a PowerPoint file.");for(i=n-22;i>=Math.max(0,n-65557);i--)if(u32(b,i)===0x06054b50){e=i;break}
  if(e<0)throw fail("That file is not a PowerPoint file.");var cnt=u16(b,e+10),p=u32(b,e+16),out=[],tot=0;
  if(cnt===0xFFFF||p===0xFFFFFFFF)throw fail("That file is too large to read here.");if(cnt>LIM.entries)throw fail("That file has too many parts to read safely.");
  for(i=0;i<cnt;i++){if(p+46>n||u32(b,p)!==0x02014b50)throw fail("That file looks damaged.");var nl=u16(b,p+28),o={meth:u16(b,p+10),cs:u32(b,p+20),us:u32(b,p+24),lo:u32(b,p+42),name:fromUtf8(b.subarray(p+46,p+46+nl))};
    if(o.cs===0xFFFFFFFF||o.us===0xFFFFFFFF)throw fail("That file is too large to read here.");tot+=o.us;if(tot>LIM.total)throw fail("That file unpacks to more than Skive A reads safely.");out.push(o);p+=46+nl+u16(b,p+30)+u16(b,p+32)}return out}
function unzipEntry(b,o,cap){if(o.us>cap||o.cs>cap)throw fail("A part of that file is too large to read safely.");if(o.lo+30>b.length||u32(b,o.lo)!==0x04034b50)throw fail("That file looks damaged.");
  var d=o.lo+30+u16(b,o.lo+26)+u16(b,o.lo+28),raw=b.subarray(d,d+o.cs);if(o.meth===0)return raw.slice(0,Math.min(raw.length,cap));if(o.meth!==8)throw fail("That file uses a kind of compression Skive A cannot read.");
  var C=XL().CFB,inf=C.utils&&C.utils._inflateRaw;if(!inf)throw fail("Reading templates is not available here.");var r=inf(raw,o.us);r=u8(r&&r.length==null&&r[0]?r[0]:r);if(r.length>cap)throw fail("A part of that file is too large to read safely.");return r}
/* a small element tree for reading: no entities are expanded, no DTD is honored, text content is ignored */
function parseXml(s){var top={n:"#root",a:{},k:[]},st=[top],re=/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g,m,ar=/([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,am;
  /* a character reference XML 1.0 does not allow (zero, controls, surrogates, U+FFFE/FFFF, above U+10FFFF) becomes nothing, never an exception */
  function cp(n){return n===9||n===10||n===13||(n>=0x20&&n<=0xD7FF)||(n>=0xE000&&n<=0xFFFD)||(n>=0x10000&&n<=0x10FFFF)?String.fromCodePoint(n):""}
  function dec(v){return v.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#x([0-9a-f]{1,8});/gi,function(_,h){return cp(parseInt(h,16))}).replace(/&#(\d{1,10});/g,function(_,d){return cp(+d)}).replace(/&amp;/g,"&")}
  while((m=re.exec(s))){if(!m[2])continue;if(m[1]){if(st.length>1)st.pop();continue}var el={n:m[2].replace(/^.*:/,""),a:{},k:[]};ar.lastIndex=0;while((am=ar.exec(m[3])))el.a[am[1].replace(/^.*:/,am[1].indexOf("r:")===0?"r:":"")]=dec(am[2]!=null?am[2]:am[3]);
    st[st.length-1].k.push(el);if(!m[4])st.push(el);if(st.length>400)throw fail("That file is nested too deeply to read.")}return top}
function all(n,name,out){out=out||[];(n.k||[]).forEach(function(c){if(c.n===name)out.push(c);all(c,name,out)});return out}
function first(n,name){return all(n,name)[0]||null}
function resolve(base,target){if(target.charAt(0)==="/")return target.slice(1);var p=base.split("/");p.pop();target.split("/").forEach(function(s){if(s==="..")p.pop();else if(s&&s!==".")p.push(s)});return p.join("/")}
/* any error that is not one of the plain messages above (a damaged part, an engine limit) becomes a plain one */
function readTemplate(bytes){try{return readTemplate0(bytes)}catch(e){if(e&&e.plain)throw e;throw fail("That file looks damaged, so it could not be read.")}}
function readTemplate0(bytes){var b=u8(bytes);if(!b.length)throw fail("That file is empty.");if(b.length>LIM.file)throw fail("That file is larger than 60 MB. Use a smaller template.");
  var idx=zipIndex(b),by={};idx.forEach(function(o){by[o.name.replace(/^\//,"")]=o});
  function xml(p){var o=by[p];return o?parseXml(fromUtf8(unzipEntry(b,o,LIM.xml))):null}
  function relsOf(p){var r=xml(relsPath(p)),m={};if(r)all(r,"Relationship").forEach(function(x){m[x.a.Id]={type:String(x.a.Type||"").split("/").pop(),to:x.a.TargetMode==="External"?null:resolve(p,String(x.a.Target||""))}});return m}
  if(!by["ppt/presentation.xml"])throw fail("That file is not a PowerPoint presentation or template.");
  var pres=xml("ppt/presentation.xml"),pr=relsOf("ppt/presentation.xml"),mid=first(pres,"sldMasterId"),mpath=mid&&pr[mid.a["r:id"]]?pr[mid.a["r:id"]].to:"ppt/slideMasters/slideMaster1.xml";
  var sz=first(pres,"sldSz"),slideA=sz?(+sz.a.cx||SW)*(+sz.a.cy||SH):SW*SH,mr=relsOf(mpath),tpath=null,k;for(k in mr)if(mr[k].type==="theme")tpath=mr[k].to;tpath=tpath||"ppt/theme/theme1.xml";
  var th=xml(tpath),out={colors:{},fonts:{major:null,minor:null},logo:null,notes:[]};
  if(th){var cs=first(th,"clrScheme");["dk1","lt1","dk2","lt2","accent1","accent2","accent3","accent4","accent5","accent6","hlink","folHlink"].forEach(function(n){var e=cs&&first(cs,n),c=e&&e.k[0];if(!c)return;
      var v=c.n==="srgbClr"?c.a.val:c.n==="sysClr"?(c.a.lastClr||(c.a.val==="window"?"FFFFFF":"000000")):null;if(v&&/^[0-9a-f]{6}$/i.test(v))out.colors[n]="#"+v.toUpperCase()});
    ["majorFont","minorFont"].forEach(function(n){var f=first(th,n),l=f&&first(f,"latin");if(l&&l.a.typeface)out.fonts[n==="majorFont"?"major":"minor"]=String(l.a.typeface).slice(0,64)})}
  else out.notes.push("No theme was found in that file, so no colors were read.");
  /* the logo: the largest picture on the master or the title layout that is not a full-slide background */
  /* the size comes from the picture's own transform (spPr > xfrm > ext): PowerPoint 2016 and later also write <a:ext uri> blocks
     (creationId, useLocalDpi) earlier in a picture, which carry no size. A picture with no size of its own ranks last. */
  var cands=[],skipped=null;function pics(p){var x=xml(p),r=relsOf(p);if(!x)return;all(x,"pic").forEach(function(pc){var bl=first(pc,"blip"),sp=first(pc,"spPr"),xf=sp&&first(sp,"xfrm"),ext=xf&&first(xf,"ext"),id=bl&&(bl.a["r:embed"]);if(!id||!r[id]||!r[id].to)return;
    var a=ext?(+ext.a.cx||0)*(+ext.a.cy||0):0;if(!(a>0))a=0;if(a>=slideA*.5)return;cands.push({path:r[id].to,area:a})})}
  pics(mpath);for(k in mr)if(mr[k].type==="slideLayout"&&mr[k].to){var lx=xml(mr[k].to);if(lx&&lx.k[0]&&lx.k[0].a.type==="title"){pics(mr[k].to);break}}
  cands.sort(function(a,c){return c.area-a.area});
  for(var i=0;i<cands.length&&!out.logo;i++){var o=by[cands[i].path];if(!o)continue;var ext2=cands[i].path.split(".").pop().toLowerCase();
    if(/^(emf|wmf|svg|tif|tiff)$/.test(ext2)){skipped=skipped||ext2;continue}var bytes=unzipEntry(b,o,LIM.media),ty=imgType(bytes);if(ty)out.logo={bytes:bytes,type:ty};else skipped=skipped||ext2}
  if(!out.logo&&skipped)out.notes.push("The logo in that template is a "+skipped.toUpperCase()+" file, which Skive A cannot read. Add the logo as a PNG or JPEG instead.");
  return out}

var Office={pptxPictures:pptxPictures,pptxEditable:pptxEditable,potx:potx,thmx:thmx,xlsxNumbers:xlsxNumbers,readTemplate:readTemplate,notesFor:notesFor,xmlText:xmlText,
  MIME:{pptx:CT0()+"presentationml.presentation",potx:CT0()+"presentationml.template",thmx:"application/vnd.ms-officetheme",xlsx:CT.xlsx},
  _:{dataOf:dataOf,nativeChart:nativeChart,tokensOf:tokensOf,fontsOf:fontsOf,parseXml:parseXml,zipIndex:zipIndex,nLines:nLines,themeXml:themeXml,cellFmt:cellFmt,dispFmt:dispFmt,LIM:LIM}};
function CT0(){return O}
root.Office=Office;
if(typeof module!=="undefined"&&module.exports)module.exports=Office;
})(typeof self!=="undefined"?self:globalThis);
