/* Skive A folio, second edition: draws the current report as a book.
   The left page makes a pattern visible (a plate drawn by plates.js from the computed facts of one state).
   The right page makes a claim: scope, sentence, evidence, and one challenge the reader can try without losing their place.
   It reads the live report through window.__folio (app.js) and never keeps its own copy of the data. Nothing here knows a
   sample, a company or an industry: every word and mark comes from the spread's own facts.
   Text from the report and from files is set with textContent; innerHTML is used only for this file's own fixed markup,
   for plates.js output (which escapes every label) and for the Krish & Co. credit SVG (built by credit.js). */
(function(){
"use strict";
var B=window.__folio,P=window.Plates;if(!B||!document.getElementById("folio"))return;
var $=function(id){return document.getElementById(id)};
var root=$("folio"),L=$("fL"),R=$("fR"),book=$("fBook"),desk=root.querySelector(".desk");
var TYPEKEY="skive-a.folio.v1",FONTS=["Fraunces","EB Garamond","Bodoni Moda","Bitter","Manrope","Barlow Condensed"];
var S={index:1,n:0,vid:null,rep:null,flight:null,type:{font:0,weight:700,single:null},opener:null,keys:{},ov:{},tall:{},proof:{},why:{},undo:null,narrow:false,uid:0};
function motion(){try{return !B.still()&&!matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){return false}}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function btn(cls,text,fn){var b=el("button",cls,text);b.type="button";b.addEventListener("click",fn);return b}
function num(i){return String(i).padStart(2,"0")}
function cap(s){s=String(s||"");return s.charAt(0).toUpperCase()+s.slice(1)}
function svgIcon(d){var ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg");s.setAttribute("class","ic");s.setAttribute("aria-hidden","true");s.setAttribute("viewBox","0 0 24 24");
  s.setAttribute("fill","none");s.setAttribute("stroke","currentColor");s.setAttribute("stroke-linecap","round");s.setAttribute("stroke-linejoin","round");s.setAttribute("stroke-width","1.65");
  var p=document.createElementNS(ns,"path");p.setAttribute("d",d);s.appendChild(p);return s}
var PENCIL='<svg class="pencil" aria-hidden="true" viewBox="0 0 90 12" preserveAspectRatio="none"><path d="M2 10Q26 1 87 4 Q55 4 25 10" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.6"/></svg>';
var MEANING={balance:"a balance on each date",flow:"activity that adds up",ambiguous:"not yet clear",separate:"kept separate",plan:"a plan to measure against",commit:"committed, not yet spent",pending:"requested, not yet approved",
  rate:"a rate",stated:"a rate as stated",meter:"a running meter reading",offset:"minutes from an event",supply:"a source",load:"a load",unknown:"not yet placed",currency:"amounts in several currencies",id:"an identifier",status:"a stage or status"};

/* ---------- saved title style and page mode (this browser only) ---------- */
function loadType(){try{var o=JSON.parse(localStorage.getItem(TYPEKEY)||"null");if(o&&typeof o==="object"){
  if(o.font>=0&&o.font<6&&o.font===Math.floor(o.font))S.type.font=o.font;if(o.weight===700||o.weight===800)S.type.weight=o.weight;if(o.single===true||o.single===false)S.type.single=o.single}}catch(e){}}
function saveType(){try{localStorage.setItem(TYPEKEY,JSON.stringify(S.type))}catch(e){}}
function applyType(){var f=String(S.type.font),w=String(S.type.weight);root.dataset.font=f;root.dataset.weight=w;
  document.body.style.setProperty("--reader-font",'"'+FONTS[S.type.font]+'",Georgia,serif');
  document.body.style.setProperty("--reader-weight",w);
  [].forEach.call(document.querySelectorAll("dialog.fdlg"),function(d){d.dataset.font=f;d.dataset.weight=w});
  [].forEach.call(root.querySelectorAll('input[name="ffont"]'),function(r){r.checked=r.value===f});
  [].forEach.call(root.querySelectorAll('input[name="fweight"]'),function(r){r.checked=r.value===w})}
/* one page when the reader asks for it, or when two no longer fit the container (whatever the host says the window is) */
/* a phone always reads one page at a time, and has no switch for it */
function single(){return S.type.single===true||S.tiny||(S.type.single!==false&&S.narrow)}
function measure(){var w=desk.clientWidth;S.narrow=w>0&&w<760;S.tiny=w>0&&w<=400;var one=single();if(root.classList.contains("single")!==one){root.classList.toggle("single",one);return true}return false}
function modeLabel(){var b=$("fSingle"),one=single();b.setAttribute("aria-pressed",String(one));b.setAttribute("aria-label",one?"Single page, on":"Single page, off")}

/* ---------- reading the report ---------- */
function data(){return B.data()}
/* a report saved by the first edition has no spreads: the plain page shows it, and the hidden book leaves it alone */
function away(){return document.body.classList.contains("nofolio")}
function bookOf(d){return d&&d.rep&&d.rep.book||null}
function spreadAt(d,i){return d&&i>0?d.shown[i-1]:null}
function topic(f){var c=(f.cols||[]).map(function(s){return String(s||"").replace(/^ratio:/,"")}),t=c[0];
  /* a book spread is named for what it measures: the first of its columns the report reads as a measure */
  if(f.book){if(f.book.topic)return String(f.book.topic).slice(0,64);var bk=S.rep&&S.rep.book,ms=bk?(bk.decisions||[]).map(function(x){return x.field}):[],m=c.filter(function(x){return ms.indexOf(x)>=0})[0];return String(m||t||f.title||"").slice(0,48)}
  if(f.kind!=="book"&&/^(driver|mixrate|concentration|ranking|mix|crosstab)$/.test(f.kind))t=c[1]||c[0];
  return String(t||f.title||B.kind(f.kind)).slice(0,48)}
function authored(f){var a=B.adopted(f.id),b=f.book;return a&&b.states[a]?a:b.initial}
function keyOf(f){var k=S.keys[f.id];return k&&f.book.states[k]?k:authored(f)}
function stateOf(f){return f.book.states[keyOf(f)]}
function choiceFor(d,f){var bk=bookOf(d);if(!bk||!f.book)return null;var cs=bk.choices||[],c=null;
  if(f.book.ask)c=cs.filter(function(x){return x.id===f.book.ask})[0]||null;
  if(!c)c=cs.filter(function(x){return (x.free||x.blocking)&&x.status!=="confirmed"&&(f.cols||[]).indexOf(x.field)>=0})[0]||null;return c}
/* open questions that touch this spread; one that touches no column on any page is offered on the lead */
function otherChoices(d,f,main){var bk=bookOf(d);if(!bk)return [];var lead=d.shown[0]===f,on=function(x,g){return (g.cols||[]).indexOf(x.field)>=0};
  return (bk.choices||[]).filter(function(x){return x!==main&&x.status==="unresolved"&&(on(x,f)||(lead&&!d.shown.some(function(g){return on(x,g)})))})}
/* the claim, with its figure inked in the accent and underlined in pencil (text nodes only) */
/* "Jan\u2013Nov 2026" stays on one line: a range broken at its dash reads as two dates */
function words(node,t){t.split(/(\S+\u2013\S+(?: (?:19|20)\d\d)?)/).forEach(function(w,i){if(w)node.appendChild(i%2&&w.length<=16?el("span","nw",w):document.createTextNode(w))})}
function headline(node,marked){node.textContent="";var parts=String(marked||"").split("*");
  parts.forEach(function(t,i){if(!t)return;if(i%2===1&&parts.length>=3){var ink=el("em","stat-ink",t);ink.insertAdjacentHTML("beforeend",PENCIL);node.appendChild(ink)}else words(node,t)});
  node.classList.toggle("long",node.textContent.length>92)}
function edited(d,f){var e=d.view.edits&&d.view.edits[f.id];return e&&keyOf(f)===authored(f)?e:null}

/* ---------- the left page ---------- */
function plateBox(d,f){
  var bk=f.book,key=keyOf(f),st=bk.states[key],ov=S.ov[f.id]||null,r=P?P.render(f,key,ov,tallOf(f),bigOf()):null,pl=el("div","plate"+(r?"":" flat"));
  pl.style.setProperty("--stock",r?r.stock:(P&&P.STOCK[bk.plate.stock])||"#15303d");pl.dataset.fid=f.id;
  var t=el("div","ptitle");t.appendChild(el("span",null,topic(f)));pl.appendChild(t);
  pl.appendChild(el("div","pfig",st.fig||""));pl.appendChild(el("div","herocap",st.figCap||""));
  var art=el("div","art");if(r){art.innerHTML=r.svg;label(art,f,st)}pl.appendChild(art);
  var cp=P&&P.captionOf?P.captionOf(bk,key):bk.plate.caption;if(cp)pl.appendChild(el("p","key",cp));
  if(bk.local&&bk.local.layout==="illustrative")pl.appendChild(el("div","illus","Illustrative layout"));
  var alt=tableAlt(st);if(alt)pl.appendChild(alt);
  return pl}
function tallOf(f){return S.tiny?1.28:single()?1:S.tall[f.id]||1}
/* on a phone the whole drawing is shown small, so its lettering is set larger to stay readable */
function bigOf(){return S.tiny?1.3:1.14}
/* two pages: the drawing takes the room its page has, so the evidence stands as large as the claim beside it. The page is measured with the
   drawing at its usual shape and at half as tall again, and the height between is worked out from the two. */
function fitPlate(host){
  fitHero(host);if(single()||!P||!host)return;var pl=host.querySelector(".plate"),art=pl&&pl.querySelector(".art"),d=data(),f=pl&&d&&d.shown.filter(function(x){return x.id===pl.dataset.fid})[0];
  if(!art||!f||!art.firstChild)return;var key=keyOf(f),ov=S.ov[f.id]||null,a=P.render(f,key,ov,1,bigOf()),z=P.render(f,key,ov,1.5,bigOf());if(!a||!z)return;
  art.innerHTML=a.svg;var cs=getComputedStyle(pl),as=getComputedStyle(art),used=parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom)+parseFloat(as.paddingTop)+parseFloat(as.paddingBottom)+28,wd=art.clientWidth;
  [].forEach.call(pl.children,function(c){if(c===art||c.className==="tblalt")return;used+=c.offsetHeight+(parseFloat(getComputedStyle(c).marginTop)||0)});
  var room=Math.min(500,(pl.clientHeight-used)*P.W/(wd||1)),step=(z.h-a.h)/.5,t=step>1?Math.max(1,Math.min(2.5,1+(room-a.h)/step)):1;
  S.tall[f.id]=Math.round(t*100)/100;if(t>1.02){var r=P.render(f,key,ov,S.tall[f.id],bigOf());if(r)art.innerHTML=r.svg}
  label(art,f,f.book.states[key])}
function label(art,f,st){var s=art.querySelector("svg"),c=st.plate&&st.plate.as?"":f.book.plate.caption;if(s)s.setAttribute("aria-label","Drawing: "+st.text+(c?" "+c:""))}
/* the same evidence as a table, for readers who do not see the drawing */
function tableAlt(st){var tb=st.numbers&&st.numbers.table;if(!tb||!tb.rows||!tb.rows.length)return null;var w=el("div","tblalt"),t=el("table");t.appendChild(el("caption",null,"The figures in this drawing"));
  var hr=el("tr");tb.head.forEach(function(h){var th=el("th",null,h);th.scope="col";hr.appendChild(th)});var th0=el("thead");th0.appendChild(hr);t.appendChild(th0);
  var bd=el("tbody");tb.rows.slice(0,40).forEach(function(r){var tr=el("tr");r.forEach(function(c){tr.appendChild(el("td",null,c))});bd.appendChild(tr)});t.appendChild(bd);w.appendChild(t);return w}
function fitHero(box){var h=box&&box.querySelector(".pfig");if(!h)return;h.style.fontSize="";var cs=getComputedStyle(h.parentNode),room=h.parentNode.clientWidth-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0);if(!(room>0))return;
  var fs=parseFloat(getComputedStyle(h).fontSize);for(var i=0;i<14&&h.scrollWidth>room+1&&fs>26;i++){fs*=.92;h.style.fontSize=fs.toFixed(1)+"px"}}
/* the other side of the plate: how the figure was made */
function proofBox(d,f){
  var bk=f.book,st=stateOf(f),nb=bk.numbers||{},sn=st.numbers||{},p=el("div","proof");p.dataset.fid=f.id;
  var ph=el("div","caps ph");ph.appendChild(el("span",null,"The numbers"));p.appendChild(ph);
  p.appendChild(el("p","claim",st.text));
  if(nb.formula)p.appendChild(el("p","formula",nb.formula));
  if(sn.values&&sn.values.length){var ex=el("div","exact");sn.values.forEach(function(v){ex.appendChild(el("span",null,v[0]));ex.appendChild(el("b",null,v[1]))});p.appendChild(ex)}
  var tb=sn.table||nb.table;if(tb&&tb.rows&&tb.rows.length){var tw=el("div","tw"),t=el("table");tw.tabIndex=0;tw.setAttribute("role","region");tw.setAttribute("aria-label","Exact values");
    var hr=el("tr");tb.head.forEach(function(h){var th=el("th",null,h);th.scope="col";hr.appendChild(th)});var th0=el("thead");th0.appendChild(hr);t.appendChild(th0);
    var bd=el("tbody");tb.rows.forEach(function(r){var tr=el("tr");r.forEach(function(x){tr.appendChild(el("td",null,x))});bd.appendChild(tr)});t.appendChild(bd);tw.appendChild(t);p.appendChild(tw)}
  var lc=bk.local;if(lc&&lc.head&&lc.records&&lc.records.length&&lc.records[0].cells){var lw=el("div","tw recs"),lt=el("table");lw.tabIndex=0;lw.setAttribute("role","region");lw.setAttribute("aria-label","The rows as entered");
    lt.appendChild(el("caption",null,"The rows as entered"+(lc.more?", first "+lc.records.length+" of "+(lc.records.length+lc.more):"")+". Kept in this browser only."));
    var lh=el("tr");lc.head.forEach(function(h){var th=el("th",null,h);th.scope="col";lh.appendChild(th)});var lth=el("thead");lth.appendChild(lh);lt.appendChild(lth);
    var lb=el("tbody");lc.records.forEach(function(r){var tr=el("tr");r.cells.forEach(function(x){var td=el("td",null,x===""?"(blank)":x);if(x==="")td.className="blankc";tr.appendChild(td)});lb.appendChild(tr)});lt.appendChild(lb);lw.appendChild(lt);p.appendChild(lw)}
  var dl=el("dl");function row(k,v){if(v==null||v==="")return;dl.appendChild(el("dt",null,k));dl.appendChild(el("dd",null,v))}
  row("View",st.tag+(st.kind==="observed"?": every row the claim covers":st.kind==="subset"?": part of the rows, named in the claim":": computed from the rows, not observed"));
  row("Columns",nb.columns);row("Period",sn.period||nb.period||bk.scope);row("Compared with",sn.comparison||nb.comparison);row("Included",sn.included||nb.included);row("Excluded",sn.excluded||nb.excluded);
  row("Filters",nb.filters||(d.filters?"Only rows where "+d.filters:"None"));row("Blanks",nb.blanks);row("Repeated rows",nb.duplicates);row("Keep in mind",sn.caveat||nb.caveat);p.appendChild(dl);
  var pf=el("div","pf");pf.appendChild(btn("linkbtn","The matching table in the full report",function(){B.toTable(f.id)}));p.appendChild(pf);
  return p}
function leftFor(d,f){return S.proof[f.id]?proofBox(d,f):plateBox(d,f)}

/* ---------- the cover and the title page ---------- */
function leadTitle(d){var c=B.cover(),f=d.shown[0],bk=bookOf(d);if(!c.auto||!f)return c.title;var t=cap(topic(f)),dim=bk&&bk.importLine&&bk.importLine.filter(function(x){return x.edit==="dim"&&x.field})[0];
  if(/ by /.test(t))return t.replace(/[\u201c\u201d]/g,"").replace(/ by (.*)$/,function(m,x){return " by "+(/^[A-Z][a-z]/.test(x)?x.toLowerCase():x)}); /* "Value by stage" already says how it is split */
  return dim&&dim.field!==t?t+" by "+String(dim.field).toLowerCase():t}
function coverBox(d){
  var c=el("div","coverx"),f=d&&d.shown[0],top=el("div"),t=el("div","ptitle");t.appendChild(el("span",null,d&&d.sample?"Sample edition":"Skive A"));top.appendChild(t);
  var h=el("h1",null,d?leadTitle(d):"Your report");h.classList.toggle("long",h.textContent.length>30);top.appendChild(h);c.appendChild(top);
  if(f&&f.book&&P){var r=P.render(f,authored(f));if(r){var em=el("div","emblem");em.innerHTML=r.svg;var s=em.querySelector("svg");if(s)s.setAttribute("aria-hidden","true");c.appendChild(em)}}
  var foot=el("div");if(d){var lg=B.logo();if(lg){var w=el("div","plate-logo"+(lg.cls?" "+lg.cls:"")),im=el("img");im.alt="";im.src=lg.src;w.appendChild(im);foot.appendChild(w);foot.style.cssText="display:flex;flex-direction:column;align-items:center"}
    var bits=[],cv=B.cover();if(f&&f.book){if(!cv.auto)bits.push(topic(f));if(f.book.scope)bits.push(f.book.scope)}var by=String(d.view.by||"").trim();if(by)bits.push("Prepared by "+by);
    foot.appendChild(el("div","byline",bits.join(" · ")))}
  c.appendChild(foot);return c}
function thumb(f){var t=el("span","thumb");t.setAttribute("aria-hidden","true");if(f.book&&P){var r=P.render(f,authored(f));if(r){t.style.setProperty("--stock",r.stock);t.innerHTML=r.svg}}return t}
function readingPage(d){
  var a=el("article","page reading"),bk=bookOf(d);a.appendChild(el("div","ribbon","A"));
  var run=el("div","caps running");run.appendChild(el("span",null,"How this file was read"));a.appendChild(run);
  if(!d){a.appendChild(el("h2","story","Preparing the report"));a.appendChild(el("p","bodycopy","One moment."));return a}
  if(bk&&bk.importLine&&bk.importLine.length){var g=bk.grain||{};a.appendChild(el("p","gr","I found "+bk.importLine[0].text+(g.text?": "+g.text:"")+"."));
    var dec=el("div","dec");(bk.decisions||[]).slice(0,7).forEach(function(x){if(x.field==="(row)")return;var r=el("div","dc");r.appendChild(el("span","dot "+x.status));
      var m=el("span");m.appendChild(el("b",null,x.field));m.appendChild(document.createTextNode(" is read as "+(MEANING[x.kind]||x.kind)));r.appendChild(m);r.appendChild(el("span","st",x.status));
      var ev=(x.evidence||[]).join("; ");r.appendChild(el("small",null,cap(ev)+(x.alt?(ev?". ":"")+"Strongest alternative: "+(MEANING[x.alt]||x.alt):"")+"."));dec.appendChild(r)});
    if(dec.firstChild)a.appendChild(dec);
    var open=(bk.choices||[]).filter(function(x){return x.status==="unresolved"}).length;
    var vb=el("div","viewbar");vb.appendChild(btn("linkbtn strong","What are we measuring?",function(){B.openMeasure()}));if(open)vb.appendChild(el("span",null,open===1?"One question is open.":open+" questions are open."));a.appendChild(vb)}
  else a.appendChild(el("p","gr",d.rep.rows.toLocaleString("en-US")+(d.rep.rows===1?" row":" rows")+" and "+d.rep.columns+" columns."));
  var toc=el("div","toc2");d.shown.forEach(function(f,i){var b=btn("tocline",null,function(){turn(i+1,1);$("fNext").focus({preventScroll:true})});b.appendChild(thumb(f));b.appendChild(el("span",null,B.txt(f,"headline")));b.appendChild(el("span","ix",num(i+1)));toc.appendChild(b)});
  if(!d.shown.length)toc.appendChild(el("p","bodycopy",d.rep.findings&&d.rep.findings.length&&d.rep.shown?"Every finding has been removed. Open Edit to add findings back.":"Nothing stood out clearly enough to lead with."));
  a.appendChild(toc);var ft=el("div","pagefoot");ft.appendChild(el("span","fol","Skive A · Cover"));a.appendChild(ft);return a}

/* ---------- the right page ---------- */
function chip(st){var c=el("span","statechip",st.tag);c.dataset.kind=st.kind;return c}
function runningHead(a,f,st){var run=a.querySelector(".running");run.textContent="";run.appendChild(el("span",null,f.book.scope||B.kind(f.kind)));run.appendChild(chip(st))}
function ledger(box,rows,note){box.textContent="";(rows||[]).forEach(function(r){var ln=el("div","ln");ln.appendChild(el("span","lb",r[0]));if(r.length>2&&r[1])ln.appendChild(el("span","nt",r[1]));ln.appendChild(el("b",null,r[r.length-1]));box.appendChild(ln)});
  box.hidden=!box.firstChild;if(note){box.appendChild(el("p","probe",note));box.hidden=false}}
function askBox(d,f,c){
  var w=el("div","askbox");w.appendChild(el("p","q",c.question));if(c.why)w.appendChild(el("p","why",cap(String(c.why))));
  if(c.free){var fr=el("div","free"),inp=el("input");inp.type="time";inp.setAttribute("aria-label",c.question);if(typeof c.value==="string")inp.value=c.value;fr.appendChild(inp);
    fr.appendChild(btn("go",c.value?"Change":"Set",function(){if(/^\d\d:\d\d$/.test(inp.value))B.choose(c.id,inp.value);else inp.focus()}));
    if(c.value)fr.appendChild(btn("linkbtn","Clear",function(){B.choose(c.id,null)}));w.appendChild(fr)}
  else{var o=el("div","opts");o.setAttribute("role","group");o.setAttribute("aria-label",c.question);c.options.forEach(function(x){var on=c.value===x.id&&c.status!=="unresolved",b=btn("opt",null,function(){B.choose(c.id,on&&c.status==="confirmed"?null:x.id)});
      b.appendChild(el("span",null,x.label));if(x.effect)b.appendChild(el("small",null,x.effect));b.setAttribute("aria-pressed",String(on));b.dataset.role="opt:"+c.id+":"+x.id;o.appendChild(b)});w.appendChild(o)}
  if(!B.live())w.appendChild(el("p","why","Choose the file again to answer: reopened reports keep findings, not rows."));
  return w}
function controlsBox(d,f){
  var bk=f.book,box=el("div","challenge"),cur=String(keyOf(f)).split("|");
  (bk.controls||[]).forEach(function(c,ci){if(c.type==="scrub")return;var w=el("div","ctl"),g=el("div","seg");w.appendChild(el("span","cl",c.label));g.setAttribute("role","group");g.setAttribute("aria-label",c.label);
    c.options.forEach(function(o){var lab=o.label;if(c.relabel&&o.id==="aside"){var other=cur.filter(function(x,j){return j!==ci})[0];if(c.relabel[other])lab=c.relabel[other]}
      var b=btn(null,lab,function(){setControl(f,ci,o.id)});b.dataset.ci=ci;b.dataset.v=o.id;b.setAttribute("aria-pressed",String(cur[ci]===o.id));g.appendChild(b)});w.appendChild(g);box.appendChild(w)});
  if(bk.overlays){var ks=Object.keys(bk.overlays),sc=el("div","scrub ctl"),id="fScrub"+(++S.uid),sl=(bk.controls||[]).filter(function(c){return c.type==="scrub"})[0],lb=el("label","cl",sl&&sl.label||"Inspect one period");lb.htmlFor=id;sc.appendChild(lb);
    var r=el("input");r.type="range";r.id=id;r.min="0";r.max=String(ks.length-1);r.step="1";var at=ks.indexOf(S.ov[f.id]);r.value=String(at<0?ks.length-1:at);r.dataset.role="scrub";
    var say=function(){var o=bk.overlays[ks[+r.value]];r.setAttribute("aria-valuetext",o?o.probe:"")};say();
    var go=function(){S.ov[f.id]=ks[+r.value];say();refresh(f,false);speakText(bk.overlays[S.ov[f.id]].probe)};r.addEventListener("input",go);r.addEventListener("click",function(){if(!S.ov[f.id])go()});sc.appendChild(r);box.appendChild(sc)}
  var vb=el("div","viewbar");vb.dataset.role="view";box.appendChild(vb);viewBar(vb,d,f);return box}
function viewBar(vb,d,f){
  vb.textContent="";var key=keyOf(f),au=authored(f),bk=f.book,st=bk.states[key];
  if(S.ov[f.id]){vb.appendChild(btn("linkbtn","Back to the whole period",function(){delete S.ov[f.id];refresh(f,false);var r=R.querySelector("input[type=range]");if(r)r.focus({preventScroll:true})}));return}
  if(key!==au){vb.appendChild(btn("linkbtn","Restore",function(){delete S.keys[f.id];refresh(f,true);focusPressed()}));
    vb.appendChild(btn("linkbtn strong","Use this view in the report",function(){var prev=B.adopt(f.id,key);S.undo={fid:f.id,prev:prev};delete S.keys[f.id];refresh(f,false);B.say("This view is now in the report, labeled "+st.tag+".");var u=R.querySelector("[data-undo]");if(u)u.focus({preventScroll:true})}));return}
  if(S.undo&&S.undo.fid===f.id){vb.appendChild(el("span",null,au!==bk.initial?"In the report as "+st.tag+".":"Back to the observed view."));
    var u=btn("linkbtn","Undo",function(){var x=S.undo;S.undo=null;B.adopt(f.id,x.prev);refresh(f,true);focusPressed()});u.dataset.undo="1";vb.appendChild(u);return}
  if(au!==bk.initial){vb.appendChild(el("span",null,"The report uses this view, labeled "+st.tag+"."));vb.appendChild(btn("linkbtn","Back to the observed view",function(){var prev=B.adopt(f.id,null);S.undo={fid:f.id,prev:prev};refresh(f,true)}))}}
function focusPressed(){var b=R.querySelector('.seg [aria-pressed="true"]');if(b)b.focus({preventScroll:true})}
function page(d,i){
  var f=spreadAt(d,i),a=el("article","page");
  if(!f){a.appendChild(el("div","ribbon","00"));a.appendChild(el("div","caps running","Nothing here yet"));a.appendChild(el("h2","story","Preparing the report"));return a}
  a.dataset.fid=f.id;a.appendChild(el("div","ribbon",num(i)));a.appendChild(el("div","caps running"));
  var hd=el("h2","story");hd.tabIndex=-1;a.appendChild(hd);a.appendChild(el("p","bodycopy"));
  if(d.view.flags&&d.view.flags[f.id])a.appendChild(el("p","flagx","Check this: the figures changed since the last edition, and this wording was carried over."));
  if(single()){var ip=el("div","inplate");ip.appendChild(leftFor(d,f));a.appendChild(ip)}
  var c=choiceFor(d,f);if(c)a.appendChild(askBox(d,f,c));
  var lg=el("div","ledger"),hasCtl=(f.book.controls&&f.book.controls.length)||f.book.overlays||B.adopted(f.id);
  if(!single())a.appendChild(lg);if(hasCtl)a.appendChild(controlsBox(d,f));if(single())a.appendChild(lg); /* one page reads scope, claim, plate, action, evidence */
  var oth=otherChoices(d,f,c);if(oth.length){var pr=el("div","pinrow");oth.slice(0,2).forEach(function(x){pr.appendChild(btn("linkbtn",x.question,function(){B.openMeasure(x.id)}))});a.appendChild(pr)}
  var q=f.book.pin||f.book.carry;if(q){var pn=el("div","pinrow");a.appendChild(pn);pinRow(pn,q)}
  var wn=el("div","whynote");wn.hidden=!S.why[f.id];wn.id="fWhy"+i;var w=f.book.why||{};
  [["Why this leads",w.reason],["The nearest alternative",w.alternative],["Its limit",w.limit],["What would change it",w.invalid]].forEach(function(x){if(!x[1])return;var p=el("p");p.appendChild(el("b",null,x[0]+". "));p.appendChild(document.createTextNode(x[1]));wn.appendChild(p)});
  var ft=el("div","pagefoot"),sb=btn("linkbtn strong",S.proof[f.id]?"Back to the drawing":"Show the numbers",function(){flip(f)});sb.dataset.role="numbers";sb.setAttribute("aria-pressed",String(!!S.proof[f.id]));ft.appendChild(sb);
  if(wn.firstChild){var wb=btn("linkbtn","Why this finding?",function(){S.why[f.id]=!S.why[f.id];wn.hidden=!S.why[f.id];wb.setAttribute("aria-expanded",String(!wn.hidden))});wb.dataset.role="why";wb.setAttribute("aria-expanded",String(!wn.hidden));wb.setAttribute("aria-controls",wn.id);ft.appendChild(wb)}
  ft.appendChild(el("span","fol","Skive A · "+num(i)));a.appendChild(ft);if(wn.firstChild)a.appendChild(wn);
  write(a,d,f);return a}
function pinRow(pn,q){pn.textContent="";var on=B.pinned(q);pn.appendChild(el("span",null,on?"Pinned for the next edition: "+q:"For the next edition: "+q));
  var b=btn("linkbtn",on?"Unpin":"Pin this question",function(){B.pin(q,!on);pinRow(pn,q);B.say(on?"Unpinned.":"Pinned for the next edition.");var nb=pn.querySelector("button");if(nb)nb.focus({preventScroll:true})});b.dataset.role="pin";pn.appendChild(b)}
/* the words of one state: sentence, deck, evidence. The reader's own wording stays on the view it was written for. */
function write(a,d,f){
  var st=stateOf(f),e=edited(d,f),ov=S.ov[f.id]&&f.book.overlays?f.book.overlays[S.ov[f.id]]:null;
  runningHead(a,f,st);var h=a.querySelector(".story");if(e&&e.headline){h.textContent=e.headline;h.classList.toggle("long",e.headline.length>92)}else headline(h,st.head||st.text);
  a.querySelector(".bodycopy").textContent=e&&e.detail?e.detail:st.deck||"";
  var lg=a.querySelector(".ledger");if(ov)ledger(lg,ov.rows,ov.note);else ledger(lg,st.ledger);
  var vb=a.querySelector('[data-role="view"]');if(vb)viewBar(vb,d,f);var cur=String(keyOf(f)).split("|");
  [].forEach.call(a.querySelectorAll(".seg button"),function(b){b.setAttribute("aria-pressed",String(cur[+b.dataset.ci]===b.dataset.v))})}

/* ---------- changing the view in place ---------- */
function setControl(f,ci,val){
  var bk=f.book,init=String(bk.initial).split("|"),next=String(keyOf(f)).split("|");next[ci]=val;
  if(bk.exclusive)next=next.map(function(v,j){return j===ci?v:init[j]});
  var k=next.join("|");if(!bk.states[k]){next=init.slice();next[ci]=val;k=next.join("|")}
  if(!bk.states[k])return;S.keys[f.id]=k;delete S.ov[f.id];if(S.undo&&S.undo.fid===f.id)S.undo=null;refresh(f,true)}
function snap(e){return {tr:e.style.transform||"",op:e.getAttribute("opacity")||"1",fill:e.getAttribute("fill")||"none",st:e.getAttribute("stroke")||"none",x:+e.getAttribute("x")||0,y:+e.getAttribute("y")||0,w:+e.getAttribute("width")||0,h:+e.getAttribute("height")||0,r:e.tagName==="rect"}}
/* swap the drawing and animate only the marks that changed (250 to 400 ms); reduced motion gets the new drawing at once */
function redraw(art,svg,anim){
  var old={};if(anim)[].forEach.call(art.querySelectorAll("[data-k]"),function(e){old[e.getAttribute("data-k")]=snap(e)});
  art.innerHTML=svg;if(!anim)return;var ease={duration:340,easing:"cubic-bezier(.3,.7,.2,1)"};
  [].forEach.call(art.querySelectorAll("[data-k]"),function(e){var o=old[e.getAttribute("data-k")],n=snap(e);
    try{if(!o){e.animate([{opacity:0},{opacity:n.op}],{duration:300,easing:"ease-out"});return}
      if(o.tr&&n.tr){if(o.tr!==n.tr)e.animate([{transform:o.tr},{transform:n.tr}],ease);return}
      if(n.r&&o.r&&n.w>0&&n.h>0&&(o.x!==n.x||o.y!==n.y||o.w!==n.w||o.h!==n.h)){e.style.transformBox="fill-box";e.style.transformOrigin="0 0";
        e.animate([{transform:"translate("+(o.x-n.x)+"px,"+(o.y-n.y)+"px) scale("+(o.w/n.w||.001)+","+(o.h/n.h||.001)+")"},{transform:"none"}],ease);return}
      if(o.op!==n.op||o.fill!==n.fill||o.st!==n.st)e.animate([{opacity:o.op},{opacity:n.op}],{duration:280,easing:"ease-out"})}catch(x){}})}
function refresh(f,announce){
  var d=data();if(!d)return;var st=stateOf(f),a=R.querySelector(".page");if(!a||a.dataset.fid!==f.id)return;
  write(a,d,f);
  var host=single()?a.querySelector(".inplate"):L,pl=host&&host.querySelector(".plate"),pf=host&&host.querySelector(".proof");
  if(pl){var r=P?P.render(f,keyOf(f),S.ov[f.id]||null,tallOf(f),bigOf()):null,art=pl.querySelector(".art");if(r&&art){redraw(art,r.svg,motion()&&announce);label(art,f,st)}
    pl.querySelector(".pfig").textContent=st.fig||"";pl.querySelector(".herocap").textContent=st.figCap||"";fitHero(pl);
    var oa=pl.querySelector(".tblalt"),na=tableAlt(st);if(oa)oa.remove();if(na)pl.appendChild(na)}
  else if(pf&&host)host.replaceChildren(proofBox(d,f));
  if(announce)speakText(st.tag+". "+st.text)}
/* Show the numbers: the plate turns over where it lies; the claim stays in view */
function flip(f){
  var d=data();if(!d)return;S.proof[f.id]=!S.proof[f.id];var on=S.proof[f.id],a=R.querySelector(".page"),host=single()?a&&a.querySelector(".inplate"):L;if(!host)return;
  var b=a&&a.querySelector('[data-role="numbers"]');if(b){b.textContent=on?"Back to the drawing":"Show the numbers";b.setAttribute("aria-pressed",String(on))}
  function put(){host.replaceChildren(leftFor(d,f));fitPlate(host)}
  if(!motion()||single()){put()}else{var out=host.animate([{transform:"perspective(2600px) rotateY(0)"},{transform:"perspective(2600px) rotateY(-88deg)"}],{duration:170,easing:"ease-in"});
    out.onfinish=function(){put();host.animate([{transform:"perspective(2600px) rotateY(88deg)"},{transform:"perspective(2600px) rotateY(0)"}],{duration:190,easing:"ease-out"})}}
  speakText(on?"The numbers behind this claim.":"The drawing.")}

/* ---------- drawing the spread ---------- */
function build(d,i){var f=spreadAt(d,i);if(!f)return {left:coverBox(d),right:readingPage(d)};return {left:single()?null:leftFor(d,f),right:page(d,i)}}
function place(b){if(single()&&b.left){var ip=el("div","inplate");ip.appendChild(b.left);b.right.insertBefore(ip,b.right.children[2]||null);b.left=null}return b}
function spread(){var d=data();S.n=d?d.shown.length:0;if(S.index>S.n)S.index=S.n;if(S.index<0)S.index=0;
  var b=place(build(d,S.index));if(b.left)L.replaceChildren(b.left);else L.replaceChildren();R.replaceChildren(b.right);fitPlate(single()?R:L);B.prune();chrome(d)}
function chrome(d){var n=S.n,pos=$("fPos");pos.textContent="";pos.appendChild(document.createTextNode(S.index?num(S.index):"Cover"));if(S.index)pos.appendChild(el("span",null,"/ "+num(n)));
  $("fPrev").disabled=S.index<=0;$("fNext").disabled=S.index>=n;$("fCorner").hidden=S.index>=n||single();
  $("fIntro").hidden=!(d&&d.sample);pitch(d);$("fSampleTag").hidden=!(d&&d.sample);$("fSrcL").textContent=d&&d.sample?"Sample data":"Source notes";modeLabel();readLine(d)}
/* what this page is for, said once above the sample, with one tap to the sample nearest the visitor's own sheet */
function pitch(d){var box=$("fPitch"),on=!!(d&&d.sample),t=$("fTry");box.hidden=!on;root.classList.toggle("sampling",on);if(!on)return;
  if(!t.firstChild)B.samples().forEach(function(x){var b=btn("chipb",x.label,function(){if(b.getAttribute("aria-pressed")!=="true")B.openSample(x.id)});b.dataset.id=x.id;t.appendChild(b)});
  [].forEach.call(t.children,function(b){b.setAttribute("aria-pressed",String(b.dataset.id===(d.view.sampleId||"tea")))})}
/* how the file was read, in one line; each part opens the place to change it */
function readLine(d){var box=$("fRead"),bk=bookOf(d);box.textContent="";if(!bk||!bk.importLine||!bk.importLine.length){box.hidden=true;return}box.hidden=false;
  box.appendChild(el("span","lab","Read as"));bk.importLine.forEach(function(x,i){if(i)box.appendChild(el("span","sep","·"));var b=btn(null,x.text,function(){B.openMeasure(x.field||x.edit)});b.setAttribute("aria-label","Change how this was read: "+x.text);box.appendChild(b)});
  var open=(bk.choices||[]).filter(function(x){return x.status==="unresolved"}),stale=bk.stale||[];
  if(open.length)box.appendChild(btn("open",open.length===1?"1 open question":open.length+" open questions",function(){B.openMeasure(open[0].id)}));
  if(stale.length)box.appendChild(btn("open",stale.length===1?"1 earlier answer needs a look":stale.length+" earlier answers need a look",function(){B.openMeasure()}))}
function speakText(t){var s=$("fSpoken");s.textContent="";setTimeout(function(){s.textContent=t},30)}
function speak(){var d=data(),f=spreadAt(d,S.index);if(!d)return;speakText(f?"Page "+S.index+" of "+S.n+". "+stateOf(f).tag+". "+B.txt(f,"headline"):"Cover. How this file was read, and the contents.")}

/* ---------- the opening: a new report arrives as a closed book, and its cover opens on page one ---------- */
function reveal(d){
  if(!motion()||S.index!==1||!R.firstChild)return;
  var one=single(),r=book.getBoundingClientRect(),vh=window.innerHeight;
  if(r.top>vh*.4||r.top<0){var st=root.querySelector(".stage");try{st.scrollIntoView({block:"start",behavior:"instant"})}catch(e){}r=book.getBoundingClientRect()}
  var h=one?Math.min(book.offsetHeight,Math.max(380,Math.min(560,vh-Math.max(0,r.top)-24))):book.offsetHeight,ms=2350,at=.44,ease="cubic-bezier(.45,.05,.2,1)",A=[];
  var node=el("div","leaf opening"+(one?" one":"")),front=el("div","flap front");node.inert=true;node.setAttribute("aria-hidden","true");node.style.height=h+"px";
  front.appendChild(coverBox(d));node.appendChild(front);
  if(!one){var rev=el("div","flap reverse");rev.appendChild(leftFor(d,spreadAt(d,S.index)));node.appendChild(rev);L.style.visibility="hidden"}
  book.appendChild(node);var bind=book.querySelector(".binding"),wide0="inset(-20px -60px -90px -60px)",shut=one?"inset(-20px -60px "+(book.offsetHeight-h)+"px -60px)":"inset(-20px -60px -90px 50%)";
  function go(e,k){var a=e.animate(k,{duration:ms,easing:"linear",fill:"both"});A.push(a);return a}
  go(book,one?[{opacity:0,transform:"translateY(26px)"},{opacity:1,transform:"none",offset:.16},{opacity:1,transform:"none"}]:
    [{opacity:0,transform:"translate(-25%,26px)",easing:"ease-out"},{opacity:1,transform:"translate(-25%,0)",offset:.16},{opacity:1,transform:"translate(-25%,0)",offset:at,easing:ease},{opacity:1,transform:"translate(0,0)",offset:.94},{opacity:1,transform:"translate(0,0)"}]);
  go(bind,[{clipPath:shut},{clipPath:shut,offset:one?at:.7,easing:one?ease:"ease-out"},{clipPath:wide0,offset:one?.8:.9},{clipPath:wide0}]);
  if(one)go(R,[{clipPath:shut},{clipPath:shut,offset:at,easing:ease},{clipPath:wide0,offset:.8},{clipPath:wide0}]);
  var last=go(node,one?[{transform:"rotateY(0)",opacity:1},{transform:"rotateY(0)",opacity:1,offset:at,easing:ease},{transform:"rotateY(-78deg)",opacity:1,offset:.86},{transform:"rotateY(-96deg)",opacity:0}]:
    [{transform:"rotateY(0)"},{transform:"rotateY(0)",offset:at,easing:ease},{transform:"rotateY(-180deg)",offset:.96},{transform:"rotateY(-180deg)"}]);
  function end(){if(S.show!==end)return;S.show=null;A.forEach(function(a){a.cancel()});node.remove();L.style.visibility="";document.removeEventListener("pointerdown",end,true);document.removeEventListener("keydown",end,true);fanIn(R.firstChild)}
  S.show=end;last.onfinish=end;document.addEventListener("pointerdown",end,true);document.addEventListener("keydown",end,true)}

/* ---------- turning pages ---------- */
function finishFlight(){if(S.show)S.show();var f=S.flight;if(!f)return;S.flight=null;try{f.anims.forEach(function(x){x.cancel()})}catch(e){}
  if(f.back){R.replaceChildren(f.front)}else{L.replaceChildren(f.rev)}
  f.node.remove();f.shade.remove();book.style.minHeight="";fitPlate(L);B.prune()}
function fanIn(a){if(!motion()||!a||!a.querySelector)return;var ln=a.querySelector(".pencil");if(ln)ln.animate([{clipPath:"inset(-20% 100% -20% 0)"},{clipPath:"inset(-20% -10% -20% -10%)"}],{duration:420,delay:120,easing:"ease-out",fill:"backwards"})}
function turn(next,dir){
  if(away())return;finishFlight();var d=data();if(!d)return;next=Math.max(0,Math.min(S.n,next));if(next===S.index)return;
  var back=dir<0;S.index=next;S.undo=null;chrome(d);speak();
  if(!motion()||single()){spread();if(single()){var r=book.getBoundingClientRect();if(r.top<0)try{book.scrollIntoView({block:"start",behavior:"auto"})}catch(e){}}
    if(motion())[L,R].forEach(function(e){e.animate([{opacity:.25,transform:"translateX("+(back?-10:10)+"px)"},{opacity:1,transform:"none"}],{duration:300,easing:"cubic-bezier(.22,.67,.24,1)"})});fanIn(R.firstChild);return}
  var node=el("div","leaf"),shade=el("div","cast"+(back?" back":"")),front=el("div","flap front"),rev=el("div","flap reverse");front.inert=true;rev.inert=true;
  var nb=build(d,S.index),newPage=nb.right,newPlate=nb.left,oldPage=R.firstChild,oldPlate=L.firstChild,flight={node:node,shade:shade,back:back,anims:[]};
  book.style.minHeight=book.offsetHeight+"px";
  if(back){front.appendChild(newPage);if(oldPlate)rev.appendChild(oldPlate);L.replaceChildren(newPlate);flight.front=newPage}
  else{if(oldPage)front.appendChild(oldPage);rev.appendChild(newPlate);R.replaceChildren(newPage);flight.rev=newPlate}
  front.appendChild(el("div","fall"));rev.appendChild(el("div","fall"));node.appendChild(front);node.appendChild(rev);book.appendChild(shade);book.appendChild(node);
  fitPlate(back?L:rev);B.prune();
  var opts={duration:760,easing:"cubic-bezier(.35,.05,.18,.97)",direction:back?"reverse":"normal",fill:"both"};
  var sweep=node.animate([{transform:"rotateY(0deg)"},{transform:"rotateY(-47deg) skewY(-1.5deg)",offset:.32},{transform:"rotateY(-100deg) skewY(-2deg)",offset:.52},{transform:"rotateY(-158deg) skewY(-1deg)",offset:.79},{transform:"rotateY(-180deg)"}],opts);
  flight.anims.push(sweep);[].forEach.call(node.querySelectorAll(".fall"),function(x){flight.anims.push(x.animate([{opacity:0},{opacity:1,offset:.49},{opacity:0}],opts))});
  flight.anims.push(shade.animate([{opacity:.08},{opacity:.81,offset:.33},{opacity:0}],{duration:760,easing:opts.easing,fill:"both"}));
  S.flight=flight;if(!back)fanIn(newPage);
  sweep.onfinish=function(){if(S.flight===flight){finishFlight();if(back)fanIn(R.firstChild)}}}

/* ---------- updates from app.js ---------- */
var textT=null;
function update(kind){
  var d=data();
  if(kind==="text"){clearTimeout(textT);textT=setTimeout(function(){if(!S.flight)keep(spread)},250);return}
  if(kind==="theme"){root.style.setProperty("--red",B.tok().accent);return}
  finishFlight();var fresh=false;
  if(d){if(d.view.id!==S.vid){fresh=S.vid!=null;S.vid=d.view.id;S.index=d.shown.length?1:0;S.keys={};S.ov={};S.tall={};S.proof={};S.why={};S.undo=null}S.rep=d.rep}
  root.style.setProperty("--red",B.tok().accent);measure();keep(spread);dock();if(fresh&&!away())reveal(d)}
/* redraw without losing the reader's place: the focused control is found again by its role */
function keep(fn){if(away())return;var a=document.activeElement,sel=null,had=!!(a&&R.contains(a));if(had){sel=a.dataset.role?'[data-role="'+a.dataset.role+'"]':a.dataset.v!=null?'.seg button[data-ci="'+a.dataset.ci+'"][data-v="'+a.dataset.v+'"]':null}
  fn();if(!had)return;var n=null;if(sel)try{n=R.querySelector(sel)}catch(e){}if(!n)n=R.querySelector(".story");if(n)try{n.focus({preventScroll:true})}catch(e){}}

/* ---------- dialogs ---------- */
function openDlg(id,from){var dl=$(id);B.close();S.opener=from||document.activeElement;try{dl.showModal()}catch(e){dl.setAttribute("open","")}dl.scrollTop=0}
function closeDlg(){B.close()}
[].forEach.call(document.querySelectorAll("dialog.fdlg"),function(dl){dl.addEventListener("close",function(){var o=S.opener;S.opener=null;if(o&&o.isConnected&&o.focus)try{o.focus({preventScroll:true})}catch(e){}})});
function openContents(){var d=data(),box=$("fTocList");box.textContent="";
  function row(i,name,sub,f){var b=el("button","tocrow");b.type="button";if(i===S.index)b.setAttribute("aria-current","page");
    if(f)b.appendChild(thumb(f));else b.appendChild(el("span","idx","A"));var nm=el("span","nm",name);if(sub)nm.appendChild(el("small",null,sub));b.appendChild(nm);
    b.appendChild(svgIcon("M2 12H21M13 5l8 7-8 7"));b.addEventListener("click",function(){closeDlg();S.opener=null;turn(i,i>S.index?1:-1);$("fNext").focus({preventScroll:true})});box.appendChild(b)}
  if(d){row(0,"Cover","How this file was read",null);d.shown.forEach(function(f,i){row(i+1,num(i+1)+" · "+cap(topic(f)),B.txt(f,"headline"),f)})}
  if(!d||!d.shown.length)box.appendChild(el("p",null,"There are no findings in this report yet."));
  var more=d&&d.rep.findings?d.rep.findings.length-d.shown.length:0;if(more>0)box.appendChild(el("p","small",more+(more===1?" more finding is":" more findings are")+" kept out of the book. Open Edit to bring one in."));
  openDlg("fContents",$("fToc"))}
function credit(){var box=$("fCredit"),Wg=window.Credit;if(!box||box.querySelector(".wa")||!Wg||typeof Wg.svg!=="function")return;
  var w=el("span","wa");try{w.innerHTML=Wg.svg("full",{width:96})}catch(e){w.textContent="Krish & Co."}box.appendChild(w)}
var relIn=null;
function pickRelated(){if(!relIn){relIn=el("input");relIn.type="file";relIn.accept=".csv,.tsv,.txt,.xlsx,.xls,.ods";relIn.hidden=true;relIn.setAttribute("aria-hidden","true");relIn.tabIndex=-1;document.body.appendChild(relIn);
    relIn.addEventListener("change",function(){var f=relIn.files&&relIn.files[0];relIn.value="";if(f){closeDlg();S.opener=null;B.relate(f)}})}relIn.click()}
function openSource(){var d=data(),b=$("fSrcBody");b.textContent="";$("fSourceH").textContent=d&&d.sample?"Sample data":"Source notes";
  if(!d){b.appendChild(el("p",null,"The report is still being prepared."));openDlg("fSource",$("fSrc"));return}
  var r=d.rep,bk=bookOf(d),rows=r.filtered&&r.filtered.of?r.rows.toLocaleString("en-US")+" of "+r.filtered.of.toLocaleString("en-US")+" rows":r.rows.toLocaleString("en-US")+(r.rows===1?" row":" rows");
  var pr=el("div","proofs");pr.appendChild(el("b",null,rows));pr.appendChild(el("span","note",(d.sample?"Invented sample data · ":"")+(d.view.source||"")+" · "+r.columns+(r.columns===1?" column":" columns")+(d.view.rowsNote?" · "+d.view.rowsNote:"")+" · Prepared "+d.view.date));
  if(d.filters)pr.appendChild(el("span","note","Only rows where "+d.filters));b.appendChild(pr);
  function sec(title){var n=el("div","section-note");n.appendChild(el("b",null,title));b.appendChild(n);return n}
  if(bk){var mn0=sec("What the columns mean"),ul0=el("ul");(bk.decisions||[]).forEach(function(x){ul0.appendChild(el("li",x.status==="unresolved"?"warn":null,(x.field==="(row)"?"Each row":"“"+x.field+"”")+": "+(x.field==="(row)"?x.kind:(MEANING[x.kind]||x.kind))+" ("+x.status+(x.evidence&&x.evidence.length?"; "+x.evidence.join("; "):"")+")."))});mn0.appendChild(ul0);
    var cb0=el("button","linkish","What are we measuring?");cb0.type="button";cb0.addEventListener("click",function(){S.opener=null;B.openMeasure()});mn0.appendChild(cb0);
    if(bk.rejected&&bk.rejected.length){var rj=sec("What this report does not say"),ul1=el("ul");bk.rejected.slice(0,8).forEach(function(x){ul1.appendChild(el("li",null,x.claim+(/[.!?]["\u201d)]?$/.test(x.claim)?" ":". ")+x.reason))});rj.appendChild(ul1)}
    var rel=sec("Related tables");(d.rep.related||[]).forEach(function(x){rel.appendChild(el("p",null,(x.name||"A second table")+": checked against this one by its keys, never joined silently."))});
    if(B.live()){var rb=el("button","linkish","Check a second table against this one");rb.type="button";rb.addEventListener("click",pickRelated);rel.appendChild(rb)}else rel.appendChild(el("p",null,"Choose the file again to check a second table against it."))}
  var rl=B.readLine();if(rl){var rn=sec("How we read your file");rn.appendChild(el("p",null,rl));
    if(B.canRead()){var cb=el("button","linkish","Change how it was read");cb.type="button";cb.addEventListener("click",function(){S.opener=null;B.openRead()});rn.appendChild(cb)}}
  var q=B.quality();if(q.length){var qn=sec("Data quality"),ul=el("ul");q.forEach(function(x){ul.appendChild(el("li",x.level==="warn"?"warn":null,x.text))});qn.appendChild(ul)}
  sec("Method").appendChild(el("p",null,B.method()));
  var a=el("a","fullref","The full report, with the numbers behind every drawing");a.href="#paper";a.addEventListener("click",toFull);b.appendChild(a);
  openDlg("fSource",$("fSrc"))}
function openEditPage(){var d=data(),f=spreadAt(d,S.index);if(!d)return;
  var cover=S.index===0||!f;$("fTtlRow").hidden=!cover;$("fTtl").value=d.view.title||"";
  $("fEditKick").textContent=f?"Page "+num(S.index)+" · "+cap(topic(f)):"Cover";$("fEditSaid").textContent="";
  [$("fHead"),$("fDet")].forEach(function(t){t.closest("label").hidden=!f;t.disabled=!f});$("fReset").hidden=!f;
  if(f){$("fHead").value=B.txt(f,"headline");$("fDet").value=B.txt(f,"detail");$("fEditPage")._fid=f.id;$("fReset").hidden=!(d.view.edits&&d.view.edits[f.id])}else $("fEditPage")._fid=null;
  openDlg("fEditPage",$("fText"));setTimeout(function(){var t=cover?$("fTtl"):$("fHead");try{t.focus()}catch(e){}},30)}
$("fEditForm").addEventListener("submit",function(e){e.preventDefault();var d=data();if(!d)return;var id=$("fEditPage")._fid,said=$("fEditSaid");
  var h=$("fHead").value.replace(/\s+/g," ").trim(),t=$("fTtl").value.replace(/\s+/g," ").trim();
  if(id&&!h){said.textContent="The headline cannot be empty. Use Back to the computed text to undo your wording.";$("fHead").focus();return}
  if(!$("fTtlRow").hidden&&t&&t!==d.view.title)B.setTitle(t);
  if(id){var chk=B.setText(id,h,$("fDet").value);closeDlg();B.say(chk&&chk.ok===false?"Saved as your wording. "+chk.text:"Changes applied.")}else{closeDlg();B.say("Changes applied.")}});
$("fReset").addEventListener("click",function(){var id=$("fEditPage")._fid;if(!id)return;B.setText(id,null,null);closeDlg();B.say("Back to the computed text.")});
function toFull(e){if(e)e.preventDefault();closeDlg();S.opener=null;var p=$("paper");if(!p)return;try{p.scrollIntoView({behavior:motion()?"smooth":"auto",block:"start"})}catch(x){p.scrollIntoView()}
  var t=$("title");if(t)setTimeout(function(){try{t.focus({preventScroll:true})}catch(x){}},motion()?450:0)}

/* ---------- the edit tray ---------- */
function tray(open){var t=$("fTray"),b=$("fEdit");if(open==null)open=t.hidden;t.hidden=!open;b.setAttribute("aria-expanded",String(open));
  if(open){if(motion())t.animate([{opacity:0,transform:"translateY(-6px)"},{opacity:1,transform:"none"}],{duration:260});$("fMeasure").focus({preventScroll:true})}
  else b.focus({preventScroll:true})}
root.querySelector(".type-press").addEventListener("change",function(e){var r=e.target;if(!r.checked)return;
  if(r.name==="ffont")S.type.font=+r.value;else if(r.name==="fweight")S.type.weight=+r.value;else return;
  finishFlight();saveType();applyType();var fam=FONTS[S.type.font],w=S.type.weight;
  B.say(fam+" "+(w===800?"Extra Bold":"Bold")+" titles.");
  try{if(document.fonts&&document.fonts.load)document.fonts.load(w+" 40px \""+fam+"\"").then(function(){fitHero(L)},function(){})}catch(x){}});

/* ---------- wiring ---------- */
function click(id,fn){$(id).addEventListener("click",fn)}
function fwd(id){var b=$(id);if(b)b.click()}
click("fMine",function(){fwd("pick")});click("fPasteTop",function(){fwd("pasteBtn")});
click("fNew",function(){fwd("dNew")});
click("fAsk",function(){fwd("dAI")});
click("fExport",function(){fwd("dExport")});
click("fEdit",function(){tray()});click("fDone",function(){tray(false)});
click("fText",openEditPage);click("fMeasure",function(){B.openMeasure()});
click("fSettings",function(){fwd("dEdit")});
click("fBrand",function(){fwd("eBrand")});
click("fLogo",function(){fwd("tryLogo")});
click("fKeep",function(){var c=$("clone");if(!c)return;c.hidden=false;try{c.scrollIntoView({behavior:"instant",block:"start"})}catch(e){c.scrollIntoView()}var h=$("cloneH");if(h){h.tabIndex=-1;h.focus({preventScroll:true})}});
click("fSingle",function(){finishFlight();var want=!single();S.type.single=want===S.narrow?null:want;saveType();measure();keep(spread);B.say(single()?"Single page.":"Two pages.");$("fSingle").focus({preventScroll:true})});
click("fPrev",function(){turn(S.index-1,-1)});click("fNext",function(){turn(S.index+1,1)});click("fCorner",function(){turn(S.index+1,1)});
click("fToc",openContents);click("fSrc",openSource);
click("fFullLink",toFull);click("fTocFull",toFull);
document.addEventListener("keydown",function(e){
  if(away()||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;if(document.querySelector("dialog[open]"))return;
  if(e.key==="Escape"&&!$("fTray").hidden&&root.contains(document.activeElement)){tray(false);return}
  /* Escape turns the plate back to the drawing, and the reader stays on the control that turned it */
  if(e.key==="Escape"){var dE=data(),fE=dE&&dE.shown[S.index-1];if(fE&&S.proof[fE.id]&&(document.activeElement===document.body||root.contains(document.activeElement))){e.preventDefault();flip(fE);var nb=R.querySelector('[data-role="numbers"]');if(nb)nb.focus({preventScroll:true})}return}
  if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;var a=document.activeElement;
  if(a&&a!==document.body&&!root.contains(a))return;
  if(a&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.isContentEditable||/slider|radio/.test(a.getAttribute("role")||"")))return;
  var r=book.getBoundingClientRect();if(r.bottom<0||r.top>window.innerHeight)return;
  e.preventDefault();turn(S.index+(e.key==="ArrowRight"?1:-1),e.key==="ArrowRight"?1:-1)});
var t0=null;
book.addEventListener("touchstart",function(e){var p=e.touches[0];t0=e.touches.length===1&&!(e.target.closest&&e.target.closest("input,button,a,table,.tw"))?[p.clientX,p.clientY]:null},{passive:true});
book.addEventListener("touchend",function(e){if(!t0)return;var p=e.changedTouches[0],dx=p.clientX-t0[0],dy=p.clientY-t0[1];t0=null;if(Math.abs(dx)>48&&Math.abs(dx)>1.6*Math.abs(dy))turn(S.index+(dx<0?1:-1),dx<0?1:-1)},{passive:true});
/* the floating dock duplicates the toolbar, so it waits until the folio has scrolled away */
function dock(){var r=desk.getBoundingClientRect();document.body.classList.toggle("fdesk-in",r.height>0&&r.bottom>0&&r.top<window.innerHeight*.65)}
var dkT=0;window.addEventListener("scroll",function(){if(dkT)return;dkT=setTimeout(function(){dkT=0;dock()},120)},{passive:true});
if("IntersectionObserver" in window){new IntersectionObserver(function(){dock()},{threshold:0,rootMargin:"0px 0px -35% 0px"}).observe(desk)}
var rzT=null,lastW=0;
if("ResizeObserver" in window)new ResizeObserver(function(){var w=desk.clientWidth;if(w===lastW)return;lastW=w;if(S.show)S.show();clearTimeout(rzT);rzT=setTimeout(function(){if(S.flight)return;if(measure())keep(spread);else fitPlate(single()?R:L);modeLabel()},90)}).observe(desk);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){if(!S.flight)fitPlate(single()?R:L)},function(){});

loadType();applyType();credit();measure();
window.Folio={update:update,turn:function(i){turn(i,i>S.index?1:-1)},index:function(){return S.index},
  /* for tests: the state on screen for one spread, and the page mode */
  state:function(fid){var d=data(),f=d&&d.shown.filter(function(x){return x.id===fid})[0];return f&&f.book?keyOf(f):null},single:single};
B.on();
})();
