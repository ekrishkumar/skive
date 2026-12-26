/* Skive A engine: the book, part two (EA.book.compose). Second edition.
   The remaining questions (currency ledgers, joins, registers, repeated rows, positions, supply against demand, plan variance),
   the adapters that turn first-edition findings into spreads, the selection loop and the claim check.
   Load order: stats.js, ingest.js, analyze.js, insights.js, recipes.js, semantics.js, book.js, pages.js, opening.js, everyday.js, compose.js, engine.js. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var P=EA.book._p,Q=EA.book.Q;
function SM(){return EA.semantics}
function S(){return EA.stats}
var show=P.show,signed=P.signed,pc=P.pc,pc0=P.pc0,q=P.q,cap=P.cap,list=P.list,clip=P.clip,plain=P.plain,nounP=P.nounP,nWord=P.nWord,mName=P.mName,mTitle=P.mTitle,up=P.up,asDim=P.asDim,entityDim=P.entityDim,
  sumAll=P.sumAll,groupSums=P.groupSums,finish=P.finish,reject=P.reject,choice=P.choice,fact=P.fact,ON=P.ON,MINUS=P.MINUS,ARROW=P.ARROW,DAY=P.DAY;
var MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],MONTHS_LONG=["January","February","March","April","May","June","July","August","September","October","November","December"];
function r4(x){return Math.round(x*1e4)/1e4}
function cell(c,i){if(c.values){var v=c.values[i];if(v!==v)return "";if(c.type==="date"){return c.keys?c.keys[i]:S().dateLabel(v)}var u0=SM().unitOf(c);if(c.signs)return c.signs[i]?show(v,SM().ccyFmt(c.signs[i]),null):show(v,{t:"number"},4);return show(v,SM().fmtOf(c,u0),c.type==="currency"||u0.kind==="currency"?null:4)}if(c.codes){var k=c.codes[i];return k>=0?(c.asWritten&&c.asWritten[k]!=null?c.asWritten[k]:c.labels[k]):""}if(c.keys)return c.keys[i]||"";return ""}

/* ---------------- 7. amounts in several currencies ---------------- */
function moneyish(m){return m.kind!=="balance"&&/^(amount|amt|value|cost|total cost|net|gross|total amount)$/.test(SM().norm(m.unit.bare||m.name))}
function orq(R,c){var a=R.d.labels.filter(function(l,j){return R.cls[j]===c}).slice(0,3).map(q);return a.length<2?a.join(""):a.slice(0,-1).join(", ")+" or "+a[a.length-1]}
function qCurrency(X,rel){
  var dim=X.byName[rel.dim],m=X.sem.measure(rel.measures[0]);if(!dim||!m)return null;if(dim.labels)dim=SM().oneCase(dim);
  var O=EA.book.opening,T=X.sem.time,idc=X.sem.ids[0]||null,cols=[],total=0,i,
    /* what is held on a date is read on the latest date; only amounts are added over all of them */
    level=m.kind==="balance"&&T&&T.distinct.length>1,ix=level?T.distinct.length-1:-1,last=level?T.distinct[ix]:null,before=level?T.distinct[ix-1]:null,neg=false;
  function sumOf(o,g,t){var s=0,k=0;for(var r=0;r<X.N;r++){if(dim.codes[r]!==g||t!=null&&T.t[r]!==t)continue;var x=o.col.values[r];if(x!==x)continue;s+=x;k++}return {v:s,n:k}}
  dim.labels.forEach(function(l,g){var code=SM().ccyName(l),f=SM().ccyFmt(l),ent=[],net=0;
    for(i=0;i<X.N;i++){if(dim.codes[i]!==g||level&&T.t[i]!==last)continue;var v=m.col.values[i];if(v!==v)continue;if(v<0)neg=true;net+=v;total+=v;ent.push({id:idc?idc.keys[i]:"row "+(i+1),date:T?(T.col.keys?T.col.keys[i]:T.label(T.t[i])):"",value:v})}
    cols.push({code:code,fmt:f,net:net,entries:ent,g:g,was:level?sumOf(m,g,before):null})});
  cols=cols.filter(function(c0){return c0.entries.length});if(cols.length<2)return null;
  /* what went each way, and what fell through, inside each currency */
  var way=X.sem.rel("sidesIn"),fall=X.sem.rel("stoodIn"),mine=function(r){return r&&r.measures.indexOf(m.name)>=0?r:null},wayA=mine(way),fallA=mine(fall);way=wayA&&!wayA.off&&!neg?wayA:null;fall=fallA&&!fallA.off&&!way&&!level?fallA:null;
  var whole=cols.map(function(c){return c.net}),lost9={n:0,v:cols.map(function(){return 0})},open9={n:0,v:cols.map(function(){return 0})},none9={n:0,v:cols.map(function(){return 0})};
  if(way||fall)cols.forEach(function(c,k){var keep=[];c.a=c.b=c.na=c.nb=0;c.net=0;
    for(i=0;i<X.N;i++){if(dim.codes[i]!==c.g||level&&T.t[i]!==last)continue;var v=m.col.values[i];if(v!==v)continue;var e={id:idc?idc.keys[i]:"row "+(i+1),date:T?(T.col.keys?T.col.keys[i]:T.label(T.t[i])):"",value:v};
      if(way){var s=way.d.codes[i]<0?0:way.side[way.d.codes[i]];if(!s){none9.n++;none9.v[k]+=v;continue}if(s>0){c.a+=v;c.na++}else{c.b+=v;c.nb++;e.value=-v}c.net+=e.value;keep.push(e)}
      else{var cl=fall.row[i];if(cl===3){lost9.n++;lost9.v[k]+=v;continue}if(cl===2&&fall.cls.indexOf(1)>=0){open9.n++;open9.v[k]+=v;continue}c.net+=v;keep.push(e)}}
    c.entries=keep});
  if(way&&!cols.some(function(c){return c.a&&c.b}))way=null;
  /* amounts whose row names no currency are shown, never put with one of the others */
  var bare=[];for(i=0;i<X.N;i++){if(dim.codes[i]>=0||level&&T.t[i]!==last)continue;var b9=m.col.values[i];if(b9===b9)bare.push({id:idc?idc.keys[i]:"row "+(i+1),date:T?(T.col.keys?T.col.keys[i]:T.label(T.t[i])):"",value:b9})}
  cols.sort(function(a,b){return a.code<b.code?-1:1});
  var dp=neg||level?m.dp:O.dpT(Object.assign({},m,{col:Object.assign({},m.col,{type:"currency"})})),nm=mName(m),Nm=cap(nm),net=neg&&!level;
  reject(X,"One "+nm+" of "+show(total,{t:"number"},m.dp),"It adds "+list(cols.map(function(c){return c.code}))+" as if they were one currency; no exchange rate is in the sheet.","mixed_currency_total");
  var DO=X.read.dateOrder,amb=T&&T.col.keys&&DO&&DO.value&&DO.confidence!=="proven"&&!DO.user,ex=amb?T.col.keys[0]:"",pick=null;
  if(amb){var mm=/^(\d{1,2})\D(\d{1,2})\D(\d{2,4})$/.exec(ex);
    if(mm&&+mm[1]<=12&&+mm[2]<=12)pick=choice(X,{id:"dates:"+T.name,field:T.name,question:"Is "+ex+" the "+ordinal(+mm[1])+" of "+MONTHS_LONG[+mm[2]-1]+", or "+MONTHS_LONG[+mm[1]-1]+" "+(+mm[2])+"?",why:"Every date in "+q(T.name)+" has a day and a month of 12 or less, so the order cannot be proved from the sheet.",
      options:[{id:"dmy",label:"Day first: "+(+mm[1])+" "+MONTHS_LONG[+mm[2]-1],effect:"Reads every date day-first, so months can be compared.",apply:[{op:"set",key:"dateOrder",value:"dmy"}]},{id:"mdy",label:"Month first: "+MONTHS_LONG[+mm[1]-1]+" "+(+mm[2]),effect:"Reads every date month-first, so months can be compared.",apply:[{op:"set",key:"dateOrder",value:"mdy"}]}]});else amb=false}
  if(way||fall)cols=cols.filter(function(c,k){c.k9=k;return c.entries.length});if((way||fall)&&cols.length<2)return null;
  if(wayA){var wd=wayA.d,wn=[P.sideName(wayA,true,m,O.money(m)||moneyish(m)),P.sideName(wayA,false,m,O.money(m)||moneyish(m))];
    choice(X,{id:"sides:"+wd.name,field:m.name,question:"Does "+q(wd.name)+" say which way each amount went?",why:"Every figure under "+q(m.name)+" is written without a minus sign, and "+q(wd.name)+" sorts the rows into "+list(wayA.a.map(q))+" and "+list(wayA.b.slice(0,3).map(q))+".",status:"inferred",
      options:[{id:"apart",label:"Yes, keep them apart",effect:cap(wn[0])+" and "+wn[1]+" are added up separately within each currency."},{id:"all",label:"No, add every row",effect:"Every row counts towards one total for its currency."}]})}
  if(fallA&&!wayA)choice(X,{id:"stood:"+fallA.d.name,field:m.name,question:"Should the rows that "+(fallA.word?"were "+fallA.word:"are marked "+orq(fallA,3))+" count?",why:"Their amounts are on the sheet, but "+q(fallA.d.name)+" says they did not go ahead.",status:"inferred",options:[{id:"apart",label:"No, leave them out",effect:"Each total is what went ahead."},{id:"all",label:"Yes, count every row",effect:"Each total counts every row in its currency."}]});
  if(way)reject(X,"One total for "+cols[0].code+" of "+show(whole[cols[0].k9],cols[0].fmt,dp),q(way.d.name)+" sorts the rows into opposite directions, so one total would add them together.","opposite_directions_added");
  if(fall&&lost9.n)reject(X,"One total for "+cols[0].code+" of "+show(whole[cols[0].k9],cols[0].fmt,dp),"It would count rows that did not go ahead as if they had.","cancelled_rows_counted");
  var nets=cols.map(function(c){return show(c.net,c.fmt,dp)}),what=net||way?"Net ":"",tbl={head:[idc?idc.name:"Row",T?T.name:"",rel.dim,m.name],rows:[]};
  cols.forEach(function(c){c.entries.slice(0,400).forEach(function(e){tbl.rows.push([e.id,e.date,c.code,show(e.value,c.fmt,m.dp)])});tbl.rows.push([(net?"Net ":"All ")+c.code,"","",show(c.net,c.fmt,dp)])});
  bare.slice(0,400).forEach(function(e){tbl.rows.push([e.id,e.date,"not named",show(e.value,{t:"number"},m.dp)])});
  var on=level?ON(X)+T.label(last):"",sp=T&&!level?O.span(X):null,said=list(cols.map(function(c){return c.code})),n0=0;cols.forEach(function(c){n0+=c.entries.length});
  /* the other money columns on the same rows, each kept by currency too */
  var more=net||level?[]:rel.measures.slice(1,4).map(function(nm2){var o=X.sem.measure(nm2);var dpo=o?O.dpT(Object.assign({},o,{col:Object.assign({},o.col,{type:"currency"})})):0;return o&&o.kind==="flow"?{m:o,v:cols.map(function(c){return show(sumOf(o,c.g,null).v,c.fmt,dpo)})}:null}).filter(Boolean),
    beside=net||level?[]:O.companions(X,m,2);
  var head=net?"The ledger nets to "+list(nets.map(function(n){return "*"+n+"*"}))+"; "+said+" are not added together."
    :level?Nm+on+": "+list(nets.map(function(n){return "*"+n+"*"}))+"; "+said+" are not added together."
    :Nm+" came to "+list(nets.map(function(n){return "*"+n+"*"}))+(sp?sp.text:"")+" over "+O.rowsText(X,n0)+(fall&&fall.cls.indexOf(1)>=0?fall.word?" that were not "+fall.word:fall.d.labels.filter(function(l,j){return fall.cls[j]===1}).length<=3?" marked "+orq(fall,1):" that went ahead":"")+"; "+said+" are not added together.";
  var forms9={};if(way){var W9=[P.sideName(way,true,m,O.money(m)||moneyish(m),forms9),P.sideName(way,false,m,O.money(m)||moneyish(m),forms9)],top9=cols.length<=3?cols:cols.slice().sort(function(a,b){return b.entries.length-a.entries.length}).slice(0,3),V9=function(x,c){return show(x,c.fmt,dp)};
    head=cap(W9[0])+(level?" stood at ":" came to ")+"*"+V9(top9[0].a,top9[0])+"* and "+W9[1]+" "+(level?"at ":"to ")+"*"+V9(top9[0].b,top9[0])+"* in "+top9[0].code+(top9.length>2?", ":" and ")+top9.slice(1).map(function(c,j){return (j&&j===top9.length-2?"and ":"")+(level?"at ":"to ")+"*"+V9(c.a,c)+"* and *"+V9(c.b,c)+"* in "+c.code}).join(", ")+(cols.length>3?", with "+(cols.length-3)+" more "+(cols.length===4?"currency":"currencies")+" below":"")+(level?ON(X)+T.label(last):sp?sp.text:"")+"."}
  var deck=net?cols.map(function(c){return c.code+": "+list(c.entries.slice(0,4).map(function(e){return show(e.value,{t:"number"},m.dp)}).concat(c.entries.length>4?[(c.entries.length-4)+" more"]:[]))+"."}).join(" ")
    :level?"Since "+T.label(before)+": "+list(cols.map(function(c){var d=c.net-c.was.v;return c.code+" "+(Math.abs(d)<.5*Math.pow(10,-(dp||0))?"unchanged":signed(d,c.fmt,dp))}))+"."
    :list(cols.map(function(c){return show(c.entries.length,{t:"number"},0)+" in "+c.code}))+"."+more.map(function(o){return " "+cap(mTitle(o.m))+" came to "+list(o.v)+"."}).join("");
  if(way){var plus9=cols.filter(function(c){return c.net>=0}),less9=cols.filter(function(c){return c.net<0}),of9=function(L){return list(L.map(function(c){return show(Math.abs(c.net),c.fmt,dp)}))},cash9=!/^(stock|border|trade|owe|loan|worth|account)$/.test(way.t);
    deck=(cash9?(plus9.length?"That leaves "+of9(plus9)+(less9.length?"; ":""):"")+(less9.length?(plus9.length?"in ":"In ")+list(less9.map(function(c){return c.code}))+", "+of9(less9)+" more went out than came in":""):"The first less the second is "+list(cols.map(function(c){return signed(c.net,c.fmt,dp)})))+". "+said+" are not added together."+(none9.n?" "+cap(nWord(none9.n))+" "+(none9.n===1?"row":"rows")+(way.o.length||way.odd.length?" marked "+list(way.odd.concat(way.o).slice(0,3).map(q)):" with no "+way.d.name.toLowerCase())+" "+(none9.n===1?"is":"are")+" in neither.":"")}
  if(fall){var amt9=function(o){return list(cols.map(function(c){return o.v[c.k9]?show(o.v[c.k9],c.fmt,dp):""}))},un9=O.rowNoun(X)||"row";if(/^(row|reading|date|timestamp)$/.test(un9))un9="row";
    deck+=(open9.n?" "+cap(amt9(open9))+" is still open on "+open9.n+" "+nounP(un9,open9.n)+".":"")+(lost9.n?" Another "+amt9(lost9)+" on "+lost9.n+" "+nounP(un9,lost9.n)+" "+(fall.word?"that "+(lost9.n===1?"was ":"were ")+fall.word:"marked "+orq(fall,3))+" is not counted.":"")}
  if(bare.length)deck+=" "+cap(nWord(bare.length))+" "+(bare.length===1?"amount names":"amounts name")+" no currency and "+(bare.length===1?"is":"are")+" in none of these: "+list(bare.slice(0,3).map(function(e){return show(e.value,{t:"number"},m.dp)}).concat(bare.length>3?[(bare.length-3)+" more"]:[]))+".";
  deck+=" One total would need an exchange rate the sheet does not give."+(amb?" The dates could be day-first or month-first ("+ex+"), so they are shown as written.":"");
  return finish(X,{id:"book|ccy|"+m.name,score:X.sem.measures.some(function(o){return o.convertedFrom===m.name})?72:92,title:mTitle(m)+" by currency",cols:rel.measures.slice(0,1).concat(more.map(function(o){return o.m.name})).concat([rel.dim]).concat(T?[T.name]:[]).concat(idc?[idc.name]:[]),facts:{currencies:cols.length},chart:null,
    book:{q:"separate_ledgers",names:way?{col:way.d.name,labels:way.a.concat(way.b,way.o||[]),forms:forms9}:undefined,line:mTitle(m)+" kept by currency",scope:cols.length+" currencies, not converted",ask:amb&&pick==null?"dates:"+T.name:null,controls:[],initial:"all",states:{all:{kind:"observed",fig:nets.slice(0,2).join(" \u00b7 "),figCap:way?W9[0]+" less "+W9[1]+", each currency on its own":net?"net, each currency on its own":nm+(level?", "+T.label(last):"")+", each currency on its own",
      head:head,deck:deck,
      ledger:way&&cols.length<=3?cols.reduce(function(a,c){return a.concat([[c.code+", "+W9[0],c.na+" "+(c.na===1?"entry":"entries"),show(c.a,c.fmt,dp)],[c.code+", "+W9[1],c.nb+" "+(c.nb===1?"entry":"entries"),(c.b?P.MINUS:"")+show(c.b,c.fmt,dp)]])},[]):cols.map(function(c){return [what+c.code,c.entries.length+" "+(c.entries.length===1?"entry":"entries"),show(c.net,c.fmt,dp)]}).concat(beside.map(function(x){return [mTitle(x.m),x.p.note,x.p.text]})),
      plate:{columns:cols.map(function(c){return {code:c.code,fmt:c.fmt,net:c.net,entries:c.entries}}),dp:m.dp},numbers:{values:cols.map(function(c){return [what+c.code,show(c.net,c.fmt,dp)]}),table:tbl}}},
      plate:{type:"ledgercols",stock:"brown",caption:way?"One column per currency, each on its own scale: "+W9[0]+" above the line, "+W9[1]+" below. No combined axis.":net?"One signed column per currency, each on its own scale. No combined axis.":"One column per currency, each on its own scale. No combined axis."},
      plan:{question:"separate_ledgers",factKeys:cols.map(function(c){return "net."+c.code}),group:rel.dim,renderer:"signed_ledger_columns",domain:"per_currency",action:null,fallback:"ledger_table"},
      facts:cols.map(function(c){return fact("net."+c.code,what+(net||way?"":Nm+", ")+c.code,c.net,show(c.net,c.fmt,dp))}).concat(way?cols.reduce(function(a,c){return a.concat([fact("in."+c.code,cap(W9[0])+", "+c.code,c.a,show(c.a,c.fmt,dp)),fact("out."+c.code,cap(W9[1])+", "+c.code,c.b,show(c.b,c.fmt,dp))])},[]):[]).concat([fact("ccy.rows",cap(nounP(O.rowNoun(X)||"row",2)),n0,show(n0,{t:"number"},0))]).concat(more.reduce(function(a,o,j){return a.concat(o.v.map(function(t,k){return fact("ccy.more"+j+"."+cols[k].code,mTitle(o.m)+", "+cols[k].code,sumOf(o.m,cols[k].g,null).v,t)}))},[])),
      numbers:{formula:way?"For each currency, "+W9[0]+" and "+W9[1]+" are the sums of "+q(m.name)+" over the rows "+q(way.d.name)+" puts on each side. Currencies are never added to each other.":(net?"Net for a currency":level?"The figure for a currency":"The total for a currency")+" = sum of "+q(m.name)+" over its rows"+(level?" on the latest date":"")+". Currencies are never added to each other.",period:amb?"Dates shown as written; day and month order unconfirmed":level?T.label(last):(T?T.label(T.distinct[0])+" to "+T.label(T.distinct[T.distinct.length-1]):"All rows"),comparison:level?"The latest date against the one before, within each currency":"None across currencies",caveat:"A total across currencies needs an exchange rate and a date for it."},
      why:{reason:q(rel.dim)+" holds "+cols.length+" currency codes, so one sum would mix units.",alternative:"Adding every row gives "+show(total,{t:"number"},m.dp)+", a number in no currency.",limit:amb?"The date order is unconfirmed, so no period comparison is made.":"No conversion is attempted.",invalid:"A stated exchange rate would allow one converted total, labeled as such."}}});
}
function ordinal(n){var s=["th","st","nd","rd"],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])}

/* ---------------- 8. two tables and a proposed key ---------------- */
function qJoin(X,rel){
  var m=X.sem.measures.filter(function(x){return x.kind==="flow"})[0]||null,key=rel.key,kc=asDim(X.byName[key]),f=m?m.fmt:{t:"number"},dp=m?m.dp:0;
  var amt={};if(m&&kc){var g=groupSums(X,m,kc);kc.labels.forEach(function(l,i){amt[l]=g.sum[i]})}
  var before=m?sumAll(m):0,left=0,inner=0;Object.keys(rel.left.counts).forEach(function(k){var a=amt[k]||0,rc=rel.right.counts[k]||0;left+=a*Math.max(1,rc);inner+=a*rc});
  var many=rel.many,noun=SM().nounOf(key),L=rel.left,R=rel.right,keysL=Object.keys(L.counts).sort(),keysR=Object.keys(R.counts).sort();
  var states={},controls=[],tbl={head:[key,"Rows here","Rows in "+rel.other].concat(m?[m.name,"After a join"]:[]),rows:keysL.concat(rel.rightOnly).map(function(k){var a=amt[k]||0,rc=R.counts[k]||0,lc=L.counts[k]||0;return [k,String(lc),String(rc)].concat(m?[lc?show(a,f,dp):"",lc?show(a*Math.max(1,rc),f,dp):""]:[])})};
  var plate={key:key,left:keysL.map(function(k){return {key:k,n:L.counts[k],amount:m?amt[k]:null}}),right:keysR.map(function(k){return {key:k,n:R.counts[k]}}),matched:rel.matched,many:many.map(function(x){return x.key}),leftOnly:rel.leftOnly,rightOnly:rel.rightOnly,other:rel.other,fmt:f,dp:dp};
  var unmatched=(rel.leftOnly.length?list(rel.leftOnly)+" "+(rel.leftOnly.length===1?"has":"have")+" rows here but none in "+rel.other+". ":"")+(rel.rightOnly.length?list(rel.rightOnly)+" "+(rel.rightOnly.length===1?"appears":"appear")+" only in "+rel.other+".":"");
  if(many.length){
    var k0=many[0];
    if(m)reject(X,cap(mName(m))+" of "+show(left,f,dp)+" after joining on "+key,"The join repeats "+k0.key+"\u2019s "+k0.left+" rows for each of its "+k0.right+" matches, so "+show(amt[k0.key],f,dp)+" is counted "+k0.right+" times. The total before the join is "+show(before,f,dp)+".","join_multiplies_totals");
    states.separate={kind:"observed",fig:m?show(before,f,dp):rel.matched.length+" of "+keysL.length,figCap:m?mName(m)+", this table alone":"keys matched",
      head:m?"Joining on "+key+" would count "+k0.key+"\u2019s *"+show(amt[k0.key],f,dp)+"* "+(k0.right===2?"twice":k0.right+" times")+", so the tables stay separate.":"Joining on "+key+" would turn "+k0.key+"\u2019s "+k0.left+" rows into *"+(k0.left*k0.right)+"*, so the tables stay separate.",
      deck:k0.key+" has "+k0.left+" rows here and "+k0.right+" in "+rel.other+": a join makes "+(k0.left*k0.right)+". "+(m&&Math.abs(inner-left)>1e-9?"Dropping unmatched rows instead gives "+show(inner,f,dp)+", which is wrong in a second way. ":"")+unmatched,
      ledger:[["Matched "+nounP(noun,2),list(rel.matched),String(rel.matched.length)],["Only here",list(rel.leftOnly)||"none",String(rel.leftOnly.length)],["Only in "+clip(rel.other,18),list(rel.rightOnly)||"none",String(rel.rightOnly.length)]].concat(m?[["Before a join","",show(before,f,dp)],["After a join","",show(left,f,dp)]]:[]),
      plate:Object.assign({mode:"separate"},plate),numbers:{values:(m?[["Total before",show(before,f,dp)],["Total after a left join",show(left,f,dp)],["Total after an inner join",show(inner,f,dp)]]:[]).concat([["Keys matched",String(rel.matched.length)],["Repeated on both sides",list(many.map(function(x){return x.key}))]]),table:tbl}};
    states.rollup={kind:"observed",fig:m?show(before,f,dp):String(keysL.length),figCap:"one row per "+noun,
      head:"Counted once per "+noun+", "+(m?mName(m)+" stays at *"+show(before,f,dp)+"*":"each key keeps one row")+" and "+rel.other+" becomes a count beside it.",
      deck:"Rows from "+rel.other+" are counted for each "+noun+" before the tables meet, so nothing is repeated. "+unmatched,
      ledger:keysL.slice(0,6).map(function(k){return [k,(R.counts[k]||0)+" in "+clip(rel.other,14),m?show(amt[k],f,dp):String(L.counts[k])]}).concat(rel.rightOnly.slice(0,3).map(function(k){return [k,(R.counts[k]||0)+" in "+clip(rel.other,14),"no row here"]})),plate:Object.assign({mode:"rollup"},plate),numbers:{values:m?[["Total",show(before,f,dp)]]:[],table:tbl}};
    controls.push({id:"join",label:"Relationship",options:[{id:"separate",label:"Keep separate"},{id:"rollup",label:"One row per "+clip(noun,12)}],value:"separate"});
  }else{
    states.separate={kind:"observed",fig:rel.matched.length+" of "+(keysL.length+rel.rightOnly.length),figCap:nounP(noun,2)+" matched",
      head:"*"+rel.matched.length+" of "+(keysL.length+rel.rightOnly.length)+"* "+nounP(noun,2)+" appear in both tables"+(m?"; a join leaves "+mName(m)+" at "+show(before,f,dp):"")+".",
      deck:key+" is unique on at least one side, so a join repeats nothing. "+unmatched,ledger:[["Matched","",String(rel.matched.length)],["Only here",list(rel.leftOnly)||"none",String(rel.leftOnly.length)],["Only in "+clip(rel.other,18),list(rel.rightOnly)||"none",String(rel.rightOnly.length)]],
      plate:Object.assign({mode:"separate"},plate),numbers:{values:[["Keys matched",String(rel.matched.length)]],table:tbl}};
  }
  return finish(X,{id:"book|join|"+key,score:many.length?100:62,title:"Joining on "+key,cols:[key].concat(m?[m.name]:[]),facts:{matched:rel.matched.length,left_only:rel.leftOnly.length,right_only:rel.rightOnly.length,many_to_many:many.length,total_before:before,total_after:left},chart:null,
    book:{q:"may_tables_join",line:"Tables kept apart on "+key,scope:"This table and "+rel.other,controls:controls,states:states,initial:"separate",
      plate:{type:"keys",stock:"brown",caption:"Each key on both sides. A doubled link marks a key that repeats in both tables."},
      plan:{question:"may_tables_join",factKeys:["join.matched","join.before","join.after"],group:key,renderer:"key_match",action:many.length?"aggregate_before_join":null,fallback:"key_table"},
      facts:[fact("join.matched","Keys matched",rel.matched.length,String(rel.matched.length))].concat(m?[fact("join.before","Total before",before,show(before,f,dp)),fact("join.after","Total after a join",left,show(left,f,dp))]:[]),
      numbers:{formula:"For each "+key+": rows here \u00d7 rows in "+rel.other+" = rows after a join. A total survives only when one side has a single row per key.",period:"All rows of both tables",comparison:"Totals before and after the proposed join",caveat:"A join that multiplies rows multiplies money and counts with them."},
      why:{reason:many.length?"A repeated key on both sides multiplies rows, which would change the total without anyone asking it to.":"The key is safe to join on, so only coverage is reported.",alternative:"Joining anyway reports "+(m?show(left,f,dp)+" instead of "+show(before,f,dp):"more rows than either table has")+".",limit:"Only the column both tables name the same way was tried.",invalid:"If one side is first reduced to one row per "+noun+", the join becomes safe."}}});
}

/* ---------------- 9. a register with nothing to add up ---------------- */
/* a header that is a question or a whole statement is quoted, never turned into a plural */
function longHead(n){return /\?\s*$/.test(String(n))||String(n).replace(/\([^)]*\)/g," ").trim().split(/\s+/).length>=5}
function qRegister(X){
  var wd=EA.book.wordedOf(X).map(function(x){return x.c}).concat(EA.book.picksOf(X).map(function(p){return p.c})),dims=X.sem.dims.filter(function(d){return !wd.some(function(c){return c.name===d.name})}),N=X.N,g=X.sem.grain,noun=g.noun&&g.noun!=="row"?g.noun:"record";
  var st=dims.filter(function(d){return /stage|status|state|phase|result|outcome|priority|step|condition/i.test(d.name)&&d.labels.length<=8})[0]||dims.filter(function(d){return d.labels.length>=2&&d.labels.length<=8}).sort(function(a,b){return a.labels.length-b.labels.length})[0]||dims[0];
  if(!st)return null;
  if(st.labels.length>=N-(st.missing||0)&&st.labels.length>=2&&dims.every(function(d){return d.labels.length>=.9*N})){var key9=dims.filter(function(d){return d.labels.length===N})[0]||st,sec=X.cols.filter(function(c){return c!==key9&&c.name!==key9.name&&(c.codes||c.keys)})[0]||null,lab9=[];for(var i7=0;i7<N;i7++)lab9.push([key9.codes[i7]>=0?key9.labels[key9.codes[i7]]:"(blank)",sec?cell(sec,i7):""]);
    var pl9=nounP(SM().nounOf(key9.name),N);return finish(X,{id:"book|register",score:80,title:cap(pl9)+" as listed",cols:[key9.name].concat(sec?[sec.name]:[]),facts:{records:N},chart:{type:"hbar",items:[{label:cap(pl9),value:N}],fmt:{t:"count"}},
      book:{q:"plain_list",topic:cap(pl9)+" as listed",line:"A list, with nothing to count or add",scope:"All "+N+" rows",controls:[],initial:"all",states:{all:{kind:"observed",fig:String(N),figCap:pl9,head:"*"+N+"* "+pl9+" are listed, each of them once.",deck:(sec?"The first is "+lab9[0][0]+": "+clip(lab9[0][1],60)+". ":"")+"No column holds quantities to add or average, and no label repeats, so the list is shown as it is.",
        ledger:[[cap(pl9),"",String(N)]],plate:{counts:[{label:cap(pl9),n:N}],plain:true,blank:0,statusName:"",noun:SM().nounOf(key9.name),total:N},numbers:{values:[[cap(pl9),String(N)]],table:null}}},
        local:{head:[key9.name].concat(sec?[sec.name]:[]),records:lab9.slice(0,60).map(function(r){return {cells:sec?[r[0],r[1]]:[r[0]],status:null}}),more:Math.max(0,N-60)},
        plate:{type:"register",stock:"brown",caption:"Every row as an index line."},plan:{question:"plain_list",factKeys:["register.total"],group:null,renderer:"typeset_index",fallback:"frequency_ledger"},facts:[fact("register.total",cap(pl9),N,String(N))],
        numbers:{formula:"A count of rows.",period:"All rows",comparison:"None",caveat:"Nothing on the sheet repeats, so nothing is grouped."},why:{reason:"Every label under "+q(key9.name)+" is different, so the sheet is a list.",alternative:"Counting each label would only say \u201cone\u201d "+N+" times.",limit:"The values are shown as written.",invalid:"If a column of numbers was read as text, it could be added."}}})}
  var counts=st.labels.map(function(l,i){return {label:l,n:st.counts[i]}}).sort(function(a,b){return b.n-a.n}),blank=N-counts.reduce(function(s,c){return s+c.n},0),idish=SM().RX.idish.test(SM().norm(st.name));
  var parts=counts.slice(0,4).map(function(c){return idish?c.label+" has "+c.n:c.n+" "+(/\b(stage|status|state|phase|result|outcome|priority|step|condition|severity|type|category|kind|decision|response|answer|mood|level)\b/.test(SM().norm(st.name))?SM().lcFirst(clip(c.label,64)):clip(c.label,64))});if(counts.length>4)parts.push(counts.slice(4).reduce(function(s,c){return s+c.n},0)+" under "+(counts.length-4)+" other "+nounP("label",counts.length-4));if(blank)parts.push(blank+" with no "+S().ph(st.name));
  var others=dims.filter(function(d){return d!==st&&d.labels.length<N&&Math.max.apply(null,d.counts)>1}).slice(0,1).map(function(d){return S().nice(d.name)+": "+list(d.labels.map(function(l,i){return {l:l,n:d.counts[i]}}).sort(function(a,b){return b.n-a.n}).slice(0,3).map(function(x){return x.n+" in "+x.l}))+"."});
  function isBlank(c,i){return cell(c,i)===""}
  var gaps=X.cols.filter(function(c){return c!==st&&c.missing>0&&(c.codes||c.keys)}).map(function(c){var both=0,i;if(blank)for(i=0;i<N;i++)if(st.codes[i]<0&&isBlank(c,i))both++;
    return c.missing+" "+nounP(noun,c.missing)+" "+(c.missing===1?"has":"have")+" no "+S().ph(c.name)+(blank&&both===0?", not the same "+nounP(noun,Math.max(blank,c.missing))+" that "+(blank===1?"lacks":"lack")+" a "+S().ph(st.name):"")});
  X.sem.ids.forEach(function(c){if(c.keys&&c.keys.some(function(k){return /^0\d+$/.test(k||"")}))reject(X,"An average or total of "+q(c.name),q(c.name)+" is an identifier: "+c.keys[0]+" keeps its leading zeros and is never a quantity.","identifier_as_quantity")});
  var colsShown=X.cols.filter(function(c){return c.codes||c.keys}).slice(0,5),recs=[];for(var i=0;i<Math.min(N,14);i++)recs.push({cells:colsShown.map(function(c){return cell(c,i)}),status:st.codes[i]>=0?st.labels[st.codes[i]]:"",gaps:colsShown.filter(function(c){return c!==st&&isBlank(c,i)}).map(function(c){return S().ph(c.name)})});
  var tbl={head:[st.name,"Count"],rows:counts.map(function(c){return [c.label,String(c.n)]}).concat(blank?[["(blank)",String(blank)]]:[])};
  return finish(X,{id:"book|register",score:80,title:cap(nounP(noun,2))+" by "+S().ph(st.name),cols:colsShown.map(function(c){return c.name}),facts:{records:N,blank_status:blank},
    chart:{type:"hbar",items:counts.slice(0,8).map(function(c){return {label:c.label,value:c.n}}),fmt:{t:"count"}},
    book:{q:"sparse_register",topic:cap(nounP(noun,2))+" by "+S().ph(st.name),line:"Counted by "+(longHead(st.name)?q(clip(st.name,48)):S().ph(st.name)),scope:"All "+N+" "+nounP(noun,N),controls:[],initial:"all",states:{all:{kind:"observed",fig:String(N),figCap:nounP(noun,N),
      head:"*"+N+"* "+nounP(noun,N)+": "+list(parts)+".",deck:others.concat(gaps.length?[cap(list(gaps))+"."]:[]).concat(X.sem.measures.length?[]:["No column holds quantities, so nothing is added or averaged."]).join(" "),
      ledger:counts.slice(0,6).map(function(c){return [clip(c.label,34),"",String(c.n)]}).concat(blank?[["No "+S().ph(st.name),"",String(blank)]]:[]),
      plate:{counts:counts,blank:blank,statusName:st.name,noun:noun,total:N},numbers:{values:counts.map(function(c){return [c.label,String(c.n)]}).concat(blank?[["Blank",String(blank)]]:[]),table:tbl}}},
      local:{head:colsShown.map(function(c){return c.name}),records:recs,more:Math.max(0,N-recs.length)},
      plate:{type:"register",stock:"brown",caption:"Every "+noun+" as an index line; the mark shows its "+S().ph(st.name)+"."},
      plan:{question:"sparse_register",factKeys:["register.total"],group:st.name,renderer:"typeset_index",action:null,fallback:"frequency_ledger"},
      facts:[fact("register.total",cap(nounP(noun,2)),N,String(N))].concat(counts.map(function(c,i2){return fact("register."+i2,c.label,c.n,String(c.n))})),
      numbers:{formula:"A count of rows for each value of "+q(st.name)+". Blank cells are counted as blank, not as a category.",period:"All rows",comparison:"None",caveat:"Counts of labels say how the register is filled in, not how the work is going."},
      why:{reason:"The sheet is a register of labels and notes; an honest index is worth more than an invented metric.",alternative:"Scoring or theming the free text would need evidence the sheet does not hold.",limit:"With "+N+" rows, counts are exact and nothing is inferred beyond them.",invalid:"A numeric column would open questions about amounts."}}});
}

/* ---------------- 10. rows that repeat exactly ---------------- */
function qRepeat(X,rel){
  var m=X.sem.measure(X.primary)||X.sem.measures.filter(function(x){return x.kind==="flow"})[0];if(!m||m.kind!=="flow")return null;
  var copies=rel.rows,eff=0,total=sumAll(m),f=m.fmt,dp=m.dp;copies.forEach(function(r){var v=m.col.values[r.row];if(v===v)eff+=v});
  if(!(Math.abs(total)>0)||Math.abs(eff)<.01*Math.abs(total))return null;
  var u=X.sem.measures.filter(function(x){return x!==m&&x.kind==="flow"&&x.unit.kind!=="currency"})[0]||null,ut=u?sumAll(u):0,ue=0;if(u)copies.forEach(function(r){var v=u.col.values[r.row];if(v===v)ue+=v});
  var qtyU=function(x){return u.fmt.suffix?show(x,u.fmt,u.dp):show(x)},wordU=u?(u.fmt.suffix?" of ":" ")+mName(u):"";
  var nm=mName(m),one=copies.length===1,r1=u&&ut?total/ut:null,r2=u&&ut-ue?(total-eff)/(ut-ue):null,per=u?S().ph(u.name).replace(/s$/,""):"",sameRate=r1!=null&&r2!=null&&Math.abs(r1-r2)<=1e-9*Math.max(1,Math.abs(r1));
  var vary=X.sem.dims.filter(function(d){return d.variants&&d.variants.length}),mergeNote=vary.length?" "+q(vary[0].name)+" has labels that differ only in capitals ("+list(vary[0].variants[0].map(q))+"); they are kept as written, and you can combine them.":"";
  var showCols=X.cols.slice(0,8),idxs=[];if(showCols.indexOf(m.col)<0)showCols[showCols.length-1]=m.col;if(X.N<=14)for(var i=0;i<X.N;i++)idxs.push(i);else copies.slice(0,6).forEach(function(r){if(idxs.indexOf(r.first)<0)idxs.push(r.first);idxs.push(r.row)});
  var isCopy={},isFirst={};copies.forEach(function(r){isCopy[r.row]=1;isFirst[r.first]=1});
  var recs=idxs.map(function(r){return {cells:showCols.map(function(c){return cell(c,r)}),copy:!!isCopy[r],first:!!isFirst[r]}});
  var tbl={head:["",m.name].concat(u?[u.name,cap(nm)+" per "+per]:[]),rows:[["As entered",show(total,f,dp)].concat(u?[show(ut),show(r1,f)]:[]),["Copies set aside",show(total-eff,f,dp)].concat(u?[show(ut-ue),show(r2,f)]:[])]};
  var gd=EA.book.opening.groupDims(X,m,1)[0]||null,lead1=null;if(gd){var g1=gd.labels.map(function(l){return {l:l,v:0,w:0}});for(var r1i=0;r1i<X.N;r1i++){var gc=gd.codes[r1i],gv=m.col.values[r1i];if(gc<0||gv!==gv)continue;g1[gc].w+=gv;if(!isCopy[r1i])g1[gc].v+=gv}g1.sort(function(a,b){return b.v-a.v});if(g1.length>1&&g1[0].v>0)lead1=g1[0]}
  var rn=EA.book.opening.rowsText,n1=X.N-copies.length,also=" Counted once, there are "+rn(X,n1)+" and "+nm+" comes to "+show(total-eff,f,dp)+(lead1?"; "+EA.book.opening.byDim(gd)+", "+lead1.l+" has the most, "+show(lead1.v,f,dp)+(Math.abs(lead1.w-lead1.v)>1e-9?" ("+show(lead1.w,f,dp)+" as entered)":""):"")+".";
  function st(aside){var t=aside?total-eff:total,un=aside?ut-ue:ut;return {kind:aside?"subset":"observed",fig:aside?show(t,f,dp):show(eff,f,dp),figCap:aside?nm+" with the "+(one?"copy":"copies")+" set aside":"the difference "+(one?"one repeated row":copies.length+" repeated rows")+" make"+(one?"s":""),
    head:aside?"With the "+(one?"copy":copies.length+" copies")+" set aside, "+nm+" is *"+show(t,f,dp)+"*"+(u?" from "+qtyU(un)+wordU:"")+".":(one?"One repeated row changes":copies.length+" repeated rows change")+" the total by *"+show(eff,f,dp)+"*.",
    deck:aside?"The first appearance of each repeated row stays in. "+(sameRate?"The rate is unchanged at "+show(r2,f)+" per "+per+".":""):"As entered, "+nm+" is "+show(total,f,dp)+(u?" from "+qtyU(ut)+wordU:"")+". With the "+(one?"copy":"copies")+" set aside it is "+show(total-eff,f,dp)+(u?" from "+qtyU(ut-ue):"")+". "+(sameRate?"Either way it is "+show(r1,f)+" per "+per+". ":"")+"The sheet cannot say whether the repeat is a mistake, so it stays in until you decide."+also+mergeNote,
    ledger:[["As entered",u?show(ut)+" "+S().ph(u.name):rn(X,X.N),show(total,f,dp)],[(one?"Copy":"Copies")+" set aside",u?show(ut-ue)+" "+S().ph(u.name):rn(X,n1),show(total-eff,f,dp)]].concat(lead1?[[lead1.l,"the most "+EA.book.opening.byDim(gd)+", each row once",show(lead1.v,f,dp)]]:[]).concat([["Difference",u?show(ue)+" "+S().ph(u.name):"",show(eff,f,dp)]]),
    plate:{aside:aside,total:total,without:total-eff,effect:eff,copies:copies.length,fmt:f,dp:dp,rows:X.N},numbers:{values:[["As entered",show(total,f,dp)],["Copies set aside",show(total-eff,f,dp)],["Difference",show(eff,f,dp)]],excluded:aside?copies.length+" repeated "+(one?"row":"rows"):"None",table:tbl}}}
  return finish(X,{id:"book|repeat|"+m.name,score:90,title:(one?"One repeated row":"Repeated rows"),cols:[m.name].concat(u?[u.name]:[]),facts:{repeated_rows:copies.length,effect:eff,total_as_entered:total,total_without_copies:total-eff},
    chart:{type:"hbar",items:[{label:"As entered",value:total,hi:true},{label:(one?"Copy":"Copies")+" set aside",value:total-eff}],fmt:f},
    book:{q:"exact_copies",line:cap(nm)+" summed as entered",scope:"All "+X.N+" rows",controls:[{id:"copies",label:"Challenge",options:[{id:"entered",label:"As entered"},{id:"aside",label:"Set the "+(one?"copy":"copies")+" aside"}],value:"entered"}],states:{entered:st(false),aside:st(true)},initial:"entered",
      local:{head:showCols.map(function(c){return c.name}),keep:showCols.indexOf(m.col),records:recs,more:Math.max(0,X.N-recs.length)},
      plate:{type:"rows",stock:"rust",caption:"The rows as entered. The bracket ties a repeated row to its first appearance."},
      plan:{question:"exact_copies",factKeys:["repeat.entered","repeat.aside","repeat.effect"],renderer:"row_ledger_with_bracket",action:"set_copies_aside",fallback:"two_line_ledger"},
      facts:[fact("repeat.entered",cap(nm)+" as entered",total,show(total,f,dp)),fact("repeat.aside",cap(nm)+" with copies set aside",total-eff,show(total-eff,f,dp)),fact("repeat.effect","Difference",eff,show(eff,f,dp))],
      numbers:{formula:"Total = sum of "+q(m.name)+". A copy is a row equal to an earlier row in every column; setting copies aside keeps the first appearance.",period:"All rows",comparison:"All rows against all rows less exact copies",caveat:"Two identical rows can be two real events. Only the source can say."},
      why:{reason:"An exact copy moves the headline total by "+pc(100*eff/total)+", so it is settled before anything is ranked.",alternative:"Dropping the "+(one?"copy":"copies")+" without asking would assume an error the sheet does not show.",limit:"Only exact matches in every column are flagged.",invalid:"If the source confirms both rows are real, the as-entered total stands."}}});
}

/* a page that adds up a column with a repeated row in it says so, and gives the total with the row counted once */
/* a page that still adds up every row says that it counts the ones that fell through */
function noteStood(X,all){
  var R=X.sem.rel("stood");if(!R||R.off||!all.some(function(f){return /^book\|stood\|/.test(f.id)}))return;
  R.measures.forEach(function(n){var m=X.sem.measure(n),g=0,k=0;for(var i=0;i<X.N;i++)if(R.row[i]===3){k++;var v=m.col.values[i];if(v===v)g+=v}if(!(g>.005*sumAll(m)))return;
    all.forEach(function(f){if(!f||!f.book||f.book.ask||/^book\|(stood|sides|count|compare|open|gap|limits)/.test(f.id)||/^(corr|seg|dist|out)\|/.test(f.id)||(f.cols||[])[0]!==n)return;
      Object.keys(f.book.states).forEach(function(s9){var s=f.book.states[s9];if(/fell through|have ended/.test(s.deck||""))return;s.deck=(String(s.deck||"").trim()+" This counts every row, with the "+k+" that "+(R.fell?"have ended":"fell through")+" ("+show(g,m.fmt,EA.book.opening.dpT(m))+").").trim()});
      if(f.book.states[f.book.initial])f.detail=plain(f.book.states[f.book.initial].deck)})})}
/* the sheet's own Total says something else: that belongs beside the total worked out here, not only among the notes at the back */
function noteTotal(X,all){
  var L=X.read&&X.read.mismatch;if(!L||!L.length||X.filterText)return;
  L.slice(0,6).forEach(function(z){var m=X.sem.measure(z.column);if(!m||m.kind==="rate"||m.kind==="cumulative")return;var mine=show(z.adds,m.fmt,EA.book.opening.dpT(m)),f=all.filter(function(f){return f.book&&!f.book.ask&&(f.cols||[]).indexOf(m.name)>=0&&Object.keys(f.book.states).some(function(k){var s=f.book.states[k];return String(s.head||"").indexOf(mine)>=0||s.fig===mine})})[0];if(!f)return;
    var d=z.says-z.adds;Object.keys(f.book.states).forEach(function(k){var s=f.book.states[k];if(String(s.head||"").indexOf(mine)<0&&s.fig!==mine)return;
      s.deck=(String(s.deck||"").trim()+" The sheet\u2019s own row "+q(clip(z.label,24))+" says "+show(z.says,m.fmt,EA.book.opening.dpT(m))+", "+show(Math.abs(d),m.fmt,EA.book.opening.dpT(m))+" "+(d>0?"more":"less")+" than its rows add up to; the rows are used here.").trim()});
    if(f.book.states[f.book.initial])f.detail=plain(f.book.states[f.book.initial].deck)})}
function noteRepeat(X,f){
  if(!f||!f.book||f.book.ask||/^book\|repeat\|/.test(f.id))return;
  var m=(f.cols||[]).map(function(n){return X.sem.measure(n)}).filter(function(x){return x&&x.kind==="flow"&&!X.owned[x.name+"\u0001"]})[0],t=m?EA.book.opening.twice(X,m):null;if(!t)return;
  var all=sumAll(m);if(Math.abs(t.v)<.002*Math.abs(all))return;
  Object.keys(f.book.states).forEach(function(k){var s=f.book.states[k];
    s.asEntered=true;if(s.figCap&&!/as entered/.test(s.figCap)&&s.fig===show(all,m.fmt,EA.book.opening.dpT(m)))s.figCap+=", as entered";
    var fig9="*"+show(all,m.fmt,EA.book.opening.dpT(m))+"*",at9=(s.head||"").indexOf(fig9);if(at9>=0){var rest9=s.head.slice(at9+fig9.length),of9=/^ of [^.;,*]{1,40}?(?= (?:between|from|in|on|across) |[,;.])/.exec(rest9);s.head=s.head.slice(0,at9)+fig9+(of9?of9[0]:"")+" as entered"+rest9.slice(of9?of9[0].length:0)}s.head=(s.head||"").replace(/ as entered as entered/," as entered");
    if(/repeats? an earlier row|counted once/.test(s.deck||""))return;
    s.deck=((s.deck||"").trim()+" "+(t.n===1?"One row is in the sheet twice":t.n+" rows are in the sheet twice")+" and is counted as entered here; counted once, "+mName(m)+" comes to "+show(all-t.v,m.fmt,m.dp)+".").replace(/rows are in the sheet twice and is/,"rows are in the sheet twice and are").trim()});
  if(f.detail!=null&&f.book.states[f.book.initial])f.detail=plain(f.book.states[f.book.initial].deck)}

/* ---------------- 11. one record per position, recorded or not ---------------- */
function qPositions(X,rel){
  var idc=X.byName[rel.id],N=X.N,sm=X.sem.measures.filter(function(m){return m.blanks>0}).sort(function(a,b){return (b.kind==="offset")-(a.kind==="offset")})[0];if(!idc||!sm)return null;
  var noun=SM().nounOf(rel.id),off=sm.offset||null,what=off&&off.subject?off.subject.toLowerCase():"value",L=[],num=[],i;
  for(i=0;i<N;i++){var mm=/^([A-Za-z]{1,3})[-\s]?(\d{1,3})$/.exec(String(idc.keys[i]).trim());L.push(mm[1].toUpperCase());num.push(+mm[2])}
  var rowsL=rel.rows,rowIx={};rowsL.forEach(function(l,j){rowIx[l]=j});
  function constantInRow(d){var seen={};for(var r=0;r<N;r++){var c=d.codes[r];if(seen[L[r]]==null)seen[L[r]]=c;else if(seen[L[r]]!==c)return false}return true}
  var section=X.sem.dims.filter(function(d){return d.labels.length>=2&&d.labels.length<rowsL.length&&constantInRow(d)})[0]||null,cls=X.sem.dims.filter(function(d){return d!==section&&d.labels.length>=2&&d.labels.length<=6&&!constantInRow(d)})[0]||null;
  var V=sm.col.values,rec=0;for(i=0;i<N;i++)if(V[i]===V[i])rec++;var miss=N-rec;
  var C=cls?cls.labels.map(function(l,c){var t=0,m2=0;for(var r=0;r<N;r++)if(cls.codes[r]===c){t++;if(V[r]!==V[r])m2++}return {label:l,code:c,total:t,miss:m2}}).sort(function(a,b){return b.miss-a.miss||b.total-a.total}):[];
  var lead=C.filter(function(c){return C.length&&c.miss===C[0].miss&&c.miss>0});
  var evKey=off?"clock:"+off.ref:null,ev=evKey?choice(X,{id:evKey,field:sm.name,free:"time",question:"What time is "+off.ref+"?",why:"With a clock time, each cutoff can be named by the hour.",options:[]}):null,evMin=ev?SM().clockMin(ev):NaN;
  var lay=choice(X,{id:"layout:"+rel.id,field:rel.id,question:"Do the "+noun+" labels follow the room?",why:"Letters and numbers justify a grid. A floor plan needs your word that rows run front to back and numbers side to side.",status:"inferred",
    options:[{id:"labels",label:"Just labels",effect:"A neutral grid in label order."},{id:"floor",label:"Yes, rows and numbers follow the room",effect:"The same grid with an illustrative front edge, marked as illustrative."}]});
  var cuts=[];if(off&&/before|from|to|until|since|after|past|relative/.test(off.rel)){var lo=Infinity,hi=-Infinity;for(i=0;i<N;i++)if(V[i]===V[i]){if(V[i]<lo)lo=V[i];if(V[i]>hi)hi=V[i]}[-15,-10,0].forEach(function(c){if(c>lo&&c<=hi+1e-9)cuts.push(c)})}
  var unitW=off?off.unit:"";
  function cutLabel(c,long){if(c==="end")return long?"the end of the record":"Final";if(c===0)return long?(evMin===evMin?"at "+SM().clockLabel(evMin)+", "+off.ref:"at "+off.ref):"At "+off.ref;
    var t=Math.abs(c)+" "+(long?nounP(unitW,Math.abs(c)):unitW.slice(0,3))+" before"+(long?" "+off.ref:"");return long&&evMin===evMin?"at "+SM().clockLabel(evMin+c*(unitW==="hour"?60:1))+", "+t:t}
  function tally(focus,cut){var tot=0,r=0,later=0,never=0;for(var j=0;j<N;j++){if(focus!=null&&cls.codes[j]!==focus)continue;tot++;var v=V[j];if(v!==v)never++;else if(cut!=="end"&&v>cut)later++;else r++}return {total:tot,rec:r,later:later,never:never,pend:later+never}}
  var blankNote="A blank means nothing was recorded; it cannot show that the "+noun+" stayed empty.",states={},focusOpts=[{id:"all",label:"All "+nounP(noun,2)}].concat(C.slice(0,4).map(function(c){return {id:"c"+c.code,label:clip(c.label,14)}})),cutOpts=[{id:"end",label:"Final"}].concat(cuts.map(function(c){return {id:"t"+c,label:cutLabel(c,false)}}));
  focusOpts.forEach(function(fo){cutOpts.forEach(function(co){
    var focus=fo.id==="all"?null:+fo.id.slice(1),cut=co.id==="end"?"end":+co.id.slice(1),t=tally(focus,cut),fc=focus==null?null:C.filter(function(c){return c.code===focus})[0],whoN=fc?fc.label+" "+nounP(noun,2):nounP(noun,2),head,deck,fig,cap2,kind=focus==null&&cut==="end"?"observed":"subset";
    if(cut==="end"){fig=t.never+" of "+t.total;cap2=whoN+" with no recorded "+what;
      head="*"+t.never+" of "+t.total+"* "+whoN+" have no recorded "+what+(focus==null&&lead.length?"; "+(lead.length===1?lead[0].label+" accounts for "+lead[0].miss+" of them":list(lead.map(function(c){return c.label}))+" account for "+lead[0].miss+" each"):"")+".";
      deck=focus==null?t.rec+" "+(t.rec===1?"was":"were")+" recorded. "+(lead.length===1?lead[0].miss+" of "+lead[0].total+" "+lead[0].label+" "+nounP(noun,2)+" lack one, against "+(miss-lead[0].miss)+" of "+(N-lead[0].total)+" elsewhere. ":"")+blankNote:"That is "+t.never+" of the "+miss+" blanks in the file. "+t.rec+" of "+t.total+" were recorded. "+blankNote}
    else{fig=String(t.pend);cap2=whoN+" not yet recorded, "+cutLabel(cut,true);
      head=cap(cutLabel(cut,true))+", *"+t.pend+"* "+whoN+" had no recorded "+what+" yet; "+(t.later===0?"none "+(t.pend===1?"was":"were"):t.later+" of them "+(t.later===1?"was":"were"))+" recorded later.";
      deck=(t.later===0?(t.pend===1?"It never was.":"All "+t.pend+" never were."):t.never+" never "+(t.never===1?"was":"were")+". Acting on all "+t.pend+" at that moment would have caught the "+t.later+" that came later.")+" A record exactly at the cutoff counts as recorded by then."}
    states[fo.id+"|"+co.id]={kind:kind,fig:fig,figCap:cap2,head:head,deck:deck,
      ledger:[["Recorded"+(cut==="end"?"":" by then"),"",String(t.rec)]].concat(cut==="end"?[]:[["Recorded later","",String(t.later)]]).concat([["Never recorded","",String(t.never)],[cap(whoN),"",String(t.total)]]),
      plate:{focus:focus,cut:cut==="end"?null:cut,counts:t,byClass:C.map(function(c){var x=tally(c.code,cut);return {label:c.label,total:x.total,rec:x.rec,later:x.later,never:x.never}})},
      numbers:{values:[["Recorded",String(t.rec)]].concat(cut==="end"?[]:[["Recorded later",String(t.later)]]).concat([["Never recorded",String(t.never)],["Total",String(t.total)]]),included:t.total+" "+nounP(noun,t.total),excluded:focus==null?"None":(N-t.total)+" "+nounP(noun,2)+" outside "+fc.label}};
  })});
  var grid=rowsL.map(function(l){return {label:l,section:"",cells:[]}});for(i=0;i<N;i++){var g=grid[rowIx[L[i]]];g.cells.push({n:num[i],v:V[i]===V[i]?V[i]:null,c:cls?cls.codes[i]:0});if(section)g.section=section.labels[section.codes[i]]}
  grid.forEach(function(g){g.cells.sort(function(a,b){return a.n-b.n})});
  var controls=[];if(focusOpts.length>1)controls.push({id:"focus",label:cls?S().nice(cls.name):"Focus",options:focusOpts,value:"all"});if(cutOpts.length>1)controls.push({id:"cut",label:"Turn the clock to",options:cutOpts,value:"end"});
  if(!controls.length){states.all=states["all|end"];}
  var init=controls.length===2?"all|end":controls.length===1?(focusOpts.length>1?"all":"end"):"all";
  if(controls.length===1){var re={};Object.keys(states).forEach(function(k){var p=k.split("|");if(focusOpts.length>1&&p[1]==="end")re[p[0]]=states[k];else if(cutOpts.length>1&&p[0]==="all")re[p[1]]=states[k]});states=re}
  var tbl={head:[cls?cls.name:"All",cap(nounP(noun,2)),"Recorded","No record"],rows:C.map(function(c){return [c.label,String(c.total),String(c.total-c.miss),String(c.miss)]}).concat([["All",String(N),String(rec),String(miss)]])};
  Object.keys(states).forEach(function(k){states[k].numbers.table=tbl});
  return finish(X,{id:"book|positions|"+rel.id,score:88,title:cap(nounP(noun,2))+" with and without a recorded "+what,cols:[rel.id,sm.name].concat(cls?[cls.name]:[]).concat(section?[section.name]:[]),facts:{positions:N,recorded:rec,not_recorded:miss},
    chart:C.length?{type:"hbar",items:C.map(function(c){return {label:c.label,value:c.miss,hi:c.miss===C[0].miss}}),fmt:{t:"count"}}:null,
    book:{q:"where_each_item_went",line:"One mark per "+noun,scope:N+" "+nounP(noun,N)+(section?", "+list(section.labels.map(function(s){return s.toLowerCase()})):""),controls:controls,states:states,initial:init,
      local:{grid:grid,perRow:rel.perRow,classes:cls?cls.labels:[],sectionName:section?section.name:"",noun:noun,layout:lay==="floor"?"illustrative":"schematic",unit:unitW,ref:off?off.ref:""},
      plate:{type:"positions",stock:"burgundy",caption:(lay==="floor"?"Illustrative layout. ":"A grid in label order, not a floor plan. ")+"Solid marks have a recorded "+what+"; open marks do not."},
      plan:{question:"where_each_item_went",factKeys:["positions.total","positions.recorded","positions.missing"],group:cls?cls.name:null,renderer:"stable_positions_with_status",domain:"one_mark_per_"+noun,annotation:"missing_by_shape",action:cuts.length?"replay_cutoff":"focus_class",fallback:"class_counts_and_timed_strip"},
      facts:[fact("positions.total",cap(nounP(noun,2)),N,String(N)),fact("positions.recorded","Recorded",rec,String(rec)),fact("positions.missing","No record",miss,String(miss))],
      numbers:{formula:"Recorded = "+nounP(noun,2)+" with a value in "+q(sm.name)+". At a cutoff, a value at or before the cutoff counts as recorded by then; a later value counts as recorded later.",period:off?"Offsets in "+nounP(unitW,2)+" relative to "+off.ref+(evMin===evMin?" ("+SM().clockLabel(evMin)+")":""):"All rows",comparison:cls?"Each "+S().ph(cls.name)+" against the rest":"None",caveat:blankNote},
      why:{reason:"Each "+noun+" appears once and "+q(sm.name)+" is blank for "+miss+", so the question is which ones, and when the rest arrived.",alternative:"An average of "+q(sm.name)+" would describe only the "+rec+" that were recorded.",limit:lay==="floor"?"The layout is illustrative.":"Positions follow the labels; no room layout is claimed.",invalid:"If one "+noun+" can hold more than one record, counts per "+noun+" no longer stand."}}});
}

/* ---------------- 12. supply against demand on a shared clock ---------------- */
function niceCap(x){if(!(x>0))return 0;var k=Math.pow(10,Math.floor(Math.log10(x))),best=k,bd=Infinity;[1,1.5,2,2.5,3,4,5,6,8,10].forEach(function(c){var d=Math.abs(Math.log(c*k/x));if(d<bd){bd=d;best=c*k}});return +best.toPrecision(3)}
function qClock(X,rel){
  var T=X.sem.time,N=X.N,u=rel.unit,h=rel.stepMin/60,order=[],i;for(i=0;i<N;i++)if(T.t[i]===T.t[i])order.push(i);order.sort(function(a,b){return T.t[a]-T.t[b]});
  var n=order.length,labels=order.map(function(r){return T.label(T.t[r])}),eU=u.kind==="power"?u.energy:(u.label?u.label+"-hours":"unit-hours"),ef={t:"number",suffix:" "+eU},pf={t:"number",suffix:u.label?" "+u.label:""};
  function series(name){var v=X.byName[name].values;return order.map(function(r){return v[r]===v[r]?v[r]:0})}
  function energy(a){var s=0;a.forEach(function(x){s+=x});return r4(s*h)}
  function e(x){return show(x,ef,4)}
  var supply=rel.supply.slice(),demand=rel.demand.slice(),parked=[],roles={};
  rel.unknown.forEach(function(name){
    var pick=choice(X,{id:"role:"+name,field:name,unit:u.code,question:demand.length?"Is "+q(name)+" a load on top of "+list(rel.demand.map(q))+"?":"Is "+q(name)+" a load or a source?",why:q(name)+" shares the unit "+u.label+" but its header does not say which side it sits on.",
      options:[{id:"load",label:"A separate load",effect:"Use = "+list(rel.demand.concat([name]))+"."}].concat(demand.length?[{id:"included",label:list(rel.demand)+" already includes it",effect:"Use = "+list(rel.demand)+" only."}]:[]).concat([{id:"source",label:"A source",effect:"Adds to supply."},{id:"ignore",label:"Leave it out"}])});
    roles[name]=pick;if(pick==="load")demand.push(name);else if(pick==="source")supply.push(name);else if(pick==null)parked.push(name)});
  var Sv=new Array(n).fill(0),Dv=new Array(n).fill(0);supply.forEach(function(nm){series(nm).forEach(function(x,j){Sv[j]+=x})});demand.forEach(function(nm){series(nm).forEach(function(x,j){Dv[j]+=x})});
  var Es=energy(Sv),Ed=energy(Dv),sName=supply.length===1?mTitle(X.sem.measure(supply[0])):"Supply",first=labels[0],lastL=labels[n-1],cols=[T.name].concat(supply).concat(demand).concat(parked);
  var interval="Each reading is a "+rel.stepMin+"-minute average, so "+(u.kind==="power"?"energy":"the total")+" is the reading \u00d7 "+h+" hours.";
  if(parked.length||!demand.length){
    var pk=parked.map(function(nm){return {name:nm,e:energy(series(nm))}});
    return finish(X,{id:"book|clock",score:86,title:sName+" and "+list(demand.concat(parked).map(function(nm){return mTitle(X.sem.measure(nm))})),cols:cols,facts:{supply_energy:Es,demand_energy:Ed,readings:n},chart:{type:"line",labels:labels,values:Sv,fmt:pf,zero:true},
      book:{q:"supply_meets_demand",line:sName+" converted to "+eU+" by interval",scope:n+" readings, "+first+" to "+lastL,ask:"role:"+parked[0],controls:[],initial:"all",states:{all:{kind:"observed",fig:e(Es),figCap:sName.toLowerCase()+" over "+n+" readings",
        head:sName+" came to *"+e(Es)+"*"+(demand.length?" against "+e(Ed)+" of "+list(demand.map(function(nm){return mName(X.sem.measure(nm))})):"")+"; "+list(parked.map(q))+" is not yet placed.",
        deck:list(pk.map(function(p){return q(p.name)+" ("+e(p.e)+")"}))+" shares the unit but its role is not stated. Until it is placed, no shortfall is worked out and the series are drawn in separate tracks. "+interval,
        ledger:[[sName,"",e(Es)]].concat(demand.map(function(nm){return [mTitle(X.sem.measure(nm)),"",e(energy(series(nm)))]})).concat(pk.map(function(p){return [mTitle(X.sem.measure(p.name)),"role not stated",e(p.e)]})),
        plate:{separate:true,labels:labels,tracks:supply.map(function(nm){return {label:nm,role:"supply",values:series(nm)}}).concat(demand.map(function(nm){return {label:nm,role:"demand",values:series(nm)}})).concat(parked.map(function(nm){return {label:nm,role:"unknown",values:series(nm)}})),unit:u.label,step:rel.stepMin},
        numbers:{values:[[sName,e(Es)]].concat(pk.map(function(p){return [p.name,e(p.e)]}))}}},
        plate:{type:"clock",stock:"navy",caption:"Recorded "+(u.label||"values")+" on the sheet\u2019s own clock, each series in its own track."},
        plan:{question:"supply_meets_demand",factKeys:["clock.supply"],renderer:"labeled_tracks",domain:"shared_clock",action:"place_the_unplaced_series",fallback:"interval_table",omitted:["overlap","gap_strip","scenarios"]},
        facts:[fact("clock.supply",sName,Es,e(Es))],numbers:{formula:"Total = sum of readings \u00d7 "+h+" hours per reading.",period:first+" to "+lastL+", "+n+" readings",comparison:"None until every series is placed",caveat:"A shortfall depends on which series are loads."},
        why:{reason:"The columns share a unit and a clock, but one series has no stated role, and the answer changes the shortfall.",alternative:"Treating "+q(parked[0])+" as a load would put use at "+e(r4(Ed+pk[0].e))+".",limit:"Roles come from headers only.",invalid:"Confirming the role of "+q(parked[0])+" opens the gap view."}}});
  }
  function shortOf(D){var s=0;for(var j=0;j<n;j++)s+=Math.max(0,D[j]-Sv[j]);return r4(s*h)}
  function gapOf(D){return D.map(function(x,j){return r4(Math.max(0,x-Sv[j]))})}
  var short0=shortOf(Dv),surplus=0;for(i=0;i<n;i++)surplus+=Math.max(0,Sv[i]-Dv[i]);surplus=r4(surplus*h);
  /* a load that is off except for one unbroken run can be moved as a block */
  var block=null;demand.forEach(function(nm){if(block)return;var v=series(nm),on=[];v.forEach(function(x,j){if(x>0)on.push(j)});if(on.length<2||on.length>n/2||on[on.length-1]-on[0]+1!==on.length||on[0]===0&&on[on.length-1]===n-1)return;
    var lvl=0;on.forEach(function(j){lvl+=v[j]});block={name:nm,i0:on[0],len:on.length,values:on.map(function(j){return v[j]}),level:lvl/on.length,energy:r4(lvl*h)}});
  function shifted(i0){var D=Dv.slice();for(var j=0;j<block.len;j++){D[block.i0+j]-=block.values[j];D[i0+j]+=block.values[j]}return D.map(r4)}
  var states={},controls=[],shiftOpts=[],storeOpts=[],bName=block?mTitle(X.sem.measure(block.name)):"";
  function plate(D,extra){return Object.assign({labels:labels,supply:Sv.map(r4),demand:D.map(r4),gap:gapOf(D),block:block?{i0:block.i0,len:block.len}:null,unit:u.label,eUnit:eU,step:rel.stepMin,supplyName:sName},extra||{})}
  function ledgerFor(sh,extra){return [[sName,"",e(Es)],["Use","",e(Ed)],["Shortfall","",e(sh)]].concat(extra||[])}
  var surplusDay=Es>Ed&&short0>0;
  states["as|none"]={kind:"observed",fig:e(short0),figCap:"of use beyond what "+sName.toLowerCase()+" covered",
    head:surplusDay?sName+" came to "+e(Es)+" against "+e(Ed)+" of use, yet *"+e(short0)+"* of that use fell where "+sName.toLowerCase()+" did not reach.":short0>0?"Use of "+e(Ed)+" outran "+sName.toLowerCase()+" of "+e(Es)+"; *"+e(short0)+"* fell in intervals "+sName.toLowerCase()+" did not cover.":sName+" covered all "+e(Ed)+" of use in *every interval*.",
    deck:interval+(block?" "+bName+" runs from "+labels[block.i0]+" for "+(block.len*rel.stepMin/60)+" hours at about "+show(block.level,pf,2)+" ("+e(block.energy)+").":"")+" A daily total cannot show this: the surplus and the shortfall happen at different hours.",
    ledger:ledgerFor(short0,[["Surplus at other hours","",e(surplus)]]),plate:plate(Dv,{start:block?block.i0:null}),numbers:{values:[[sName,e(Es)],["Use",e(Ed)],["Shortfall",e(short0)],["Surplus",e(surplus)]]}};
  if(block){
    var cand=[{id:"as",i0:block.i0,label:"As run ("+labels[block.i0]+")"}];
    if(T.kind==="clock"||T.day){[480,720].forEach(function(min){var j=-1;for(var a=0;a<n;a++){var t=T.kind==="clock"?T.t[order[a]]:Math.round((T.t[order[a]]%DAY)/6e4);if(Math.abs(t-min)<1e-6)j=a}if(j>=0&&j!==block.i0&&j+block.len<=n)cand.push({id:"s"+min,i0:j,label:labels[j]})})}
    var best={i0:block.i0,sh:short0};for(i=0;i+block.len<=n;i++){var sh1=shortOf(shifted(i));if(sh1<best.sh-1e-9)best={i0:i,sh:sh1}}
    cand.slice(1).forEach(function(c){var D=shifted(c.i0),sh=shortOf(D),chg=short0?100*(sh-short0)/short0:0;
      states[c.id+"|none"]={kind:"scenario",fig:e(sh),figCap:"shortfall if "+bName+" starts at "+labels[c.i0],
        head:"Starting "+bName+" at "+labels[c.i0]+" instead of "+labels[block.i0]+" would "+(sh<short0?"cut":sh>short0?"raise":"leave")+" the shortfall "+(sh===short0?"at":"to")+" *"+e(sh)+"*"+(sh===short0?"":", "+up(sh-short0,"up ","down ")+pc(Math.abs(chg)))+".",
        deck:"No storage. The run keeps its length and level; only its start moves. As run, the shortfall is "+e(short0)+"."+(best.i0!==c.i0&&best.sh<sh-1e-9?" The lowest shortfall of any start is "+e(best.sh)+", at "+labels[best.i0]+".":best.i0===c.i0?" No other start does better.":""),
        ledger:ledgerFor(sh,[["As run","",e(short0)],["Change","",signed(sh-short0,ef,4)]]),plate:plate(D,{start:c.i0}),numbers:{values:[["Shortfall, as run",e(short0)],["Shortfall, start "+labels[c.i0],e(sh)],["Change",signed(chg,{t:"percent"},1)]]}}});
    if(cand.length>1){shiftOpts=cand.map(function(c){return {id:c.id,label:c.label}});controls.push({id:"shift",label:"Start "+clip(bName,14),options:shiftOpts,value:"as"})}
  }
  if(u.kind==="power"&&short0>0){
    var st=choice(X,{id:"storage",field:"",question:"Can a surplus be stored for later?",why:"A store changes the shortfall only under stated rules. None are in the sheet.",status:"unresolved",options:[{id:"simple",label:"Yes, test a simple store",effect:"Starts empty, charges only from surplus, loses nothing, no power limit."},{id:"none",label:"No storage",effect:"The shortfall stands as measured."}]});
    if(st==="simple"){
      var avg=Ed/(n*h),caps=[niceCap(avg*4),niceCap(avg*12)].filter(function(c,j,a){return c>0&&a.indexOf(c)===j}),res=caps.map(function(c){var soc=0,imp=0,stored=0,socs=[];for(var j=0;j<n;j++){var net=(Sv[j]-Dv[j])*h;if(net>0){var ch=Math.min(net,c-soc);soc+=ch;stored+=ch}else{var dis=Math.min(-net,soc);soc-=dis;imp+=-net-dis}socs.push(r4(soc))}return {cap:c,short:r4(imp),stored:r4(stored),soc:socs}});
      res.forEach(function(r,j){var other=res[1-j],tie=other&&Math.abs(other.short-r.short)<1e-9,chg=100*(r.short-short0)/short0;
        states["as|c"+r.cap]={kind:"scenario",fig:e(r.short),figCap:"shortfall with "+show(r.cap,ef)+" of storage",
          head:"With "+show(r.cap,ef)+" of storage on the schedule as run, the shortfall would be *"+e(r.short)+"*, down "+pc(Math.abs(chg))+".",
          deck:"The store starts empty, charges only from surplus, loses nothing and has no power limit."+(tie?" A "+show(other.cap,ef)+" store gives the same result: only "+e(r.stored)+" of surplus was there to store, less than either can hold.":" It took in "+e(r.stored)+" and returned "+e(r4(short0-r.short))+" before the day ended."),
          ledger:ledgerFor(r.short,[["Returned from the store","",e(r4(short0-r.short))],["Without storage","",e(short0)]]),plate:plate(Dv,{soc:r.soc,cap:r.cap,start:block?block.i0:null}),numbers:{values:[["Shortfall, no storage",e(short0)],["Shortfall, "+show(r.cap,ef),e(r.short)],["Surplus stored",e(r.stored)]]}}});
      if(res.length){storeOpts=[{id:"none",label:"None"}].concat(res.map(function(r){return {id:"c"+r.cap,label:show(r.cap,ef)}}));controls.push({id:"store",label:"Storage",options:storeOpts,value:"none"})}
    }
  }
  if(!shiftOpts.length&&storeOpts.length){var re={};Object.keys(states).forEach(function(k){re[k.split("|")[1]]=states[k]});states=re}
  else if(shiftOpts.length&&!storeOpts.length){var re2={};Object.keys(states).forEach(function(k){re2[k.split("|")[0]]=states[k]});states=re2}
  else if(!shiftOpts.length&&!storeOpts.length){states={all:states["as|none"]}}
  var init=shiftOpts.length&&storeOpts.length?"as|none":shiftOpts.length?"as":storeOpts.length?"none":"all";
  var tbl={head:[T.name,sName,"Use","Shortfall"],rows:labels.map(function(l,j){return [l,show(Sv[j],pf,4),show(Dv[j],pf,4),show(Math.max(0,Dv[j]-Sv[j]),pf,4)]})};
  Object.keys(states).forEach(function(k){states[k].numbers.table=tbl});
  return finish(X,{id:"book|clock",score:88,title:sName+" against use, "+first+" to "+lastL,cols:cols,facts:{supply_energy:Es,demand_energy:Ed,shortfall:short0,surplus:surplus,readings:n,interval_hours:h},
    chart:{type:"line",labels:labels,values:gapOf(Dv),fmt:pf,zero:true},
    book:{q:"supply_meets_demand",line:"Readings converted to "+eU+" by interval",scope:n+" readings, "+first+" to "+lastL,controls:controls,states:states,initial:init,exclusive:true,
      plate:{type:"clock",stock:"navy",caption:"Stepped traces on the sheet\u2019s clock. Hatching marks use that "+sName.toLowerCase()+" covered; the strip below is the shortfall, interval by interval."},
      plan:{question:"supply_meets_demand",factKeys:["clock.supply","clock.use","clock.shortfall"],renderer:"aligned_steps_with_gap_strip",domain:"shared_clock_shared_unit",annotation:"shortfall_strip",action:block?"move_block_load":null,fallback:"labeled_tracks"},
      facts:[fact("clock.supply",sName,Es,e(Es)),fact("clock.use","Use",Ed,e(Ed)),fact("clock.shortfall","Shortfall",short0,e(short0))],
      numbers:{formula:"Shortfall = sum over intervals of max(0, use \u2212 "+sName.toLowerCase()+") \u00d7 "+h+" hours. Use = "+list(demand.map(q))+".",period:first+" to "+lastL+", "+n+" readings of "+rel.stepMin+" minutes",comparison:"Interval by interval, not by daily total",caveat:"No price or tariff is in the sheet, so nothing is said about cost."},
      why:{reason:surplusDay?"The daily totals say there is more than enough; the clock says when there is not. The sign of the conclusion changes with the grain.":"Supply and use share a unit and a clock, so the gap can be measured interval by interval.",alternative:"A daily net ("+e(Es)+" less "+e(Ed)+") would report "+(Es>=Ed?"a surplus of "+e(r4(Es-Ed)):"a gap of "+e(r4(Ed-Es)))+" and miss the timing.",limit:"Readings are averages over each interval; peaks inside an interval are not seen.",invalid:"If the readings are not averages over equal intervals, the conversion to "+eU+" fails."}}});
}

/* ---------------- 13. actuals against a plan ---------------- */
function qPlan(X,rel){
  var plan=X.sem.measure(rel.plan),act=X.sem.measure(rel.actual),com=rel.commit?X.sem.measure(rel.commit):null,pen=rel.pending?X.sem.measure(rel.pending):null,dim=entityDim(X);if(!dim)return null;
  var f=plan.fmt,dp=Math.max(plan.dp||0,act.dp||0),gp=groupSums(X,plan,dim).sum,ga=groupSums(X,act,dim).sum,gc=com?groupSums(X,com,dim).sum:null,gr=pen?groupSums(X,pen,dim).sum:null,dnoun=SM().nounOf(dim.name);
  var items=dim.labels.map(function(l,i){return {label:l,plan:gp[i],actual:ga[i],commit:gc?gc[i]:0,pending:gr?gr[i]:0}}),Pt=0,At=0,Ct=0,Rt=0;items.forEach(function(x){Pt+=x.plan;At+=x.actual;Ct+=x.commit;Rt+=x.pending});
  var pn=mName(plan),an=mName(act),cn=com?mName(com):"",rn=pen?mName(pen):"",$=function(v){return show(v,f,dp)};
  /* "has been spent" follows the figure; "actual" does not. "Quoted" is what was promised for each, which is a quote. */
  var DONE=/^(spent|paid|billed|invoiced|used|received|delivered|collected|raised|claimed|drawn|incurred|realized|achieved|logged|worked|charged|expended)\b/.test(an),own=pn.replace(/^(quoted|budgeted|planned|estimated|allowed|allotted|allocated)$/,function(w){return {quoted:"quote",budgeted:"budget",planned:"plan",estimated:"estimate",allowed:"allowance",allotted:"allotment",allocated:"allocation"}[w]});
  var pick=com?choice(X,{id:"overlap:"+rel.commit,field:rel.commit,unit:com.unit.code,question:"Are "+cn+" already included in "+mTitle(act)+"?",why:"Header text cannot show whether two amounts exclude each other.",blocking:true,
    options:[{id:"additional",label:"No, they sit on top of "+mTitle(act),effect:"Total "+$(At+Ct)+", "+(At+Ct>Pt?$(At+Ct-Pt)+" over":$(Pt-At-Ct)+" under")+" "+pn+"."},{id:"included",label:"Yes, "+mTitle(act)+" includes them",effect:"Total stays "+$(At)+", "+(At>Pt?$(At-Pt)+" over":$(Pt-At)+" under")+" "+pn+"."}]}):"none";
  var stages=[{id:"inv",label:cap(an),add:function(x){return x.actual}}];
  if(com&&pick==="additional")stages.push({id:"ord",label:"+ "+cap(cn.split(" ").slice(-1)[0]),add:function(x){return x.actual+x.commit}});
  if(pen&&(pick==="additional"||!com))stages.push({id:"req",label:"+ "+cap(rn.split(" ").slice(-1)[0]),add:function(x){return x.actual+x.commit+x.pending}});
  if(com&&pick==null)reject(X,"A committed total of "+$(At+Ct),"It is not yet known whether "+cn+" are already inside "+an+"; the columns stay separate until that is confirmed.","unresolved_overlap");
  /* the budget for the whole year beside what the year is now expected to come to */
  var LT=rel.later&&X.sem.measure(rel.later.plan)&&X.sem.measure(rel.later.forecast)?{p:X.sem.measure(rel.later.plan),f:X.sem.measure(rel.later.forecast)}:null,laterText="";
  if(LT){LT.a=sumAll(LT.p);LT.b=sumAll(LT.f);laterText=" "+cap(mName(LT.f))+" is "+$(LT.b)+" against a "+mName(LT.p)+" of "+$(LT.a)+(LT.b===LT.a?".":", "+$(Math.abs(LT.b-LT.a))+(LT.b>LT.a?" over.":" under."))}
  var states={};
  stages.forEach(function(sg){["pct","diff"].forEach(function(mode){
    var rows=items.map(function(x){var v=sg.add(x);return {label:x.label,plan:x.plan,value:v,actual:x.actual,commit:sg.id==="inv"?0:x.commit,pending:sg.id==="req"?x.pending:0,diff:v-x.plan,pct:x.plan>0?100*v/x.plan:null}}),tot=0;rows.forEach(function(r){tot+=r.value});
    var d=tot-Pt,over=rows.filter(function(r){return r.diff>0}).sort(function(a,b){return b.diff-a.diff}),under=rows.filter(function(r){return r.diff<0}),os=0,us=0;over.forEach(function(r){os+=r.diff});under.forEach(function(r){us-=r.diff});
    var ou=d>0?"*"+$(d)+" over*":d<0?"*"+$(-d)+" under*":"*exactly on*",head,deck,fig=d===0?$(tot):(d>0?"+":MINUS)+$(Math.abs(d)),kind="observed";
    var onp=rows.filter(function(r){return r.diff===0}),restAll=under.length===rows.length-over.length;
    var overTxt=over.length?list(over.slice(0,3).map(function(r){return r.label}))+" "+(over.length===1?"is":"are")+" "+$(os)+" over"+(over.length>1?" between them":"")+(under.length?"; "+(restAll?"the other ":"")+nWord(under.length).toLowerCase()+" "+nounP(dnoun,under.length)+" "+(under.length===1?"is":"are")+" "+$(us)+" under"+(onp.length?" and "+list(onp.slice(0,2).map(function(r){return r.label}))+" "+(onp.length===1?"is":"are")+" exactly on "+own:"")+".":"."):"No "+dnoun+" is over its own "+own+".";
    if(sg.id==="inv"){fig=Pt>0?pc0(100*At/Pt):$(At);if(d>0&&pick!==null)fig="+"+$(d);var tail9=com&&pick==null?"; "+$(Ct)+" of "+cn+" is not yet placed.":".";
      head=DONE?(d>0&&pick!==null?"*"+$(At)+"* has been "+an+", "+$(d)+" over the "+$(Pt)+" "+pn+tail9:"*"+$(At)+"* of the "+$(Pt)+" "+pn+" has been "+an+(Pt>0?", "+pc0(100*At/Pt)+" of plan":"")+tail9)
        :(/^actuals?$/.test(an)?"The actual figure":cap(an))+" came to *"+$(At)+"*, "+(d===0?"exactly the "+$(Pt)+" "+pn:$(Math.abs(d))+(d>0?" over":" under")+" the "+$(Pt)+" "+pn)+tail9;
      deck=com&&pick==null?"If "+cn+" sit on top of "+an+", the total is "+$(At+Ct)+", "+(At+Ct>Pt?$(At+Ct-Pt)+" over":$(Pt-At-Ct)+" under")+". If "+an+" already includes them, it is "+$(At)+", "+(At>Pt?$(At-Pt)+" over":$(Pt-At)+" under")+". The columns stay separate until you confirm.":cap(overTxt)+(com&&pick==="included"?" "+cap(an)+" already includes "+cn+", as you confirmed.":"")+laterText}
    else if(sg.id==="ord"){head=cap(an)+" plus "+cn+" come to "+$(tot)+", "+ou+" the "+$(Pt)+" "+pn+".";deck=cap(overTxt)+" "+cap(an)+" alone is "+$(At)+(Pt>0?" ("+pc0(100*At/Pt)+" of plan)":"")+(d>0?", which reads as comfortable.":".")}
    else{kind="scenario";head="If every one of the "+rn+" were approved, the total would reach "+$(tot)+", "+ou+" the "+pn+".";deck="The "+$(Rt)+" of "+rn+" is not approved and is kept out of the observed total. "+cap(overTxt)}
    states[sg.id+"|"+mode]={kind:kind,fig:fig,figCap:sg.id==="inv"?(d>0&&pick!==null?"over the "+pn:DONE?"of "+pn+" "+an:"of the "+pn+" figure"):(d>=0?"over ":"under ")+pn+(sg.id==="req"?", if approved":""),head:head,deck:deck,
      ledger:(mode==="diff"||rows.length>7?rows.slice().sort(function(a,b){return b.diff-a.diff}):rows).slice(0,7).map(function(r){return [r.label,mode==="diff"?$(r.value)+" of "+$(r.plan):(r.pct==null?"no plan":pc0(r.pct)+" of plan"),signed(r.diff,f,dp)]}).concat([["All "+nounP(dnoun,2),Pt>0?pc0(100*tot/Pt)+" of plan":"",signed(d,f,dp)]]),
      plate:{cap:mode==="diff"?"How far each one is over or under its own "+own+". Hatched is under.":"Each one is measured against its own "+own+"; the dashed line is 100%.",items:rows,mode:mode,stage:sg.id,total:{plan:Pt,value:tot,diff:d,pct:Pt>0?100*tot/Pt:null},separate:!!(com&&pick==null),loose:com&&pick==null?{name:cn,values:items.map(function(x){return x.commit}),total:Ct}:null,fmt:f,dp:dp,names:{plan:pn,actual:an,commit:cn,pending:rn}},
      numbers:{values:[[cap(pn),$(Pt)],[cap(an),$(At)]].concat(sg.id!=="inv"?[[cap(cn),$(Ct)]]:[]).concat(sg.id==="req"?[[cap(rn),$(Rt)]]:[]).concat([["Total",$(tot)],["Against "+pn,signed(d,f,dp)]]).concat(LT?[[mTitle(LT.p),$(LT.a)],[mTitle(LT.f),$(LT.b)]]:[]),
        table:{head:[dim.name,rel.plan,rel.actual].concat(com?[rel.commit]:[]).concat(pen?[rel.pending]:[]).concat(["Counted","Against plan","Share of plan"]),rows:rows.map(function(r,i){return [r.label,$(r.plan),$(items[i].actual)].concat(com?[$(items[i].commit)]:[]).concat(pen?[$(items[i].pending)]:[]).concat([$(r.value),signed(r.diff,f,dp),r.pct==null?"no plan":pc0(r.pct)])})}}};
  })});
  var controls=[];if(stages.length>1)controls.push({id:"stage",label:"Count",options:stages.map(function(s){return {id:s.id,label:s.label}}),value:stages.some(function(s){return s.id==="ord"})?"ord":"inv"});
  controls.push({id:"mode",label:"Show",options:[{id:"pct",label:"Share of plan"},{id:"diff",label:"Over or under"}],value:"pct"});
  var s0=stages.some(function(s){return s.id==="ord"})?"ord":"inv";
  if(stages.length===1){var re={};Object.keys(states).forEach(function(k){re[k.split("|")[1]]=states[k]});states=re}
  var init=stages.length===1?"pct":s0+"|pct",lead=states[init];
  return finish(X,{id:"book|plan|"+rel.plan,score:89,title:mTitle(act)+" against "+mTitle(plan)+" by "+dnoun,cols:[rel.plan,rel.actual].concat(com?[rel.commit]:[]).concat(pen?[rel.pending]:[]).concat([dim.name]),
    facts:{plan:Pt,actual:At,commit:Ct,pending:Rt,committed_total:com&&pick==="additional"?At+Ct:null,variance:lead.plate.total.diff},
    chart:{type:"col",labels:lead.plate.items.map(function(r){return r.label}),values:lead.plate.items.map(function(r){return r.diff}),fmt:f},
    book:{q:"above_or_below_plan",line:mTitle(act)+" against "+mTitle(plan)+" by "+dnoun,scope:items.length+" "+nounP(dnoun,items.length),ask:com&&pick==null?"overlap:"+rel.commit:null,controls:controls,states:states,initial:init,
      plate:{type:"plan",stock:"green",caption:"Each one is measured against its own "+own+"; the dashed line is 100%."},
      plan:{question:"above_or_below_plan",factKeys:["plan.total","plan.counted","plan.variance"],group:dim.name,renderer:com&&pick==null?"separate_ledger_columns":"plan_columns_with_100_rule",domain:"each_column_to_its_own_plan",annotation:"over_plan",action:"switch_to_signed_differences",fallback:"variance_table"},
      facts:[fact("plan.total",cap(pn),Pt,$(Pt)),fact("plan.counted","Counted against plan",lead.plate.total.value,$(lead.plate.total.value)),fact("plan.variance","Over or under",lead.plate.total.diff,signed(lead.plate.total.diff,f,dp))],
      numbers:{formula:"Counted = "+q(rel.actual)+(com&&pick==="additional"?" + "+q(rel.commit):"")+" for each "+dnoun+". Over or under = counted \u2212 "+q(rel.plan)+". The figure for all of them divides the summed count by the summed plan.",period:"As given in the sheet; no dates",comparison:"Each "+dnoun+" against its own "+own,
        caveat:pen?"The "+rn+" are unapproved and enter only the labeled scenario.":"One "+dnoun+" can be over its "+own+" while all of them together are under."},
      why:{reason:com&&pick==null?"The sheet has a plan, an actual and a third amount whose overlap is unknown; the safe view keeps them apart and says what each reading would mean.":"Overs and unders cancel inside a total, so the figure for each one is needed beside the figure for all.",
        alternative:cap(an)+" alone ("+$(At)+(Pt>0?", "+pc0(100*At/Pt)+" of plan":"")+") "+(com?"leaves out "+$(Ct)+" of "+cn+".":"is the only actual in the sheet."),limit:"Amounts are as of the sheet; nothing is forecast.",invalid:com?"If "+cn+" overlap "+an+", adding them double counts.":"If the plan changes, every variance changes with it."}}});
}

/* ---------------- 14. totals by group when nothing else is asked ---------------- */
var UNITN=/^(kg|kgs|g|t|tonnes?|tons?|lbs?|km|miles|ha|acres|m|m2|m3|l|litres?|liters?|hrs|hours|minutes|mins|days|kwh|mwh)$/;
function qGroups(X,m){
  var dim=X.sem.dims.filter(function(d){return d.labels.length>=2&&d.labels.length<X.N})[0]||entityDim(X);if(!dim||dim.labels.length<2)return null;
  var g=groupSums(X,m,dim),f=m.fmt,dp=m.dp,total=sumAll(m),items=dim.labels.map(function(l,i){return {label:l,value:g.sum[i],n:g.n[i]}}).sort(function(a,b){return b.value-a.value}),top=items[0],noun=SM().nounOf(dim.name),nm=mName(m);
  /* a row is called what the sheet calls it ("2 blocks"), and the other amounts on the same rows are named beside the total */
  var gr=X.sem.grain,rowNoun=(gr.kind==="entity"||gr.kind==="record")&&gr.noun&&gr.noun!==noun?gr.noun:"row",rowsOf=function(n){return n+" "+nounP(rowNoun,n)};
  var others=X.sem.measures.filter(function(o){return o!==m&&o.kind==="flow"&&!(X.owned&&X.owned[o.name])&&!EA.book.opening.mixed(X,o)}).slice(0,3).map(function(o){return {m:o,total:sumAll(o)}}),
      alsoText=others.length?" The same "+rowsOf(X.N)+" also hold "+list(others.map(function(o){var n9=mName(o.m),s9=show(o.total,o.m.cash?P.fixed(o.m.fmt):o.m.fmt,o.m.cash?2:o.m.dp);return UNITN.test(SM().norm(n9))||EA.book.opening.PAST.test(n9)||S().isPlural(n9)&&!o.m.fmt.suffix?s9+" "+n9:o.m.fmt.suffix?s9+" of "+n9:n9+" of "+s9}))+".":"",counted=EA.book.opening.PAST.test(nm)||UNITN.test(SM().norm(nm))||!f.suffix&&f.t!=="currency"&&(S().isPlural(nm)||/^(people|children|staff|pax|cattle|sheep|fish)$/.test(nm));
  var non=0,nonN=0,vv=m.col.values;for(var i0=0;i0<X.N;i0++)if(dim.codes[i0]<0&&vv[i0]===vv[i0]){non+=vv[i0];nonN++}
  var d2=EA.book.opening.groupDims(X,m,3).filter(function(d){return d.name!==dim.name&&d.labels.length>=2&&d.labels.length<X.N})[0]||null,g2=d2?groupSums(X,m,d2):null,t2=null;if(g2)d2.labels.forEach(function(l,i){if(!t2||g2.sum[i]>t2.v)t2={l:l,v:g2.sum[i]}});
  var more9=(nonN?" "+cap(rowsOf(nonN))+" "+(nonN===1?"names":"name")+" no "+noun+" and "+(nonN===1?"holds":"hold")+" "+show(non,f,dp)+".":"")+(t2&&total>0&&t2.v>0?" "+cap(EA.book.opening.byDim(d2))+", "+t2.l+" has the most: "+show(t2.v,f,dp)+", "+pc(100*t2.v/total)+" of the total.":"");
  var lv=P.level(items,1);
  return finish(X,{id:"book|groups|"+m.name+"|"+dim.name,score:70,title:mTitle(m)+" by "+noun,cols:[m.name,dim.name],facts:{total:total,groups:items.length,top_value:top.value},chart:{type:"hbar",items:items.slice(0,8).map(function(x,i){return {label:x.label,value:x.value,hi:i===0}}),fmt:f},
    book:{q:"how_much_of_the_whole",line:mTitle(m)+" summed by "+noun,scope:"All "+X.N+" rows",controls:[],initial:"all",states:{all:{kind:"observed",fig:show(total,f,dp),figCap:nm+" across "+items.length+" "+nounP(noun,items.length),
      head:(m.col.tally?"*"+show(total,f,dp)+"* in all":counted?"*"+show(total,f,dp)+"* "+nm:cap(nm)+" comes to *"+show(total,f,dp)+"*")+" across "+items.length+" "+nounP(noun,items.length)+"; "+(lv.n>1?lv.n===items.length&&lv.n>2?"each accounts for "+show(top.value,f,dp):lv.text+" account for "+show(top.value,f,dp)+" each":top.label+" accounts for "+show(top.value,f,dp)+(top.n>1?" over "+rowsOf(top.n):""))+".",
      deck:list(items.slice(1,4).map(function(x){return x.label+" "+show(x.value,f,dp)}))+"."+more9+alsoText,ledger:items.slice(0,7).map(function(x){return [x.label,rowsOf(x.n),show(x.value,f,dp)]}).concat([["Total","",show(total,f,dp)]]),
      plate:{labels:items.map(function(x){return x.label}),values:items.map(function(x){return x.value}),hi:[0],fmt:f,dp:dp,horizontal:true},numbers:{values:items.map(function(x){return [x.label,show(x.value,f,dp)]}).concat([["Total",show(total,f,dp)]])}}},
      plate:{type:"bars",stock:"forest",caption:"Lengths from zero, largest first."},plan:{question:"how_much_of_the_whole",factKeys:["groups.total"],group:dim.name,renderer:"zero_based_lengths",domain:"zero_to_max",fallback:"ranked_table"},
      facts:[fact("groups.total","Total "+nm,total,show(total,f,dp))].concat(others.map(function(o,i){return fact("groups.also"+i,"Total "+mName(o.m),o.total,show(o.total,o.m.fmt,o.m.dp))})),numbers:{formula:"Sum of "+q(m.name)+" for each "+q(dim.name)+".",period:"All rows",comparison:"Groups side by side",caveat:"With "+X.N+" rows this is an exact tally, not a pattern."},
      why:{reason:"The sheet is small and additive; the total and its parts are the whole story.",alternative:"Averages per row would hide how many rows each "+noun+" has.",limit:"No dates, so nothing is said about change.",invalid:"If rows repeat the same event, the total overstates."}}});
}

/* several running totals in one table, one per device: each is differenced on its own page state, and readings are never added,
   across dates or across devices. A fall in any one of them is shown and left unexplained. */
function qMeters(X,m){
  var ed=entityDim(X),T=X.sem.time;if(!ed||!T||ed.labels.length<2||ed.labels.length>8)return null;
  var noun=SM().nounOf(ed.name),v=m.col.values,parts=[],all=0,i,f=m.fmt,dp=m.dp;for(i=0;i<v.length;i++)if(v[i]===v[i])all+=v[i];
  ed.labels.forEach(function(lab,e){
    var mv=new Float64Array(v.length),n=0;for(var r=0;r<v.length;r++){mv[r]=ed.codes[r]===e?v[r]:NaN;if(mv[r]===mv[r])n++}
    if(n<2)return;var before=X.choices.length,pf=Q.meter(X,Object.assign({},m,{col:Object.assign({},m.col,{values:mv})}));
    if(X.choices.length>before)X.choices[X.choices.length-1].question=lab+": "+X.choices[X.choices.length-1].question;
    if(pf)parts.push({label:lab,f:pf,st:pf.book.states[pf.book.initial],falls:pf.facts.discontinuities||0,rises:pf.facts.rises||0})});
  if(parts.length<2)return null;
  reject(X,"A total of "+show(all,f,dp),"It adds running totals, and adds the readings of different "+nounP(noun,2)+" together; neither sum means anything.","cumulative_summed");
  var top=parts.slice().sort(function(a,b){return b.st&&a.st?(b.st.plate.points[b.st.plate.points.length-1].v-a.st.plate.points[a.st.plate.points.length-1].v):0})[0],busy=parts.slice().sort(function(a,b){return b.rises-a.rises})[0];
  if(top!==busy)reject(X,top.label+" is the busiest "+noun+" because its readings are largest","A reading is a lifetime figure. Over these dates "+busy.label+" rose "+show(busy.rises,f,dp)+" and "+top.label+" "+show(top.rises,f,dp)+".","reading_size_taken_for_use");
  var lc=function(s){return /^\*/.test(s)?s:s.charAt(0).toLowerCase()+s.slice(1)},brief=function(p){return p.label+" rose "+show(p.rises,f,dp)+(p.falls?", with "+p.falls+" unexplained "+(p.falls===1?"fall":"falls")+" left out":" and never fell")};
  var init=0;parts.forEach(function(p,j){if(p.falls&&!parts[init].falls)init=j});if(!parts[init].falls)init=parts.indexOf(busy);
  var states={},facts=[],keys=[];
  parts.forEach(function(p,j){var others=parts.filter(function(o){return o!==p});
    states["d"+j]=Object.assign({},p.st,{head:p.label+": "+lc(p.st.head),figCap:p.label+": "+p.st.figCap,
      deck:(others.length<=3?list(others.map(brief)):list(others.slice(0,3).map(brief))+", and "+(others.length-3)+" more")+" over the same dates. Each "+noun+" is read on its own; readings are never added together. "+p.st.deck});
    (p.f.book.facts||[]).forEach(function(x){var k2=x.key+"@"+j;facts.push(Object.assign({},x,{key:k2,label:p.label+": "+x.label}));keys.push(k2)})});
  var base=parts[init].f,first=T.label(T.distinct[0]),last=T.label(T.distinct[T.distinct.length-1]);
  return finish(X,{id:"book|meters|"+m.name,score:85,title:S().nice(m.name)+" by "+noun,cols:[m.name,T.name,ed.name],
    facts:{devices:parts.length,with_falls:parts.filter(function(p){return p.falls}).length,largest_rise:busy.rises},chart:base.chart,
    book:Object.assign({},base.book,{line:"Each "+noun+"\u2019s rises counted on its own; readings never added",scope:first+" to "+last,initial:"d"+init,states:states,facts:facts,
      controls:[{id:"device",label:cap(noun),options:parts.map(function(p,j){return {id:"d"+j,label:p.label}}),value:"d"+init}],
      plan:Object.assign({},base.book.plan,{factKeys:keys,group:ed.name,action:"choose_"+noun.replace(/\W+/g,"_")}),
      numbers:(function(){var nb=Object.assign({},base.book.numbers,{comparison:"Each "+noun+" against its own earlier readings"});["columns","included","excluded","blanks","duplicates","filters"].forEach(function(k2){delete nb[k2]});return nb})()})});
}
/* a level with no date to place it: nothing can be added or compared, so the values are set out exactly as the sheet gives them */
function qLevelWritten(X,m){
  var dim=X.sem.dims[0]||null,f=m.fmt,dp=m.dp,v=m.col.values,rows=[],i,nm=mName(m);
  for(i=0;i<X.N&&rows.length<12;i++){if(v[i]!==v[i])continue;rows.push([dim&&dim.codes[i]>=0?dim.labels[dim.codes[i]]:"Row "+(i+1),show(v[i],f,dp)])}
  if(rows.length<2)return null;
  var head=[dim?dim.name:"Row",m.name];
  return finish(X,{id:"book|written|"+m.name,score:60,title:S().nice(m.name)+": as written",cols:[m.name].concat(dim?[dim.name]:[]),facts:{rows:X.N},chart:null,
    book:{q:"meaning_before_arithmetic",line:q(m.name)+" shown as written, not added",scope:"All "+X.N+" rows",controls:[],initial:"all",
      states:{all:{kind:"observed",fig:"",figCap:"values as written",head:cap(nm)+" is a balance, and nothing on the sheet says when each row was counted, so *no total* is formed.",
        deck:"A balance is counted once per moment. The "+X.N+" rows are not one per "+(dim?SM().nounOf(dim.name):"thing")+" and carry no date, so adding them could count the same stock more than once. The values are set out exactly as written.",
        ledger:rows.slice(0,6).map(function(r){return [r[0],"as written",r[1]]}),plate:{head:head,rows:rows,note:"As written. No arithmetic."},numbers:{values:[],table:{head:head,rows:rows}}}},
      plate:{type:"typeset",stock:"plum",caption:"The values exactly as the sheet gives them."},
      plan:{question:"meaning_before_arithmetic",factKeys:[],group:dim?dim.name:null,renderer:"typeset_comparison",fallback:"source_table"},facts:[],
      numbers:{formula:"No calculation. Values are shown as entered.",period:"No date column",comparison:"None",caveat:"A date for each row would allow a comparison between dates."},
      why:{reason:q(m.name)+" reads as a balance ("+m.evidence[0]+"), and the rows carry no date.",alternative:"Adding the rows would report "+show(sumAll(m),f,dp)+", which may count the same stock more than once.",limit:"Nothing on the sheet says whether the rows are different moments or different things.",invalid:"If each row is a different thing counted at one moment, the total would be valid."}}});
}
/* a wide layout: columns named for periods, which a note on the sheet says hold activity, are one measure; rows and columns both add up */
function qWide(X,rel){
  var ms=rel.cols.map(function(n){return X.sem.measure(n)}).filter(Boolean);if(ms.length<2||!rel.cue)return null;
  var dim=entityDim(X)||X.sem.dims.filter(function(d){return d.labels.length>=2})[0]||null,f=ms[0].fmt,dp=Math.max.apply(null,ms.map(function(m){return m.dp||0})),E=dim?dim.labels.slice():[""],u=rel.unit?" "+rel.unit:"";
  var per=ms.map(function(m){var g=dim?groupSums(X,m,dim):null,tot=sumAll(m);return {label:m.name,total:tot,parts:E.map(function(e,j){return {label:e,value:g?g.sum[j]:tot,has:g?g.n[j]>0:true}})}});
  var total=0;per.forEach(function(p){total+=p.total});if(!(total>0))return null;
  var ent=E.map(function(e,j){var s=0;per.forEach(function(p){s+=p.parts[j].value});return {label:e,value:s}}).sort(function(a,b){return b.value-a.value});
  var noun=dim?SM().nounOf(dim.name):"row",fam=SM().plural(rel.family,2),top=ent[0],what=q(rel.caption),k=per.length,W=function(v){return show(v,f,dp)+u};
  var IN=rel.family==="weekday"||rel.family==="day"?" on ":" in ",name=rel.named?" "+rel.named:"";
  var perText=k<=4?list(per.map(function(p){return show(p.total,f,dp)+IN+p.label})):"from "+show(per[0].total,f,dp)+IN+per[0].label+" to "+show(per[k-1].total,f,dp)+IN+per[k-1].label;
  var says=rel.from==="total"?"the sheet\u2019s own "+what+" column adds them up":rel.from==="header"?"the header "+what+" says what they hold":"a note on the sheet reads "+what;
  var tbl={head:[dim?dim.name:""].concat(per.map(function(p){return p.label})).concat(["Total"]),rows:E.map(function(e,j){var s=0;return [e].concat(per.map(function(p){s+=p.parts[j].value;return p.parts[j].has?show(p.parts[j].value,f,dp):"blank"})).concat([show(s,f,dp)])}).concat([["All"].concat(per.map(function(p){return show(p.total,f,dp)})).concat([show(total,f,dp)])])};
  reject(X,"Each column reported alone ("+list(per.map(function(p){return show(p.total,f,dp)}))+")","The columns hold the same thing for different "+fam+", so the whole is their sum.","wide_columns_kept_apart");
  return finish(X,{id:"book|wide|"+rel.cols[0],score:86,title:cap(fam)+" together",cols:rel.cols.concat(dim?[dim.name]:[]),facts:{total:total,columns:k,top_value:top.value},
    chart:{type:"col",labels:per.map(function(p){return p.label}),values:per.map(function(p){return p.total}),fmt:f},
    book:{q:"total_by_period",topic:rel.named||fam,line:list(rel.cols)+" read as one measure",scope:"All "+X.N+" rows, "+k+" columns",controls:[],initial:"total",
      states:{total:{kind:"observed",fig:W(total),figCap:(k===2?"both ":"all "+k+" ")+fam+" together",
        head:"*"+W(total)+"*"+name+" across "+(k===2?"both":"all "+k)+" "+fam+": "+perText+".",
        deck:(dim&&ent.length>1?(P.level(ent,1).n>1?P.level(ent,1).text+" account for "+show(top.value,f,dp)+" of it each":top.label+" accounts for "+show(top.value,f,dp)+" of it")+(ent.length>2?"; "+list(ent.slice(1,4).map(function(e){return e.label+" "+show(e.value,f,dp)})):"")+". ":"")+"The columns are named for "+fam+" and "+says+", so they are read as one measure and added across.",
        ledger:per.slice(0,6).map(function(p){return [p.label,show(p.total,f,dp),pc(100*p.total/total)]}).concat([["Total",W(total),""]]),
        plate:{periods:per,mode:"total",groups:E,total:total,fmt:f,dp:dp,gaps:[]},numbers:{values:per.map(function(p){return [p.label,show(p.total,f,dp)]}).concat([["Total",W(total)]]),table:tbl}}},
      plate:{type:"stacks",stock:"rust",caption:"One stack per column, drawn to scale. Bands are "+(dim?nounP(noun,2):"rows")+"."},
      plan:{question:"total_by_period",factKeys:["wide.total"].concat(per.map(function(p,i){return "wide.column."+i})),group:dim?dim.name:null,renderer:"proportional_stacks",domain:"zero_to_largest_period",fallback:"period_table"},
      facts:[fact("wide.total","Total across "+fam,total,W(total))].concat(per.map(function(p,i){return fact("wide.column."+i,p.label,p.total,show(p.total,f,dp))})).concat(dim?[fact("wide.top",top.label+" across "+fam,top.value,show(top.value,f,dp))]:[]),
      numbers:{formula:"Total = "+rel.cols.map(q).join(" + ")+", summed over every row.",period:"All rows",comparison:cap(fam)+" side by side",caveat:"The headers name "+fam+", not what was measured; the reading rests on the "+(rel.from==="total"?"column ":"note ")+what+"."+(rel.unit?" The unit ("+rel.unit+") also comes from a note on the sheet.":"")},
      why:{reason:rel.from==="total"?"The columns are named for "+fam+", and "+what+" is their sum in every row.":"The columns are named for "+fam+" and a note on the sheet says "+q(rel.cue)+", which is activity, so the columns add up.",alternative:"Read as unrelated columns, the sheet would give "+list(per.map(function(p){return show(p.total,f,dp)}))+" and no combined figure.",limit:rel.from==="total"?"The headers do not say what was counted.":"If the note describes something else, the columns should stay apart.",invalid:"If the figures are balances at the end of each "+rel.family+", adding them counts the same stock more than once."}}});
}

/* ================= adapters for a table of dated activity ================= */
function bucketSums(X,m,dim){
  var T=X.T,k=T.buckets.length,tot=new Array(k).fill(0),by=dim?T.buckets.map(function(){return new Array(dim.labels.length).fill(0)}):null,v=m.col.values;
  for(var i=0;i<X.N;i++){var b=T.idx[i],x=v[i];if(b<0||x!==x)continue;tot[b]+=x;if(dim){var g=dim.codes[i];if(g>=0)by[b][g]+=x}}
  return {tot:tot,by:by};
}
function ym(b){var d=new Date(b.start);return {y:d.getUTCFullYear(),m:d.getUTCMonth()}}
function fullB(b){return !b.partial&&!b.missing}
/* 15. the widest fair comparison over time */
function qTrend(X,m){
  var T=X.T;if(!T||!T.buckets||T.buckets.length<3)return null;
  var B=T.buckets,k=B.length,sum=bucketSums(X,m).tot,f=m.fmt,nm=mName(m),Nm=cap(nm),last=k-1;while(last>=0&&!fullB(B[last]))last--;if(last<2)return null;
  var cols=[m.name,T.col],$=function(v){return show(v,f)};
  if(T.grain==="month"){
    var L=ym(B[last]),byYM={};B.forEach(function(b,i){if(fullB(b)){var p=ym(b);byYM[p.y+"-"+p.m]=sum[i]}});
    var cur=[],base=[],matched=[],mo;for(mo=0;mo<12;mo++){var c=byYM[L.y+"-"+mo],p0=byYM[(L.y-1)+"-"+mo];cur.push(c==null?null:c);base.push(p0==null?null:p0);if(c!=null&&p0!=null&&mo<=L.m)matched.push(mo)}
    if(matched.length>=2){
      var cs=0,bs=0,ahead=0;matched.forEach(function(i){cs+=cur[i];bs+=base[i];if(cur[i]>base[i])ahead++});
      var m0=matched[0],m1=matched[matched.length-1],rng=MONTHS[m0]+"\u2013"+MONTHS[m1],pd=rng+" "+L.y,pb=rng+" "+(L.y-1),chg=bs?100*(cs-bs)/bs:null,all=ahead===matched.length;
      var overlays={},opts=[];matched.forEach(function(i){var c2=100*(cur[i]-base[i])/base[i];opts.push({id:"m"+i,label:MONTHS[i]});overlays["m"+i]={probe:MONTHS[i]+" "+L.y+": "+$(cur[i])+", "+(c2>=0?"+":MINUS)+pc0(Math.abs(c2))+" on "+MONTHS[i]+" "+(L.y-1)+" ("+$(base[i])+")",rows:[[MONTHS_LONG[i]+" "+L.y,$(cur[i])],[MONTHS_LONG[i]+" "+(L.y-1),$(base[i])]],note:"In "+MONTHS_LONG[i]+", "+nm+" was "+signed(cur[i]-base[i],f)+" on a year earlier ("+(c2>=0?"+":MINUS)+pc0(Math.abs(c2))+"). The headline covers all "+matched.length+" months.",plate:{hi:i-m0}}});
      var lastC=100*(cur[m1]-base[m1])/base[m1],every=sumAll(m),wide=k>=matched.length*2&&every>=cs+bs-1e-9?"All "+k+" months in the sheet, "+B[0].label+" to "+B[k-1].label+", come to "+$(every)+".":"";
      var tbl={head:["Month",String(L.y-1),String(L.y),"Change"],rows:matched.map(function(i){return [MONTHS_LONG[i],show(base[i],f,2),show(cur[i],f,2),signed(100*(cur[i]-base[i])/base[i],{t:"percent"},1)]}).concat([[rng,show(bs,f,2),show(cs,f,2),chg==null?"":signed(chg,{t:"percent"},2)]])};
      reject(X,"A per-day or per-week rate beside the total","Mixing a total and a rate in one sentence compares two bases; totals for complete, matched periods are the default.","mixed_basis");
      return finish(X,{id:"trend|"+m.name,kind:"trend",score:80,title:Nm+", "+pd+" against "+pb,cols:cols,conf:"clear",
        facts:{current:cs,base:bs,ytd_change_pct:chg,months_matched:matched.length,months_ahead:ahead,year_over_year_pct:lastC,last:cur[m1]},
        chart:{type:"line",labels:B.map(function(b){return b.short}),values:sum.map(function(v,i){return B[i].missing?null:v}),partial:B.map(function(b){return !!b.partial}),from:0,hi:last,fmt:f,zero:true},
        book:{q:"what_changed_over_time",line:mTitle(m)+" summed by month",scope:pd+" against "+pb,controls:[{id:"month",label:"Inspect a month",type:"scrub",options:opts,value:null}],overlays:overlays,initial:"all",states:{all:{kind:"observed",fig:all?ahead+" of "+matched.length:(chg>=0?"+":MINUS)+pc0(Math.abs(chg)),figCap:all?"months ahead of "+(L.y-1):pd+" against "+pb,
          head:Nm+" for "+pd+" reached *"+$(cs)+"*, "+up(chg,"up ","down ")+pc0(Math.abs(chg))+" on the same months of "+(L.y-1)+".",
          deck:$(bs)+" a year earlier. "+ahead+" of "+matched.length+" matched months were ahead of the same month in "+(L.y-1)+"."+(wide?" "+wide:""),
          ledger:[[pd,"",$(cs)],[pb,"",$(bs)],["Change",(chg>=0?"+":MINUS)+pc0(Math.abs(chg)),signed(cs-bs,f)]].concat(wide?[["All "+k+" months",B[0].label+" to "+B[k-1].label,$(every)]]:[]),
          plate:{months:MONTHS.slice(m0,m1+1),cur:{label:String(L.y),values:cur.slice(m0,m1+1)},base:{label:String(L.y-1),values:base.slice(m0,m1+1)},matched:matched.map(function(i){return i-m0}),ahead:ahead,hi:null,fmt:f},numbers:{values:[[pd,show(cs,f,2)],[pb,show(bs,f,2)],["Change",signed(cs-bs,f,2)+" ("+signed(chg,{t:"percent"},2)+")"],["Months ahead",ahead+" of "+matched.length]],table:tbl}}},
          plate:{type:"ridges",stock:"forest",caption:"Two years on one scale, month by month. The upper line is "+L.y+"."},
          plan:{question:"what_changed_over_time",factKeys:["trend.current","trend.base","trend.change"],renderer:"paired_year_ridges",domain:"zero_to_max_shared",annotation:"months_ahead",action:"trace_one_month",fallback:"month_table"},
          facts:[fact("trend.current",Nm+", "+pd,cs,$(cs),{periods:[pd]}),fact("trend.base",Nm+", "+pb,bs,$(bs),{periods:[pb]}),fact("trend.change","Change, "+pd+" on "+pb,chg,pc0(Math.abs(chg)),{periods:[pd,pb],dir:chg>=0?1:-1}),
            fact("trend.month","Change, "+MONTHS[m1]+" "+L.y+" on "+MONTHS[m1]+" "+(L.y-1),lastC,pc0(Math.abs(lastC)),{periods:[MONTHS[m1]+" "+L.y,MONTHS[m1]+" "+(L.y-1)],dir:lastC>=0?1:-1}),fact("trend.month_value",Nm+", "+MONTHS[m1]+" "+L.y,cur[m1],$(cur[m1]),{periods:[MONTHS[m1]+" "+L.y]})],
          numbers:{formula:"Sum of "+q(m.name)+" for each month. "+pd+" is compared with the same months of "+(L.y-1)+". A month is ahead when its total is higher than a year earlier.",period:pd,comparison:pb+", month for month",caveat:"Totals are not adjusted for the number of days or orders in each month."},
          why:{reason:"It is the widest fair comparison the sheet allows: "+matched.length+" complete months matched in both years.",alternative:"The latest month against the one before it covers a single month and follows on its own page.",limit:"Months before "+MONTHS[m0]+" "+(L.y-1)+" have no match and are left out.",invalid:"A partial month at either end would break the match."}}});
    }
  }
  var idx=[];B.forEach(function(b,i){if(fullB(b))idx.push(i)});if(idx.length<3)return null;
  var tot=0;idx.forEach(function(i){tot+=sum[i]});var a=idx[0],z=idx[idx.length-1],g=T.grain;
  return finish(X,{id:"trend|"+m.name,kind:"trend",score:78,title:Nm+" by "+g,cols:cols,facts:{total:tot,first:sum[a],last:sum[z],periods:idx.length},
    chart:{type:"line",labels:B.map(function(b){return b.short}),values:sum.map(function(v,i){return B[i].missing?null:v}),partial:B.map(function(b){return !!b.partial}),from:0,hi:z,fmt:f,zero:true},
    book:{q:"what_changed_over_time",line:mTitle(m)+" summed by "+g,scope:B[a].label+" to "+B[z].label,controls:[],initial:"all",states:{all:{kind:"observed",fig:$(tot),figCap:nm+", "+idx.length+" "+g+"s",
      head:Nm+" came to *"+$(tot)+"* over "+idx.length+" "+g+"s, from "+$(sum[a])+(g==="day"?" on ":" in ")+B[a].label+" to "+$(sum[z])+(g==="day"?" on ":" in ")+B[z].label+".",deck:"Only complete "+g+"s are counted.",ledger:[[B[a].label,"",$(sum[a])],[B[z].label,"",$(sum[z])],["Total","",$(tot)]],
      plate:{months:idx.map(function(i){return B[i].short}),cur:{label:nm,values:idx.map(function(i){return sum[i]})},base:null,matched:[],ahead:0,hi:null,fmt:f},numbers:{values:[["Total",show(tot,f,2)]],table:{head:[cap(g),m.name],rows:idx.map(function(i){return [B[i].label,show(sum[i],f,2)]})}}}},
      plate:{type:"ridges",stock:"forest",caption:"One point per "+g+", on a scale from zero."},plan:{question:"what_changed_over_time",factKeys:["trend.total"],renderer:"labeled_path",domain:"zero_to_max",fallback:"period_table"},
      facts:[fact("trend.total","Total "+nm,tot,$(tot),{periods:[B[a].label,B[z].label]})],numbers:{formula:"Sum of "+q(m.name)+" for each "+g+".",period:B[a].label+" to "+B[z].label,comparison:"Each "+g+" in order",caveat:"Periods can differ in length."},
      why:{reason:"Ordered, comparable periods are the plainest view of activity.",alternative:"A year-on-year match needs at least two years of months.",limit:"No seasonal comparison is possible yet.",invalid:"Missing periods would break the path."}}});
}
/* 16. which parts made the difference between two periods */
function qChange(X,m,dimName){
  var T=X.T;if(!T||!T.buckets)return null;var dim=asDim(X.byName[dimName]);if(!dim||dim.labels.length<2)return null;
  var B=T.buckets,k=B.length,BS=bucketSums(X,m,dim),f=m.fmt,nm=mName(m),last=k-1;while(last>=0&&!fullB(B[last]))last--;var prev=last-1;while(prev>=0&&!fullB(B[prev]))prev--;if(prev<0)return null;
  var dnoun=SM().nounOf(dim.name),big=false,$=function(v){return big&&f.t==="currency"?show(v,f,0):show(v,f)},scopes=[];
  function scope(id,label,la,lb,A,Bv,ga,gb,note){var items=dim.labels.map(function(l,i){return {label:l,a:ga[i],b:gb[i],d:gb[i]-ga[i]}}).filter(function(x){return x.a||x.b}).sort(function(x,y){return Math.abs(y.d)-Math.abs(x.d)});if(items.length<2)return;
    /* most groups turn up in only one of the two periods: they are not the same things twice, so nothing "rose" or "fell" */
    if(items.filter(function(x){return !x.a!==!x.b}).length>.5*items.length)return;
    /* the group that is named goes the same way as the whole */
    var D0=Bv-A,li=D0?items.map(function(x){return x.d*D0>0}).indexOf(true):0;if(li>0)items.unshift(items.splice(li,1)[0]);
    scopes.push({id:id,label:label,la:la,lb:lb,A:A,B:Bv,items:items,note:note||""})}
  var per=T.grain==="month"?12:T.grain==="quarter"?4:0;
  scope("prev",B[prev].short+" "+ARROW+" "+B[last].short,B[prev].label,B[last].label,BS.tot[prev],BS.tot[last],BS.by[prev],BS.by[last],T.grain==="month"&&B[last].calDays!==B[prev].calDays?B[last].label+" has "+B[last].calDays+" days and "+B[prev].label+" "+B[prev].calDays+".":"");
  if(per&&last-per>=0&&fullB(B[last-per])&&last-per!==prev)scope("yoy",B[last-per].short+" "+ARROW+" "+B[last].short,B[last-per].label,B[last].label,BS.tot[last-per],BS.tot[last],BS.by[last-per],BS.by[last]);
  if(T.grain==="month"){var years={};B.forEach(function(b,i){if(!fullB(b))return;var y=ym(b).y;(years[y]=years[y]||[]).push(i)});var ys=Object.keys(years).map(Number).filter(function(y){return years[y].length===12}).sort();
    if(ys.length>=2){var y1=ys[ys.length-1],y0=y1-1;if(years[y0]&&years[y0].length===12){var agg=function(ix){var t=0,g=new Array(dim.labels.length).fill(0);ix.forEach(function(i){t+=BS.tot[i];BS.by[i].forEach(function(v,j){g[j]+=v})});return {t:t,g:g}},a0=agg(years[y0]),a1=agg(years[y1]);scope("year",y0+" "+ARROW+" "+y1,String(y0),String(y1),a0.t,a1.t,a0.g,a1.g)}}}
  if(!scopes.length)return null;
  var states={},facts=[];
  scopes.forEach(function(sc){
    big=Math.max(Math.abs(sc.A),Math.abs(sc.B))>=1000;
    var d=sc.B-sc.A,chg=sc.A?100*d/sc.A:null,top=sc.items[0],abs=0;sc.items.forEach(function(x){abs+=Math.abs(x.d)});var absShare=abs?100*Math.abs(top.d)/abs:null,netShare=d!==0&&top.d*d>0&&Math.abs(top.d)<=Math.abs(d)?100*top.d/d:null,rest=d-top.d,A2=sc.A-top.a,B2=sc.B-top.b;
    function plate(aside){return {items:sc.items.map(function(x){return {label:x.label,d:x.d,a:x.a,b:x.b,aside:aside&&x===top}}),from:{label:sc.la,value:aside?A2:sc.A},to:{label:sc.lb,value:aside?B2:sc.B},total:aside?rest:d,fmt:f}}
    var others=sc.items.slice(1,4).map(function(x){return x.label+" "+(x.d===0?"was flat":up(x.d,"added ","fell ")+$(Math.abs(x.d)))});
    var tbl={head:[dim.name,sc.la,sc.lb,"Change"],rows:sc.items.map(function(x){return [x.label,show(x.a,f,2),show(x.b,f,2),signed(x.d,f,2)]}).concat([["All",show(sc.A,f,2),show(sc.B,f,2),signed(d,f,2)]])};
    states[sc.id+"|all"]={kind:"observed",fig:signed(d,f),figCap:nm+", "+sc.la+" to "+sc.lb,
      head:"From "+sc.la+" to "+sc.lb+", "+nm+" "+(d===0?"was unchanged":up(d,"rose","fell")+" *"+$(Math.abs(d))+"*"+(chg!=null?" ("+signed(chg,{t:"percent"},Math.abs(chg)>=10?0:1)+")":""))+": "+top.label+" "+up(top.d,"added","lost")+" "+$(Math.abs(top.d))+(netShare!=null?" of it":"")+".",
      deck:cap(list(others))+". "+top.label+" is "+(netShare!=null?pc0(netShare)+" of the net "+up(d,"gain","drop")+" and ":"")+pc0(absShare)+" of all movement, up and down, across "+sc.items.length+" "+nounP(dnoun,sc.items.length)+"."+(sc.note?" "+sc.note:""),
      ledger:sc.items.slice(0,5).map(function(x){return [x.label,$(x.a)+" "+ARROW+" "+$(x.b),signed(x.d,f)]}).concat([["All "+nounP(dnoun,2),$(sc.A)+" "+ARROW+" "+$(sc.B),signed(d,f)]]),
      plate:plate(false),numbers:{values:[[sc.la,show(sc.A,f,2)],[sc.lb,show(sc.B,f,2)],["Change",signed(d,f,2)+(chg!=null?" ("+signed(chg,{t:"percent"},2)+")":"")],[top.label+" share of all movement",pc(absShare,1)+" of "+show(abs,f,2)]].concat(netShare!=null?[[top.label+" share of the net change",pc(netShare,1)]]:[["Share of the net change","not shown: parts move in opposite directions or exceed the net"]]),period:sc.la+" and "+sc.lb,table:tbl}};
    states[sc.id+"|aside"]={kind:"subset",fig:signed(rest,f),figCap:nm+" without "+top.label,
      head:"With "+top.label+" set aside in both periods, "+nm+" "+(rest===0?"was unchanged":up(rest,"rose","fell")+" *"+$(Math.abs(rest))+"*")+" from "+sc.la+" to "+sc.lb+".",
      deck:"This is subset arithmetic: "+$(A2)+" to "+$(B2)+" for the other "+(sc.items.length-1===1?dnoun:nWord(sc.items.length-1).toLowerCase()+" "+nounP(dnoun,2))+". With "+top.label+" included the change is "+signed(d,f)+".",
      ledger:sc.items.slice(1,6).map(function(x){return [x.label,$(x.a)+" "+ARROW+" "+$(x.b),signed(x.d,f)]}).concat([["Without "+top.label,$(A2)+" "+ARROW+" "+$(B2),signed(rest,f)]]),
      plate:plate(true),numbers:{values:[[sc.la+", without "+top.label,show(A2,f,2)],[sc.lb+", without "+top.label,show(B2,f,2)],["Change",signed(rest,f,2)]],excluded:"Rows for "+top.label+" in both periods",period:sc.la+" and "+sc.lb,table:tbl}};
    facts.push(fact("change."+sc.id,"Change in "+nm+", "+sc.la+" to "+sc.lb,d,$(Math.abs(d)),{periods:[sc.la,sc.lb],dir:d>=0?1:-1}),fact("change."+sc.id+".top",top.label+", "+sc.la+" to "+sc.lb,top.d,$(Math.abs(top.d)),{periods:[sc.la,sc.lb],dir:top.d>=0?1:-1}),fact("change."+sc.id+".rest","Change without "+top.label,rest,$(Math.abs(rest)),{periods:[sc.la,sc.lb],dir:rest>=0?1:-1,subset:true}));
    if(chg!=null)facts.push(fact("change."+sc.id+".pct","Change in "+nm+", "+sc.la+" to "+sc.lb,chg,pc0(Math.abs(chg)),{periods:[sc.la,sc.lb],dir:chg>=0?1:-1}));
  });
  var s0=scopes[0],t0=s0.items[0],mon=T.grain==="month"?MONTHS_LONG[ym(B[last]).m]:B[last].label;
  X.pin=t0.d>0?"Did "+t0.label+" hold its "+mon+" gain?":"Did "+t0.label+" recover from its "+mon+" drop?";
  var controls=[];if(scopes.length>1)controls.push({id:"scope",label:"Compare",options:scopes.map(function(s){return {id:s.id,label:s.label}}),value:"prev"});
  controls.push({id:"aside",label:"Challenge",options:[{id:"all",label:"All "+nounP(dnoun,2)},{id:"aside",label:"Set "+clip(t0.label,16)+" aside"}],value:"all",relabel:scopes.reduce(function(o,s){o[s.id]="Set "+clip(s.items[0].label,16)+" aside";return o},{})});
  if(scopes.length===1){var re={};Object.keys(states).forEach(function(k2){re[k2.split("|")[1]]=states[k2]});states=re}
  var init=scopes.length===1?"all":"prev|all";
  return finish(X,{id:"driver|"+m.name+"|"+dim.name,kind:"driver",score:79,title:cap(nm)+" by "+dnoun+", "+s0.la+" to "+s0.lb,cols:[m.name,dim.name,T.col],conf:"clear",
    facts:{total_before:s0.A,total_after:s0.B,total_change:s0.B-s0.A,top_group:t0.label,top_change:t0.d,others_change:s0.B-s0.A-t0.d},
    chart:{type:"waterfall",start:{label:s0.la,value:s0.A},steps:s0.items.map(function(x,i){return {label:x.label,delta:x.d,hi:i===0}}),end:{label:s0.lb,value:s0.B},fmt:f},
    book:{q:"which_parts_made_the_difference",line:mTitle(m)+" compared by "+dnoun,scope:s0.la+" "+ARROW+" "+s0.lb,scopes:scopes.reduce(function(o,s){o[s.id]=s.la+" "+ARROW+" "+s.lb;return o},{}),controls:controls,states:states,initial:init,
      plate:{type:"signed",stock:"rust",caption:"Each mark is one "+dnoun+"\u2019s change, measured from a shared zero."},
      plan:{question:"which_parts_made_the_difference",factKeys:["change.prev","change.prev.top","change.prev.rest"],group:dim.name,renderer:"signed_marks_around_zero",domain:"symmetric_about_zero_shared_across_states",annotation:"largest_absolute_change",action:"remove_one_component_in_both_periods",fallback:"change_table"},
      facts:facts,numbers:{formula:"Change for each "+dnoun+" = its sum of "+q(m.name)+" in the later period minus the earlier one. Share of movement = the largest change \u00f7 the sum of every change taken without its sign.",comparison:"Two complete periods, by "+dnoun,
        caveat:"One period\u2019s movement does not explain a longer run of growth."},
      why:{reason:"The components reconcile exactly to the change, and one of them carries most of the movement.",alternative:"Quoting "+t0.label+" as a share of the net change can exceed 100% when other parts fall; the share of all movement is always defined.",limit:"A narrower window than the page before it: one period against one period.",invalid:"If group membership changed between the periods, the parts are not comparable."}}});
}
/* 17. a change of mix or of rate */
function qMix(X,f0){
  var T=X.T,nm=f0.id.split("|")[1].replace(/^ratio:/,""),dimName=f0.id.split("|")[2],rat=(X.rep.ratios||[]).filter(function(r){return r.name===nm})[0],dim=asDim(X.byName[dimName]);
  if(!T||!rat||!dim)return null;var num=X.sem.measure(rat.num),den=X.sem.measure(rat.den);if(!num||!den)return null;
  var B=T.buckets,a=0,z=B.length-1;while(a<z&&!fullB(B[a]))a++;while(z>a&&!fullB(B[z]))z--;if(z<=a)return null;
  var Nn=bucketSums(X,num,dim).by,Dn=bucketSums(X,den,dim).by,G=dim.labels.map(function(l,i){return {label:l,n0:Nn[a][i],d0:Dn[a][i],n1:Nn[z][i],d1:Dn[z][i]}}),D0=0,D1=0,N0=0,N1=0;
  G.forEach(function(g){D0+=g.d0;D1+=g.d1;N0+=g.n0;N1+=g.n1});if(!(D0>0)||!(D1>0))return null;
  G.forEach(function(g){g.s0=g.d0/D0;g.s1=g.d1/D1;g.r0=g.d0>0?g.n0/g.d0:null;g.r1=g.d1>0?g.n1/g.d1:null});
  var start=N0/D0,end=N1/D1,entrants=G.filter(function(g){return g.d0<=0&&g.d1>0}),exits=G.filter(function(g){return g.d0>0&&g.d1<=0}),ok=!entrants.length,mid=0;if(ok)G.forEach(function(g){if(g.d1>0)mid+=g.s1*g.r0});
  if(Math.abs(start-f0.facts.start)>1e-6*Math.max(1,Math.abs(start)))return null;
  var f=num.fmt,rn=S().ph(nm),la=B[a].label,lb=B[z].label,sh=G.filter(function(g){return g.r0!=null}).sort(function(x,y){return Math.abs((y.s1-y.s0)*(y.r0-start))-Math.abs((x.s1-x.s0)*(x.r0-start))})[0]||G[0],dnoun=SM().nounOf(dim.name),dl=S().ph(den.name),$=function(v){return show(v,f,2)},x4=function(v){return show(v,f,4)},x5=function(v){return show(v,f,5)};
  var lit0=Math.round(100*sh.s0),lit1=Math.round(100*sh.s1),mixE=mid-start,rateE=end-mid;
  function plate(lit,stage){return {lit:lit,of:100,group:sh.label,unit:dl,stage:stage,value:stage===0?start:stage===1?mid:end,fmt:f,steps:[start,mid,end],labels:[la,"Mix changed",lb]}}
  var tbl={head:[dim.name,la+" share",lb+" share",la+" per "+dl.replace(/s$/,""),lb+" per "+dl.replace(/s$/,"")],rows:G.map(function(g){return [g.label,pc(100*g.s0,2),pc(100*g.s1,2),g.r0==null?"none sold":x4(g.r0),g.r1==null?"none sold":x4(g.r1)]}).concat([["All","100%","100%",x4(start),x4(end)]])};
  var checks=(entrants.length?list(entrants.map(function(g){return g.label}))+" had no "+dl+" in "+la+". ":"")+(exits.length?list(exits.map(function(g){return g.label}))+" had none in "+lb+". ":"");
  var states={};
  states.start={kind:"observed",fig:lit0+"%",figCap:sh.label+" share of "+dl+", "+la,head:"In "+la+" a "+dl.replace(/s$/,"")+" brought in *"+$(start)+"*, with "+sh.label+" at "+lit0+"% of "+dl+".",deck:"By "+lb+" it is "+$(end)+". Before calling that a price rise, change one thing at a time.",
    ledger:G.slice().sort(function(x,y){return y.s0-x.s0}).slice(0,5).map(function(g){return [g.label,pc0(100*g.s0)+" of "+dl,g.r0==null?"":$(g.r0)]}),plate:plate(lit0,0),numbers:{values:[[cap(rn)+", "+la,x4(start)],[sh.label+" share",pc(100*sh.s0,2)]],table:tbl}};
  if(ok)states.mix={kind:"scenario",fig:lit1+"%",figCap:sh.label+" share of "+dl+", at "+la+" rates",head:"Change only the mix and "+rn+" is already *"+$(mid)+"*.",deck:sh.label+" goes from "+lit0+"% to "+lit1+"% of "+dl+" while every "+dnoun+" keeps its "+la+" "+rn+". No "+dnoun+" has changed its rate yet.",
    ledger:[["Start, "+la,"",$(start)],["Mix changed","+"+x4(mixE).replace(/^[^0-9]*/,f.sym||""),$(mid)],["Rates changed","",$(end)]],plate:plate(lit1,1),numbers:{values:[["Start",x4(start)],["After the mix changes",x4(mid)],["Mix effect",signed(mixE,f,5)]],table:tbl}};
  states.end={kind:"observed",fig:lit1+"%",figCap:sh.label+" share of "+dl+", "+lb,
    head:cap(rn)+" "+up(end-start,"rose","fell")+" from "+$(start)+" to *"+$(end)+"*"+(ok?", and "+(Math.abs(mixE)>=Math.abs(rateE)*4?"almost all of it is mix":Math.abs(rateE)>=Math.abs(mixE)*4?"almost all of it is rates within each "+dnoun:"both mix and rates moved it")+": "+sh.label+" went from "+lit0+"% to "+lit1+"% of "+dl+".":"."),
    deck:ok?"Mix "+signed(mixE,f,2)+", then rates within each "+dnoun+" "+signed(rateE,f,2)+". At full precision: "+x4(start)+" "+(mixE>=0?"+":MINUS)+" "+x5(Math.abs(mixE))+" "+(rateE>=0?"+":MINUS)+" "+x5(Math.abs(rateE))+" = "+x4(end)+". Every "+dnoun+" contributes to the mix effect; "+sh.label+" alone cannot be credited with it. "+checks:"A split into mix and rate is not shown: "+checks+"Only the observed endpoints are reported.",
    ledger:ok?[["Start, "+la,"",$(start)],["Mix changed",signed(mixE,f,2),$(mid)],["Rates changed",signed(rateE,f,2),$(end)]]:[["Start, "+la,"",$(start)],["End, "+lb,"",$(end)]],plate:plate(lit1,2),numbers:{values:[["Start, "+la,x4(start)],["Mix effect",ok?signed(mixE,f,5):"not split"],["Rate effect",ok?signed(rateE,f,5):"not split"],["End, "+lb,x4(end)]],table:tbl}};
  var opts=[{id:"start",label:MONTHS_LONG[ym(B[a]).m]||la}].concat(ok?[{id:"mix",label:"Change the mix"}]:[]).concat([{id:"end",label:MONTHS_LONG[ym(B[z]).m]||lb}]);
  return finish(X,{id:f0.id,kind:"mixrate",score:f0.score,title:f0.title,cols:f0.cols,conf:f0.conf,classic:true,facts:Object.assign({},f0.facts,{mid:ok?mid:null}),chart:f0.chart,
    book:{q:"mix_or_rate",line:cap(rn)+" split into mix and rate",scope:la+" "+ARROW+" "+lb,controls:[{id:"step",label:"Step through",options:opts,value:"end"}],states:states,initial:"end",
      plate:{type:"field",stock:"plum",caption:"One hundred marks, one per percentage point of "+dl+". Lit marks are "+sh.label+"."},
      plan:{question:"mix_or_rate",factKeys:["mix.start","mix.mid","mix.end"],group:dim.name,renderer:"counted_field_with_staged_value",domain:"100_marks_fixed",annotation:"value_per_unit",action:"hold_earlier_rates",fallback:"line_ledger"},
      facts:[fact("mix.start",cap(rn)+", "+la,start,$(start),{periods:[la]}),fact("mix.end",cap(rn)+", "+lb,end,$(end),{periods:[lb]})].concat(ok?[fact("mix.mid",cap(rn)+" with only the mix changed",mid,$(mid),{periods:[la,lb],scenario:true}),fact("mix.effect","Mix effect",mixE,$(Math.abs(mixE)),{periods:[la,lb]}),fact("mix.rate","Rate effect",rateE,$(Math.abs(rateE)),{periods:[la,lb]})]:[]),
      numbers:{formula:"For each "+dnoun+", s is its share of "+dl+" and r its "+rn+". Start = \u03a3 s\u2080r\u2080. Change shares first: \u03a3 s\u2081r\u2080. Then rates: \u03a3 s\u2081r\u2081. Only the two end months enter the split, in that order.",period:la+" and "+lb,comparison:"The first complete month against the last",
        caveat:"These are realized rates ("+q(rat.num)+" \u00f7 "+q(rat.den)+"), not list prices. Months in between are not part of the split."},
      why:{reason:"A rise in a per-unit figure invites a price explanation; holding rates fixed tests it directly.",alternative:"Changing rates first would give slightly different pieces; the order is stated and the total is the same.",limit:"Rounded pieces can miss the total by a cent; full precision is shown.",invalid:"A "+dnoun+" with no "+dl+" at either end has no rate to hold."}}});
}
/* 18. who accounts for most of it */
function qConc(X,f0){
  var p=f0.id.split("|"),dim=asDim(X.byName[p[1]]),m=X.sem.measure(p[2]);if(!dim||!m)return null;
  var g=groupSums(X,m,dim).sum,items=dim.labels.map(function(l,i){return {label:l,value:g[i]}}).filter(function(x){return x.value>0}).sort(function(a,b){return b.value-a.value}),n=items.length,total=0;items.forEach(function(x){total+=x.value});if(n<4||!(total>0))return null;
  var cum=0;items.forEach(function(x){cum+=x.value;x.share=100*x.value/total;x.cum=100*cum/total});
  var k80=0;while(k80<n&&items[k80].cum<80-1e-9)k80++;k80=Math.min(n,k80+1);var top=Math.min(3,n),f=m.fmt,nm=mName(m),noun=SM().nounOf(dim.name);
  function st(k,label){var c=items[k-1].cum;return {kind:"observed",fig:k+" of "+n,figCap:nounP(noun,2)+", "+pc(c)+" of "+nm,
    head:label==="top"?"*"+k+" of "+n+"* "+nounP(noun,2)+" account for "+pc(c)+" of "+nm+".":"The first *"+k+" of "+n+"* "+nounP(noun,2)+" reach "+pc(c)+" of "+nm+".",
    deck:label==="top"?items[0].label+" alone is "+pc(items[0].share)+(top>1?", then "+list(items.slice(1,top).map(function(x){return x.label+" "+pc(x.share)})):"")+".":"The 80% mark falls inside number "+k+", so the share reached is "+pc(c)+", not exactly 80%. The other "+(n-k)+" share the remaining "+pc(100-c)+".",
    ledger:items.slice(0,label==="top"?Math.max(top,5):5).map(function(x,i){return [(i+1)+". "+x.label,pc(x.share),show(x.value,f)]}).concat([[label==="top"?"Top "+k:"First "+k,pc(c),show(c/100*total,f)]]),
    plate:{n:n,lit:k,share:c,noun:noun,measure:nm,cum:items.map(function(x){return r4(x.cum)})},numbers:{values:[["First "+k+" of "+n,pc(c,2)+" of "+show(total,f,2)]],table:{head:["Rank",dim.name,m.name,"Share","Running share"],rows:items.slice(0,Math.max(k,5)).map(function(x,i){return [String(i+1),x.label,show(x.value,f,2),pc(x.share,2),pc(x.cum,2)]})}}}}
  return finish(X,{id:f0.id,kind:"concentration",score:f0.score,title:f0.title,cols:f0.cols,conf:f0.conf,classic:true,facts:f0.facts,chart:f0.chart,
    book:{q:"who_accounts_for_most",line:mTitle(m)+" ranked by "+noun,scope:"The whole file",controls:[{id:"reach",label:"Light",options:[{id:"top",label:"Top "+nWord(top).toLowerCase()},{id:"p80",label:"Reach 80%"}],value:"top"}],states:{top:st(top,"top"),p80:st(k80,"p80")},initial:"top",
      plate:{type:"marks",stock:"brown",caption:"One equal mark per "+noun+", largest first. Lit marks are the ones counted."},
      plan:{question:"who_accounts_for_most",factKeys:["conc.top","conc.p80"],group:dim.name,renderer:"equal_entity_marks_beside_cumulative_value",domain:"count_of_entities",action:"move_to_threshold",fallback:"ranked_table"},
      facts:[fact("conc.top","Share from the top "+top,items[top-1].cum,pc(items[top-1].cum)),fact("conc.p80","Share from the first "+k80,items[k80-1].cum,pc(items[k80-1].cum))],
      numbers:{formula:"Sum of "+q(m.name)+" for each "+q(dim.name)+", ranked from largest. Running share = running sum \u00f7 total.",period:"All rows",comparison:"The count of "+nounP(noun,2)+" against the share of "+nm+" they bring",caveat:"Crossing a threshold rarely lands exactly on it; the share reached is the one reported."},
      why:{reason:"A few of many carry a large share, which changes where attention goes.",alternative:"An average per "+noun+" would hide the spread.",limit:"The whole file, not a single period.",invalid:"If one "+noun+" appears under several spellings, the count overstates how many there are."}}});
}
/* 19. what is typical, and who differs */
function qSegment(X,f0){
  var p=f0.id.split("|"),dimName=p[1],mn=p[2],m=X.sem.measure(mn),ch=f0.chart;if(!m||!ch||ch.type!=="dot"||!ch.items||ch.items.length<2||!ch.ref)return null;
  var items=ch.items.slice().sort(function(a,b){return b.value-a.value}),top=items[0],low=items[items.length-1],all=ch.ref.value,nm=S().ph(mn).replace(/^%\s*(?=\S)/,""),noun=SM().nounOf(dimName),ded=X.sem.rel("deduction"),isDed=ded&&ded.rate===mn,dpv=m.col.type==="percent"?2:P.dp2(m),nf=m.col.type==="percent"?{t:"percent"}:m.fmt,v=function(x){return nf.t==="percent"||nf.t==="currency"?show(x,nf,dpv):(x<0?MINUS:"")+P.digits(Math.abs(x),dpv)+(nf.suffix||"")};
  var tbl={head:[dimName,"Mean "+mn,"Rows","95% interval"],rows:items.map(function(x){return [x.label,v(x.value),String(x.n),x.lo!=null?v(x.lo)+" to "+v(x.hi):""]}).concat([["All rows",v(all),String(X.N),""]])};
  var others=blankOther(X,[mn,dimName]),states={},controls,type,plateSpec,plan;
  if(isDed){
    var cur={t:"currency",sym:(X.sem.measure(ded.result)||{fmt:{}}).fmt.sym||"$"},$=function(x){return x===100?show(x,cur,0):show(x,cur,2)},v1=function(x){return x.toFixed(1)+"%"};
    items.concat([{label:"All rows",value:all,n:X.N,all:true}]).forEach(function(x){var offv=x.value,net=100-offv,gap=x.value-all;
      states[x.all?"all":"g"+items.indexOf(x)]={kind:x.all?"observed":"subset",fig:$(net),figCap:"left from an illustrative "+$(100)+", "+x.label,
        head:"On an illustrative "+$(100)+", "+(x.all?"the average "+nm:x.label+"\u2019s average "+nm)+" takes off *"+$(offv)+"*, leaving "+$(net)+".",
        deck:"Mean row "+nm+": "+list(items.map(function(y){return y.label+" "+v(y.value)+" ("+y.n+" rows)"}))+"; "+v1(all)+" overall."+(x.all?"":" The gap to overall is about "+Math.abs(gap).toFixed(1)+" points.")+" The specimen shows a rate. It is not total "+nm+"s given, and says nothing about profit.",
        ledger:[["Illustrative amount","",$(100)],[cap(nm)+" at "+v(offv),"",MINUS+$(offv)],["Left","",$(net)]],
        plate:{base:100,rate:offv,off:offv,net:net,group:x.label,items:items.map(function(y){return {label:y.label,value:y.value,lo:y.lo,hi:y.hi,n:y.n,on:y===x}}),overall:all,cur:cur,rateName:nm},numbers:{values:[["Mean "+nm+", "+x.label,v(offv)],["Overall",v(all)],["Rows",String(x.n)]],table:tbl}}});
    controls=[{id:"group",label:cap(noun),options:items.map(function(x,i){return {id:"g"+i,label:clip(x.label,16)}}).concat([{id:"all",label:"All rows"}]),value:"g0"}];type="receipt";
    plateSpec={type:"receipt",stock:"plum",caption:"A specimen: the mean row "+nm+" applied to "+show(100,cur)+". Below, every "+noun+" on one scale."};
    plan={question:"what_is_typical_and_who_differs",factKeys:["seg.top","seg.all"],group:dimName,renderer:"specimen_with_interval_dots",domain:"zero_to_max_rate",action:"select_group",fallback:"ordered_dots"};
  }else{
    var gapT=function(g){return nf.t==="percent"?String(+Math.abs(g).toFixed(dpv))+" points":v(g)};
    function st(refLabel,refVal,isAll){var gap=top.value-refVal;return {kind:"observed",fig:nf.t==="percent"?gapT(gap):show(gap,nf,dpv),figCap:top.label+" above "+(isAll?"all rows":refLabel),
      head:isAll?top.label+" averages *"+v(top.value)+"* "+nm+", "+gapT(gap)+" above all rows.":"Against "+refLabel+", "+top.label+"\u2019s gap is *"+gapT(gap)+"*"+(nf.t==="percent"?" in ":" ")+nm+".",
      deck:list(items.slice(1,5).map(function(x){return x.label+" "+v(x.value)}))+". "+top.label+" has "+top.n+" rows"+(top.lo!=null?" (95% interval "+v(top.lo)+" to "+v(top.hi)+")":"")+". "+(isAll?"All rows average "+v(all)+".":"The reference is now "+refLabel+" at "+v(refVal)+", not the overall "+v(all)+".")+(others?" "+others:""),
      ledger:items.slice(0,6).map(function(x){return [x.label,x.n+" rows",v(x.value)]}).concat([[isAll?"All rows":refLabel+" (reference)","",v(refVal)]]),
      plate:{items:items.map(function(x){return {label:x.label,value:x.value,lo:x.lo,hi:x.hi,n:x.n}}),ref:{value:refVal,label:(isAll?"all ":clip(refLabel,12)+" ")+v(refVal)},hl:top.label,gap:gap,fmt:nf,dp:dpv,zero:true},numbers:{values:[[top.label,v(top.value)],[isAll?"All rows":refLabel,v(refVal)],["Gap",v(gap)]],table:tbl}}}
    states.all=st("",all,true);states.low=st(low.label,low.value,false);
    controls=[{id:"ref",label:"Measure against",options:[{id:"all",label:"All rows"},{id:"low",label:clip(low.label,16)}],value:"all"}];type="dots";
    plateSpec={type:"dots",stock:"navy",caption:"One track per "+noun+", from zero. The rule is the reference."};
    plan={question:"what_is_typical_and_who_differs",factKeys:["seg.top","seg.all"],group:dimName,renderer:"tracks_from_zero_with_reference",domain:"zero_to_max",action:"switch_reference",fallback:"ordered_table"};
  }
  var otherDim=X.sem.dims.filter(function(d){return d.name!==dimName&&d.labels.length>=2&&d.labels.length<=8})[0];
  return finish(X,{id:f0.id,kind:"segment",score:f0.score,title:f0.title,cols:f0.cols,conf:f0.conf,classic:true,facts:f0.facts,chart:f0.chart,
    book:{q:"what_is_typical_and_who_differs",line:"Mean "+nm+" by "+noun,scope:"All rows, by "+noun,controls:controls,states:states,initial:controls[0].value,carry:otherDim&&!isDed?"Does the gap persist within each "+S().ph(otherDim.name)+"?":null,
      plate:plateSpec,plan:plan,facts:[fact("seg.top","Mean "+nm+", "+top.label,top.value,v(top.value)),fact("seg.all","Mean "+nm+", all rows",all,v(all)),fact("seg.low","Mean "+nm+", "+low.label,low.value,v(low.value))],
      numbers:{formula:"Mean of "+q(mn)+" over the rows of each "+q(dimName)+". Intervals are 95% for the mean.",period:"All rows",comparison:"Each "+noun+" against "+(isDed?"the overall mean":"a reference you choose"),caveat:"A difference between groups does not show what causes it."+(others?" "+others:"")},
      why:{reason:"One "+noun+" sits well apart from the rest on a scale that starts at zero.",alternative:"The overall mean alone would hide the spread between "+nounP(noun,2)+".",limit:"Group means; individual rows vary more.",invalid:"If the groups differ in what they contain, the gap may belong to something else."}}});
}
function blankOther(X,used){var o=X.sem.measures.filter(function(m){return used.indexOf(m.name)<0&&m.blanks>=.03*X.N&&m.kind==="rate"})[0];return o?q(o.name)+" is blank in "+o.blanks+" rows; any comparison with it must show that coverage first.":""}
/* 20. the rhythm of the week */
function qWeekday(X,f0){
  var ch=f0.chart;if(!ch||ch.type!=="col"||!ch.values||ch.values.length!==7)return null;
  var m=X.sem.measure(f0.cols[0]),f=(m&&m.fmt)||ch.fmt||{t:"number"},v=ch.values.slice(),nm=m?mName(m):"rows",$=function(x){return show(x,f)},LONG=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],hi=-1,lo=-1,tt9=X.sem.time&&X.sem.time.t,on9=null;
  if(tt9&&X.sem.time.kind!=="clock"&&!X.sem.time.periodic){on9=[0,0,0,0,0,0,0];for(var r9=0;r9<X.N;r9++)if(tt9[r9]===tt9[r9]&&(!m||m.col.values[r9]===m.col.values[r9]))on9[(new Date(tt9[r9]).getUTCDay()+6)%7]++}
  var open9=function(i){return !on9||on9[i]>0},shut=LONG.filter(function(d,i){return !open9(i)});if(shut.length>4)return null;
  v.forEach(function(x,i){if(!open9(i))return;if(hi<0||x>v[hi])hi=i;if(lo<0||x<v[lo])lo=i});if(hi<0||hi===lo)return null;
  var we=f0.facts.weekend_day_average,wd=f0.facts.weekday_day_average,gap=f0.facts.weekend_gap_pct,states={},controls=[];
  var tbl={head:["Day","Average "+nm+" per day"],rows:LONG.map(function(d,i){return [d,open9(i)?show(v[i],f,2):"no rows"]})},days9=LONG.map(function(d,i){return i}).filter(open9);
  function plate(hl){return {labels:days9.map(function(i){return ch.labels[i]}),values:days9.map(function(i){return v[i]}),hi:hl.map(function(i){return days9.indexOf(i)}).filter(function(i){return i>=0}),ref:shut.length?null:ch.ref||null,fmt:f}}
  if(we!=null&&wd!=null&&!shut.length){states.gap={kind:"observed",fig:(gap>=0?"+":MINUS)+pc0(Math.abs(gap)),figCap:"a weekend day against a weekday",head:"A weekend day brings in *"+$(we)+"*, against "+$(wd)+" on a weekday.",
    deck:"Saturday "+$(v[5])+" and Sunday "+$(v[6])+". Each bar is that weekday\u2019s total divided by every such date in the period, so a date with no rows counts as zero.",ledger:[["Weekday average","Mon\u2013Fri",$(wd)],["Weekend average","Sat\u2013Sun",$(we)],["Gap","",(gap>=0?"+":MINUS)+pc0(Math.abs(gap))]],plate:plate([5,6]),numbers:{values:[["Weekend day",show(we,f,2)],["Weekday",show(wd,f,2)],["Gap",signed(gap,{t:"percent"},1)]],table:tbl}}}
  states.peak={kind:"observed",fig:$(v[hi]),figCap:LONG[hi]+", the peak day",head:LONG[hi]+" is the peak at *"+$(v[hi])+"* a day; "+LONG[lo]+" is the low at "+$(v[lo])+".",
    deck:"In calendar order: "+list(days9.map(function(i){return LONG[i].slice(0,3)+" "+$(v[i])}))+"."+(shut.length?" There are no rows on a "+list(shut).replace(/ and ([A-Z][a-z]+)$/," or a $1")+".":""),ledger:days9.map(function(i){return [LONG[i],"",$(v[i])]}),plate:plate([hi]),numbers:{values:[[LONG[hi],show(v[hi],f,2)],[LONG[lo],show(v[lo],f,2)]],table:tbl}};
  if(states.gap)controls.push({id:"view",label:"Read",options:[{id:"gap",label:"Weekend gap"},{id:"peak",label:"Peak day"}],value:"gap"});
  var T=X.T,span=T?Math.round((T.max-T.min)/DAY)+1:0;
  return finish(X,{id:f0.id,kind:"weekday",score:f0.score,title:f0.title,cols:f0.cols,conf:f0.conf,classic:true,facts:f0.facts,chart:f0.chart,
    book:{q:"what_changed_over_time",line:cap(nm)+" per day by weekday",scope:"Every date in the period",controls:controls,states:states,initial:states.gap?"gap":"peak",
      plate:{type:"bars",stock:"burgundy",caption:shut.length?"One bar for each day of the week that has rows, from zero.":"Seven bars from zero, Monday to Sunday."},plan:{question:"rhythm_of_the_week",factKeys:["week.weekend","week.weekday"],renderer:"seven_zero_based_bars",domain:"zero_to_max",action:"switch_reading",fallback:"day_table"},
      facts:(states.gap?[fact("week.weekend","Average weekend day",we,$(we)),fact("week.weekday","Average weekday",wd,$(wd))]:[]).concat([fact("week.peak",LONG[hi],v[hi],$(v[hi]))]),
      numbers:{formula:"For each weekday: the sum of "+(m?q(m.name):"rows")+" on that weekday \u00f7 the number of such dates in the period.",period:span?span+" calendar days":"All dated rows",comparison:"Weekdays against each other",caveat:"A date with no rows counts as a day with nothing, which is right for sales and wrong for a business that was closed."},
      why:{reason:"The week has a shape large enough to plan around.",alternative:"Totals by weekday would favour days that occur more often in the period.",limit:"An average over the whole period; the rhythm may have changed within it.",invalid:"If the business is closed on some days, those days should be reported apart."}}});
}
/* any other first-edition finding keeps its text and gains a plate drawn from its chart */
var STOCKS=["forest","rust","plum","brown","navy","burgundy","green"];
function legacy(X,f0,i,next){
  var sv=f0.stat&&f0.stat.value?String(f0.stat.value):"",head=String(f0.headline||""),at=sv?head.indexOf(sv.replace(/^[+\-]/,"")):-1;
  var vals=[];Object.keys(f0.facts||{}).slice(0,8).forEach(function(k){var x=f0.facts[k];if(typeof x==="number"&&isFinite(x))vals.push([cap(k.replace(/_pct$/," (%)").replace(/_/g," ")),show(x,{t:"number"},Math.abs(x)>=100?1:Math.abs(x)>=1?2:4)]);else if(typeof x==="string")vals.push([cap(k.replace(/_/g," ")),x])});
  return finish(X,{id:f0.id,kind:f0.kind,score:f0.score,title:f0.title,cols:f0.cols||[],conf:f0.conf,classic:true,facts:f0.facts,chart:f0.chart,
    book:{q:"first_edition",chart:f0.plate||null,line:f0.title,scope:(f0.cols||[]).join(", "),controls:[],initial:"all",states:{all:{kind:"observed",fig:sv,figCap:f0.stat&&f0.stat.label||"",head:at>=0?head.slice(0,at)+"*"+sv.replace(/^[+\-]/,"")+"*"+head.slice(at+sv.replace(/^[+\-]/,"").length):head,deck:f0.detail||"",ledger:[],plate:{},numbers:{values:vals}}},
      plate:{type:"chart",stock:STOCKS[(i+3)%STOCKS.length],caption:f0.title||""},plan:{question:f0.kind,factKeys:Object.keys(f0.facts||{}).slice(0,4),renderer:"chart:"+(f0.chart&&f0.chart.type||"none"),fallback:"text"},facts:[],
      numbers:{formula:"See Method in the long report for how this finding is computed.",period:"As stated on the page",comparison:"As stated on the page",caveat:(f0.caveats||[])[0]||""},
      why:{reason:"Kept from the first edition\u2019s ranking: effect size, coverage and a check against chance.",
        alternative:next?"The next candidate in that ranking was \u201c"+clip(plain(next.title||next.headline||""),70)+"\u201d.":"No other candidate cleared the same checks.",
        limit:(f0.caveats||[])[0]||(f0.conf==="weak"?"The pattern is weak and could be chance.":"A description of these rows, not an explanation of why."),
        invalid:"A change to which rows or columns are included would mean computing it again."}}});
}

/* ================= selection ================= */
function strings(b){var out=[],seen={};function w(x,d){if(x==null||d>7||out.length>600)return;if(typeof x==="string"){if(x.length<=120&&!seen[x]){seen[x]=1;out.push(x)}return}if(Array.isArray(x)){for(var i=0;i<Math.min(x.length,240);i++)w(x[i],d+1);return}if(typeof x==="object")Object.keys(x).forEach(function(k){if(k!=="values"&&k!=="supply"&&k!=="demand"&&k!=="gap"&&k!=="soc"&&k!=="cum")w(x[k],d+1)})}w(b.states,0);w(b.local,0);return out}
/* compose(rep, env): env {cols, N, T, tcol, config, read, exclude, related} */
function compose(rep,env){
  var N=env.N,X={rep:rep,cols:(env.cols||[]).filter(function(c){return !(env.exclude&&env.exclude[c.name])}),N:env.N,T:env.T&&env.T.buckets?Object.assign({},env.T,{col:env.tcol?env.tcol.name:env.T.col,idx:env.T.idx}):null,config:env.config||{},read:env.read||{},byName:{},rejected:[],choices:[],primary:rep.primary,pin:null,related:env.related||[]};
  (env.cols||[]).forEach(function(c){X.byName[c.name]=c});EA.noQuarters=(env.cols||[]).some(function(c){return /^Q([5-9]|\d\d)$/i.test(String(c.name).trim())});
  if(rep.filter&&rep.filter.filters)X.filterText=rep.filter.rows.toLocaleString("en-US")+" of "+rep.filter.of.toLocaleString("en-US")+" rows match the filter";
  var sem=X.sem=SM().interpret({cols:env.cols,N:env.N,read:X.read,config:X.config,exclude:env.exclude,related:env.related,tab:X.read.tab});
  /* "4" under "Press" is said as "press 4" on every page; the column itself is left as it was read */
  sem.dims.forEach(function(d){var c=X.byName[d.name];if(d.plainLabels&&c&&c!==d)X.byName[d.name]=Object.assign({},c,{codes:d.codes,labels:d.labels,counts:d.counts,type:"category",plainLabels:d.plainLabels,number:c})});
  (function(){var set={};try{EA.book.picksOf(X).forEach(function(p){set[p.c.name]=1});EA.book.wordedOf(X).forEach(function(w){set[w.c.name]=1})}catch(e){}
    if(Object.keys(set).length)sem.dims=sem.dims.filter(function(d){return !set[d.name]})})();
  var out=[],owned={},why={},gone={},drop=function(name,rx,why0){gone[name]=(gone[name]||[]).concat([{rx:rx,why:why0}])};X.owned=owned;
  /* labels that differ only in capitals: combined when one spelling clearly dominates, otherwise kept as written with an
     offer to combine them. Either way the spellings as written stay listed and the choice is reversible. */
  (env.cols||[]).forEach(function(c){var vs=c.variants||c.spell;if(!vs||!vs.length)return;
    var ex=vs.slice(0,3).map(function(v){return list(v.map(q))}).join("; "),noun=SM().nounOf(c.name),pick=sem.pick("labels:"+c.name);
    var c0={id:"labels:"+c.name,field:c.name,question:"Are "+list(vs[0].map(q))+" the same "+noun+"?",
      why:q(c.name)+" has labels that differ only in capital letters ("+ex+"). "+(c.spell?(c.spellBy==="rule"?"One spelling is far more common, so they are read as one label; the spellings as written are kept.":"They are read as one label, as you chose."):"They are kept as written until you say otherwise."),
      status:c.spell?(c.spellBy==="rule"&&pick!=="combine"?"inferred":"confirmed"):(pick==="keep"?"confirmed":"unresolved"),value:c.spell?"combine":(pick==="keep"?"keep":null),
      options:[{id:"combine",label:"Yes, combine them",effect:"Each set is read as one label; the spellings as written stay listed.",apply:[{op:"add",key:"merge",value:c.name},{op:"remove",key:"split",value:c.name}]},
               {id:"keep",label:"Keep them as written",effect:"Each spelling stays its own "+noun+".",apply:[{op:"add",key:"split",value:c.name},{op:"remove",key:"merge",value:c.name}]}]};
    X.choices.push(c0)});
  function add(f,own,reason){if(!f)return false;out.push(f);(own||[]).forEach(function(n){owned[n]=reason||"it is read another way on its own page"});return true}
  function tryQ(fn){try{return fn()}catch(e){if(typeof console!=="undefined"&&console.warn)console.warn("Skive A book: a question failed",e);X.errors=(X.errors||[]).concat([String(e&&e.message||e)]);return null}}
  var rel,O=EA.book.opening,mx=tryQ(function(){return O.main(X)}),main=mx?mx.m:null;X.main=main;
  if((rel=sem.rel("join"))){var jn=tryQ(function(){return qJoin(X,rel)});
    /* the reader put a second table beside this one, so the join is the question; between tabs of one workbook it is only a warning */
    if(jn&&!rel.placed){jn.score=58;if(!rel.leftOnly.length&&!rel.rightOnly.length&&!rel.many.length)jn=null}   /* every key matched: nothing to warn about */
    add(jn)}
  if((rel=sem.rel("standing"))){var tb=rel;add(tryQ(function(){return Q.standing(X,tb)}),[tb.points,tb.played,tb.won,tb.drawn,tb.lost,tb.scored,tb.conceded,tb.diff].filter(Boolean),"it is part of a league table, where every match is in two rows")}
  /* a price or a fee on a row is in that row's currency too, so its average would mix currencies just as a total does */
  var alike=function(names,why){sem.measures.forEach(function(m){if(names.indexOf(m.name)>=0||owned[m.name]||m.convertedFrom||m.unit.kind==="currency"||m.col.type==="percent"||m.percentage)return;var R=m.ratioOf,n=SM().norm(m.name);
    if(R&&(names.indexOf(R.num)>=0||names.indexOf(R.den)>=0)||!R&&/\b(price|cost|fee|fees|rate|amount|value|charge|wage|salary|deposit|fare|rent|tip|tariff)\b/.test(n)&&!/\b(count|number|qty|quantity|units|hours|days|nights|minutes|exchange|fx|growth|churn|open|click|win|conversion|interest|tax|vat|occupancy|response)\b/.test(n)){m.inCurrencies=true;owned[m.name]=why;if(main&&main.name===m.name)X.main=main=null}})};
  if((rel=sem.rel("foreign"))){var fr=rel;alike(fr.measures,"it is in the money of its own row, and the rows do not share a currency");add(tryQ(function(){return Q.foreign(X,fr)}),fr.measures,"no currency is named, and the rows are in countries that do not share one")}
  if((rel=sem.rel("each"))){var er=rel;add(tryQ(function(){return Q.each(X,er)}),[er.cost,er.qty],"it could be for one or for the whole line")}
  /* amounts in several currencies are held together from the start, so that no other page adds them up */
  if((rel=sem.rel("currency"))){var ccy=rel;ccy.measures.forEach(function(n){sem.measure(n).inCurrencies=true;owned[n]="it holds several currencies, which are kept apart";if(main&&main.name===n)X.main=main=null});alike(ccy.measures,"it is in the currency of its own row, so it is not averaged or compared across currencies");add(tryQ(function(){return qCurrency(X,ccy)}))}
  /* nothing to add up, but a currency beside each price: the prices are still not in one money */
  else if((rel=SM().ccyCols?SM().ccyCols(sem).filter(function(d){return d.labels.length>=2})[0]:null)){var cd9=rel,pr0=sem.measures.filter(function(m){return !owned[m.name]&&!m.convertedFrom&&m.unit.kind!=="currency"&&m.col.type!=="percent"&&!m.percentage&&(m.unsaid||m.option||/\b(price|cost|fee|fees|rate|amount|value|charge|wage|salary|deposit|fare|rent|tariff|quote|bid|offer|total|premium)\b/.test(SM().norm(m.name)))&&!/\b(count|number|qty|quantity|units|hours|days|nights|weeks|minutes|exchange|fx|growth|interest|tax|vat|rating|score|stars)\b/.test(SM().norm(m.name))});
    pr0.forEach(function(m,k){m.inCurrencies=true;m.pricedBy=cd9.name;owned[m.name]="it is in the currency of its own row, so it is compared only within one";if(main&&main.name===m.name)X.main=main=null;if(k<2)add(tryQ(function(){return Q.priced(X,cd9,m)}))})}
  sem.measures.forEach(function(m){if(m.col.signsApart&&!owned[m.name]){m.inCurrencies=true;owned[m.name]="it holds several currencies in an order of its own";if(main&&main.name===m.name)X.main=main=null}});
  /* a statement with its own sums: the bottom line is on the sheet, and adding its lines would mix sales with costs */
  /* when the sheet's subtotals already name an income side and a cost side, those two are told against each other instead */
  var twoSides=X.read.lines&&sem.rel("sides")&&/^Section/.test(sem.rel("sides").dim||sem.rel("sides").col||"");
  var stm=X.read.lines&&!twoSides?tryQ(function(){return Q.statement(X)}):null;
  if(!stm&&!twoSides&&X.read.lines&&X.read.lines.net){var pr9=sem.rel("plan")||sem.rel("twice");if(pr9)stm=tryQ(function(){return Q.statement2(X,pr9)})}
  if(stm)add(stm,sem.measures.map(function(m){return m.name}),"it holds the lines of a statement, whose own sums are used instead");
  if(stm)add(tryQ(function(){return Q.outlays(X,stm)}));
  /* answers on one scale: one question after another, never one average over all of them */
  var sv=stm?null:tryQ(function(){return Q.survey(X)});if(sv)add(sv,sv.cols,"it is one of "+sv.cols.length+" answers on the same scale, which are read question by question");
  if(sv)sem.measures.forEach(function(m){if(/\?/.test(m.name))drop(m.name,/^seg\|/,"a question does not read as a figure")});
  /* where one of those answers separates the groups, the groups get a page too: "Support was lowest" is what the sheet was kept for */
  if(sv)sem.measures.filter(function(m){return m.kind==="rate"&&sv.cols.indexOf(m.name)>=0}).slice(0,6).map(function(m){return tryQ(function(){return Q.gauge(X,m,true)})}).filter(Boolean).slice(0,2).forEach(function(g9,j){g9.score=91-3*j;if(add(g9)){(X.scored=X.scored||{})[g9.cols[0]]=1;drop(g9.cols[0],/^(trend|seg|dist|driver|weekday[a-z-]*|change)\|/,"the page about the score already compares it")}});
  /* everyday sheets (everyday.js): a class's marks, one score across groups, what the stock is worth, how far a list has got, where money went */
  if(!stm&&!sv){
    var ms9=tryQ(function(){return Q.marksheet(X)});if(ms9&&add(ms9,ms9.cols,"it is one of several marks for each "+(sem.grain.noun||"row")+", which are averaged together"))ms9.cols.forEach(function(n){drop(n,/^(corr|simpson|dist|out|seg)\|/,"the marks are read together")});
    if(!ms9)sem.measures.filter(function(m){return m.kind==="rate"&&!owned[m.name]}).slice(0,8).map(function(m){return tryQ(function(){return Q.gauge(X,m)})}).filter(Boolean).slice(0,3).forEach(function(g9,j){g9.score-=3*j;add(g9,[g9.cols[0]],"it is a score, which is averaged and compared between groups on its own page");(X.scored=X.scored||{})[g9.cols[0]]=1;drop(g9.cols[0],/^(trend|seg|dist|driver|weekday[a-z-]*|change)\|/,"the page about the score already compares it")});
    var wo9=tryQ(function(){return Q.worth(X)});if(wo9&&add(wo9))wo9.cols.slice(0,2).forEach(function(n){owned[n]=owned[n]||"it is one half of what the stock is worth";drop(n,/^(dominated\|)?(rank|conc|mix|seg|dist|out|corr)\|/,"what the stock is worth is told on its own page")});
    var pg8=tryQ(function(){return Q.progress(X)});if(pg8&&add(pg8))X.cols.forEach(function(c){if(/^(table|seat|room|row)( (no|number))?$/.test(SM().norm(c.name)))drop(c.name,/^(rank|conc|mix)\|/,"it says where each one goes")});
    var sp8=tryQ(function(){return Q.spending(X)});if(sp8)add(sp8)}
  if(!stm&&(rel=sem.rel("wide"))&&rel.cue){var wideRel=rel;add(tryQ(function(){return qWide(X,wideRel)}),wideRel.cols,"it is one of the "+wideRel.family+" columns, which are read together on their own page")}
  /* the budget is set against the column it belongs to, and the difference the sheet works out is told there */
  var early=!stm&&(rel=sem.rel("plan"))&&rel.diff?tryQ(function(){return qPlan(X,rel)}):null;if(early){[rel.diff].concat(rel.later?[rel.later.plan,rel.later.forecast]:[]).forEach(function(n){owned[n]="it is told on the page that sets "+q(rel.actual)+" against "+q(rel.plan)})}
  function spelledTwo(n){var c=X.byName[n];if(!c||!c.labels||!c.codes||c.labels.length<2||c.labels.length>400)return false;if(c.variants&&c.variants.length)return true;return tryQ(function(){return O.tally(X,c).same>0})||false}
  /* figures counted in different units on different rows, or a price for each of them */
  function unlike(n){var m=sem.measure(n);if(!m)return false;if(O.mixed(X,m))return true;if(X._ud===undefined)X._ud=SM().unitDim?SM().unitDim(sem):null;return !!X._ud&&m.kind==="rate"&&(m.priced||/\b(rate|price|unit cost|cost each|each)\b/.test(SM().norm(m.name)))}
  /* how much of the spread between rows one grouping accounts for, allowing for how many groups there are */
  function bySort(n){var c=X.byName[n],v=c&&c.values,best=null;if(!v)return null;sem.dims.forEach(function(d){var k=d.labels.length;if(k<2||k>40||k>N/3)return;var s=new Array(k).fill(0),c9=new Array(k).fill(0),t=0,sq=0,n9=0,i;for(i=0;i<N;i++){var e=d.codes[i],x=v[i];if(e<0||x!==x)continue;s[e]+=x;c9[e]++;t+=x;sq+=x*x;n9++}if(n9<12)return;var ss=sq-t*t/n9,b=0;for(i=0;i<k;i++)if(c9[i])b+=s[i]*s[i]/c9[i];b-=t*t/n9;if(!(ss>0)||n9<=k)return;var r=1-((ss-b)/(n9-k))/(ss/(n9-1));if(!best||r>best.r)best={r:r,d:d}});return best&&best.r>=.6?best.d:null}
  var ids=sem.identities||{};
  /* things to choose between are read by what they cost first */
  if(sem.options){var om9=sem.measures.filter(function(m){return m.option&&O.money(m)&&!owned[m.name]}),rk9=function(m){var n=SM().norm(m.name);return /\b(?:inc|incl|including|with) (?:vat|gst|tax)\b/.test(n)?4:/^(?:vat|gst|tax)\b/.test(n)?0:/\b(total|overall|all in|to pay|in all|altogether|quote|quoted|quotation|tender|bid|estimated|year|annual)\b/.test(n)?3:/\bper (head|person|guest|night|unit|day)\b|\b(deposit|excess|set-?up|standing|unit)\b/.test(n)?1:2};om9.sort(function(a,b){return rk9(b)-rk9(a)});if(om9[0])X.main=main=om9[0]}
  /* a few figures of different things: they are given as written before anything tries to add, rank or average them */
  if(!stm&&sem.unlike){var wr9=(sem.measures.length>1?tryQ(function(){return Q.score(X)}):null)||tryQ(function(){return Q.written(X)});if(wr9&&add(wr9,sem.measures.map(function(m){return m.name}),"each row is a figure of a different thing, so the rows are not added up or ranked"))sem.measures.forEach(function(m){drop(m.name,/./,"each row is a figure of a different thing")})}
  /* a label that sorts the amounts into opposite directions: they are added up side by side, and no other page adds them together */
  var sd9=sem.rel("sides");if(sd9&&sd9.off)tryQ(function(){Q.sides(X,sd9);X.rejected=X.rejected.filter(function(r){return r.rule!=="opposite_directions_added"});return null});
  else if(sd9&&!sd9.measures.some(function(n){return owned[n]})&&add(tryQ(function(){return Q.sides(X,sd9)}),sd9.measures,q(sd9.dim)+" sorts its rows into opposite directions, which are added up separately")){
    sd9.measures.forEach(function(n){drop(n,/./,q(sd9.dim)+" sorts its rows into opposite directions, which are never added together")});
    Object.keys((sem.identities||{}).derived||{}).forEach(function(zn){var dv=sem.identities.derived[zn];if(sd9.measures.indexOf(zn)>=0||dv.of.some(function(o){return sd9.measures.indexOf(o.name)>=0}))[zn].concat(dv.of.map(function(o){return o.name})).forEach(function(n){if(sem.measure(n)&&/^(flow|plan)$/.test(sem.measure(n).kind)&&!owned[n]){owned[n]=q(sd9.dim)+" sorts its rows into opposite directions, which are added up separately";drop(n,/./,owned[n])}})});
    if(main&&owned[main.name])X.main=main=null}
  /* a balance that the columns beside it explain: one ledger, not one page per column */
  if(ids.running&&ids.running.fresh)owned[ids.running.balance]="it only adds up "+list(ids.running.moves.map(function(x){return q(x.name)}))+" from row to row";
  else if((ids.ledger&&ids.ledger.moves.length)||ids.running){var lm=ids.ledger&&ids.ledger.moves.length?[ids.ledger.open,ids.ledger.close].concat(ids.ledger.moves.map(function(x){return x.name})):[ids.running.balance].concat(ids.running.moves.map(function(x){return x.name}));
    if(lm.every(function(n){return sem.measure(n)&&/^(balance|flow)$/.test(sem.measure(n).kind)})){var one=!ids.ledger||!ids.ledger.moves.length?ids.running.moves:[],mixed=one.length===1&&(function(){var v=sem.measure(one[0].name).col.values,a=0,b=0;for(var i=0;i<v.length;i++){if(v[i]>0)a++;else if(v[i]<0)b++}return a>1&&b>1})();
      if(add(tryQ(function(){return Q.ledger(X)}),mixed?lm.slice(0,1):lm,"it is part of a ledger that carries a balance from row to row"));}}
  if((rel=sem.rel("steps"))){var sr=rel;add(tryQ(function(){return Q.steps(X,sr)}),sr.stages,"it is one of several steps, which are read together")}
  /* one thing on two or more occasions, a column for each, is read across the row before any column is looked at alone */
  var planned={},pr9=sem.rel("plan");if(pr9)[pr9.plan,pr9.actual,pr9.commit,pr9.pending].forEach(function(n){if(n)planned[n]=1});
  sem.relations.filter(function(r){return r.type==="twice"&&!r.cols.some(function(n){return owned[n]||planned[n]})}).slice(0,4).forEach(function(r,j){var t2=tryQ(function(){return Q.twice(X,r)});if(!t2)return;t2.score-=j?3+2*j:0;
    add(t2,r.cols.concat(t2.also||[]),"it is one of "+r.cols.length+" columns that hold the same thing at different times, which are compared on their own page");
    r.cols.concat(t2.also||[]).forEach(function(n){drop(n,/./,"it is compared with the same thing at another time")})});
  if((rel=sem.rel("range"))&&!owned[rel.close]){var rg9=rel;[rg9.open,rg9.high,rg9.low].forEach(function(n){if(n&&!owned[n]){owned[n]="it belongs to the same day\u2019s range as "+q(rg9.close);drop(n,/./,"it moves with "+q(rg9.close))}});X.main=main=sem.measure(rg9.close)}
  if(EA.book.matchesOf(X)){var gm=EA.book.matchesOf(X);if(add(tryQ(function(){return Q.matches(X)}),[gm.a.name,gm.b.name],"it is one side of a score"))[gm.a.name,gm.b.name].forEach(function(n){drop(n,/./,"the two figures are a score and are read together")})}
  sem.relations.filter(function(r){return r.type==="curve"&&!r.cols.some(function(n){return owned[n]})}).slice(0,1).forEach(function(r){if(add(tryQ(function(){return Q.curve(X,r)}),r.cols,"it is one step of a course that is followed across the columns"))r.cols.forEach(function(n){drop(n,/./,"the steps are read together")})});
  var lk=tryQ(function(){return Q.scale(X)});if(lk&&add(lk,EA.book.scaleOf(X).at.map(function(a){return a.m.name}),"it is one answer on a scale that is read as a whole"))EA.book.scaleOf(X).at.forEach(function(a){drop(a.m.name,/./,"the answers are read together")});
  if(sem.metrics&&!sem.unlike){var sc9=tryQ(function(){return Q.score(X)});if(sc9&&add(sc9))sem.measures.forEach(function(m){if(m.kind==="rate"&&!owned[m.name])owned[m.name]="each row is a different measure, so the rows are not compared with one another"})}
  if((rel=sem.rel("inout"))&&!owned[rel.in]&&!owned[rel.out]&&!(sem.measure(rel.in).derived||sem.measure(rel.out).derived)&&!Object.keys(ids.derived||{}).some(function(z){return ids.derived[z].type==="net"&&ids.derived[z].of.some(function(o){return o.name===rel.in||o.name===rel.out})})){var io9=rel;if(add(tryQ(function(){return Q.inout(X,io9)}),[io9.in,io9.out],"it is one direction of a movement that is told both ways"))[io9.in,io9.out].forEach(function(n){drop(n,/./,"the two directions are told together")})}
  sem.measures.forEach(function(m){if(m.lengthOf&&!owned[m.name]){owned[m.name]="it is only how many days each row covers";drop(m.name,/./,"it is how many days each row covers")}});
  if(sem.tiled||sem.yearOf||sem.dateOf||sem.time&&sem.time.yearly&&sem.time.distinct.length>=3&&sem.time.distinct.every(function(t,i,a){return !i||Math.abs(t-a[i-1]-(a[1]-a[0]))<=3*DAY}))rep.quality=(rep.quality||[]).filter(function(n){return !/^No rows for /.test(n&&n.text||"")});
  var sh9=tryQ(function(){return Q.shares(X)});if(sh9&&add(sh9,EA.book.sharesOf(X).map(function(m){return m.name}),"it is one share of a whole that is told together"))EA.book.sharesOf(X).forEach(function(m){drop(m.name,/./,"the shares are read together")});
  EA.book.pairsOf(X).forEach(function(pr){if(owned[pr.a.name]||owned[pr.b.name])return;if(add(tryQ(function(){return Q.pair(X,pr)}),[pr.a.name,pr.b.name],"it is one of two numbers read together"))[pr.a.name,pr.b.name].forEach(function(n){drop(n,/./,"the two numbers in a cell are read together")})});
  Object.keys(ids.derived||{}).forEach(function(zn){var d=ids.derived[zn];if(d.type==="lag"){owned[zn]="it repeats "+q(d.of[0].name)+" from the row before";return}
    if(d.type!=="net"||owned[zn]||d.of.some(function(o){return owned[o.name]}))return;if(add(tryQ(function(){return Q.net(X,zn)}))){[zn].concat(d.of.map(function(o){return o.name})).forEach(function(n){drop(n,/^(rank|conc|mix)\|/,"it is told with the result it belongs to")});X.netOf=(X.netOf||{});d.of.forEach(function(o){X.netOf[o.name]=zn});X.netOf[zn]=zn}});
  (sem.families||[]).forEach(function(F){if(F.cols.concat(F.total?[F.total]:[]).some(function(n){return owned[n]}))return;var g=tryQ(function(){return Q.family(X,F)});if(!g)return;
    /* the sheet's own total over many dates is told first; what it is made of follows */
    var tot=F.total&&F.kind==="flow"&&sem.time&&sem.time.distinct.length>6?tryQ(function(){return Q.whole(X,sem.measure(F.total))}):null;if(tot)add(tot);
    var keepTotal=F.total&&!sem.time&&F.kind==="flow";add(g,keepTotal?F.cols:F.cols.concat(F.total?[F.total]:[]),"it is one of "+F.cols.length+" like columns, which are read together")});
  add(tryQ(function(){return Q.dials(X)}));out.forEach(function(f){if(/^book\|dials\|/.test(f.id))f.cols.forEach(function(n){if(sem.measure(n))owned[n]="it is one of several dials on one supply, which are differenced and then added"})});
  if(sem.time&&sem.time.kind==="date"&&sem.time.t)sem.measures.forEach(function(m){if(owned[m.name]||!/^(rate|offset|ambiguous|flow)$/.test(m.kind)||m.col.type!=="number")return;var a=[Infinity,-Infinity],b=[Infinity,-Infinity],k=0,seen={},d0=0;for(var i=0;i<N;i++){var x=m.col.values[i],t=sem.time.t[i]/864e5;if(x!==x||t!==t)continue;k++;if(!seen[x]){seen[x]=1;d0++}a[0]=Math.min(a[0],x+t);a[1]=Math.max(a[1],x+t);b[0]=Math.min(b[0],t-x);b[1]=Math.max(b[1],t-x)}
    if(k>=6&&d0>=4&&(a[1]-a[0]<=1.01||b[1]-b[0]<=1.01)){m.fromDate=sem.time.name;drop(m.name,/^(trend|change|driver|weekday|corr|dominated\|trend)\b/,"it counts the days between "+q(sem.time.name)+" and one fixed date, so it can only fall as that date moves on")}});
  var moving=sem.measures.some(function(m){return !m.fixedEach&&!m.standing&&!m.limit&&m.kind!=="plan"});
  sem.measures.forEach(function(m){
    if(owned[m.name])return;
    if(moving&&m.fixedEach){owned[m.name]="it is the same on every date for each "+(sem.grain.noun||"row")+", so it describes the "+(sem.grain.noun||"row")+" and is not a result";return}
    if(moving&&m.standing){owned[m.name]="the same ones can be there on every row, so they are not added up";return}
    if((m.kind==="ambiguous"&&m.status==="unresolved")||m.kind==="separate")add(tryQ(function(){return Q.ask(X,m)}),[m.name],"its meaning is not confirmed, so it is not added up");
    else if(m.kind==="balance"&&sem.time)add((sem.time.distinct.length>12?tryQ(function(){return Q.path(X,m)}):null)||tryQ(function(){return Q.balance(X,m)}),[m.name],"it is a balance, which is compared across dates and never added");
    /* a level with no date column to tell the rows apart: one row per thing is one moment and may be totalled; anything else may not */
    else if(m.kind==="balance"&&!sem.time&&sem.grain.kind!=="entity"&&!sem.grain.things){owned[m.name]="it is a balance and no date column tells the rows apart, so it is not added up";add(tryQ(function(){return qLevelWritten(X,m)}));
      reject(X,"A total of "+mName(m),"The header marks a balance, and the rows are not one per "+(P.entityDim(X)?SM().nounOf(P.entityDim(X).name):"thing")+"; adding them could count the same stock more than once.","balance_without_dates")}
    else if(m.kind==="cumulative"&&m.runsOn){owned[m.name]="it only adds up "+q(m.runsOn)+" from row to row";
      reject(X,"A total of "+mName(m),"It is a running total of "+q(m.runsOn)+", which is added up on its own page.","cumulative_summed")}
    else if(m.kind==="cumulative"){
      /* several meters in one table (one per vehicle, say): each is compared with itself across dates, like a balance, and never added */
      var ed=P.entityDim(X);if(X.sem.grain.kind==="panel"&&ed&&ed.labels.length>1)add(tryQ(function(){return qMeters(X,m)})||tryQ(function(){return Q.balance(X,m)}),[m.name],"it is a running total for each "+SM().nounOf(ed.name)+", which is compared across dates and never added");
      else if(X.sem.thing&&X.sem.thing.labels.length>1){add(tryQ(function(){return Q.meterBy(X,m)}),[m.name],"it is a running total for each "+SM().nounOf(X.sem.thing.name)+", which is read against itself and never added");owned[m.name]=owned[m.name]||"it is a running total, which is never added"}
      else{var own9=SM().ownCount(X.sem,m,X.N),th9=X.sem.thing,pg9=null;if(own9){X.sem.thing=own9;pg9=tryQ(function(){return Q.meterBy(X,m)});X.sem.thing=th9}
        if(own9)owned[m.name]="it is a running total for each "+SM().nounOf(own9.name)+", which is read against itself and never added";
        add(pg9||(own9?null:tryQ(function(){return Q.meter(X,m)})),[m.name],"it is a running total, which is differenced and never added")}}
  });
  out.forEach(function(f){if(/^book\|share\|/.test(f.id)&&f.cols[0])drop(f.cols[0],/^(seg|dist)\|/,"it is set against what it is a part of, which an average for each row is not")});
  out.forEach(function(f){if(!/^book\|balance\|/.test(f.id))return;var m0=sem.measure(f.cols[0]),pw=m0?O.proper(X,m0):null;if(!pw||pw.how!=="level"||!(pw.v>0))return;
    sem.measures.forEach(function(x){if(x.partOf!==m0.name)return;var p2=O.proper(X,x);if(!p2||p2.at!==pw.at)return;var txt=show(p2.v,x.fmt,p2.dp)+" of them, "+pc(100*p2.v/pw.v)+", are "+mName(x);
      Object.keys(f.book.states).forEach(function(k){var s=f.book.states[k];if(s.figCap.indexOf(pw.at)<0)return;s.deck=(cap(txt)+". "+s.deck).trim();if(s.ledger&&s.ledger.length)s.ledger.splice(s.ledger.length-1,0,[mTitle(x),"of "+mName(m0)+", "+pc(100*p2.v/pw.v),show(p2.v,x.fmt,p2.dp)])});f.book.facts.push(fact("balance.part",mTitle(x),p2.v,show(p2.v,x.fmt,p2.dp)),fact("balance.partpc",mTitle(x)+", share",100*p2.v/pw.v,pc(100*p2.v/pw.v)))})});
  if(!stm&&(rel=sem.rel("plan"))&&!(sd9&&!sd9.off&&owned[rel.plan]&&/opposite directions/.test(owned[rel.plan])))add(early||tryQ(function(){return qPlan(X,rel)}),[rel.plan,rel.actual,rel.commit,rel.pending].filter(Boolean),"it is part of a plan-against-actual ledger");
  if((rel=sem.rel("clock"))){var cr=rel;add(tryQ(function(){return qClock(X,cr)}),cr.supply.concat(cr.demand,cr.unknown),"it is a reading on a shared clock, converted by interval rather than added or averaged")}
  add(tryQ(function(){return Q.load(X)}));out.forEach(function(f){if(/^book\|load\|/.test(f.id))f.cols.forEach(function(n){if(sem.measure(n))owned[n]="it is a rate of energy, which is turned into energy before anything is added"})});
  if((rel=sem.rel("positions"))){var pr=rel,sm=sem.measures.filter(function(m){return m.blanks>0})[0];add(tryQ(function(){return qPositions(X,pr)}),sm?[sm.name]:[],"its blanks carry the story, so it is counted by record rather than averaged")}
  if((rel=sem.rel("rate"))&&!(sem.rel("steps")&&owned[rel.num]&&owned[rel.den])){var rr=rel,few=sem.time&&sem.time.distinct.length>1&&sem.time.distinct.length<=6&&sem.grain.kind==="panel",rp0=few||!sem.time?tryQ(function(){return Q.rate(X,rr)}):null;
    if(rp0&&!few&&!rp0.facts.reversal)rp0=null;
    var says=sem.measures.filter(function(m){return m.ratioOf&&m.ratioOf.k===100&&m.ratioOf.num===rr.num&&m.ratioOf.den===rr.den})[0];
    var half=function(a,b){[a,b].forEach(function(n){drop(n,/^seg\|/,"the rate compares them fairly, whatever the size of each row")})};
    half(rr.num,rr.den);
    if(add(rp0||tryQ(function(){return Q.share(X,{num:rr.num,den:rr.den,stated:says?says.name:null})})||tryQ(function(){return Q.rate(X,rr)}),[rr.num,rr.den],"it is one half of a rate and is read with its other half")&&says)owned[says.name]="it is worked out from "+q(rr.num)+" and "+q(rr.den)+", which are added up first"}
  /* a percentage the sheet works out from two of its own columns: the parts are added up before they are divided */
  if((sem.identities||{}).ledger||(sem.identities||{}).running){var L9=sem.identities.ledger||{},R9=sem.identities.running||{},in9=[L9.open,L9.close,R9.balance].concat((L9.moves||[]).concat(R9.moves||[]).map(function(x){return x.name}));out=out.filter(function(f){return !(/^book\|(share|rate)\|/.test(f.id)&&f.cols.length>1&&in9.indexOf(f.cols[0])>=0&&in9.indexOf(f.cols[1])>=0)})}
  sem.measures.forEach(function(m){var R=m.ratioOf;if(!R||R.k!==100||owned[m.name]||!sem.measure(R.num)||!sem.measure(R.den)||(/ledger|steps|statement/.test(owned[R.num]||"")||/steps|statement/.test(owned[R.den]||"")))return;
    if(add(tryQ(function(){return Q.share(X,{num:R.num,den:R.den,stated:m.name})}))&&(drop(R.num,/^seg\|/,"the rate compares them fairly, whatever the size of each row"),true))owned[m.name]="it is worked out from "+q(R.num)+" and "+q(R.den)+", which are added up first"});
  /* a percentage beside the count or the quantity it was measured on: weighted, never averaged row by row */
  sem.measures.forEach(function(m){var b0=owned[m.name]?null:O.base(X,m);if(b0)add(tryQ(function(){return Q.weighted(X,m)}),[m.name],"it is a "+(m.priced?"price":"percentage")+", so it is weighted by "+q(b0.name)+" and never averaged row by row")});
  X.related.forEach(function(R){if(R.placed||R.joined)return;var x=tryQ(function(){return O.otherTab(X,R)});if(!x)return;var hit=null,me=X.read.tab,
      try1=function(x1,m1){if(hit||m1.kind!=="rate")return;var b1=O.base(x1,m1);if(b1&&b1.lent===me)hit=tryQ(function(){return Q.weighted(x1,m1)})};
    (x.sem.families||[]).forEach(function(F){if(F.kind==="rate"){var W=EA.book.asLong(x,F,true);try1(W.X,W.m)}});x.sem.measures.forEach(function(m1){try1(x,m1)});
    if(hit){hit.id+="@"+R.tab;hit.tab=R.tab;hit.cols=[];hit.score=86;hit.title+=", from the tab \u201c"+R.tab+"\u201d";add(hit)}});
  sem.measures.forEach(function(m){if(!owned[m.name]&&m.col.type==="percent"&&sem.grain.kind==="panel")add(tryQ(function(){return Q.stated(X,m)}),[m.name],"it is a rate without its counts, so it is never averaged into one figure")});
  if((rel=sem.rel("repeat"))){var rp=rel;add(tryQ(function(){return qRepeat(X,rp)}))}
  /* amounts of both signs: what went each way, and never a percentage of a net */
  sem.measures.forEach(function(m){if(m.kind!=="flow"||owned[m.name]||(X.netOf&&X.netOf[m.name]))return;var sg=tryQ(function(){return Q.signed(X,m)});if(sg)add(sg,[m.name],"it holds amounts of both signs, so it is netted on its own page")});
  add(tryQ(function(){return Q.open(X)}));
  var lm=tryQ(function(){return Q.limits(X)});if(lm&&add(lm)&&lm.cols.length>1){drop(lm.cols[0],/^reorder\|/,"the same figures are checked against the same level on another page");var each9=X.byName[lm.cols[1]],lv=each9&&each9.stats;if(lv&&lv.max>lv.min)drop(lm.cols[0],/^(dominated\|)?(trend|seg|dist|out|rank|conc|mix|weekday[a-z-]*|change|driver)\|/,"each row has its own "+q(lm.cols[1])+", so its figure is read against that and not against the other rows")}
  /* readings: over time for one thing, side by side for several, never added */
  var readN=0,spare=[];if(sem.time)sem.measures.forEach(function(m){if(m.kind!=="rate"||owned[m.name]||readN>=3||m.limit)return;var multi=sem.grain.kind==="panel"||(sem.grain.events&&sem.thing);
    var ov=readN?null:tryQ(function(){return Q.overall(X,m)});
    if(ov&&add(ov)){readN+=3;sem.measures.forEach(function(o){if(o.kind==="rate"&&!owned[o.name])drop(o.name,/^(seg|trend|rank|dist|weekday|change|corr)/,"the readings have their own page")});return}
    var sf=multi?tryQ(function(){return Q.shift(X,m)}):null;if(sf&&add(sf))drop(m.name,/^(seg|trend|rank|dist|weekday|change)/,"each one is compared with itself on its own page");
    if(X._said&&X._said[m.name]){var ex=multi?tryQ(function(){return Q.readings(X,m)}):null;if(ex)spare.push(ex);drop(m.name,/^(seg|trend|rank|dist|weekday|change)/,"the reading is told beside the others");return}
    var rg=multi?tryQ(function(){return Q.readings(X,m)}):sem.grain.kind==="series"||sem.grain.single?tryQ(function(){return Q.path(X,m)}):null;if(rg&&add(rg)){readN++;drop(m.name,/^(seg|trend|rank|dist|weekday|change)/,"the reading has its own page")}});
  else if(/^(entity|grid)$/.test(sem.grain.kind)||(sem.grain.kind==="record"&&sem.grain.unique&&N<=60)){
    /* a table of things: the result at the right-hand end usually sums up the columns before it, so it leads */
    var rd=sem.measures.filter(function(m){return m.kind==="rate"&&!owned[m.name]&&!m.limit&&!unlike(m.name)}),wt=function(m){return (m.option&&m===main?20:m.option&&O.money(m)?8:0)+(/\b(points?|pts|total|overall|score|result|index|rating|grade|final)\b/.test(SM().norm(m.name))?4:/^(average|avg|mean|overall)( (mark|score|grade|result|%))?$/.test(SM().norm(m.name))?5:0)+(m.ratioOf?2:0)+(m.name===rep.primary?1:0)+sem.measures.indexOf(m)/100},flat=function(m){return m.col.stats&&m.col.stats.min===m.col.stats.max};
    if(rd.some(function(m){return !flat(m)}))rd=rd.filter(function(m){return !flat(m)});
    rd.sort(function(a,b){return wt(b)-wt(a)}).slice(0,3).forEach(function(m){var cg=tryQ(function(){return Q.compare(X,m)});if(cg&&add(cg))drop(m.name,/^(seg|rank|dist|conc|mix|outl)/,"the figures are set side by side on their own page")})}
  /* orders that were cancelled, deals that were lost: the total is what went ahead, and the rest is said beside it */
  var st9=sem.rel("stood"),stoodOn=null;if(st9&&main&&st9.measures.indexOf(main.name)>=0&&!owned[main.name]&&(O.money(main)||/\b(orders?|bookings?|sales?|deals?|tickets?|appointments?|sessions?|reservations?|quotes?|quoted|invoices?|claims?|registrations?|visits?|revenue|amount|value|total|takings|turnover|income|fees?|price|subscri\w+|donations?|pledged?|pledges|payments?|salary|salaries|wages|rent|subscription|premium)\b/.test(SM().norm(sem.grain.noun||"")+" "+SM().norm(sem.grain.key||"")+" "+SM().norm(main.name)))){var sp9=tryQ(function(){return Q.stood(X,st9,main)});
    if(st9.off)X.rejected=X.rejected.filter(function(r){return r.rule!=="cancelled_rows_counted"});
    else if(sp9&&add(sp9)){stoodOn=main.name;drop(main.name,/^(dominated\|)?(rank|conc|mix|driver|dist|out|seg)\|/,"it would count rows that fell through as if they had gone ahead")}}
  /* dated activity: the widest fair comparison, then the parts that moved */
  var prim=main&&(main.kind==="flow"||main.kind==="plan")&&!owned[main.name]?main:sem.measure(rep.primary),classic=(rep.findings||[]).slice(),replaced={},desc9=EA.book.everyday.attributeDate(X,env.tcol&&env.tcol.name||sem.time&&sem.time.name);
  /* when someone was hired or a task is due says nothing about when the amount beside it arose */
  if(desc9)classic=classic.filter(function(f){if(f&&/^(trend|driver|weekday[a-z-]*|change|mixrate)\|/.test(f.id)){reject(X,plain(f.headline),"The date describes each row, and is not when its figures happened.","descriptive_date_read_as_time");return false}return true});
  /* a handful of recorded periods, one row per thing per period: the totals by period are the story, and a trend would overreach */
  var fewPeriods=sem.time&&sem.time.distinct.length<=6&&(sem.grain.kind==="panel"||sem.grain.kind==="series");
  if(fewPeriods&&sem.measures.some(function(m){return m.kind==="flow"&&!owned[m.name]})){
    sem.measures.filter(function(m){return m.kind==="flow"&&!owned[m.name]}).slice(0,3).forEach(function(m){if(add(tryQ(function(){return Q.flow(X,m)}),[m.name],"it is added across periods on its own page"))
      classic.forEach(function(f){if(f&&f.cols&&f.cols.indexOf(m.name)>=0&&/^(trend|driver|rank|mix|conc)\|/.test(f.id))replaced[f.id]=1})});
  }else if(prim&&prim.kind==="flow"&&!owned[prim.name]&&!O.mixed(X,prim)&&X.T&&X.T.buckets.length>=3){
    /* six months or more matched with the year before is the widest fair comparison; otherwise the total over the whole sheet opens the book */
    var tr=tryQ(function(){return qTrend(X,prim)}),wh=!sv&&tr&&tr.facts.months_matched>=6||stoodOn===prim.name?null:tryQ(function(){return Q.whole(X,prim,sv?{still:true}:null)});
    if(wh)add(wh);else if(tr&&!(stoodOn===prim.name&&!(tr.facts.months_matched>=6)))add(tr);if(wh||tr)replaced["trend|"+prim.name]=1;
    var drv=classic.filter(function(f){return f.kind==="driver"&&f.cols&&f.cols[0]===prim.name})[0],dn=drv?drv.cols[1]:null;
    if(!dn){var cands=sem.dims.filter(function(d){return d.labels.length>=2&&d.labels.length<=12});dn=cands.length?cands[0].name:null}
    /* two single days of an irregular log are not a trend: the days with entries differ in how much was entered */
    var oneDay=X.T.grain==="day"&&X.T.buckets.length>14;
    if(sem.grain.kind==="series")classic.forEach(function(f){if(f.kind==="driver"&&f.cols&&f.cols[0]===prim.name)replaced[f.id]=1}); /* one row a day: a label on each day moves about, so no label "drove" the change */
    if(dn&&oneDay)classic.forEach(function(f){if(f.kind==="driver"&&f.cols&&f.cols[0]===prim.name)replaced[f.id]=1});
    if(dn&&!oneDay&&!desc9&&sem.grain.kind!=="series"){var chf=null,tried=0;[dn].concat(sem.dims.filter(function(d){return d.name!==dn&&d.labels.length>=2&&d.labels.length<=12&&!O.datePart(X,d)}).map(function(d){return d.name})).slice(0,4).forEach(function(n9){if(chf||spelledTwo(n9)&&n9!==dn)return;tried++;chf=tryQ(function(){return qChange(X,prim,n9)})});
      if(chf)add(chf);if(chf||tried&&X.T.buckets.length>2)classic.forEach(function(f){if(f.kind==="driver"&&f.cols&&f.cols[0]===prim.name)replaced[f.id]=1})}
  }else if(sem.time&&sem.time.distinct.length<=12&&(sem.grain.kind==="panel"||sem.grain.kind==="series")){
    sem.measures.filter(function(m){return m.kind==="flow"&&!owned[m.name]}).slice(0,2).forEach(function(m){add(tryQ(function(){return Q.flow(X,m)}),[m.name],"it is added across periods on its own page")});
  }
  /* when the leading amount already has its own page (period columns read together, say), the next amount that adds up leads here */
  var adds=function(m){return !owned[m.name]&&!(X.netOf&&X.netOf[m.name])&&!O.mixed(X,m)&&(m.kind==="flow"||m.kind==="plan"&&m===main||(m.kind==="balance"&&!sem.time&&(/^(entity|grid)$/.test(sem.grain.kind)||sem.grain.things)))};
  var gp=main&&adds(main)?main:prim&&adds(prim)?prim:sem.measures.filter(adds)[0]||null;
  if(gp&&stoodOn!==gp.name&&!sem.time&&X.N<=24&&!out.some(function(f){return f.id.indexOf("book|repeat|")===0})){
    var gq=tryQ(function(){return qGroups(X,gp)});
    if(gq){add(gq);classic.forEach(function(f){if(/^(rank|mix|conc)\|/.test(f.id)&&f.cols&&f.cols.indexOf(gp.name)>=0)replaced[f.id]=1})
      /* the other amounts on the same rows are totals too, each on its own page */
      sem.measures.filter(function(m){return m!==gp&&adds(m)}).slice(0,2).forEach(function(m){var g2=tryQ(function(){return qGroups(X,m)});
        if(g2){add(g2);classic.forEach(function(f){if(/^(rank|mix|conc)\|/.test(f.id)&&f.cols&&f.cols.indexOf(m.name)>=0)replaced[f.id]=1})}})}
  }
  /* an amount without a page of its own yet: its total over the sheet, by period and by group */
  if(gp&&(gp.kind==="flow"||gp===main)&&adds(gp)&&!out.some(function(f){return f.cols[0]===gp.name&&/^(book\|(whole|groups|flow|repeat|wide|parts|stood)|trend)\|/.test(f.id)}))add(tryQ(function(){return Q.whole(X,gp)}));
  if(main)add(tryQ(function(){return Q.tabs(X,main)}));
  /* the day's range belongs with the close */
  if((rel=sem.rel("range")))out.forEach(function(f){if(!/^book\|(path|readings|balance)\|/.test(f.id)||f.cols[0]!==rel.close)return;var s=f.book.states[f.book.initial],h=X.byName[rel.high].values,l=X.byName[rel.low].values,hi=-1,lo=-1,T9=sem.time,m9=sem.measure(rel.close);for(var i=0;i<N;i++){if(h[i]===h[i]&&(hi<0||h[i]>h[hi]))hi=i;if(l[i]===l[i]&&(lo<0||l[i]<l[lo]))lo=i}
    if(hi<0||lo<0)return;var M9=function(v){return show(v,m9.fmt,m9.dp)};f.score=Math.max(f.score,88);s.deck+=" Within a day it went as high as "+M9(h[hi])+" ("+T9.label(T9.t[hi])+") and as low as "+M9(l[lo])+" ("+T9.label(T9.t[lo])+").";s.ledger=(s.ledger||[]).concat([["Highest in a day",T9.label(T9.t[hi]),M9(h[hi])],["Lowest in a day",T9.label(T9.t[lo]),M9(l[lo])]]).slice(-8);
    if(s.numbers&&s.numbers.values)s.numbers.values.push(["Highest in a day",M9(h[hi])],["Lowest in a day",M9(l[lo])])});
  /* answers in words, and boxes that were ticked, are counted choice by choice; a page that counts them as plain labels would say less */
  var wd9=stm?[]:EA.book.wordedOf(X),wp=wd9.length?tryQ(function(){return Q.worded(X)}):null;if(wp&&add(wp))classic.forEach(function(f){if(f&&(/^agree\|/.test(f.id)||f.cols&&f.cols.some(function(c){return wp.cols.indexOf(c)>=0})&&/^(rank|conc|mix|trend|driver)\|/.test(f.id)))replaced[f.id]=1});
  (stm?[]:EA.book.picksOf(X)).slice(0,3).forEach(function(p){var pp=tryQ(function(){return Q.picks(X,p)});if(pp&&add(pp))classic.forEach(function(f){if(f&&f.cols&&f.cols.indexOf(p.c.name)>=0)replaced[f.id]=1})});
  var gp9=stm?null:tryQ(function(){return Q.gap(X)});if(gp9){add(gp9);classic.forEach(function(f){if(f&&/^trend\|Rows$/.test(f.id)&&!sem.measures.length)replaced[f.id]=1})}
  var mk=stm||wp?null:tryQ(function(){return Q.marks(X)});if(mk&&add(mk))classic.forEach(function(f){if(f&&f.cols&&f.cols.some(function(c){return EA.book.marksOf(X).cols.some(function(x){return x.name===c})})&&/^(rank|conc|mix|trend|driver|seg)\|/.test(f.id))replaced[f.id]=1});
  var rg9=!!sem.rel("register")&&!out.length,twice9=rg9&&(!!sem.rel("repeat")||sem.dims.some(function(d){return d.labels.length<=40&&spelledTwo(d.name)}));
  var cn=rg9&&!twice9||stm||sv||wp||mk?null:tryQ(function(){return Q.count(X)});
  if(cn){var stt=O.statusOf(X),weak=!main||main.kind==="rate"&&!O.base(X,main)&&!main.ratioOf||O.mixed(X,main)||main.kind==="offset";
    /* records with nothing that adds up are counted first; so are applications, cases and visits whose outcome the sheet records */
    if(weak)cn.score=88;else if(stoodOn)cn.score=72;else if(stt&&sem.grain.kind==="record"&&sem.grain.unique&&!O.money(main)&&main.kind==="flow")cn.score=87;else if(O.money(main)&&!X.choices.some(function(c){return c.field===main.name&&c.status==="unresolved"&&c.blocking}))cn.score=64;else cn.score=72;
    if(add(cn))classic.forEach(function(f){if(f&&/\|Rows$/.test(f.id)&&/^(rank|conc|mix)\|/.test(f.id)&&f.cols&&cn.cols.indexOf(f.cols[0])>=0)replaced[f.id]=1})}
  var short9=sem.measures.filter(function(m){return m.kind==="rate"&&m.col.ints&&m.col.stats&&m.col.stats.min>=0&&m.col.stats.max<=10});
  if(short9.length>=2)X.cols.forEach(function(c){if(c.type==="category"&&c.numbered&&c.labels&&c.labels.every(function(l){return /^\d{1,2}$/.test(String(l).trim())&&+l<=10}))drop(c.name,/^(rank|conc|mix)\|/,"its numbers are marks like the ones beside it, not names of things")});
  /* a list of things for sale is about the price before it is about how much floor there is */
  if(!sem.time&&(sem.grain.kind==="entity"||sem.grain.unique)){var pz=out.filter(function(f){return /^book\|compare\|/.test(f.id)&&O.money(sem.measure(f.cols[0]))})[0],tops=out.filter(function(f){return /^book\|(groups|whole)\|/.test(f.id)}),sizes=tops.length&&tops.every(function(f){var m9=sem.measure(f.cols[0]);return m9&&!O.money(m9)&&(/^(area|length|volume|mass)$/.test(m9.unit.kind)||/\b(bed ?rooms?|bath ?rooms?|rooms|floor area|area|size|seats|doors|acres|plot)\b/.test(SM().norm(m9.name)))});
    if(pz&&sizes)pz.score=Math.max(pz.score,Math.max.apply(null,tops.map(function(f){return f.score}))+10)}
  var hasRegister=false;
  if((rel=sem.rel("register"))&&!out.length)hasRegister=add(tryQ(function(){return qRegister(X)}));
  if(main)out.forEach(function(f){
    /* a page about the figure the sheet is about comes before a page about another one; an open question about a lesser column waits its turn */
    if(f.book.ask&&f.cols[0]!==main.name)f.score-=12;
    else if(/^(book\|(balance|path|readings|overall|shift|dials|load|meter|meters|whole|flow|groups|share|weighted|rate|net|ledger|family|parts|compare|plan|level|signed|stated|wide|twice)|trend)\|/.test(f.id)&&(f.cols[0]===main.name||(/^book\|(share|rate|net|ledger|plan|family|parts|twice)\|/.test(f.id)&&f.cols.indexOf(main.name)>=0)))f.score+=/^book\|share\|/.test(f.id)&&f.cols[0]===main.name?6:5});
  var semantic=out.slice().sort(function(a,b){return b.score-a.score});
  /* an average price is worth keeping, but not ahead of what the sheet is about */
  var aside=semantic.length>1||classic.length>1?semantic.filter(function(f){return /^book\|(weighted|count)\|/.test(f.id)&&f.score<65}):[];out=semantic.filter(function(f){return aside.indexOf(f)<0});
  /* first-edition findings pass through the gate, then gain a plate */
  var idish=function(name){var c=X.byName[name];return c&&(c.type==="id"||(c.labels&&c.labels.length>=.9*X.N&&X.N>=4))};
  var shownN=rep.shown||0,later=aside.concat(spare);
  classic.forEach(function(f,i){
    if(!f||f.kind==="nothing"||f.kind==="overview"||f.id==="size"){if(out.length)return;}
    if(replaced[f.id])return;
    if(/^(rank|conc|mix)\|/.test(f.id)){var told=out.filter(function(o){return /^book\|(whole|share)\|/.test(o.id)&&(f.cols||[]).length>1&&f.cols.every(function(c){return o.cols.indexOf(c)>=0})})[0];if(told)return}
    /* one row per thing per period: the number of rows in a period is the shape of the sheet, not a finding */
    if((sem.grain.kind==="panel"||sem.grain.kind==="series")&&/\|Rows$/.test(f.id)){reject(X,plain(f.headline),"Each period holds the same rows by construction, so counting them says nothing.","row_count_of_a_panel");return}
    var dr=(f.cols||[]).map(function(c){return (gone[c]||[]).filter(function(g0){return g0.rx.test(f.id)})[0]}).filter(Boolean)[0];if(dr){reject(X,plain(f.headline),dr.why.charAt(0).toUpperCase()+dr.why.slice(1)+".","superseded_by_meaning");return}
    if(sv&&/^(trend|driver|weekday[a-z-]*|change)\|/.test(f.id)&&f.cols&&f.cols[0]!=="Rows"){reject(X,plain(f.headline),"The dates say when each answer was given, not when what it describes took place.","date_of_answer_read_as_date_of_event");return}
    if(sv&&(/^nps\|/.test(f.id)||/^(rank|mix)\|/.test(f.id)&&/\|Rows$/.test(f.id)&&f.cols&&strings(sv.book).some(function(t){return f.cols.some(function(c){return c!=="Rows"&&t.indexOf(c)>=0})})||/^(rank|mix)\|/.test(f.id)&&f.cols&&Object.keys(sv.book.states).some(function(k){return String(sv.book.states[k].deck||"").indexOf(f.cols[0])>=0}))){reject(X,plain(f.headline),"The page about the answers already gives it.","duplicate_of_survey");return}
    var two=/^(conc|rank|mix|mixrate|driver|seg)\|/.test(f.id)?(f.cols||[]).filter(spelledTwo)[0]:null;if(two){reject(X,plain(f.headline),q(two)+" spells some labels more than one way, so counting them as different would be wrong.","labels_spelled_several_ways");return}
    var odd=/^(dominated\|)?(corr|dist|out|seg|simpson|trend|rank|conc|mix)\|/.test(f.id)?(f.cols||[]).filter(unlike)[0]:null;if(odd){reject(X,plain(f.headline),q(odd)+" is counted in different units on different rows, so the rows are not set against each other.","rows_in_different_units");return}
    var lim9=(f.cols||[]).filter(function(c){var m9=sem.measure(c);return m9&&m9.limit})[0];if(lim9&&/^(dominated\|)?(corr|dist|out|seg|trend|rank|conc|mix)\|/.test(f.id)){reject(X,plain(f.headline),q(lim9)+" sets a limit for each row, so it is not a result.","limit_read_as_result");return}
    var cp=out.filter(function(o){return /^book\|count\|/.test(o.id)})[0];if(cp&&/^(rank|conc|mix)\|.*\|Rows$/.test(f.id)&&(f.cols||[]).every(function(c){return c==="Rows"||cp.cols.indexOf(c)>=0})){reject(X,plain(f.headline),"The page that counts the rows already gives it.","duplicate_of_count");return}
    if(X._ud===undefined)X._ud=SM().unitDim?SM().unitDim(sem):null;
    if(X._ud&&(f.cols||[]).indexOf(X._ud.name)>=0){reject(X,plain(f.headline),q(X._ud.name)+" says what each row is counted in, which sorts the units and not the things.","grouped_by_unit_of_measure");return}
    var est=main&&/^(dominated\|)?(rank|conc|mix|driver|dist|seg|out|trend)\|/.test(f.id)?(f.cols||[]).filter(function(c){return c!==main.name&&sem.measure(c)&&/\b(est|estimate|estimated|guide|reserve|list price|rrp|asking)\b/.test(SM().norm(c))})[0]:null;if(est){reject(X,plain(f.headline),q(est)+" is an estimate, and "+q(main.name)+" is what happened.","estimate_read_as_result");return}
    var srt=/^(out|dist)\|/.test(f.id)&&f.cols?bySort(f.cols[0]):null;if(srt){reject(X,plain(f.headline),q(srt.name)+" explains most of the differences between rows, so a row is only unusual beside others of its own kind.","spread_explained_by_group");return}
    if(/^(driver|mix|mixrate|conc)\|/.test(f.id)&&sem.time&&(f.cols||[]).some(function(c){var d=X.byName[c];return d&&d.labels&&d.labels.length&&(/^(month|week|weekday|day|quarter|year|season|period|date)s?( (name|no|number))?$/.test(SM().norm(c))||d.labels.every(function(l){return /^(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun|q[1-4])[a-z]*\.?( ?'?\d{2,4})?$/i.test(String(l).trim())}))})){reject(X,plain(f.headline),"It splits a change over time by a part of the date, so it says the same thing twice.","date_split_by_date");return}
    if(/^trend\|Rows$/.test(f.id)){var rv=f.chart&&f.chart.values?f.chart.values.filter(function(x){return x!=null}):[];if(rv.length&&rv.every(function(x){return x===rv[0]})){reject(X,plain(f.headline),"Every period holds the same number of rows, so counting them says nothing.","row_count_constant");return}}
    var bad=(f.cols||[]).filter(function(c){return owned[c]})[0];
    if(bad){reject(X,plain(f.headline),q(bad)+": "+owned[bad]+".","superseded_by_meaning");return}
    /* a ranking, a share or a change is worked out from sums; only an amount may be summed */
    if(/^(rank|conc|mix|driver|trend|weekday[a-z-]*|change)\|/.test(f.id)){
      var no=(f.cols||[]).map(function(c){return sem.measure(c)}).filter(function(m){return m&&(O.mixed(X,m)||!/^(flow|plan|commit|pending)$/.test(m.kind)&&!(m.kind==="balance"&&!sem.time&&(/^(entity|grid)$/.test(sem.grain.kind)||sem.grain.things))&&!(f.id.indexOf("trend|")===0&&m.kind==="rate"))})[0];
      if(no){reject(X,plain(f.headline),q(no.name)+(O.mixed(X,no)?" is counted in different units on different rows ("+list(O.mixed(X,no).labels.slice(0,4))+"), so its rows are not added together.":" is "+({balance:"a level",cumulative:"a running total",rate:"a reading",ambiguous:"not yet confirmed as an amount",separate:"kept separate",offset:"a stretch of time",power:"a rate of energy"}[no.kind]||"not an amount")+", so its rows are not added together."),"sum_of_what_does_not_add");return}}
    if((f.kind==="concentration"||f.kind==="ranking"||f.kind==="mix")&&(f.cols||[]).some(idish)){reject(X,plain(f.headline),"It ranks identifiers: each one is a single row, so the ranking says nothing about a group.","identifier_ranking");return}
    if(f.kind==="kpi"&&out.length)return;
    if(hasRegister&&/^(rank|mix)\|/.test(f.id)&&/\|Rows$/.test(f.id)){reject(X,plain(f.headline),"The register already counts every row by its labels; a share of rows repeats it.","duplicate_of_register");return}
    var g=tryQ(function(){return f.kind==="mixrate"?qMix(X,f):f.kind==="concentration"?qConc(X,f):f.kind==="segment"?qSegment(X,f):f.kind==="weekday"?qWeekday(X,f):null})||tryQ(function(){var nx=classic.slice(i+1).filter(function(o){return o&&o.kind!=="nothing"&&o.kind!=="overview"&&o.id!=="size"&&!replaced[o.id]})[0];return legacy(X,f,i,nx)});
    if(!g)return;if(i<shownN)out.push(g);else later.push(g);
  });
  /* too little for any comparison: the figures themselves are still worth reading */
  if(!later.length&&N<=24&&!sem.rel("register")&&out.every(function(f){return f.id==="nothing"||f.id==="size"})){var wr8=tryQ(function(){return Q.written(X)});if(wr8)out=[wr8]}
  if(!out.length){var fm=sem.measures.filter(function(m){return m.kind==="flow"&&!O.mixed(X,m)})[0];if(fm)add(tryQ(function(){return qGroups(X,fm)}))}
  if(!out.length&&sem.rel("register"))add(tryQ(function(){return qRegister(X)}));
  if(!out.length&&aside.length){out=aside;later=later.filter(function(f){return aside.indexOf(f)<0})}
  if(!out.length)return null;
  if(sem.rel("repeat"))out.concat(later).forEach(function(f){tryQ(function(){noteRepeat(X,f);return null})});
  tryQ(function(){noteTotal(X,out.concat(later));return null});tryQ(function(){noteStood(X,out.concat(later));return null});
  /* the reader's own lead and order, when every named finding still exists */
  var bk=X.config.book||{};
  if(bk.lead){var li=out.concat(later).filter(function(f){return f.id===bk.lead})[0];if(li){out=[li].concat(out.filter(function(f){return f!==li}));later=later.filter(function(f){return f!==li})}}
  var np=out.filter(function(f){return /^nps\|[^|]+$/.test(f.id)})[0];if(np&&!bk.lead&&out[0]!==np&&/^book\|(count|register|marks|picks)/.test(out[0].id))out=[np].concat(out.filter(function(f){return f!==np}));
  var shown=out.slice(0,7),rest=out.slice(7).concat(later);
  if(X.pin&&shown.length){var lastS=shown[shown.length-1];if(!lastS.book.carry)lastS.book.carry=X.pin;lastS.book.pin=X.pin}
  var used={};shown.forEach(function(f,i){var s=f.book.plate.stock||STOCKS[i%STOCKS.length];if(i&&shown[i-1].book.plate.stock===s){s=STOCKS.filter(function(x){return !used[x]})[0]||STOCKS[(STOCKS.indexOf(s)+1)%STOCKS.length]}f.book.plate.stock=s;used[s]=1});
  shown.concat(rest).forEach(function(f){f.book.labels=strings(f.book)});
  /* the import line: what a row is, what the lead measure does, the main grouping */
  var g=sem.grain,lead=shown[0],line=[],seg1,rp9=sem.rel("repeat"),once9=rp9?N-rp9.rows.length:N;
  /* a row that is on the sheet twice is not one more thing */
  if(rp9&&(g.kind==="entity"||g.kind==="record"&&g.unique))seg1=N.toLocaleString("en-US")+" rows, "+once9.toLocaleString("en-US")+" "+nounP(g.noun,once9);
  else if(g.kind==="record"&&g.unique)seg1=N.toLocaleString("en-US")+" "+nounP(g.noun,N);
  else if(g.kind==="record"||g.kind==="lines")seg1=N.toLocaleString("en-US")+" rows, "+g.distinct.toLocaleString("en-US")+" "+S().ph(g.key).replace(/\bids?$/i,"ID")+"s";
  else if(g.kind==="panel"){var ed=entityDim(X),more=(g.entities||[]).filter(function(n){return n!==g.entity}).map(function(n){var d0=SM().dimOf(X.byName[n],N);return d0.labels.length+" "+nounP(SM().nounOf(n),d0.labels.length)});seg1=list([ed.labels.length+" "+nounP(g.noun,ed.labels.length)].concat(more))+(sem.time.unit==="reading"?", "+sem.time.distinct.length+" readings each":(sem.time.unit==="date"?" on ":" over ")+sem.time.distinct.length+" "+(sem.time.unit+"s"))}
  else if(g.kind==="series")seg1=N.toLocaleString("en-US")+" "+nounP(g.noun,N);
  else if(g.kind==="entity")seg1=N.toLocaleString("en-US")+" "+nounP(g.noun,N);
  else seg1=N.toLocaleString("en-US")+(N===1?" row":" rows");
  /* an account or a statement is counted by the lines the sheet has, not by the rows left after they were read */
  var mv8=X.read&&X.read.moves,ln8=X.read&&X.read.lines;if(mv8&&N===1)seg1="One account, "+(mv8.lines.length+2)+" lines";else if(ln8&&ln8.net&&ln8.lines&&/^book\|statement/.test(lead.id))seg1=ln8.lines.length+" lines";
  line.push({text:seg1,edit:"grain"});line.push({text:lead.book.line||lead.title,edit:"measure"});
  var gname=null;shown.some(function(f){var gg=f.book.plan&&f.book.plan.group;if(gg&&X.byName[gg]){gname=gg;return true}return false});
  if(shown.some(function(f){return f.id==="book|matches"}))gname=null;
  var gd=gname?(X.byName[gname].codes||X.byName[gname].keys?asDim(X.byName[gname]):SM().dimOf(X.byName[gname],N)):null;if(gd&&gd.labels.length>=2&&gd.labels.length<=200){var g9=gd.codes?tryQ(function(){return O.tally(X,gd)}):null,n9=g9&&g9.same>0?g9.rows.length:gd.labels.length;/* "16 jobs ... 16 jobs": the grouping is the rows themselves, and the line has said so */
    var dn9=O.dimNoun(gd),same9=nounP(dn9==="answer"?SM().nounOf(gd.name):dn9,n9),said9=dn9==="answer"||(g.kind==="entity"||g.unique)&&n9===N&&same9===nounP(g.noun,N)||g.kind==="panel"&&gd.name===g.entity;
    if(!said9)line.push({text:nWord(n9)+" "+same9,edit:"dim",field:gd.name})}
  var decisions=sem.measures.map(function(m){return {field:m.name,kind:m.kind,status:m.status,evidence:m.evidence,alt:m.alt,unit:m.unit.label||""}});
  decisions.unshift({field:"(row)",kind:g.text,status:g.status,evidence:[g.clue],alt:null,unit:""});
  rep.findings=shown.concat(rest);rep.shown=shown.length;
  /* the sheet gives no year, so the tiles and the pages that were written before this was known do not print the one that was assumed */
  if(sem.time&&sem.time.noYear){var unyear=function(x,d){if(typeof x==="string")return x.replace(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?(?: \d{1,2})?),? (?:19|20)\d{2}\b/g,"$1").replace(/\b(Q[1-4]) (?:19|20)\d{2}\b/g,"$1");
      if(!x||typeof x!=="object"||d>6||x.BYTES_PER_ELEMENT)return x;Object.keys(x).forEach(function(k){x[k]=unyear(x[k],d+1)});return x};
    if(rep.kpis)rep.kpis=unyear(rep.kpis,0);rep.findings.forEach(function(f){if(!f.book)["title","headline","detail","caveats","stat","chart"].forEach(function(k){if(f[k])f[k]=unyear(f[k],0)})});if(rep.summary)rep.summary=unyear(rep.summary,0)}
  /* the meaning of each number column travels with the profile, so the column list, the workbook, the summary and typed questions never
     total what is a level, a running total, a reading or still unconfirmed */
  var HOW={balance:"a level on each date",cumulative:"a running total",rate:"a reading",ambiguous:"meaning not confirmed",separate:"kept separate",offset:"time from an event",power:"a rate of energy"},undated=!sem.time&&(/^(entity|grid)$/.test(g.kind)||!!g.things);
  (rep.profile||[]).forEach(function(c){var m=c.stats?sem.measure(c.name):null;if(!m)return;var adds0=/^(flow|plan|commit|pending)$/.test(m.kind)||(m.kind==="balance"&&undated);
    if(m.inCurrencies){var rc9=m.pricedBy?{dim:m.pricedBy}:sem.rel("currency");if(rc9||m.col.signsApart)adds0=false}
    var sx9=sem.rel("sides");if(sx9&&!sx9.off&&sx9.measures.indexOf(m.name)>=0&&owned[m.name]){c.means={kind:m.kind,adds:false,how:"kept apart by "+sx9.dim,sides:sx9.dim};return}
    c.means={kind:m.kind,adds:adds0,how:m.inCurrencies&&!adds0?"kept by currency":adds0?"adds up":m.ratioOf?"a ratio of two columns":HOW[m.kind]||m.kind};if(m.ratioOf)c.means.ratioOf={num:m.ratioOf.num,den:m.ratioOf.den,k:m.ratioOf.k};
    var sg9=sem.rel("stood");if(sg9&&!sg9.off&&adds0&&sg9.measures.indexOf(m.name)>=0&&shown.concat(rest,out,later).some(function(f){return f.id==="book|stood|"+m.name}))c.means.stood={dim:sg9.dim,gone:sg9.d.labels.filter(function(l,j){return sg9.cls[j]===3}),word:sg9.word||null};if(m.inCurrencies&&!adds0){c.means.split=m.col.signsApart?"":rc9.dim;var si9=sem.rel("sidesIn"),so9=sem.rel("stoodIn");if(si9&&!si9.off&&si9.measures.indexOf(m.name)>=0)c.means.sides=si9.dim;if(so9&&!so9.off&&so9.measures.indexOf(m.name)>=0)c.means.stood={dim:so9.dim,gone:so9.d.labels.filter(function(l,j){return so9.cls[j]===3}),word:so9.word||null}}
    if(m.kind==="balance"&&!adds0)out.concat(later).some(function(f){var x=(f.book&&f.book.facts||[]).filter(function(y){return /^(balance\.last|path\.last|ledger\.end)$/.test(y.key)})[0];if(!x||f.cols[0]!==c.name)return false;c.means.latest=x.text+(x.periods&&x.periods[0]?" ("+x.periods[0]+")":"");return true})});
  var semanticLead=!lead.classic&&lead.kind==="book";
  if(semanticLead||Object.keys(owned).length){
    rep.kpis=(rep.kpis||[]).filter(function(k){var nm=k&&(k.metric||k.name)||"";return !Object.keys(owned).some(function(o){return nm===o||String(nm).indexOf(o)>=0})});
    var tiles=shown.slice(0,3).filter(function(f){return f.kind==="book"&&f.stat.value}).map(function(f){return {name:clip(f.title,48),fmt:{t:"number"},value:0,period:"",prev:null,noise:false,snapshot:true,text:f.stat.value}});
    rep.kpis=tiles.concat(rep.kpis).slice(0,4);
  }
  /* three columns that nearly multiply out are as often chance as a discount: only an exact match is said */
  rep.quality=(rep.quality||[]).filter(function(n){return !(n&&/ \(with an extra factor such as a discount\) /.test(n.text||""))});
  /* "Payment type: Debit or Credit" says how something was paid for, not which way the money went */
  if(!sem.rel("sides"))rep.quality=(rep.quality||[]).filter(function(n){return !(n&&/so totals here add both together/.test(n.text||"")&&/^\u201c[^\u201d]*\b(card|method|payment|tender|paid (by|with|via))\b/i.test(n.text))});
  if(sem.rel("sides")&&!sem.rel("sides").off&&owned[sem.rel("sides").measures[0]])rep.quality=(rep.quality||[]).map(function(n){return n&&/so totals here add both together/.test(n.text||"")?{level:"info",text:q(sem.rel("sides").dim)+" says which way each amount under "+q(sem.rel("sides").measures[0])+" went. The two directions are added up separately and set against each other."}:n});
  if(sem.rel("currency"))rep.quality=(rep.quality||[]).map(function(n){return n&&/added together/.test(n.text||"")?{level:"info",text:"Amounts are in "+list(sem.rel("currency").codes)+". Each currency is totaled on its own; nothing is converted."}:n}).filter(function(n,i,a){return a.findIndex(function(o){return o.text===n.text})===i});
  else{var pr1=sem.measures.filter(function(m){return m.pricedBy}),cc1=SM().ccyCols(sem).filter(function(d){return d.labels.length>=2})[0],loose=sem.measures.some(function(m){return m.kind==="flow"&&!m.inCurrencies&&!m.unit.kind&&!SM().NOT_MONEY.test(SM().norm(m.name))});
    /* prices were compared within a currency, or there is no money on the sheet at all: nothing was added across currencies, so the notes do not say it was */
    if(cc1&&(pr1.length||!loose))rep.quality=(rep.quality||[]).map(function(n){return n&&/currenc/.test(n.text||"")&&/added together/.test(n.text)?(pr1.length?{level:"info",text:list(pr1.map(function(m){return q(m.name)}))+(pr1.length>1?" are":" is")+" in "+list(cc1.labels.map(SM().ccyName))+". Prices are compared only within one currency; nothing is converted."}:null):n}).filter(Boolean)}
  rep.book={v:2,revision:P.hash(N+"|"+(env.cols||[]).map(function(c){return c.name+":"+c.type+":"+(c.stats?c.stats.sum:c.distinct||"")}).join("|")),grain:{kind:g.kind,text:g.text,status:g.status,clue:g.clue,noun:g.noun},
    importLine:line,decisions:decisions,relations:sem.relations.map(function(r){return {type:r.type,status:r.status,clue:r.clue}}),choices:X.choices,rejected:X.rejected,lead:lead.id,order:shown.map(function(f){return f.id}),
    summary:shown.slice(0,4).map(function(f){return f.headline}),pin:X.pin,stale:sem.stale,errors:X.errors||[],
    source:{rows:N,columns:(env.cols||[]).length,skipped:(X.read.skipped||[]).map(function(e){return {row:e.row,kind:e.kind,text:e.text}}),wide:X.read.wide&&X.read.wide.applied?{periods:X.read.wide.periods,caption:X.read.wide.caption||null}:null}};
  return rep.book;
}

/* ================= a sentence checked against the facts ================= */
/* every figure in the sentence must be a computed fact, and the periods the clause names must be that fact's periods */
function checkClaim(sentence,facts){
  var periods=[],issues=[];(facts||[]).forEach(function(f){(f.periods||[]).forEach(function(p){if(periods.indexOf(p)<0)periods.push(p)})});periods.sort(function(a,b){return b.length-a.length});
  function normNum(s){return String(s).replace(/[,\s+]/g,"").replace(/\u2212/g,"-").replace(/^-/,"")}
  String(sentence||"").split(/[.;!?]\s+|\s+(?:while|whereas|but)\s+/).forEach(function(clause){
    var rest=clause,named=[];periods.forEach(function(p){var at;while((at=rest.indexOf(p))>=0){named.push(p);rest=rest.slice(0,at)+" \u0001 "+rest.slice(at+p.length)}});
    rest=rest.replace(/\b(19|20)\d{2}\b/g," ");
    var dir=/\b(up|rose|grew|gain(ed)?|increase[ds]?|more|above|over|added|higher|ahead)\b/i.test(clause)?1:/\b(down|fell|declin(ed|e)|drop(ped)?|less|below|under|lost|lower|behind)\b/i.test(clause)?-1:0;
    (rest.match(/[+\u2212-]?[$\u20ac\u00a3]?\d[\d,]*(?:\.\d+)?%?/g)||[]).forEach(function(tok){
      if(/^\d{1,2}$/.test(tok)&&!/[%$]/.test(tok))return; /* small bare counts ("11 of 11") are checked by their own facts when present */
      var n=normNum(tok),match=(facts||[]).filter(function(f){return normNum(f.text)===n});
      if(!match.length){issues.push({token:tok,reason:"not a computed figure"});return}
      var ok=match.some(function(f){var fp=f.periods||[];if(named.length&&fp.length&&!named.every(function(p){return fp.indexOf(p)>=0}))return false;if(dir&&f.dir&&dir!==f.dir)return false;return true});
      if(!ok)issues.push({token:tok,reason:named.length?"that figure belongs to "+list((match[0].periods||[]).slice(0,2))+", not "+list(named.slice(0,2)):"the direction does not match the computed figure"});
    });
  });
  return {ok:!issues.length,issues:issues};
}

EA.book.compose=compose;EA.book.checkClaim=checkClaim;EA.book.Q2={currency:qCurrency,join:qJoin,register:qRegister,repeat:qRepeat,positions:qPositions,clock:qClock,plan:qPlan,groups:qGroups,trend:qTrend,change:qChange,mix:qMix,conc:qConc,segment:qSegment,weekday:qWeekday,legacy:legacy};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
