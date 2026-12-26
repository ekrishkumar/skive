/* Skive A engine: file-type recipes (EA.recipes). WP-C, F5.
   classify(table) scores header vocabulary plus structure and names one recipe: pipeline, survey, roster, ledger or inventory.
   analyze(id, ctx) returns {findings, kpis, notes, skipDims, timeKpis, ratios}; run(id, ctx) returns just the findings (the contract).
   Findings that make a claim carry f.test.p, so insights.extend() can run them through Benjamini-Hochberg with everything else.
   Load order: stats.js, ingest.js, analyze.js, insights.js, recipes.js, engine.js. Uses helpers from insights.js (EA.insights._u). */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var DAY=864e5;
function U(){return EA.insights._u}
function S(){return EA.stats}

/* ---------------- column finders ---------------- */
function cols(t){return t&&t.cols||[]}
function bareLc(c){return String(c.name).replace(/\([^)]*\)/g," ").replace(/[_\-]+/g," ").replace(/\s+/g," ").trim().toLowerCase()}
function isNum(c){return !!(c.values&&c.type!=="date"&&c.type!=="id"&&!c.code)}
function isCat(c){return c.type==="category"&&c.labels&&c.codes}
function first(cs,fn){for(var i=0;i<cs.length;i++)if(fn(cs[i]))return cs[i];return null}
function numByName(cs,rx,not){return first(cs,function(c){return isNum(c)&&rx.test(bareLc(c))&&!(not&&not.test(bareLc(c)))})}
function dateByName(cs,rx){return first(cs,function(c){return c.type==="date"&&rx.test(bareLc(c))})}
function catByName(cs,rx){return first(cs,function(c){return isCat(c)&&rx.test(bareLc(c))})}
function vocab(t,rx){return cols(t).filter(function(c){return rx.test(bareLc(c))}).length}
function money(v,sym){ /* headline money: 4 significant digits in thousands ($733.5K, $935.4K), 3 in millions and billions ($1.01M, as the tiles show) */
  sym=sym||"$";if(v==null||!isFinite(v))return "n/a";var a=Math.abs(v),neg=v<0?"-":"",s;
  if(a>=1e9)s=+(a/1e9).toPrecision(3)+"B";else if(a>=1e6)s=+(a/1e6).toPrecision(3)+"M";else if(a>=1e4)s=+(a/1e3).toPrecision(4)+"K";
  else s=a>=100?Math.round(a).toLocaleString("en-US"):a.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
  return neg+sym+s;
}
function cap1(x){return x.charAt(0).toUpperCase()+x.slice(1)}
function rate(v){return (Math.abs(v)<10?v.toFixed(1):Math.abs(v)>=99.95?"100":v.toFixed(1))+"%"}

/* ---------------- detectors ---------------- */
var WON=/\bwon\b|^win$|closed[ -]?won/i,LOST=/\blost\b|^loss$|closed[ -]?lost/i;
function statusCol(cs){return first(cs,function(c){return isCat(c)&&c.labels.length<=15&&c.labels.some(function(l){return WON.test(l)})&&c.labels.some(function(l){return LOST.test(l)})})}
/* ordered answer scales; each level lists the spellings it accepts */
var SCALES=[
  {kind:"agree",top:"agree",levels:[["strongly disagree"],["disagree","somewhat disagree"],["neutral","neither agree nor disagree","neither","neither agree or disagree"],["agree","somewhat agree"],["strongly agree"]]},
  {kind:"satisfied",top:"are satisfied",levels:[["very dissatisfied"],["dissatisfied","somewhat dissatisfied"],["neutral","neither satisfied nor dissatisfied","neither"],["satisfied","somewhat satisfied"],["very satisfied"]]},
  {kind:"often",top:"say often or always",levels:[["never"],["rarely"],["sometimes"],["often","usually"],["always"]]},
  {kind:"good",top:"rate it good or better",levels:[["very poor"],["poor"],["fair","average","okay","ok"],["good"],["very good","excellent"]]},
  {kind:"likely",top:"are likely",levels:[["very unlikely","not at all likely"],["unlikely","not likely"],["neutral","maybe","not sure"],["likely","somewhat likely"],["very likely","extremely likely"]]}
];
function likertOf(c){
  if(!isCat(c))return null;
  if(c.scale&&c.scale.kind==="likert"&&Array.isArray(c.scale.order)&&c.scale.order.length>=3){
    var ord=c.scale.order.map(function(l){return String(l).toLowerCase()}),lv0=c.labels.map(function(l){return ord.indexOf(String(l).toLowerCase())});
    if(lv0.every(function(x){return x>=0}))return {c:c,scale:{kind:"likert",top:"agree",levels:ord.map(function(l){return [l]})},lv:lv0,L:ord.length};
  }
  for(var s=0;s<SCALES.length;s++){var sc=SCALES[s],lv=[],ok=true;
    for(var i=0;i<c.labels.length&&ok;i++){var l=String(c.labels[i]).trim().toLowerCase(),f=-1;for(var k=0;k<sc.levels.length;k++)if(sc.levels[k].indexOf(l)>=0){f=k;break}if(f<0)ok=false;lv.push(f)}
    if(ok&&new Set(lv).size>=3)return {c:c,scale:sc,lv:lv,L:sc.levels.length}}
  return null;
}
function likertCols(cs){return cs.map(likertOf).filter(Boolean)}
var NPS_NAME=/recommend|\bnps\b|likel|0 ?(-|to) ?10/i;
function npsCol(cs){return first(cs,function(c){
  if(c.scale&&c.scale.kind==="nps10"&&c.values)return true;
  if(!c.values||c.type==="date"||!NPS_NAME.test(String(c.name)))return false;
  var seen={},n=0;for(var i=0;i<c.values.length;i++){var v=c.values[i];if(v!==v)continue;if(v<0||v>10||v!==Math.round(v))return false;seen[v]=1;n++}
  return n>=10&&Object.keys(seen).length>=6&&(seen[9]||seen[10])})}
var HIRE=/\bhire(d)?\b|\bdate of (hire|joining)\b|\bjoin(ed|ing)? date\b|\bstart date\b|\bemployment start\b/i,TERM=/\bterminat|\bleav(e|ing) date\b|\bexit\b|\bseparation\b|\bend date\b|\bleft\b|\bdate left\b/i;
var ACTIVE=/^(active|employed|current)$/i,GONE=/^(terminated|inactive|left|resigned|separated|former|exited)$/i;
function rosterStatus(cs){return first(cs,function(c){return isCat(c)&&c.labels.length<=6&&c.labels.some(function(l){return ACTIVE.test(String(l).trim())})&&c.labels.some(function(l){return GONE.test(String(l).trim())})})}
var VENDOR=/\bvendor\b|\bpayee\b|\bmerchant\b|\bsupplier\b|\bpaid to\b|\bsupplier name\b|\bvendor name\b/i;
var ONHAND=/\bon hand\b|\bin stock\b|\bqty (on hand|available)\b|\bquantity (on hand|available)\b|\bstock (on hand|level|qty|quantity)?\b|\bavailable\b|\binventory( qty| quantity)?$/i;
var UCOST=/\bunit cost\b|\bcost per unit\b|\bcost\b|\bunit price\b|\bprice\b/i,REORDER=/\breorder\b|\bmin(imum)? stock\b|\bsafety stock\b|\bpar level\b|\breorder point\b/i,SOLD=/\bsold\b|\bunits sold\b|\bsales (qty|units)\b|\busage\b|\bdemand\b/i;

/* ---------------- classify ---------------- */
var LABELS={pipeline:"a sales pipeline",survey:"a survey",roster:"a staff roster",ledger:"an expense ledger",inventory:"an inventory list"};
var IDS=["pipeline","survey","roster","ledger","inventory"];
function classify(table){
  var cs=cols(table),sc={};
  /* pipeline */
  var st=statusCol(cs);sc.pipeline=st?.6+(first(cs,function(c){return isNum(c)&&c.type==="currency"})?.15:0)+(numByName(cs,/\bprob/)?.1:0)+(dateByName(cs,/creat|open/)||dateByName(cs,/clos/)?.1:0)+Math.min(.15,.05*vocab(table,/\bdeal|opportunit|\bstage\b|pipeline|lead source|\bowner\b/)):0;
  /* survey */
  var lk=likertCols(cs).length,np=npsCol(cs);sc.survey=(lk>=2?.6:lk===1?.3:0)+(np?(lk>=2?.2:.55):0)+Math.min(.15,.05*vocab(table,/respon|submitted|timestamp|survey|comment/));if(lk<2&&!np)sc.survey=0;
  /* roster */
  var hire=dateByName(cs,HIRE),term=dateByName(cs,TERM),rst=rosterStatus(cs);
  /* P5: a generic "Start date" needs people words (employee, salary, job title...) before the file reads as a staff roster;
     project, budget or task words push it away */
  var people=vocab(table,/employee|salary|job title|\btitle\b|gender|manager|\blevel\b|\bstaff\b|\bhire|headcount|\bperson|worker|\bfte\b|pay ?grade|position/),hireWord=hire&&/hire|join|employment/i.test(hire.name);
  sc.roster=hire&&(term||rst)&&(hireWord||people)?.7+(catByName(cs,/department|\bdept\b|\bteam\b|division|function/)?.1:0)+Math.min(.15,.05*people)-(vocab(table,/project|budget|milestone|\btask|contract|campaign|ticket/)?.25:0):0;
  /* ledger */
  var ven=catByName(cs,VENDOR),amt=first(cs,function(c){return isNum(c)&&c.type==="currency"}),dt=first(cs,function(c){return c.type==="date"});
  sc.ledger=ven&&amt&&dt?.55+Math.min(.3,.1*vocab(table,/category|description|memo|payment|expense|\baccount\b|\bgl\b|\bdebit\b|\bcredit\b/)):0;
  /* inventory */
  var oh=numByName(cs,ONHAND),uc=numByName(cs,UCOST);
  sc.inventory=oh&&uc?.5+(numByName(cs,REORDER)?.2:0)+(numByName(cs,SOLD)?.1:0)+(vocab(table,/\bsku\b|\bitem\b|\bproduct\b|warehouse/)?.1:0):0;
  var best="generic",bs=0;IDS.forEach(function(id){if(sc[id]>bs){bs=sc[id];best=id}});
  if(bs<.5)return {id:"generic",label:"Table",score:0,scores:sc};
  return {id:best,label:LABELS[best],score:Math.min(1,Math.round(bs*100)/100),scores:sc};
}
function byId(id){return LABELS[id]?{id:id,label:LABELS[id]}:null}

/* ---------------- shared bits ---------------- */
function finding(o){o.caveats=(o.caveats||[]).filter(Boolean);o.cols=o.cols||[];o.facts=o.facts||{};if(o.chart===undefined)o.chart=null;return o}
function kpi(name,fmt,value,period,extra){var k={name:name,fmt:fmt,value:value,period:period,prev:null,noise:false,snapshot:true};if(extra)Object.keys(extra).forEach(function(x){k[x]=extra[x]});return k}
function segDims(ctx,exclude){ /* category columns usable as segments: 2..12 labels, not free text, not in exclude */
  return cols(ctx.table).filter(function(c){return isCat(c)&&c.labels.length>=2&&c.labels.length<=12&&!(ctx.config&&ctx.config.exclude&&ctx.config.exclude[c.name])&&!/comment|feedback|\bnote|remark|suggest|\bwhy\b|free text|explain/i.test(c.name)&&exclude.indexOf(c)<0})}
function maxDate(cs){var m=-Infinity;cs.forEach(function(c){if(!c)return;for(var i=0;i<c.values.length;i++){var v=c.values[i];if(v===v&&v>m)m=v}});return m}
function monthEnd(y,m){return Date.UTC(y,m+1,1)-DAY}

/* ======================================================================================================
   Pipeline: win rate by dimension, open and weighted pipeline, sales cycle, aging open deals
   ====================================================================================================== */
function pipeline(ctx){
  var u=U(),cs=cols(ctx.table),N=ctx.N,on=u.maskFn(ctx),st=statusCol(cs),out={findings:[],kpis:[],notes:[],skipDims:[],timeKpis:false};
  if(!st)return out;out.skipDims.push(st.name);
  var amt=ctx.P&&!ctx.P.count&&ctx.P.type==="currency"?ctx.P:first(cs,function(c){return isNum(c)&&c.type==="currency"&&/amount|value|\barr\b|\bacv\b|deal size|revenue|price/i.test(c.name)})||first(cs,function(c){return isNum(c)&&c.type==="currency"});
  var prob=numByName(cs,/\bprob/),created=dateByName(cs,/creat|\bopen(ed)?\b|\bstart/),closed=dateByName(cs,/clos/);
  var sym=amt&&amt.sym||"$",cls=st.labels.map(function(l){return WON.test(l)?1:LOST.test(l)?2:0}); /* 1 won, 2 lost, 0 open */
  var W=0,L=0,openN=0,openAmt=0,wAmt=0,wonAmt=0,pMax=0,i;
  if(prob)for(i=0;i<N;i++){var pv=prob.values[i];if(pv===pv&&pv>pMax)pMax=pv}
  var pScale=pMax>1.0001?100:1;
  for(i=0;i<N;i++){if(!on(i))continue;var c=st.codes[i];if(c<0)continue;var k=cls[c],a=amt?amt.values[i]:NaN;
    if(k===1){W++;if(a===a)wonAmt+=a}else if(k===2)L++;else{openN++;if(a===a){openAmt+=a;if(prob){var p=prob.values[i];if(p===p)wAmt+=a*p/pScale}}}}
  if(W+L<10)return out;
  var wr=100*W/(W+L);
  /* KPIs */
  if(amt)out.kpis.push(kpi("Open pipeline",{t:"currency",sym:sym},openAmt,u.count(openN,"open deal"),{text:money(openAmt,sym)}));
  if(amt&&prob)out.kpis.push(kpi("Weighted pipeline",{t:"currency",sym:sym},wAmt,"by each deal\u2019s probability",{text:money(wAmt,sym)}));
  out.kpis.push(kpi("Win rate",{t:"percent",dp:1},wr,u.count(W+L,"closed deal"),{text:rate(wr)}));
  if(amt)out.kpis.push(kpi("Won",{t:"currency",sym:sym},wonAmt,u.count(W,"won deal"),{text:money(wonAmt,sym)}));
  /* win rate by each dimension */
  segDims(ctx,[st]).forEach(function(d){
    if(d.labels.length>15)return;
    var tab=d.labels.map(function(){return [0,0]});
    for(var r=0;r<N;r++){if(!on(r))continue;var c=st.codes[r],g=d.codes[r];if(c<0||g<0)continue;var k=cls[c];if(k===1)tab[g][0]++;else if(k===2)tab[g][1]++}
    var t=u.chi2(tab);if(!t.df)return;
    var gs=[];tab.forEach(function(x,g){var n=x[0]+x[1];if(n>=10)gs.push({label:d.labels[g],won:x[0],n:n,r:100*x[0]/n})});
    if(gs.length<2)return;gs.sort(function(a,b){return b.r-a.r});
    var hi=gs[0],lo=gs[gs.length-1],gap=hi.r-lo.r;if(gap<5)return;
    var dn=u.ph(d.name),items=gs.map(function(x){var ci=u.wilson(x.won,x.n);return {label:x.label,value:x.r,lo:ci[0],hi:ci[1],n:x.n,hl:x===hi||x===lo}});
    out.findings.push(finding({id:"outcome|winrate|"+d.name,kind:"outcome",score:52+Math.min(30,gap*.6),title:"Win rate by "+dn,
      headline:"By "+dn+", the win rate runs from "+rate(hi.r)+" for "+hi.label+" to "+rate(lo.r)+" for "+lo.label+".",
      detail:"Win rate is won deals divided by won plus lost; open deals are left out. "+hi.label+": "+hi.won+" of "+hi.n+" closed deals; "+lo.label+": "+lo.won+" of "+lo.n+". Across all deals it is "+rate(wr)+".",
      caveats:[gs.length<tab.length?"Groups with fewer than 10 closed deals are not shown.":null,"A difference between groups does not show what causes it."],
      stat:{value:rate(hi.r),label:hi.label+" vs "+rate(lo.r)+" for "+lo.label},cols:[st.name,d.name],
      facts:{best_group:hi.label,best_win_rate_pct:hi.r,best_closed:hi.n,worst_group:lo.label,worst_win_rate_pct:lo.r,worst_closed:lo.n,overall_win_rate_pct:wr,cramers_v:t.V},
      test:{name:"chi-square (won vs lost by group)",p:t.p,effect:t.V,effectName:"Cram\u00e9r\u2019s V"},
      chart:{type:"dot",items:items,ref:{value:wr,label:"overall "+rate(wr)},fmt:{t:"percent",dp:1}}}));
  });
  /* open pipeline, weighted, who holds it, sales cycle */
  if(amt&&openN){
    var owner=catByName(cs,/\bowner\b|\brep\b|sales ?person|account (manager|exec)|assigned|\bagent\b/),det=[];
    var chart=null,facts={open_pipeline:openAmt,open_deals:openN,weighted_pipeline:prob?wAmt:null,won_total:wonAmt,overall_win_rate_pct:wr};
    if(owner){var oa=new Float64Array(owner.labels.length),ow=new Float64Array(owner.labels.length),ol=new Float64Array(owner.labels.length);
      for(i=0;i<N;i++){if(!on(i))continue;var cc=st.codes[i],g=owner.codes[i];if(cc<0||g<0)continue;var kk=cls[cc];if(kk===0){var av=amt.values[i];if(av===av)oa[g]+=av}else if(kk===1)ow[g]++;else ol[g]++}
      var ord=owner.labels.map(function(_,j){return j}).sort(function(a,b){return oa[b]-oa[a]}),t0=ord[0],tr=t0!=null&&ow[t0]+ol[t0]?100*ow[t0]/(ow[t0]+ol[t0]):NaN;
      /* no owner recorded on the open deals: say so, no zero chart (R4) */
      if(t0==null||!(oa[t0]>0))det.push("No owner is recorded on the open deals.");
      else{det.push(owner.labels[t0]+" holds the most, "+money(oa[t0],sym)+" ("+S().pct(100*oa[t0]/openAmt)+")"+(isFinite(tr)?", and wins "+rate(tr)+" of closed deals against "+rate(wr)+" overall":"")+".");
      facts.top_holder=owner.labels[t0];facts.top_holder_open=oa[t0];facts.top_holder_win_rate_pct=tr;
      chart={type:"hbar",items:ord.slice(0,8).map(function(j,x){return {label:owner.labels[j],value:oa[j],share:100*oa[j]/openAmt,hi:x===0}}),fmt:{t:"currency",sym:sym},showShare:true}}}
    if(created&&closed){var cyc=[];for(i=0;i<N;i++){if(!on(i))continue;var c3=st.codes[i];if(c3<0||cls[c3]!==1)continue;var a0=created.values[i],a1=closed.values[i];if(a0===a0&&a1===a1&&a1>=a0)cyc.push((a1-a0)/DAY)}
      if(cyc.length>=10){var mc=u.med(cyc);facts.median_sales_cycle_days=mc;det.push("Won deals took a median of "+Math.round(mc)+" days from created to closed.")}}
    out.findings.push(finding({id:"outcome|pipeline",kind:"outcome",score:60,title:"Open pipeline"+(owner?" by "+u.ph(owner.name):""),
      headline:"Open pipeline is "+money(openAmt,sym)+" across "+u.count(openN,"deal")+(prob?"; weighted by probability, it is "+money(wAmt,sym):"")+".",
      detail:det.join(" "),caveats:[],stat:{value:money(openAmt,sym),label:"open, "+u.count(openN,"deal")},cols:[amt.name,st.name].concat(owner?[owner.name]:[]),facts:facts,chart:chart}));
    /* open deals older than 90 days, measured from the latest date in the file */
    if(created){var ref=maxDate([created,closed]),old=0,oldAmt=0;
      for(i=0;i<N;i++){if(!on(i))continue;var c4=st.codes[i];if(c4<0||cls[c4]!==0)continue;var t=created.values[i];if(t===t&&ref-t>90*DAY){old++;var a2=amt.values[i];if(a2===a2)oldAmt+=a2}}
      if(old>=3&&old>=openN*.1)out.findings.push(finding({id:"outcome|stale",kind:"anomaly",score:48+Math.min(14,30*old/openN),title:"Open deals older than 90 days",
        headline:u.count(old,"open deal")+" worth "+money(oldAmt,sym)+" "+(old===1?"was":"were")+" created more than 90 days before "+u.dateLabel(ref)+".",
        detail:"That is "+S().pct(100*old/openN)+" of open deals and "+S().pct(openAmt?100*oldAmt/openAmt:0)+" of open pipeline. "+u.dateLabel(ref)+" is the latest date in the file.",
        caveats:["Long-running deals are normal in some businesses; check whether these are still active."],stat:{value:String(old),label:"open deals over 90 days old"},cols:[created.name,st.name,amt.name],
        facts:{stale_open_deals:old,stale_open_value:oldAmt,open_deals:openN,reference_date:u.dateLabel(ref)}}))}
  }
  return out;
}

/* ======================================================================================================
   Survey: % agree (top-2 box) per statement, question x segment gaps, NPS overall and by segment
   ====================================================================================================== */
function survey(ctx){
  var u=U(),cs=cols(ctx.table),N=ctx.N,on=u.maskFn(ctx),lks=likertCols(cs),np=npsCol(cs),out={findings:[],kpis:[],notes:[],skipDims:[],timeKpis:false},i;
  lks.forEach(function(x){out.skipDims.push(x.c.name)});
  var segs=segDims(ctx,lks.map(function(x){return x.c}));
  /* NPS */
  if(np){
    var pro=0,det=0,n=0,hist=new Array(11).fill(0);
    for(i=0;i<N;i++){if(!on(i))continue;var v=np.values[i];if(v!==v)continue;n++;hist[v]++;if(v>=9)pro++;else if(v<=6)det++}
    if(n>=10){
      var nps=100*(pro-det)/n,F1={t:"number",dp:1};
      out.kpis.push(kpi("Net Promoter Score",F1,nps,u.count(n,"answer"),{text:(nps>0?"+":"")+nps.toFixed(1)}));
      out.findings.push(finding({id:"nps|"+np.name,kind:"nps",score:62,title:"Net Promoter Score: "+u.nice(np.name),
        headline:"Net Promoter Score is "+(nps>0?"+":"")+nps.toFixed(1)+": "+S().pct(100*pro/n)+" of "+u.count(n,"person","people")+" are promoters (9\u201310) and "+S().pct(100*det/n)+" are detractors (0\u20136).",
        detail:"NPS is the share of promoters minus the share of detractors, from \u2212100 to +100. "+u.count(n-pro-det,"answer")+" (7\u20138) count as passive.",
        caveats:[],stat:{value:(nps>0?"+":"")+nps.toFixed(1),label:"Net Promoter Score"},cols:[np.name],
        facts:{nps:nps,promoters:pro,detractors:det,passives:n-pro-det,answers:n,promoter_pct:100*pro/n,detractor_pct:100*det/n},
        chart:{type:"col",labels:hist.map(function(_,j){return String(j)}),values:hist,hi:[9,10],fmt:{t:"count"}}}));
      /* NPS by segment */
      var bestSeg=null;
      segs.forEach(function(d){
        var tab=d.labels.map(function(){return [0,0,0]});
        for(var r=0;r<N;r++){if(!on(r))continue;var g=d.codes[r],x=np.values[r];if(g<0||x!==x)continue;tab[g][x>=9?0:x<=6?2:1]++}
        var t=u.chi2(tab);if(!t.df)return;
        var gs=[];tab.forEach(function(x,g){var m=x[0]+x[1]+x[2];if(m>=10){var pp=x[0]/m,pd=x[2]/m,sc=100*(pp-pd),se=100*Math.sqrt(Math.max(0,pp+pd-(pp-pd)*(pp-pd))/m);gs.push({label:d.labels[g],nps:sc,se:se,n:m})}});
        if(gs.length<2)return;gs.sort(function(a,b){return b.nps-a.nps});
        if(!bestSeg||t.p<bestSeg.t.p)bestSeg={d:d,t:t,gs:gs};
      });
      if(bestSeg&&bestSeg.gs[0].nps-bestSeg.gs[bestSeg.gs.length-1].nps>=15){
        var gs=bestSeg.gs,hi=gs[0],lo=gs[gs.length-1],dn=u.ph(bestSeg.d.name),sg=function(x){return (x>0?"+":"")+Math.round(x)};
        out.findings.push(finding({id:"nps|"+np.name+"|"+bestSeg.d.name,kind:"nps",score:58+Math.min(26,(hi.nps-lo.nps)*.3),title:"Net Promoter Score by "+dn,
          headline:u.possessive(lo.label)+" Net Promoter Score is "+sg(lo.nps)+", the lowest of "+gs.length+" "+u.groupsWord(bestSeg.d)+"; "+hi.label+" is highest at "+sg(hi.nps)+".",
          detail:"Overall it is "+(nps>0?"+":"")+nps.toFixed(1)+". "+lo.label+" has "+u.count(lo.n,"answer")+"; "+hi.label+" has "+u.count(hi.n,"answer")+".",
          caveats:[gs.length<bestSeg.d.labels.length?"Groups with fewer than 10 answers are not shown.":null],
          stat:{value:sg(lo.nps),label:lo.label+" vs "+sg(hi.nps)+" for "+hi.label},cols:[np.name,bestSeg.d.name],
          facts:{lowest_group:lo.label,lowest_nps:lo.nps,highest_group:hi.label,highest_nps:hi.nps,overall_nps:nps},
          test:{name:"chi-square (promoter, passive, detractor by group)",p:bestSeg.t.p,effect:bestSeg.t.V,effectName:"Cram\u00e9r\u2019s V"},
          chart:{type:"dot",items:gs.map(function(x){return {label:x.label,value:x.nps,lo:x.nps-1.96*x.se,hi:x.nps+1.96*x.se,n:x.n,hl:x===lo||x===hi}}),ref:{value:nps,label:"overall "+sg(nps)},fmt:{t:"number",dp:0}}}));
      }
    }
  }
  if(lks.length){
    /* % agree per statement */
    var qs=lks.map(function(x){var top=0,n=0,c=x.c;for(var r=0;r<N;r++){if(!on(r))continue;var k=c.codes[r];if(k<0)continue;n++;if(x.lv[k]>=x.L-2)top++}return {x:x,name:c.name,top:top,n:n,p:n?100*top/n:NaN}}).filter(function(q){return q.n>=10});
    if(qs.length){
      var ranked=qs.slice().sort(function(a,b){return b.p-a.p}),word=function(q){return q.x.scale.top};
      var avg=qs.reduce(function(s,q){return s+q.p},0)/qs.length;
      out.kpis.push(kpi("Agree, average across statements",{t:"percent",dp:0},avg,u.count(qs.length,"statement"),{text:Math.round(avg)+"%"}));
      var lowQ=ranked[ranked.length-1],highQ=ranked[0];
      out.findings.push(finding({id:"agree|"+qs.length,kind:"agree",score:qs.length>=2?54:44,title:"Share who "+word(highQ)+", by statement",
        headline:qs.length>=2?"Fewest people "+word(lowQ)+" with "+u.quote(lowQ.name)+" ("+S().pct(lowQ.p)+"); most "+word(highQ)+" with "+u.quote(highQ.name)+" ("+S().pct(highQ.p)+").":S().pct(highQ.p)+" "+word(highQ)+" with "+u.quote(highQ.name)+".",
        detail:"Each figure is the share choosing one of the top two answers, out of everyone who answered that statement. Across "+u.count(qs.length,"statement")+" the average is "+S().pct(avg)+".",
        caveats:[],stat:{value:S().pct(lowQ.p),label:"the lowest, "+lowQ.name},cols:qs.map(function(q){return q.name}),
        facts:{lowest_statement:lowQ.name,lowest_pct:lowQ.p,highest_statement:highQ.name,highest_pct:highQ.p,average_pct:avg,statements:qs.length},
        chart:{type:"hbar",items:ranked.map(function(q){return {label:q.name,value:q.p,hi:q===lowQ}}),fmt:{t:"share"}}}));
      /* statement x segment gaps: the segment dimension with the biggest single gap, as a heatmap of % agree */
      var best=null;
      segs.forEach(function(d){
        var k=d.labels.length,cells=d.labels.map(function(){return qs.map(function(){return null})}),hiCell=null,pmin=1;
        qs.forEach(function(q,qi){
          var agree=new Float64Array(k),tot=new Float64Array(k),A=0,T=0;
          for(var r=0;r<N;r++){if(!on(r))continue;var g=d.codes[r],c=q.x.c.codes[r];if(g<0||c<0)continue;tot[g]++;T++;if(q.x.lv[c]>=q.x.L-2){agree[g]++;A++}}
          var tab=[];for(var g=0;g<k;g++)if(tot[g]>=10)tab.push([agree[g],tot[g]-agree[g]]);
          var t=tab.length>=2?u.chi2(tab):{p:1};if(t.p<pmin)pmin=t.p;
          for(g=0;g<k;g++){if(!tot[g])continue;var rest=T-tot[g],pr=rest?100*(A-agree[g])/rest:NaN,tp=u.twoProp(agree[g],tot[g],A-agree[g],rest);
            cells[g][qi]={value:100*agree[g]/tot[g],n:tot[g],resid:tot[g]>=10?tp.z:0,rest:pr,agree:agree[g]};
            if(tot[g]>=10&&(!hiCell||Math.abs(tp.z)>Math.abs(hiCell.z)))hiCell={g:g,q:qi,z:tp.z,p:t.p,rest:pr}}
        });
        if(hiCell&&(!best||Math.abs(hiCell.z)>Math.abs(best.hi.z)))best={d:d,cells:cells,hi:hiCell};
      });
      if(best){
        var d=best.d,h=best.hi,q=qs[h.q],cell=best.cells[h.g][h.q],gl=d.labels[h.g],low=cell.value<h.rest,m=qs.length;
        var p=Math.min(1,h.p*m); /* Bonferroni across the statements in the grid */
        out.findings.push(finding({id:"xtab|agree|"+d.name,kind:"crosstab",score:50+Math.min(30,Math.abs(cell.value-h.rest)*.6),title:"Share who "+q.x.scale.top+", by "+u.ph(d.name)+" and statement",
          headline:"In "+gl+", "+(low?"only ":"")+rate(cell.value)+" "+q.x.scale.top+" that "+u.quote(q.name)+", against "+S().pct(h.rest)+" in the other "+u.groupsWord(d)+".",
          detail:gl+" has "+u.count(cell.n,"answer")+" to this statement. The grid shows the share who "+q.x.scale.top+" for every "+u.oneWord(d)+" and statement; cells with fewer than 10 answers are not compared.",
          caveats:["A difference between groups does not show what causes it."],stat:{value:rate(cell.value),label:gl+", "+q.name},cols:[q.name,d.name],
          facts:{group:gl,statement:q.name,group_pct:cell.value,others_pct:h.rest,group_answers:cell.n,z:h.z},
          test:{name:"chi-square (agree by group), Bonferroni across statements",p:p,effect:Math.abs(cell.value-h.rest)/100,effectName:"share difference"},
          chart:{type:"heatmap",rows:d.labels.slice(),cols:qs.map(function(x){return x.name}),cells:best.cells.map(function(row){return row.map(function(c){return c?{value:c.value,n:c.n,resid:c.resid}:{value:null,n:0,resid:0}})}),fmt:{t:"share"},hi:[h.g,h.q]}}));
      }
    }
  }
  out.kpis.push(kpi("Responses",{t:"count"},N,ctx.T&&ctx.T.buckets&&ctx.T.buckets.length?ctx.T.buckets[0].label+" to "+ctx.T.buckets[ctx.T.buckets.length-1].label:"in the file",{text:N.toLocaleString("en-US")}));
  return out;
}

/* ======================================================================================================
   Roster: headcount at each month end, attrition by department, expected blanks
   ====================================================================================================== */
function roster(ctx){
  var u=U(),cs=cols(ctx.table),N=ctx.N,on=u.maskFn(ctx),out={findings:[],kpis:[],notes:[],skipDims:[],timeKpis:false},i;
  var hire=dateByName(cs,HIRE),term=dateByName(cs,TERM),stc=rosterStatus(cs);if(!hire)return out;
  if(stc)out.skipDims.push(stc.name);
  var gone=new Uint8Array(N),tt=new Float64Array(N).fill(NaN),noDate=0;
  for(i=0;i<N;i++){var t=term?term.values[i]:NaN,s=stc&&stc.codes[i]>=0?String(stc.labels[stc.codes[i]]).trim():"";
    if(t===t){gone[i]=1;tt[i]=t}else if(GONE.test(s)){gone[i]=1;noDate++}}
  var ref=maxDate([hire,term]);if(!isFinite(ref))return out;
  var R=new Date(ref),ry=R.getUTCFullYear(),rm=R.getUTCMonth();
  /* P4: a status column but no leaving dates: people who left cannot be placed in time, so there is no headcount history and
     no dated attrition; report the current split instead */
  var noLeave=!term&&noDate>0;
  if(noLeave){var tot=0,left=0;for(i=0;i<N;i++){if(!on(i))continue;tot++;if(gone[i])left++}
    var act=tot-left,gl=GONE.source;var goneLab=(function(){var c={};for(var r=0;r<N;r++){if(!on(r)||!gone[r])continue;var l=String(stc.labels[stc.codes[r]]).trim();c[l]=(c[l]||0)+1}var b=null;Object.keys(c).forEach(function(l){if(!b||c[l]>c[b])b=l});return b||"gone"})();
    out.kpis.push(kpi("Active now",{t:"count"},act,"of "+tot.toLocaleString("en-US")+" in the file",{text:act.toLocaleString("en-US")}));
    out.kpis.push(kpi("Marked "+goneLab,{t:"percent",dp:1},tot?100*left/tot:NaN,u.count(left,"person","people"),{text:rate(tot?100*left/tot:NaN)}));
    out.findings.push(finding({id:"headcount|"+hire.name,kind:"headcount",score:54,title:"Who is still employed",
      headline:left.toLocaleString("en-US")+" of "+tot.toLocaleString("en-US")+" people ("+rate(100*left/tot)+") are marked "+goneLab+"; the file has no leaving dates, so attrition over time cannot be worked out.",
      detail:act.toLocaleString("en-US")+" people are active. Without a leaving date, a headcount history would count only the people still here, so none is drawn. Add a column with each leaving date to see attrition by month.",
      caveats:[],stat:{value:rate(100*left/tot),label:"marked "+goneLab},cols:[hire.name,stc.name],facts:{people:tot,active:act,marked_gone:left,marked_gone_pct:100*left/tot},
      chart:{type:"hbar",items:stc.labels.map(function(l,j){var n=0;for(var r=0;r<N;r++)if(on(r)&&stc.codes[r]===j)n++;return {label:l,value:n}}).sort(function(a,b){return b.value-a.value}),fmt:{t:"count"}}}));
  }
  function activeAt(t,rowOk){var n=0;for(var r=0;r<N;r++){if(!on(r)||(rowOk&&!rowOk(r)))continue;var h=hire.values[r];if(h!==h||h>t)continue;if(gone[r]&&(tt[r]!==tt[r]||tt[r]<=t))continue;n++}return n}
  /* month-end headcount, last up to 60 months (the latest point is the latest date in the file) */
  var firstHire=Infinity;for(i=0;i<N;i++){var h0=hire.values[i];if(h0===h0&&h0<firstHire)firstHire=h0}
  var pts=[],F0=new Date(firstHire),months=(ry-F0.getUTCFullYear())*12+(rm-F0.getUTCMonth());
  for(var k=Math.min(months,59);k>=1;k--){var y=ry,m=rm-k;while(m<0){m+=12;y--}pts.push({t:monthEnd(y,m),label:S().MONTHS[m]+" \u2019"+String(y).slice(2)})}
  pts.push({t:ref,label:S().MONTHS[rm]+" "+R.getUTCDate()});
  pts.forEach(function(p){p.n=activeAt(p.t)});
  var now=pts[pts.length-1].n,back=pts.length>=25?pts[pts.length-25]:pts.length>=13?pts[pts.length-13]:pts[0],span=pts.length>=25?24:pts.length>=13?12:pts.length-1;
  var yr=ref-365*DAY,hires12=0,terms12=0;for(i=0;i<N;i++){if(!on(i))continue;var hh=hire.values[i];if(hh===hh&&hh>yr&&hh<=ref)hires12++;if(tt[i]===tt[i]&&tt[i]>yr&&tt[i]<=ref)terms12++}
  var p12=pts.length>=13?pts.slice(pts.length-13):pts,avgHC=p12.reduce(function(s,p){return s+p.n},0)/p12.length,attr12=avgHC?100*terms12/avgHC:NaN;
  var hcChange=u.change(back.n,now,{t:"count"});
  if(!noLeave)out.kpis.push(kpi("Headcount",{t:"count"},now,"as of "+u.dateLabel(ref),{prev:pts.length>=13?{label:"12 months earlier",value:pts[pts.length-13].n,change:u.change(pts[pts.length-13].n,now,{t:"count"})}:null,snapshot:false,text:now.toLocaleString("en-US")}));
  if(isFinite(attr12)&&!noLeave)out.kpis.push(kpi("Attrition, last 12 months",{t:"percent",dp:1},attr12,"of average headcount",{text:rate(attr12)}));
  out.kpis.push(kpi("Hires, last 12 months",{t:"count"},hires12,"to "+u.dateLabel(ref),{text:hires12.toLocaleString("en-US")}));
  if(span>=6&&!noLeave)out.findings.push(finding({id:"headcount|"+hire.name,kind:"headcount",score:52+Math.min(16,Math.abs(now-back.n)/Math.max(1,back.n)*60),title:"Headcount at each month end",
    headline:"Headcount "+(now>back.n?"grew":now<back.n?"fell":"held")+(now!==back.n?" from "+back.n.toLocaleString("en-US")+" to "+now.toLocaleString("en-US"):" at "+now.toLocaleString("en-US"))+" over the last "+span+" months"+(hcChange.kind==="pct"&&now!==back.n?" ("+hcChange.text+")":"")+".",
    detail:"In the last 12 months "+u.count(hires12,"person","people")+" joined and "+u.count(terms12,"person","people")+" left. Headcount counts everyone hired on or before each month end who had not yet left. The last point is "+u.dateLabel(ref)+", the latest date in the file.",
    caveats:[noDate?u.count(noDate,"person","people")+" marked as gone have no leaving date, so they are left out of every month.":null],
    stat:{value:now.toLocaleString("en-US"),label:"people as of "+u.dateLabel(ref)},cols:[hire.name].concat(term?[term.name]:[]),
    facts:{headcount_now:now,headcount_before:back.n,months:span,hires_last_12_months:hires12,leavers_last_12_months:terms12,attrition_last_12_months_pct:attr12},
    chart:{type:"line",labels:pts.map(function(p){return p.label}),values:pts.map(function(p){return p.n}),fmt:{t:"count"},zero:false}}));
  /* attrition by department (share of everyone hired who has left, plus the trailing 12-month rate) */
  var dept=catByName(cs,/department|\bdept\b|\bteam\b|division|function|business unit/)||segDims(ctx,stc?[stc]:[])[0];
  if(dept&&dept!==stc){
    var k2=dept.labels.length,tab=[],n2=new Float64Array(k2),g2=new Float64Array(k2),t12=new Float64Array(k2);
    for(i=0;i<N;i++){if(!on(i))continue;var g=dept.codes[i];if(g<0)continue;n2[g]++;if(gone[i])g2[g]++;if(tt[i]===tt[i]&&tt[i]>yr&&tt[i]<=ref)t12[g]++}
    for(g=0;g<k2;g++)tab.push([g2[g],n2[g]-g2[g]]);
    var t=u.chi2(tab),gs=[];for(g=0;g<k2;g++)if(n2[g]>=10)gs.push({g:g,label:dept.labels[g],left:g2[g],n:n2[g],r:100*g2[g]/n2[g]});
    if(t.df&&gs.length>=2){
      gs.sort(function(a,b){return b.r-a.r});var hi=gs[0],restN=0,restL=0;gs.slice(1).forEach(function(x){restN+=x.n;restL+=x.left});
      var rr=restN?100*restL/restN:NaN,tp=u.twoProp(hi.left,hi.n,restL,restN);
      var hiAvg=0,cnt=0;p12.forEach(function(p){hiAvg+=activeAt(p.t,function(r){return dept.codes[r]===hi.g});cnt++});hiAvg/=cnt||1;
      var hi12=hiAvg?100*t12[hi.g]/hiAvg:NaN;
      if(hi.r-rr>=5)out.findings.push(finding({id:"attrition|"+dept.name,kind:"attrition",score:56+Math.min(28,(hi.r-rr)*.9),title:"Attrition by "+u.ph(dept.name),
        headline:hi.label+" has lost "+rate(hi.r)+" of everyone it has hired, against "+rate(rr)+" in the other "+u.groupsWord(dept)+".",
        detail:hi.label+": "+hi.left+" of "+hi.n+" people in the file have left."+(isFinite(hi12)?" Over the last 12 months, its leavers came to "+rate(hi12)+" of its average headcount"+(isFinite(attr12)?", against "+rate(attr12)+" for the whole company":"")+".":""),
        caveats:["Departments that have existed longer have had more time for people to leave.","A difference between groups does not show what causes it."],
        stat:{value:rate(hi.r),label:hi.label+" vs "+rate(rr)+" elsewhere"},cols:[dept.name].concat(term?[term.name]:[]).concat(stc?[stc.name]:[]),
        facts:{group:hi.label,left:hi.left,hired:hi.n,share_left_pct:hi.r,others_share_left_pct:rr,group_attrition_12m_pct:hi12,company_attrition_12m_pct:attr12},
        /* the highest group is picked after looking, so its comparison is Bonferroni-adjusted, and the overall test must agree */
        test:{name:"chi-square (left vs stayed by group)",p:Math.max(t.p,Math.min(1,tp.p*gs.length)),effect:t.V,effectName:"Cram\u00e9r\u2019s V"},
        chart:{type:"hbar",items:gs.map(function(x){return {label:x.label,value:x.r,hi:x===hi,n:x.n}}),fmt:{t:"share"},ref:{value:100*(restL+hi.left)/(restN+hi.n),label:"overall"}}}));
    }
  }
  /* blank leaving dates for people still employed are expected (INS-16) */
  if(term){var blankActive=0,blank=0;for(i=0;i<N;i++){if(term.values[i]!==term.values[i]){blank++;if(!gone[i])blankActive++}}
    if(blank&&blankActive>=blank*.9)out.notes.push({level:"info",col:term.name,replaces:"blank",text:"\u201c"+term.name+"\u201d is blank for "+u.count(blankActive,"person","people")+" still employed, which is expected."})}
  return out;
}

/* ======================================================================================================
   Ledger: possible duplicate charges, vendor Pareto, largest single items, recurring vendors that grow
   ====================================================================================================== */
function ledger(ctx){
  var u=U(),cs=cols(ctx.table),N=ctx.N,on=u.maskFn(ctx),out={findings:[],kpis:[],notes:[],skipDims:[],timeKpis:true},i;
  var ven=catByName(cs,VENDOR),amt=ctx.P&&!ctx.P.count&&ctx.P.type==="currency"?ctx.P:first(cs,function(c){return isNum(c)&&c.type==="currency"}),dt=ctx.tcol||first(cs,function(c){return c.type==="date"});
  if(!ven||!amt||!dt)return out;
  var sym=amt.sym||"$",F=amt.fmt||{t:"currency",sym:sym},total=0,pos=[];
  for(i=0;i<N;i++){if(!on(i))continue;var a=amt.values[i];if(a===a){total+=a;if(a>0)pos.push(i)}}
  /* 1. possible duplicates: same vendor and amount (to the cent) within 3 days */
  var groups={};for(i=0;i<N;i++){if(!on(i))continue;var v=ven.codes[i],x=amt.values[i],t=dt.values[i];if(v<0||x!==x||x===0||t!==t)continue;var key=v+"|"+Math.round(x*100);(groups[key]=groups[key]||[]).push(i)}
  var dups=[],dupAmt=0;
  Object.keys(groups).forEach(function(k){var rs=groups[k];if(rs.length<2)return;rs.sort(function(a,b){return dt.values[a]-dt.values[b]||a-b});
    for(var j=1;j<rs.length;j++){if(dt.values[rs[j]]-dt.values[rs[j-1]]<=3*DAY){dups.push({row:rs[j],prev:rs[j-1]});dupAmt+=amt.values[rs[j]]}}});
  dups.sort(function(a,b){return Math.abs(amt.values[b.row])-Math.abs(amt.values[a.row])||a.row-b.row});
  if(dups.length){
    var ex=dups.slice(0,3).map(function(d){var same=dt.values[d.row]===dt.values[d.prev];return ven.labels[ven.codes[d.row]]+" "+u.F(amt.values[d.row],{t:"currency",sym:sym,dp:2}).replace(/^(-?)(\D*)([\d.,]+)$/,"$1$2$3")+(same?" twice on "+u.dateLabel(dt.values[d.row]):" on "+u.dateLabel(dt.values[d.prev])+" and "+u.dateLabel(dt.values[d.row]))});
    out.kpis.push(kpi("Possible duplicate charges",{t:"count"},dups.length,money(dupAmt,sym)+" in all",{text:String(dups.length)}));
    out.findings.push(finding({id:"duplicates|"+ven.name+"|"+amt.name,kind:"duplicates",score:58+Math.min(16,dups.length*2),title:"Possible duplicate charges",
      headline:u.count(dups.length,"charge")+" look"+(dups.length===1?"s":"")+" like "+(dups.length===1?"a duplicate":"duplicates")+": the same "+u.ph(ven.name)+" and amount within 3 days, "+money(dupAmt,sym)+" in all.",
      detail:(dups.length>3?"The largest: ":"")+ex.join("; ")+".",caveats:["Some repeats are genuine, such as two equal orders. Check them against invoices."],
      stat:{value:String(dups.length),label:"possible duplicates, "+money(dupAmt,sym)},cols:[amt.name,ven.name,dt.name],
      facts:{possible_duplicates:dups.length,duplicate_value:dupAmt,rows:dups.map(function(d){return d.row})},
      chart:null}));
  }
  /* 2. vendor Pareto */
  var K=ven.labels.length,vs=new Float64Array(K),vn=new Float64Array(K);for(i=0;i<N;i++){if(!on(i))continue;var c=ven.codes[i],y=amt.values[i];if(c>=0&&y===y){vs[c]+=y;vn[c]++}}
  var posTot=0;for(i=0;i<K;i++)if(vs[i]>0)posTot+=vs[i];
  if(K>=6&&posTot>0){
    var ord=[];for(i=0;i<K;i++)if(vs[i]>0)ord.push(i);ord.sort(function(a,b){return vs[b]-vs[a]});
    var cum=0,n80=0;for(i=0;i<ord.length;i++){cum+=100*vs[ord[i]]/posTot;n80++;if(cum>=80)break}
    cum=0;var items=ord.slice(0,10).map(function(j){var sh=100*vs[j]/posTot;cum+=sh;return {label:ven.labels[j],value:vs[j],share:sh,cum:cum,hi:cum-sh<80}});
    if(ord.length>10){var rest=0;ord.slice(10).forEach(function(j){rest+=vs[j]});items.push({label:"All other "+(ord.length-10),value:rest,share:100*rest/posTot,cum:100,hi:false,other:true})}
    var top=ord[0],top1=100*vs[top]/posTot;
    if(n80<=Math.ceil(ord.length*.5))out.findings.push(finding({id:"pareto|"+ven.name+"|"+amt.name,kind:"concentration",score:46+Math.min(22,(1-n80/ord.length)*30)+(top1>=20?4:0),title:"Spending by "+u.ph(ven.name)+", largest first",
      headline:n80+" of "+ord.length+" "+u.plural(u.ph(ven.name))+" account for 80% of spending; "+ven.labels[top]+" alone is "+S().pct(top1)+".",
      detail:ven.labels[top]+" totals "+money(vs[top],sym)+" across "+u.count(vn[top],"charge")+". "+(ord.length>1?"Next is "+ven.labels[ord[1]]+" at "+money(vs[ord[1]],sym)+" ("+S().pct(100*vs[ord[1]]/posTot)+").":""),
      caveats:[posTot!==total?"Refunds and credits are left out of the shares.":null],stat:{value:String(n80),label:"of "+ord.length+" make up 80%"},cols:[amt.name,ven.name],
      facts:{groups:ord.length,groups_to_reach_80pct:n80,top_group:ven.labels[top],top_value:vs[top],top_share_pct:top1,total:posTot},
      chart:{type:"pareto",items:items,fmt:F,mark:.8}}));
  }
  /* 3. largest single items */
  if(pos.length>=20){
    var sorted=pos.slice().sort(function(a,b){return amt.values[b]-amt.values[a]||a-b}),mx=sorted[0],md=u.med(pos.map(function(r){return amt.values[r]}));
    if(md>0&&amt.values[mx]>=10*md){
      var d0=S().describe(pos.map(function(r){return amt.values[r]})),step=Math.max(1,Math.ceil(pos.length/2000)),vals=[];for(i=0;i<pos.length;i+=step)vals.push(amt.values[pos[i]]);
      var lbl=function(r){return ven.labels[ven.codes[r]]+", "+u.dateLabel(dt.values[r]).replace(/, \d{4}$/,"")};
      out.findings.push(finding({id:"largest|"+amt.name,kind:"outliers",score:44+Math.min(20,Math.log10(amt.values[mx]/md)*10),title:"The largest single charges"+(/^amounts?$/i.test(u.ph(amt.name))?"":" by "+u.ph(amt.name)),
        headline:"The largest single charge is "+money(amt.values[mx],sym)+" ("+lbl(mx)+"), "+S().pct(100*amt.values[mx]/posTot)+" of all spending.",
        detail:"That is "+Math.round(amt.values[mx]/md)+" times a typical charge of "+money(md,sym)+". Next: "+sorted.slice(1,3).map(function(r){return money(amt.values[r],sym)+" ("+lbl(r)+")"}).join(" and ")+".",
        caveats:["Large is not the same as wrong. Check one-off items before comparing months."],stat:{value:money(amt.values[mx],sym),label:lbl(mx)},cols:[amt.name,ven.name,dt.name],
        facts:{largest:amt.values[mx],largest_vendor:ven.labels[ven.codes[mx]],largest_date:u.dateLabel(dt.values[mx]),typical:md,share_of_total_pct:100*amt.values[mx]/posTot},
        chart:{type:"strip",values:vals,marks:sorted.slice(0,3).map(function(r){return {value:amt.values[r],label:lbl(r)}}),fences:{lo:d0.loFence,hi:d0.hiFence},fmt:F,log:d0.max/d0.median>100}}));
    }
  }
  /* 4. recurring vendors (or, failing that, spending categories) that cost more each month */
  var mi=new Int32Array(N),mmin=Infinity,mmax=-Infinity;for(i=0;i<N;i++){var tv=dt.values[i];mi[i]=tv===tv?u.bIndex(tv,"month"):-1;if(mi[i]>=0){if(mi[i]<mmin)mmin=mi[i];if(mi[i]>mmax)mmax=mi[i]}}
  var M=mmax-mmin+1,need=Math.max(6,Math.ceil(M*.75));
  function growth(dim){
    var K2=dim.labels.length,grid=[],j;for(j=0;j<K2;j++)grid.push(new Float64Array(M));
    for(j=0;j<N;j++){if(!on(j))continue;var cv=dim.codes[j],av=amt.values[j];if(cv<0||av!==av||mi[j]<0)continue;grid[cv][mi[j]-mmin]+=av}
    var cands=[];
    for(j=0;j<K2;j++){var ys=Array.from(grid[j]),present=ys.filter(function(z){return z>0}).length;if(present<need)continue;
      var mk=u.mannKendall(ys);if(!(mk.z>0))continue;var ts=u.theilSen(ys.map(function(z){return z>0?Math.log(z):null}));if(!ts)continue;
      cands.push({i:j,p:mk.p,g:100*(Math.exp(ts.slope)-1),ys:ys})}
    var qv=u.bh(cands.map(function(c){return c.p}));cands.forEach(function(c,k){c.q=qv[k]});
    return cands.filter(function(c){return c.q<.05&&c.g>=2}).sort(function(a,b){return a.q-b.q||b.g-a.g});
  }
  if(M>=6&&M<=60){
    var gdim=ven,grow=growth(ven),isVen=true;
    if(!grow.length){var catc=catByName(cs,/category|\baccount\b|\bgl\b|expense type|\btype\b/);if(catc&&catc!==ven&&catc.labels.length<=40){grow=growth(catc);gdim=catc;isVen=false}}
    if(grow.length){
      var names=grow.slice(0,3).map(function(c){return gdim.labels[c.i]}),g0=grow[0],lab=function(m){return u.bLabel(m+mmin,"month",true)},what=isVen?"regular "+u.plural(u.ph(gdim.name)):u.plural(u.ph(gdim.name));
      var sumY=new Array(M).fill(0);grow.forEach(function(c){c.ys.forEach(function(z,j){sumY[j]+=z})});
      out.findings.push(finding({id:"recurring|"+gdim.name+"|"+amt.name,kind:"trend",score:50+Math.min(24,grow.length*3+g0.g),title:(grow.length===1?gdim.labels[g0.i]:cap1(what))+" by month",
        headline:grow.length===1?gdim.labels[g0.i]+" costs more almost every month, growing about "+S().pct(g0.g)+" a month.":u.count(grow.length,isVen?"regular "+u.ph(gdim.name):u.ph(gdim.name),what)+" cost more month after month; "+u.listAnd(names)+" grew the most steadily, "+names[0]+" by about "+S().pct(g0.g)+" a month.",
        detail:(grow.length===1?"It":"Together they")+" went from "+money(sumY[0],sym)+" in "+u.bLabel(mmin,"month")+" to "+money(sumY[M-1],sym)+" in "+u.bLabel(mmax,"month")+". "+(isVen?"Regular means billed in at least "+need+" of the "+M+" months.":"Only "+u.plural(u.ph(gdim.name))+" with spending in at least "+need+" of the "+M+" months are checked."),
        caveats:[M<12?"Covers only "+M+" months.":null],stat:{value:"+"+S().pct(g0.g),label:gdim.labels[g0.i]+", per month"},cols:[amt.name,gdim.name,dt.name],
        facts:{growing_groups:grow.length,steadiest:gdim.labels[g0.i],monthly_growth_pct:g0.g,first_month_total:sumY[0],last_month_total:sumY[M-1]},
        test:{name:"Mann-Kendall trend, BH across "+u.plural(u.ph(gdim.name)),p:g0.q,effect:g0.g/100,effectName:"monthly growth"},
        chart:{type:"line",labels:sumY.map(function(_,j){return lab(j)}),values:sumY,fmt:F,zero:true}}));
    }
  }
  return out;
}

/* ======================================================================================================
   Inventory: value = on hand x unit cost, items at or below reorder point, dead stock, days of cover
   ====================================================================================================== */
function inventory(ctx){
  var u=U(),cs=cols(ctx.table),N=ctx.N,on=u.maskFn(ctx),out={findings:[],kpis:[],notes:[],skipDims:[],timeKpis:false,ratios:[]},i;
  var oh=numByName(cs,ONHAND),uc=numByName(cs,/\bunit cost\b|\bcost per unit\b/)||numByName(cs,/\bcost\b/)||numByName(cs,UCOST),ro=numByName(cs,REORDER),sold=numByName(cs,SOLD);
  if(!oh||!uc)return out;
  var sym=uc.sym||"$",cat=catByName(cs,/category|department|\btype\b|\bclass\b|\bgroup\b|\bfamily\b/);
  out.ratios.push({name:"Inventory value",num:oh.name,den:uc.name,kind:"product"});
  var val=new Float64Array(N),tot=0,n=0;for(i=0;i<N;i++){var a=oh.values[i],b=uc.values[i];val[i]=on(i)&&a===a&&b===b?a*b:NaN;if(val[i]===val[i]){tot+=val[i];n++}}
  if(n<10||!(tot>0))return out;
  out.kpis.push(kpi("Inventory value",{t:"currency",sym:sym},tot,u.count(n,"item"),{text:money(tot,sym)}));
  if(ro){
    var low=[],zero=0;for(i=0;i<N;i++){if(!on(i))continue;var h=oh.values[i],r=ro.values[i];if(h===h&&r===r&&h<=r){low.push(i);if(h<=0)zero++}}
    out.kpis.push(kpi("At or below reorder point",{t:"count"},low.length,"of "+u.count(n,"item"),{text:String(low.length)}));
    if(low.length){
      var byCat=null,chart=null;if(cat){byCat=new Float64Array(cat.labels.length);low.forEach(function(r){var g=cat.codes[r];if(g>=0)byCat[g]++});
        var oc=cat.labels.map(function(_,j){return j}).sort(function(a,b){return byCat[b]-byCat[a]});chart={type:"hbar",items:oc.filter(function(j){return byCat[j]>0}).map(function(j,x){return {label:cat.labels[j],value:byCat[j],hi:x===0}}),fmt:{t:"count"}}}
      var cover=null,win=sold?(String(sold.name).match(/(\d+)\s*days?/i)||[])[1]:null;win=win?+win:sold?90:null;
      if(sold&&win){var cv=[];for(i=0;i<N;i++){if(!on(i))continue;var s=sold.values[i],q=oh.values[i];if(s>0&&q===q)cv.push(q/(s/win))}if(cv.length>=10)cover=u.med(cv)}
      out.findings.push(finding({id:"reorder|"+oh.name,kind:"reorder",score:56+Math.min(20,100*low.length/n),title:"Items at or below their reorder point"+(cat?", by "+u.ph(cat.name):""),
        headline:low.length+" of "+u.count(n,"item")+" "+(low.length===1?"is":"are")+" at or below "+(low.length===1?"its":"their")+" reorder point"+(zero?"; "+zero+" "+(zero===1?"is":"are")+" out of stock":"")+".",
        detail:"An item counts when "+u.ph(oh.name)+" is at or below "+u.ph(ro.name)+"."+(cover!=null?" At the recent sales pace, the typical item has about "+Math.round(cover)+" days of stock.":""),
        caveats:[],stat:{value:String(low.length),label:"items at or below reorder"},cols:[oh.name,ro.name].concat(cat?[cat.name]:[]),
        facts:{at_or_below_reorder:low.length,out_of_stock:zero,items:n,median_days_of_cover:cover},chart:chart}));
    }
  }
  if(sold){
    var dead=0,dv=0;for(i=0;i<N;i++){if(!on(i))continue;var s2=sold.values[i];if(s2===0&&val[i]===val[i]){dead++;dv+=val[i]}}
    if(dead){var share=100*dv/tot,ds=100*dead/n;
      out.kpis.push(kpi("Dead stock, share of value",{t:"percent",dp:0},share,u.count(dead,"item")+" with no sales",{text:Math.round(share)+"%"}));
      var chart2=null;if(cat){var dvc=new Float64Array(cat.labels.length);for(i=0;i<N;i++){if(!on(i))continue;if(sold.values[i]===0&&val[i]===val[i]&&cat.codes[i]>=0)dvc[cat.codes[i]]+=val[i]}
        var od=cat.labels.map(function(_,j){return j}).sort(function(a,b){return dvc[b]-dvc[a]});chart2={type:"hbar",items:od.filter(function(j){return dvc[j]>0}).map(function(j,x){return {label:cat.labels[j],value:dvc[j],share:100*dvc[j]/dv,hi:x===0}}),fmt:{t:"currency",sym:sym},showShare:true}}
      var wtxt=(String(sold.name).match(/\(([^)]*)\)/)||[])[1];
      if(share>=5)out.findings.push(finding({id:"deadstock|"+sold.name,kind:"deadstock",score:58+Math.min(24,share*.6),title:"Dead stock: items with no sales"+(cat?", by "+u.ph(cat.name):""),
        headline:dead+" "+(dead===1?"item":"items")+" ("+S().pct(ds)+") sold nothing"+(wtxt?" in the "+wtxt.toLowerCase():"")+", yet "+(dead===1?"it holds":"they hold")+" "+S().pct(share)+" of inventory value ("+money(dv,sym)+").",
        detail:"Inventory value is "+u.ph(oh.name)+" times "+u.ph(uc.name)+", "+money(tot,sym)+" in all.",caveats:["New items and seasonal stock can show no recent sales for good reasons."],
        stat:{value:S().pct(share),label:"of value in "+u.count(dead,"item")+" with no sales"},cols:[sold.name,oh.name,uc.name].concat(cat?[cat.name]:[]),
        facts:{dead_items:dead,dead_item_share_pct:ds,dead_value:dv,dead_value_share_pct:share,inventory_value:tot},chart:chart2}));
    }
  }
  return out;
}

var RUN={pipeline:pipeline,survey:survey,roster:roster,ledger:ledger,inventory:inventory};
function analyze(id,ctx){var f=RUN[id];if(!f||!ctx||!ctx.table)return {findings:[],kpis:[],notes:[],skipDims:[]};return f(ctx)}
function run(id,ctx){return analyze(id,ctx).findings}

EA.recipes={classify:classify,run:run,analyze:analyze,byId:byId,ids:IDS.slice(),labels:LABELS,scales:SCALES,likertOf:likertOf,money:money};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
