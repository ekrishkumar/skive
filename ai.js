/* Connect any AI: Gemini, OpenAI, Claude, or any OpenAI-compatible address. The key stays in this browser. */
(function(){"use strict";var K="skive-a.ai",cfg=null;try{cfg=JSON.parse(localStorage.getItem(K))}catch(e){}
var P={gemini:["Google Gemini","https://generativelanguage.googleapis.com/v1beta/openai"],openai:["OpenAI","https://api.openai.com/v1"],claude:["Claude","https://api.anthropic.com/v1"],custom:["Custom (OpenAI-compatible)",""]};
function fail(m){return {code:"ai",message:m}}
function ask(prompt,o,use){o=o||{};var c=use||cfg,late=false,ctl=new AbortController(),t=setTimeout(function(){late=true;ctl.abort()},60000);if(o.signal){if(o.signal.aborted)ctl.abort();o.signal.addEventListener("abort",function(){ctl.abort()})}var an=c.p==="claude",imgs=o.images||[];
 return Promise.all(imgs.map(function(b){return new Promise(function(res){var f=new FileReader();f.onload=function(){res(f.result)};f.readAsDataURL(b)})})).then(function(u){
  var parts=[{type:"text",text:prompt}].concat(u.map(function(x){return an?{type:"image",source:{type:"base64",media_type:x.slice(5,x.indexOf(";")),data:x.split(",")[1]}}:{type:"image_url",image_url:{url:x}}}));
  var h={"content-type":"application/json"},body={model:c.m,messages:[{role:"user",content:u.length?parts:prompt}]};
  if(an){h["x-api-key"]=c.k;h["anthropic-version"]="2023-06-01";h["anthropic-dangerous-direct-browser-access"]="true";body.max_tokens=2000}else if(c.k)h.authorization="Bearer "+c.k;
  return fetch(c.u.replace(/\/+$/,"")+(an?"/messages":"/chat/completions"),{method:"POST",headers:h,body:JSON.stringify(body),signal:ctl.signal})}).then(function(r){
  if(!r.ok)throw fail(r.status===401||r.status===403?"The service refused the API key. Check it in AI setup.":r.status===404?"Model or address not found. Check AI setup.":r.status===429?"The service is busy or your limit is reached. Try again shortly.":"The service answered with error "+r.status+".");return r.json()}).then(function(j){
  return an?j.content.map(function(x){return x.text||""}).join(""):j.choices[0].message.content}).catch(function(e){if(late)throw fail("The service took over 60 seconds. Try again.");if(e&&(e.code||e.name==="AbortError"))throw e;throw fail("Could not get an answer. Check your internet and address; some services block browser connections.")}).finally(function(){clearTimeout(t)})}
if(cfg&&cfg.u&&cfg.m){var s=function(p,o){return ask(p,o)};
 s.json=function(p,o){return ask(p+"\nReply with JSON only.",o).then(function(t){try{return JSON.parse(t.slice(t.search(/[\[{]/),Math.max(t.lastIndexOf("}"),t.lastIndexOf("]"))+1))}catch(e){throw fail("The model's reply was not in the expected format. Try again or use a stronger model.")}})};
 s.limits=function(){return Promise.resolve({images:{maxCount:1}})};window.SkiveAI=s}
function el(i){return document.getElementById(i)}
function open(){if(el("sSetup"))return;var d=document.createElement("dialog");d.id="sSetup";
 d.innerHTML='<div class="sh"><div class="shh"><h2>AI setup</h2><button class="x" type="button" data-v="x" aria-label="Close">&times;</button></div><form><p><label>Service<select class="in" name="p">'+Object.keys(P).map(function(k){return '<option value="'+k+'">'+P[k][0]+'</option>'}).join("")+'</select></label></p><p><label>Address<input class="in" name="u" type="url" required></label></p><p><label>Model name<input class="in" name="m" required></label></p><p><label>API key<input class="in" name="k" type="password" autocomplete="off"></label></p><p class="mut">The key is saved only in this browser. When you use AI, a summary of your data is sent to this service. Saving reloads the page, so open your file again afterwards.</p><div class="rowb"><button class="btn a sm" type="submit">Save and connect</button><button class="btn line sm" type="button" data-v="test">Test</button><button class="btn line sm" type="button" data-v="off">Disconnect</button><button class="btn line sm" type="button" data-v="ask">Ask a question</button></div><p class="said" role="status"></p></form></div>';
 document.body.appendChild(d);var f=d.querySelector("form"),said=d.querySelector(".said");
 function val(){return {p:f.p.value,u:f.u.value,m:f.m.value,k:f.k.value}}
 if(cfg)["p","u","m","k"].forEach(function(n){f[n].value=cfg[n]||""});else f.u.value=P.gemini[1];
 d.querySelector('[data-v=ask]').hidden=!window.SkiveAI;
 f.p.onchange=function(){f.u.value=P[f.p.value][1]};
 function store(v){try{v?localStorage.setItem(K,JSON.stringify(v)):localStorage.removeItem(K);location.reload()}catch(e){said.textContent="This browser would not save the settings."}}
 f.onsubmit=function(e){e.preventDefault();store(val())};
 d.onclick=function(e){var v=e.target.getAttribute("data-v");if(v==="x")d.close();else if(v==="off")store(null);else if(v==="ask"){d.close();el("fAsk").click()}else if(v==="test"&&f.reportValidity()){said.textContent="Testing…";ask("Reply with the word OK.",{},val()).then(function(){said.textContent="Connected. The service answered."},function(x){said.textContent=x.message})}};
 d.onclose=function(){d.remove()};d.showModal()}
document.addEventListener("DOMContentLoaded",function(){if(!window.claude)document.body.classList.add("nocl");
 var off=el("clOff");if(off){[].forEach.call(off.querySelectorAll("p"),function(p){p.hidden=true});var n=document.createElement("div");n.innerHTML='<p>No AI service is connected yet.</p><button class="btn a sm" type="button">Open AI setup</button>';off.insertBefore(n,off.firstChild);n.querySelector("button").onclick=function(){el("sAI").close();open()}}
 var e=el("fEdit");if(!e)return;var b=document.createElement("button");b.type="button";b.className=e.className;b.id="aiSet";b.textContent="AI setup";b.onclick=open;e.parentNode.insertBefore(b,e.nextSibling)})})();
