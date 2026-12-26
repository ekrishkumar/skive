/* Skive A engine: what the sheet means (EA.semantics). Second edition.
   interpret(input) reads header words, units, uniqueness, order and the relationships between columns, and returns a profile:
   what one row is, which measures add up, which are balances, rates, meters or plans, and which decisions are confirmed by the
   reader, inferred from the sheet, or unresolved. It never looks at a file name, a company, a subject or a row count.
   Load order: stats.js, ingest.js, analyze.js, insights.js, recipes.js, semantics.js, book.js, engine.js. */
(function(root){
"use strict";
var EA=root.EA||(root.EA={});
var MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var MONTHS_LONG=["January","February","March","April","May","June","July","August","September","October","November","December"];
var DAY=864e5;

/* ---------------- words ---------------- */
/* a header written as one word with capitals inside ("unitPrice", "OrderTotal", "sessionID") is read as separate words */
var HUMPED=/^(?:[a-z]{2,}|[A-Z][a-z0-9]+)(?:[A-Z][a-z0-9]+|[A-Z]{2,4})+$/;
function unhump(s){return HUMPED.test(s)?s.replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/([A-Z]{2,})([A-Z][a-z])/g,"$1 $2"):s}
function norm(s){s=String(s==null?"":s);if(s.indexOf(" ")<0&&HUMPED.test(s.trim()))s=unhump(s.trim());return s.toLowerCase().replace(/[_]+/g," ").replace(/\s+/g," ").trim()}
var CCY=/^(usd|eur|gbp|cad|aud|nzd|jpy|cny|chf|sek|nok|dkk|inr|mxn|brl|zar|sgd|hkd|krw|pln|czk|huf|ils|aed|sar|try|thb|php|idr|myr|amd|azn|bdt|bgn|bhd|clp|crc|dzd|egp|etb|fjd|ghs|gtq|hnl|iqd|irr|isk|jmd|jod|kes|kgs|khr|kwd|kzt|lbp|lkr|mdl|mkd|mmk|mnt|mur|mvr|mwk|mzn|nad|ngn|npr|omr|pgk|pkr|pyg|qar|rsd|rub|rwf|syp|tjs|tnd|ttd|twd|tzs|uah|ugx|uyu|uzs|vnd|xaf|xof|xpf|zmw)$/i;
var CCY_SYM={USD:"$",EUR:"\u20ac",GBP:"\u00a3",JPY:"\u00a5",INR:"\u20b9"};
/* a currency can be named by its code ("EUR") or by the sign written with the amount ("\u20ac", "A$", "kr") */
var CCY_SIGN=/^(?:(?:[A-Z]{1,3})?[$\u20ac\u00a3\u00a5\u20b9\u20a9\u20bd\u20ba\u20aa\u0e3f\u20b1\u20ab]|kr|z\u0142|K\u010d|Ft|lei)$/;
function isCcy(l){var s=String(l==null?"":l).trim();return CCY.test(s)||CCY_SIGN.test(s)}
function ccyFmt(l){var s=String(l==null?"":l).trim();if(CCY_SIGN.test(s))return /[a-z\u0142\u010d]$/.test(s)?{t:"number",suffix:" "+s}:{t:"currency",sym:s};var c=s.toUpperCase();return CCY_SYM[c]?{t:"currency",sym:CCY_SYM[c]}:{t:"number",suffix:" "+c}}
function ccyName(l){var s=String(l==null?"":l).trim();return CCY_SIGN.test(s)?s:s.toUpperCase()}
var NOT_UNIT=/^(sales|actuals|totals|notes|plus|less|gross|comments|details|initials|yes|orders|costs|expenses|earnings|savings|takings|receipts|payments|refunds|returns|arrears|figures|numbers|values|results|totals|others|extras|adjustments|estimates|targets|sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|weekdays|weekends|previous|class|gas|bus|plus|less|address|status|bonus|minus|across|process|business|express|access|analysis|basis|oasis|crisis)$/;
var POWER={w:.001,kw:1,mw:1e3,gw:1e6};
var UNIT_WORD=/^(liters?|litres?|ml|gallons?|gal|kg|lbs?|pounds|tons?|tonnes?|m3|km|miles?|ft|kwh|mwh|wh|pcs|pieces|cases|boxes|pallets|hours?|hrs?)$/i;
/* short units belong beside the figure ("900 g"), not in the name of the thing measured ("Weight g"). A single letter is only read as a unit
   in brackets or after a word that names what it measures. */
var ABBR={g:"g",kg:"kg",mg:"mg",lb:"lb",lbs:"lb",oz:"oz",ml:"ml",cl:"cl",l:"L",km:"km",m:"m",cm:"cm",mm:"mm",ft:"ft",mi:"mi",kwh:"kWh",mwh:"MWh",wh:"Wh",m3:"m\u00b3",m2:"m\u00b2",sqm:"m\u00b2",sqft:"sq ft",mph:"mph","km/h":"km/h",kmh:"km/h",kph:"km/h",min:"min",mins:"min",sec:"s",secs:"s",hrs:"hrs",hr:"hrs",c:"\u00b0C",f:"\u00b0F",degc:"\u00b0C",degf:"\u00b0F",celsius:"\u00b0C",fahrenheit:"\u00b0F",bpm:"bpm",ppm:"ppm",ppb:"ppb",psi:"psi",hpa:"hPa",kpa:"kPa",db:"dB",dba:"dBA",lux:"lux",rpm:"rpm",ntu:"NTU",ha:"ha",s:"s",ms:"ms",v:"V",kv:"kV",mv:"mV"},
  CONDITION=/^(mph|km\/h|kmh|kph|c|f|degc|degf|celsius|fahrenheit|bpm|ppm|ppb|psi|hpa|kpa|db|dba|lux|rpm|ntu|v|kv|mv)$/,LETTER_OK={c:/\b(temp|temps|temperature|air|water|soil|heat|oven|fridge|freezer|max|min|high|low|mean|avg|average|now|current|outside|inside|indoor|outdoor|room|body|core|ambient|store|cabinet|probe)\b/,s:/\b(cycle|time|duration|latency|lap|laps|split|wait|response|elapsed|delay|hold|dwell|setup|downtime|run time|runtime)\b/,v:/\b(battery|voltage|supply|busbar|cell|mains|input|output)\b/,g:/\b(weight|wt|wgt|mass|flour|sugar|salt|butter|dose|protein|fat|carbs?|fib(?:er|re)|portion|size)\b/,m:/\b(height|length|width|depth|distance|altitude|elevation|diameter|tide|level|fabric|cloth|cable|pipe|pipework|rope|hedge|hedging|fence|fencing|trench|drilled|laid|kerb|skirting|timber|ribbon|yarn|hose)\b/,l:/\b(volume|capacity|water|milk|fuel|diesel|petrol|oil|used|yield)\b/};
LETTER_OK.f=LETTER_OK.c;
/* the unit a header carries: "Budget USD", "Solar kW", "Weight (kg)", "Cumulative liters" */
var SIGN={"\u00a3":["GBP","\u00a3"],"\u20ac":["EUR","\u20ac"],"$":["USD","$"],"\u00a5":["JPY","\u00a5"],"\u20b9":["INR","\u20b9"],"rs":["INR","Rs "],"rs.":["INR","Rs "],"us$":["USD","US$"],"a$":["AUD","A$"],"c$":["CAD","C$"],"nz$":["NZD","NZ$"],"hk$":["HKD","HK$"],"r$":["BRL","R$"],"z\u0142":["PLN",null],"kr":["kr",null],"kc":["CZK",null],"k\u010d":["CZK",null],"ft":null,"r":["ZAR","R"]};
/* a sign, or a sign with a scale: "\u00a3000", "\u20acm", "$k", "\u00a3 thousands", "thousands of pounds", "$ in millions" */
var SCALE_TOK=/^(?:[\s'\u2018\u2019`]*000s?|[\s'\u2018\u2019`]*0{6}s?|k|m|mn|mm|bn|thousands?|thsds?|millions?|mill|mio|billions?)$/i,CCY_WORD={pounds:"\u00a3",sterling:"\u00a3","pounds sterling":"\u00a3","british pounds":"\u00a3",dollars:"$","us dollars":"$","australian dollars":"a$","canadian dollars":"c$","new zealand dollars":"nz$",euros:"\u20ac",euro:"\u20ac",rupees:"\u20b9",rand:"r",rands:"r"};
function scaleOf(w){w=String(w||"").replace(/[\s'\u2018\u2019`]/g,"").toLowerCase();return /^0{6}/.test(w)||/^(m|mn|mm|mill|mio)/.test(w)?"m":/^(000|k|th)/.test(w)?"k":/^b/.test(w)?"bn":null}
function moneyToken(tok,bracketed,inTitle){
  var t=String(tok||"").trim().replace(/^(?:all |figures |amounts |values )*(?:are )?in\s+/i,""),base=t,scale=null,m;
  if((m=/^(.*?)((?:[\s'\u2018\u2019`]*0{3}(?:0{3})?s?)|\s*(?:k|m|mn|mm|bn|thousands?|thsds?|millions?|mill|mio|billions?))$/i.exec(t))&&m[1].trim()){var b0=m[1].trim().replace(/\s+in$/i,"");if(SIGN[b0.toLowerCase()]||CCY.test(b0)||CCY_WORD[b0.toLowerCase()]){base=b0;scale=scaleOf(m[2])}}
  else if((m=/^(thousands?|millions?|billions?|000s?|0{6}s?)\s+(?:of\s+)?(\S{1,9})$/i.exec(t))&&(SIGN[m[2].toLowerCase()]||CCY.test(m[2])||CCY_WORD[m[2].toLowerCase()])){base=m[2];scale=scaleOf(m[1])}
  var word=CCY_WORD[base.toLowerCase()];if(word&&(scale||bracketed||inTitle))base=word;else word=null;
  var s=SIGN[base.toLowerCase()];if(!s&&CCY.test(base)&&(scale||inTitle))s=[base.toUpperCase(),CCY_SYM[base.toUpperCase()]||null];if(!s)return null;
  if(!bracketed&&!word&&!scale&&/^(r|kr|ft|kc)$/i.test(base))return null;
  /* amounts in thousands are never compared with amounts in units: the scale is part of what makes two units the same */
  return {kind:"currency",code:s[0]+(scale?"\u00d7"+scale:""),ccy:s[0],label:s[1]?s[1].trim():s[0],sym:s[1]||null,scale:scale};
}
/* "Population (000s)", "Visitors '000", "Passengers (millions)": a count with a scale */
function countScale(tok,bracketed){var t=String(tok||"").trim().replace(/^in\s+/i,"");
  if(!SCALE_TOK.test(t)||/^(k|m|mm|mill|mio)$/i.test(t)||(!bracketed&&/^bn$/i.test(t)))return null;var k=scaleOf(t);return k?{kind:null,code:"\u00d7"+k,label:"",scale:k,word:true}:null}
/* the unit a title gives for the figures under it: "(\u00a3000)", "all figures in \u20acm", "$ in thousands", "(in thousands)" */
function titleUnitOf(captions){var out=null;(captions||[]).some(function(t){t=String(t).split(/\s+\|\s+/)[0];var c=[],m,rx=/\(([^()]{1,40})\)/g;while((m=rx.exec(t)))c.push(m[1]);
    if((m=/\bin\s+([^.;:(),]{1,26})\s*[.)]?$/i.exec(t)))c.push(m[1]);if((m=/(?:^|[\s,:;\-])((?:us|a|c|nz|hk)?[\u00a3$\u20ac\u20b9]\s?['\u2019]?(?:000s?|k|m|mn|bn|thousands?|millions?))(?=$|[\s,.;:)])/i.exec(t)))c.push(m[1]);
    if((m=/(?:^|\s)([\u00a3$\u20ac\u20b9]\s+in\s+(?:thousands|millions))/i.exec(t)))c.push(m[1]);
    c.some(function(x){x=x.split(/,|;|\bexcept\b|\bunless\b/i)[0].trim();var u=moneyToken(x,false,true)||countScale(x,true);if(u&&(u.kind==="currency"||u.scale)){out=u;return true}return false});return !!out});return out}
var COUNTS=/\b(no|number|count|headcount|staff|fte|people|persons|members|customers|orders?|visits?|units?|qty|quantity|items?|tickets|days|hours|hrs|weeks|months|years?|age)\b/;
var MONEY_NAME=/\b(prices?|bills?|charges?|budgets?|costs?|spend|spent|spending|income|revenue|sales|turnover|profit|loss|margin|forecast|outturn|amounts?|value|paid|payments?|fees?|expenditure|expenses?|balance|debts?|loans?|grants?|funding|wages|salar(?:y|ies)|rent|tax|vat|total|net|gross|assets|liabilities|capital|surplus|deficit|donations?|raised|approved|variance|cash|umsatz|betrag|preis|kosten|ausgaben|einnahmen|montant|prix|recettes|d\u00e9penses|importe|precio|ventas|gastos|ingresos|importo|prezzo|bedrag|omzet)\b/;
function captionsOf(read){var out=read&&read.corner?["("+read.corner+")"]:[];(read&&read.skipped||[]).forEach(function(e){if(e&&e.text&&(e.kind==="title"||e.kind==="note"||e.kind==="footer"))String(e.text).split(" \u00b7 ").forEach(function(t){t=t.trim();if(t&&!/^source note$/i.test(t))out.push(t)})});return out}
/* the first edition's findings read c.fmt and say names through stats.ph: both are given the unit the header or the title states */
/* names to print where the header is not how the word is written: "PH" is pH; "unitPrice" is unit price when the sheet writes its headers so */
function titles(cols){var t={},camel=cols.filter(function(c){return /^[a-z]{2,}([A-Z][a-z0-9]+|[A-Z]{2,4})+$/.test(c.name)}),pascal=cols.filter(function(c){return HUMPED.test(c.name)&&/^[A-Z]/.test(c.name)});
  cols.forEach(function(c){if(/^ph$/i.test(c.name)&&c.stats&&c.stats.min>=0&&c.stats.max<=14)t[c.name]="pH"});
  camel.concat(pascal.length>1||camel.length?pascal:[]).forEach(function(c){var w=unhump(c.name).split(" ").map(function(x){return /^[A-Z]{2,4}$/.test(x)?x:x.toLowerCase()}).join(" ");t[c.name]=w.charAt(0).toUpperCase()+w.slice(1)});return t}
function dress(cols,read){var say={},seen={};if(EA.stats.titles)EA.stats.titles(titles(cols));cols.forEach(function(c){seen[norm(c.name)]=1});wearTitle(cols,captionsOf(read).concat(read&&read.tab?[read.tab]:[]),null);
  cols.forEach(function(c){if(!c.values||!/^(number|currency)$/.test(c.type))return;var u=unitOf(c);if(!u||!(u.kind==="currency"||u.abbr||u.scale||u.percent))return;
    var f=fmtOf(c,u);if(f.fixed)delete f.fixed;c.fmt=f;var b=String(u.bare||"").trim(),bn=norm(b);if(b&&b!==c.name&&/[a-z]/i.test(b)&&!/^(in|as|to|into)$/i.test(b)){if(seen[bn]){if(seen[bn]!==1)delete say[seen[bn]];return}seen[bn]=c.name;say[c.name]=/^(this|last) (day|week|month|quarter|year)$/.test(bn)?(u.kind==="currency"?"amount ":"figure ")+bn:b}});return say}
function wearTitle(cols,captions,T){var tu=titleUnitOf(captions);
  /* "Residents' weights in kg" over one column of figures says what they are in */
  var one=cols.filter(function(c){return c.values&&c.type==="number"&&!(T&&T.col===c)}),pu=null,cn=/^\([^()]+\)$/.test(String((captions||[])[0]||""))?captions[0]:null;if(!tu&&(one.length===1||cn&&one.length)&&!unitOf(Object.assign({},one[0],{titleUnit:null})).kind)(captions||[]).some(function(t){var h=/(?:\bin\s+|\()\s*(\u00b0?[a-z][a-z0-9\u00b2\u00b3\/]{0,9})\s*\)?\s*\.?$/i.exec(String(t).trim()),k=h?h[1].toLowerCase():"";if(!k)return false;
    var deg=/^\u00b0/.test(k),k1=k.replace(/^\u00b0/,""),w=/^(litres?|liters?|tonnes?|kilos?|hours|minutes|miles|pints|gallons)$/.test(k1)?k1:null,ab=deg||k1.length>1?ABBR[k1]:null;if(!w&&!ab)return false;pu={kind:CONDITION.test(k1)?"condition":"quantity",code:k1,label:w||ab,abbr:w||ab};return true});
  cols.forEach(function(c){if(!c.values||!/^(number|currency)$/.test(c.type)||c.unit)return;delete c.titleUnit;if(pu&&(c===one[0]||cn&&one.indexOf(c)>=0)){c.titleUnit=pu;return}if(!tu)return;var n=norm(c.name);
  if(INTENSIVE.test(n)||/%/.test(c.name)||(PERIOD_WORD.test(n)&&!MONEY_NAME.test(n))||(T&&T.col===c)||/^(hrs?|hours|kg|km|days|no)$/i.test(unitTail(c.name)))return;
  if(tu.kind==="currency"?(c.type==="currency"?(!!tu.scale&&(!c.sym||!tu.sym||c.sym.trim()===tu.sym.trim())):!COUNTS.test(n)||MONEY_NAME.test(n)):c.type==="currency"||!COUNTS.test(n)||/\b(people|persons|members|customers|orders?|visits?|units?|tickets)\b/.test(n))c.titleUnit=tu});return tu}
function unitOf(c){
  var name=String(c.name||""),m=/\(([^)]{1,22})\)\s*$/.exec(name),tok,rest;
  if(m&&/^s$/i.test(m[1])&&/[a-z]/i.test(name.charAt(m.index-1)))return {kind:null,code:"",label:"",bare:name.replace(/\(s\)\s*$/i,"s")};   /* "Guest(s)" is a plural, not seconds */
  if(m){tok=m[1].trim();rest=name.slice(0,m.index).trim()}else{var p=name.trim().split(/[\s_]+/);tok=p.length>1?p[p.length-1]:"";rest=p.slice(0,-1).join(" ")}
  var lo=tok.toLowerCase(),pr=/^\s*(\S{1,4})\s*(?:\/|\bper\b)\s*([A-Za-z][A-Za-z0-9\u00b2\u00b3]{0,11})\s*$/.exec(name),pm=pr&&c.type!=="percent"&&c.type!=="duration"?moneyToken(pr[1],true):null;
  /* "$/L", "R/l": money for each one */
  if(pm&&!pm.scale&&(/[^A-Za-z]/.test(pr[1])||/^(r|rs|usd|eur|gbp|zar|aud|cad|nzd|chf|inr|kes)$/i.test(pr[1]))){pm.bare="price per "+(/^l$/i.test(pr[2])?"L":pr[2]);pm.each=pr[2];return pm}
  if(!m&&/(^|[\s_])(per|a|each)$/i.test(rest.trim())&&/[\s_]per$/i.test(" "+rest.trim())&&c.type!=="currency")return {kind:null,code:"",label:"",bare:name,per:tok};
  if(/^(?:gross|tare|net)[\s_]+t$/i.test(name.trim()))return {kind:"quantity",code:"t",label:"t",bare:rest,abbr:"t"};
  if(tok&&CCY.test(tok))return {kind:"currency",code:tok.toUpperCase(),label:tok.toUpperCase(),bare:rest};
  /* "rh_pct", "Attendance percent": the sign belongs beside the figure */
  if(c.type==="number"&&rest&&/^(pct|percent|percentage|%)$/i.test(tok)&&c.stats&&Math.max(Math.abs(c.stats.max),Math.abs(c.stats.min))>1.5)return {kind:"percent",code:"%",label:"%",bare:rest,percent:true};
  var mt=c.type!=="percent"&&c.type!=="duration"&&tok&&rest?moneyToken(tok,!!m):null;if(mt&&!(c.type==="currency"&&c.sym&&mt.sym&&c.sym.trim()!==mt.sym.trim())){mt.bare=rest;if(!mt.scale&&c.titleUnit&&c.titleUnit.scale&&c.titleUnit.kind==="currency"&&c.titleUnit.ccy===mt.ccy){mt.scale=c.titleUnit.scale;mt.code=c.titleUnit.code}return mt}
  var ct=c.type==="number"&&tok&&rest?countScale(tok,!!m):null;if(ct){ct.bare=rest;return ct}
  if(tok&&POWER[lo]&&/^[kmg]w$/.test(tok)&&/_/.test(name)&&!/[A-Z]/.test(name)){tok=lo.charAt(0)==="k"?"kW":lo.charAt(0).toUpperCase()+"W"}
  if(tok&&POWER[lo]&&/^[kmg]?w$/i.test(tok)&&/[A-Z]/.test(tok))return {kind:"power",code:lo,label:tok,bare:rest,energy:tok+"h",toKW:POWER[lo]};
  var sk=lo.replace(/^\u00b0\s?/,"").replace(/\s+/g,"").replace(/\u00b3/,"3").replace(/\u00b2/,"2"),ab=rest&&c.type!=="currency"&&c.type!=="percent"&&c.type!=="duration"?ABBR[sk]:null;
  if(ab&&sk.length===1&&!m&&!/\u00b0/.test(tok)&&!LETTER_OK[sk].test(norm(rest)))ab=null;
  if(ab&&/^\u00b0[CF]$/.test(ab)&&/^(now|max|min|maximum|minimum|mean|high|low|average|avg|current|inside|outside|indoor|outdoor|am|pm|morning|evening|night|day)$/.test(norm(rest)))rest+=" temperature";
  if(tok==="Ml"&&ab)return {kind:"quantity",code:"megalitre",label:"Ml",bare:rest,abbr:"Ml"};   /* a capital M is a million */
  if(ab&&!(UNIT_WORD.test(tok)&&!ABBR[sk]))return {kind:CONDITION.test(sk)?"condition":/^(kwh|mwh|wh)$/.test(sk)?"energy":"quantity",code:sk,label:ab,bare:rest,abbr:ab};
  if(tok&&UNIT_WORD.test(tok)&&rest){var uw={kind:/^(kwh|mwh|wh)$/i.test(tok)?"energy":"quantity",code:lo,label:tok,bare:rest};if(m&&c.type==="number"&&/^(litres?|liters?|gallons?|miles?|tonnes?|tons?|pounds|pieces|cases|boxes|pallets)$/.test(lo))uw.abbr=lo;return uw}
  if(c.type==="currency"){var ts=c.titleUnit&&c.titleUnit.scale||null;return {kind:"currency",code:(c.sym||"$")+(ts?"\u00d7"+ts:""),label:c.sym||"$",bare:name,sym:c.sym||"$",scale:ts}}
  if(c.unit){var uk=String(c.unit).toLowerCase().replace(/[\u00b0\s]/g,""),ua=ABBR[uk]||null;return {kind:CONDITION.test(uk)?"condition":"quantity",code:String(c.unit).toLowerCase(),label:String(c.unit),bare:name.replace(/\s*\([^)]*\)\s*$/,""),abbr:c.type==="number"?ua:null}}
  if(m&&rest&&c.type==="number"&&/^(t|tonnes?|tons?)$/i.test(tok))return {kind:"quantity",code:"t",label:"t",bare:rest,abbr:/^t$/i.test(tok)?"t":lo};
  if(m&&rest&&c.type==="number"&&/^[a-z]{3,10}s$/i.test(tok)&&!/ss$/i.test(tok)&&!NOT_UNIT.test(lo))return {kind:"quantity",code:lo,label:lo,bare:rest,abbr:lo,noun:true};
  if(c.titleUnit&&c.type==="number")return Object.assign({},c.titleUnit,{bare:name,fromTitle:true});
  return {kind:null,code:"",label:"",bare:name};
}
/* the display format for a measure: currency codes become symbols where one is standard */
/* "1 month", not "1 months" */
function unitOne(a){return /^(months|days|nights|hours|weeks|years|miles|minutes|seconds|points|litres|liters|metres|meters|acres|hectares|tonnes|kilos|inches|pints|gallons|yards|pixels)$/i.test(a)?a.replace(/^inches$/i,"inch").replace(/s$/i,""):/^people$/i.test(a)?"person":""}
function fmtOf(c,u){
  if(u&&u.kind==="currency"){var cc=u.ccy||String(u.code||"").replace(/\u00d7.*$/,""),sym=u.sym||CCY_SYM[cc],o=sym?{t:"currency",sym:sym}:{t:"number",suffix:" "+cc,fixed:true};if(u.scale){o.scale=u.scale;delete o.fixed}return o}
  if(u&&u.scale)return {t:"number",scale:u.scale,word:true};
  if(c.type==="currency")return {t:"currency",sym:c.sym||"$"};
  if(c.type==="percent"||u&&u.percent)return {t:"percent"};
  if(c.type==="duration")return {t:"duration"};
  if(u&&u.abbr){var o2={t:"number",suffix:" "+u.abbr},one2=unitOne(u.abbr);if(one2)o2.one=" "+one2;return o2}
  return {t:"number"};
}
var RX={
  generic:/^(value|values|val|number|numbers|figure|figures|data|metric|measure|measurement|result|results|reading|readings|level|stat|x|y|v|column \d+|field \d+)$/,
  cumWeak:/\b(counter|odometer|odo|mileage|clock|dial|gauge|tally|readings?|meter|hours run|hour meter)\b/,
  cumulative:/\b(cumulative|cum|cumul|running (total|sum|count)|to date|so far|year to date|ytd|odometer|meter reading|lifetime|on the (?:clock|dial|meter))\b/,
  balance:/\b(on hand|in stock|stock on|stock level|inventory|balance|headcount|head count|backlog|as of|as at|closing|ending|opening|at close|at end|at (?:the )?(?:end|start|close) of|(?:day|week|month|quarter|year|period)[ -]?end|end of (?:the )?(?:day|week|month|quarter|year|period)|on (?:the )?(?:payroll|books|roll|register)|population|subscribers|members|occupancy|occupied|holdings|net worth|assets|liabilities|receivables?|payables?|enrol+ment|enrolled|census|in transit|work in progress|wip|vacancies|vacant|queue|remaining|available|stock|waiting|open|active|unresolved|overdue|on loan|checked out|in progress|in use|unfilled|unsold|arrears|owed|owing|outstanding|on roll|on the roll|on register|vacant|unlet|flock|herd|biomass|in the yard|on site|in store|in hand|on shelf|on the bench)\b/,
  flow:/\b(bills?|steps|reps|laps|pages read|words written|calories burn(?:ed|t)|sunshine|precipitation|umsatz|betrag|kosten|ausgaben|einnahmen|menge|ventes|montant|recettes|d\u00e9penses|ingresos|gastos|ventas|importe|vendite|importo|spese|omzet|bedrag|uitgaven|vendas|despesas|receitas|received|sold|shipped|ordered|returned|delivered|produced|issued|purchased|billed|invoiced|paid|spent|spend|sales|revenue|income|expenses?|costs?|amount|payments?|receipts|deposits|withdrawals|orders|units|quantity|qty|volume|visits|sessions|clicks|sign.?ups|calls|tickets|donations|gross|net|transactions|count|passed|inspected|failed|admitted|generated|consumed|usage|used|added|removed|closed|opened|won|lost|hours|charges?|fees?|tax|refunds?|bookings|downloads|views|leads|trips|shipments|deliveries|arrivals|departures|registrations|responses|defects|errors|incidents|claims|takings|till|payouts?|grants?|gifts?|raised|passengers?|pax|guests?|covers|visitors?|admissions?|check.?ins?|passes|no.?shows?|rejects?|scrap|waste|deaths?|morts?|mortalit(?:y|ies)|births|catch(?:es)?|runs|wickets?|goals|loans|rides?|votes|absences?|late marks?|yield kg|honey|milk|feed|eggs|cracked|rain|rainfall|snowfall|energy|commission|cleaning|hammer|premium|tips?|wages|invoice|tonnes|bales|litres|liters|distance|nights|copies|plays|streams|turnover|unsubs?|unsubscribes?|bounces?|bounced|leavers|joiners|entries|entrants|applications|referrals|call.?outs|profits?|loss(?:es)?|surplus(?:es)?|deficits?|earnings|ebitda|proceeds|royalt(?:y|ies)|dividends?|overtime|salar(?:y|ies)|payroll|rent)\b/,
  plan:/\b(budget|budgeted|plan|planned|target|goal|quota|allocation|allocated|estimate|estimated|baseline|appropriation|forecast|quoted|allowed|allotted|allowance|est\.? (?:low|high|min|max|hours|hrs|cost|time|qty|value)|(?:hours|hrs|cost|time|days) est\.?)\b/,
  actual:/\b(actuals?|billed|invoiced|invoices|spent|spend|paid|expended|incurred|used|realized|achieved|logged|worked|charged)\b/,
  commit:/\b(open (orders?|pos?|commitments?)|committed|commitments?|encumbered|encumbrances?|on order|purchase orders?|outstanding|accrued)\b/,
  pending:/\b(pending|requested|requests?|proposed|change orders?|unapproved|potential|contingent)\b/,
  num:/\b(passed|failed|defects?|defective|converted|conversions|won|clicked|clicks|opened|returned|returns|churned|cancel+ed|accepted|approved|rejected|complaints|errors|late|on time|absent|present|admitted|completed|closed|resolved|scanned|redeemed|responded|renewed|successes|wins)\b/,
  den:/\b(inspected|tested|attempted|attempts|total|sent|delivered|visits|visitors|sessions|impressions|issued|eligible|enrolled|opportunities|leads|trials|applications|applicants|surveyed|exposed|shipped|orders|units|checked|processed|started|offered|invited|sample|base)\b/,
  supply:/\b(solar|pv|wind|hydro|generation|generated|generator|supply|supplied|production|produced|output|capacity|staffed|staffing|staff|scheduled|on shift|available)\b/,
  demand:/\b(load|base|baseload|demand|use|usage|consumption|consumed|draw|required|needed|arrivals|requests)\b/,
  offset:/^(.*?)\b(minutes?|mins?|hours?|hrs?|days?|seconds?|secs?|weeks?)\s+(from|before|after|since|until|to|past|relative to)\s+(.+)$/i,
  idish:/(^|\s)(id|ids|code|no\.?|number|#|key|ref|reference|sku|uuid)$/
};
var NUMWORD=["No","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve"];
function countWord(n){return n>=0&&n<=12?NUMWORD[n]:n.toLocaleString("en-US")}
function were(name){return /[a-z]{2,}s$/i.test(String(name).trim())&&!/(ss|us|is|gas)$/i.test(String(name).trim())?"were":"was"}
/* a header that is already plural ("Comments", "Categories") keeps its plural, and gives it up for one */
var NOT_PLURAL=/(ss|us|is)$|^(.* )?(gas|atlas|canvas|bias|alias|lens|news|series|species|chaos|texas|kansas|christmas|mathematics|physics|economics|athletics|goods|premises|means)$/i;
function plural(noun,n){var pl9=/[a-z]{2,}s$/i.test(noun)&&!NOT_PLURAL.test(noun);if(pl9)return n===1?noun.replace(/([^aeiou])ies$/i,"$1y").replace(/(x|ch|sh|ss)es$/i,"$1").replace(/([a-z])s$/i,function(m,a,at,all){return all===noun?a:m}):noun;if(EA.stats.oddName(noun))return (n===1?"label":"labels")+" under \u201c"+noun+"\u201d";if(n!==1&&/^(people|staff|children|men|women|sheep|fish|series|species)$/i.test(noun))return noun;if(n!==1&&/^(person|child|man|woman)$/i.test(noun))return {person:"people",child:"children",man:"men",woman:"women"}[noun.toLowerCase()];if(/\s(by|to|for|of|at|in|on|from|with)$/i.test(noun))return noun+(n===1?" value":" values");if(n===1)return noun;var of9=/^([a-z]+) (for|of|in|to|by|at|on|with|from) (\S.*)$/i.exec(noun);if(of9)return plural(of9[1],n)+" "+of9[2]+" "+of9[3];if(/(s|x|ch|sh)$/i.test(noun))return noun+"es";if(/[^aeiou]y$/i.test(noun))return noun.slice(0,-1)+"ies";return noun+"s"}
/* "Order ID" -> "order", "Seat" -> "seat", "Reference" -> "record" */
var SHORT={inv:"invoice",invs:"invoice",pmt:"payment",pymt:"payment",cust:"customer",kpi:"KPI",kpis:"KPI",sku:"SKU",skus:"SKU",details:"description",particulars:"description",narrative:"description",acct:"account",acc:"account",emp:"employee",dept:"department",txn:"transaction",trans:"transaction",cntr:"container",veh:"vehicle",loc:"location",cat:"category",reg:"registration",qty:"quantity",ref:"reference",prod:"product",supp:"supplier",appt:"appointment",dest:"destination",equip:"equipment",tech:"technician",mfr:"maker",
  from:"source","from where":"source",to:"destination","where to":"destination",via:"route",where:"place",when:"time",what:"item",happened:"date"};
var STEM=/^(order|session|user|customer|client|account|product|item|ticket|invoice|booking|patient|member|student|pupil|employee|device|asset|batch|job|case|event|visit|trip|project|task|payment|transaction|store|site|vehicle|driver|machine|sensor|sample|test|shipment|delivery|supplier|vendor|contact|deal|campaign|company|property|room|unit|request|claim|policy|loan|course|team|player|match|game|song|film|book|article|post|comment|file|report|shift|route|flight|plot|field|tree|animal|bird|species|station|location|category|receipt|subscriber|subscription|listing|product|meter|tenant|donor|donation|grant|permit|parcel|container|pallet)(?:id|ids|no|nr|num|ref|code|key)$/;
function nounOf(name){if(/^column \d+$/i.test(String(name).trim()))return "line";if(/^\s*per\b/i.test(name))return "row";if(/^\s*(overview|at a glance|nutrition|highlights?|headlines?)\s*$/i.test(name))return "figure";
  var sl9=/^\s*([A-Za-z][A-Za-z ]{2,}?)\s*\/\s*([A-Za-z][A-Za-z ]{1,}?)\s*$/.exec(String(name).replace(/\s*\([^)]*\)/g,""));if(sl9){var x9=norm(sl9[1]),y9=norm(sl9[2]);if(SIDES.some(function(S){return S.t!=="refund"&&(S.a.test(x9)&&S.b.test(y9)||S.b.test(x9)&&S.a.test(y9))}))return "direction";name=sl9[1]}var s=norm(name).replace(/\s*\([^)]*\)/g,"").replace(STEM,"$1").replace(/(^|\s+)(id|ids|code|no\.?|number|key|ref|reference|uuid)$|\s*#$/,"").trim();
  var nm9=/^(?!(?:first|last|full|given|family|middle|sur|user|pet|nick|brand|trade|file|domain|street|road|place|common|latin|scientific|botanical|preferred|maiden|display)\b)([a-z][a-z ]*[a-z]) names?$/.exec(s);if(nm9)s=nm9[1];
  var fr9=/^(quote|estimate|offer|bid|tender|letter|gift|donation|order|request|call|email|invoice|payment|delivery) (?:from|by|to)$/.exec(s);if(fr9)s=fr9[1];
  if(Object.prototype.hasOwnProperty.call(SHORT,s))return SHORT[s];
  if(/^(who|whom|name|full name|person|by whom)$/.test(s))return "person";
  /* a header that is a state ("Closed", "Paid", "On time") names an answer, not a kind of thing */
  if(/^(closed|open|paid|unpaid|done|active|returned|completed|approved|signed|sent|received|on time|late|used|new|passed|failed|attended|present|absent|renewed|renewing|would \w+|will \w+|can \w+|has \w+|is \w+)$/.test(s))return "answer";
  return s&&s.length<=24?s:"record"}
function lcFirst(s){s=String(s);return /^[A-Z][a-z]/.test(s)&&!/^[A-Z][a-z]*[A-Z\d]/.test(s)?s.charAt(0).toLowerCase()+s.slice(1):s}

/* ---------------- time ---------------- */
function two(n){return (n<10?"0":"")+n}
function clockMin(s){var m=/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(String(s).trim());if(!m)return NaN;var h=+m[1],mi=+m[2];if(m[4]){h=h%12+(/pm/i.test(m[4])?12:0)}return h>=0&&h<24&&mi<60?h*60+mi:NaN}
function clockLabel(min){min=((Math.round(min)%1440)+1440)%1440;return two(Math.floor(min/60))+":"+two(min%60)}
/* the axis the rows are ordered on: a date, a timestamp or a clock column */
var MONTH_KEYS=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"],MONTH_FULL=["january","february","march","april","may","june","july","august","september","october","november","december"];
function monthIndex(s){s=String(s).toLowerCase().replace(/\.$/,"").trim();var i=MONTH_FULL.indexOf(s);if(i>=0)return i;if(s==="sept")return 8;return s.length===3?MONTH_KEYS.indexOf(s):-1}
function distinctCount(a){var o={},n=0;a.forEach(function(x){if(!o[x]){o[x]=1;n++}});return n}
/* "2025-W07", "2025W07", "W07 2025", "Week 7, 2025": the Monday of that week */
function isoWeek(s){var a=/^((?:19|20)\d{2})[ \-\/]?(?:w|wk|week)[ \-]?(\d{1,2})$/i.exec(s),b=a?null:/^(?:w|wk|week)[ \-]?(\d{1,2})[ ,\-\/]+((?:19|20)\d{2})$/i.exec(s),y=a?+a[1]:b?+b[2]:0,w=a?+a[2]:b?+b[1]:0;if(!y||w<1||w>53)return null;
  var j4=Date.UTC(y,0,4),d=new Date(j4).getUTCDay()||7;return {y:y,w:w,t:j4-(d-1)*DAY+(w-1)*7*DAY}}
function timeAxis(cols){
  var best=null;
  cols.forEach(function(c){
    if(best&&best.kind!=="clock")return;
    if(c.type==="date"&&c.values){var set={},k=0,i,v,sub=false;for(i=0;i<c.values.length;i++){v=c.values[i];if(v!==v)continue;if(!set[v]){set[v]=1;k++}if(v%DAY)sub=true}
      if(k>=2)best={col:c,kind:sub?"timestamp":"date",t:c.values,distinct:Object.keys(set).map(Number).sort(function(a,b){return a-b})}}
    else if(c.type==="time"&&c.labels&&!best){var mins=c.labels.map(clockMin);if(mins.every(function(x){return x===x})){
      var t=new Float64Array(c.codes.length);for(var j=0;j<t.length;j++)t[j]=c.codes[j]>=0?mins[c.codes[j]]:NaN;
      var d=mins.slice().sort(function(a,b){return a-b});if(d.length>=2)best={col:c,kind:"clock",t:t,distinct:d}}}
  });
  /* the columns of the sheet were themselves the periods, and gave their order */
  cols.forEach(function(c0){if(!c0.axis||best&&best.axis)return;var c=c0.codes?c0:c0.keys?dimOf(c0,c0.keys.length):null;if(!c||!c.labels)return;var at={},t=new Float64Array(c.codes.length),nm={},set={};c0.axis.labels.forEach(function(l,i){at[String(l).toLowerCase()]=i});
    for(var i=0;i<t.length;i++){var l=c.codes[i]>=0?at[String(c.labels[c.codes[i]]).trim().toLowerCase()]:null;t[i]=l==null?NaN:(l+1)*DAY;if(l!=null){set[t[i]]=1;nm[t[i]]=String(c.labels[c.codes[i]]).trim()}}
    var D=Object.keys(set).map(Number).sort(function(a,b){return a-b});if(D.length>=2)best={col:c0,kind:"date",t:t,distinct:D,periodic:true,punit:c0.axis.unit,named:nm,axis:true}});
  /* a column of whole years ("Year": 2025, 2026) orders the rows as surely as a date does */
  if(!best)cols.forEach(function(c){
    if(best||!/\b(year|yr|fy|fiscal|season|vintage)\b/.test(norm(c.name)))return;
    var n=c.codes?c.codes.length:c.values?c.values.length:0,t=new Float64Array(n),set={},k=0,y,m2;
    for(var i2=0;i2<n;i2++){
      if(c.codes&&c.labels){if(c.codes[i2]<0){t[i2]=NaN;continue}m2=/^(?:FY\s?)?((?:19|20)\d{2})$/i.exec(String(c.labels[c.codes[i2]]).trim());y=m2?+m2[1]:NaN}
      else if(c.values){y=c.values[i2];if(y!==y){t[i2]=NaN;continue}}else return;
      if(!(y===Math.floor(y)&&y>=1900&&y<=2100))return;
      t[i2]=Date.UTC(y,0,1);if(!set[t[i2]]){set[t[i2]]=1;k++}}
    if(k>=2)best={col:c,kind:"date",t:t,distinct:Object.keys(set).map(Number).sort(function(a,b){return a-b}),yearly:true};
  });
  /* so does a column of named periods: quarters or half-years with their year ("2026 Q1", "H2 2025"), month names ("June"), or numbered
     periods ("Week 3", "wk 12", "Term 2"). Months that run round the year end (Nov, Dec, Jan) keep the order the sheet lists them in. */
  if(!best)cols.forEach(function(c0){
    var c=c0;if(!best&&c0.type==="id"&&c0.keys&&/^(week|wk|month|mo|mth|period|term|round|day)$/.test(norm(c0.name).replace(/\s*(no|number|num|#)\.?$/,"")))c=dimOf(c0,c0.keys.length);else if(!best&&c0.type==="id"&&c0.keys&&c0.keys.length<=520&&c0.keys.every(function(k9){return k9==null||String(k9).trim()===""||isoWeek(String(k9).trim())}))c=dimOf(c0,c0.keys.length);if(c.plainLabels)c=Object.assign({},c,{labels:c.plainLabels});
    if(best||!c.codes||!c.labels||c.labels.length<2||c.labels.length>520)return;
    var L=c.labels.map(function(l){return String(l).trim()}),per=null,unit=null,said=null,wk9=L.map(isoWeek);
    if(wk9.every(Boolean)&&distinctCount(wk9.map(function(x){return x.t}))===L.length){var one9=wk9.every(function(x){return x.y===wk9[0].y});unit="week";per=wk9.map(function(x){return x.t});said=wk9.map(function(x){return "week "+x.w+(one9?"":" of "+x.y)})}
    if(!per&&L.length>60)return;
    var nw=/^(week|wk|w|month|mo|mth|quarter|qtr|period|term|round|day)$/.exec(norm(c.name).replace(/\s*(no|number|num|#)\.?$/,""));
    if(!per&&nw&&L.every(function(s){return /^\d{1,3}$/.test(s)})&&distinctCount(L)===L.length){
      unit={wk:"week",w:"week",mo:"month",mth:"month",qtr:"quarter"}[nw[1]]||nw[1];
      /* weeks that run over the year end (51, 52, 1, 2) keep the order of the sheet */
      var fo=[],sn2={},wr=0,mx2=0;for(var i5=0;i5<c.codes.length;i5++){var c5=c.codes[i5];if(c5>=0&&!sn2[c5]){sn2[c5]=1;fo.push(+L[c5])}}for(i5=1;i5<fo.length;i5++)if(fo[i5]<fo[i5-1])wr++;fo.forEach(function(x){mx2=Math.max(mx2,x)});
      var st5=wr===1&&fo[0]>fo[fo.length-1]&&mx2>=.75*(unit==="week"?52:unit==="month"?12:1e9)?fo[0]:0;
      per=L.map(function(s){return (+s+(+s<st5?mx2:0))*DAY});said=L.map(function(s){return unit+" "+s})}
    var qy=L.map(function(s){var a=/^(?:FY\s?)?((?:19|20)\d{2})[ \-\/]?([QH])([1-4])$/i.exec(s),b=a?null:/^([QH])([1-4])[ \-\/]?(?:FY\s?)?'?((?:19|20)\d{2})$/i.exec(s);
      var y=a?+a[1]:b?+b[3]:NaN,k=(a?a[2]:b?b[1]:"").toUpperCase(),q=a?+a[3]:b?+b[2]:NaN;if(y!==y||(k==="H"&&q>2))return null;return {t:Date.UTC(y,k==="H"?(q-1)*6:(q-1)*3,1),k:k}});
    if(!per&&qy.every(Boolean)&&qy.every(function(x){return x.k===qy[0].k})){per=qy.map(function(x){return x.t});unit=qy[0].k==="H"?"half-year":"quarter"}
    if(!per){var mi=L.map(monthIndex);
      if(mi.every(function(x){return x>=0})&&distinctCount(mi)===mi.length){
        var first=[],seen={},i4,wraps=0;for(i4=0;i4<c.codes.length;i4++){var cd=c.codes[i4];if(cd>=0&&!seen[cd]){seen[cd]=1;first.push(mi[cd])}}
        for(i4=1;i4<first.length;i4++)if(first[i4]<first[i4-1])wraps++;
        var start=wraps===1?first[0]:0;per=mi.map(function(x){return Date.UTC(x<start?2001:2000,x,1)});unit="month"}}
    if(!per){var od=L.map(function(s){return /^(week|wk|w|day|month|mo|quarter|qtr|q|half|h|period|term|session|round|year|yr)\.?\s*#?\s*(\d{1,3})$/i.exec(s)});
      /* a lone letter is a code as often as a period ("H1" to "H7" can be hazards): the header has to say so, or the numbers have to be ones a quarter or a half-year can have */
      var one=od.every(Boolean)&&od[0][1].length===1?od[0][1].toLowerCase():"",hdr=norm(c.name),mx=one?Math.max.apply(null,od.map(function(x){return +x[2]})):0;
      if(one&&!(one==="w"?/\b(week|wk|period|when)\b/.test(hdr):one==="q"?mx<=4||/\b(quarter|qtr|period)\b/.test(hdr):mx<=2&&/\b(half|period|year|term)\b/.test(hdr)))od=[null];
      if(od.every(Boolean)&&od.every(function(x){return x[1].toLowerCase()===od[0][1].toLowerCase()})&&distinctCount(od.map(function(x){return +x[2]}))===od.length){
        var w0=od[0][1].toLowerCase();unit=/^(wk|w)$/.test(w0)?"week":w0==="mo"?"month":/^(qtr|q)$/.test(w0)?"quarter":w0==="h"?"half":w0==="yr"?"year":w0;per=od.map(function(x){return +x[2]*DAY})}}
    if(!per)return;
    var t=new Float64Array(c.codes.length),set={},named={};for(var i3=0;i3<t.length;i3++){var cd3=c.codes[i3];t[i3]=cd3>=0?per[cd3]:NaN;if(cd3>=0){set[per[cd3]]=1;named[per[cd3]]=said?said[cd3]:String(c.labels[cd3])}}
    var D3=Object.keys(set).map(Number).sort(function(a,b){return a-b});if(D3.length>=2)best={col:c0,kind:"date",t:t,distinct:D3,periodic:true,punit:unit,named:named};
  });
  if(!best)return null;
  var D=best.distinct,gaps=[],i;for(i=1;i<D.length;i++)gaps.push(D[i]-D[i-1]);
  var sorted=gaps.slice().sort(function(a,b){return a-b}),step=sorted.length?sorted[Math.floor((sorted.length-1)/2)]:0;
  best.step=step;best.regular=gaps.length>0&&gaps.every(function(g){return Math.abs(g-step)<1e-6});
  best.name=best.col.name;
  var y0=new Date(D[0]).getUTCFullYear(),y1=new Date(D[D.length-1]).getUTCFullYear(),sameDay=best.kind==="timestamp"&&Math.floor(D[0]/DAY)===Math.floor(D[D.length-1]/DAY);
  var monthly=best.kind==="date"&&D.every(function(x){return new Date(x).getUTCDate()===1})&&D.length>=2&&step>=27*DAY;
  if(best.yearly||best.periodic)monthly=false;
  /* first-of-period dates a year or a quarter apart name years or quarters, not months */
  if(monthly&&sorted[0]>=359*DAY&&D.every(function(x){return new Date(x).getUTCMonth()===0})){monthly=false;best.yearly=true}
  else if(monthly&&sorted[0]>=88*DAY&&D.every(function(x){return new Date(x).getUTCMonth()%3===0})){monthly=false;best.quarterly=true}
  /* a seven-day step, or a header that says so, makes each date stand for a week */
  best.weekly=best.kind==="date"&&!best.yearly&&!best.quarterly&&!best.periodic&&!monthly&&/\b(week|wk|w\/?e|w\/?c|weekly)\b/.test(norm(best.col.name));
  best.weekEnd=best.weekly&&/\b(end|ending|ended|w\/?e|to)\b/.test(norm(best.col.name));
  best.monthly=monthly;best.unit=best.yearly?"year":best.quarterly?"quarter":best.periodic?best.punit:monthly?"month":best.weekly?"week":best.kind==="date"?"date":"reading";
  best.label=function(v,long){
    if(best.noYear){var u9=new Date(v),n9=(long?MONTHS_LONG:MONTHS)[u9.getUTCMonth()];return best.quarterly?"Q"+(Math.floor(u9.getUTCMonth()/3)+1):monthly?n9:n9+" "+u9.getUTCDate()}
    if(best.kind==="clock")return clockLabel(v);
    if(best.yearly)return String(new Date(v).getUTCFullYear());
    if(best.quarterly){var dq=new Date(v);return "Q"+(Math.floor(dq.getUTCMonth()/3)+1)+(y0!==y1||long?" "+dq.getUTCFullYear():"")}
    if(best.named)return best.named[v]!=null?best.named[v]:String(v);
    var d=new Date(v),mo=(long?MONTHS_LONG:MONTHS)[d.getUTCMonth()],hm=two(d.getUTCHours())+":"+two(d.getUTCMinutes());
    if(best.kind==="timestamp")return sameDay?hm:mo+" "+d.getUTCDate()+", "+hm;
    if(monthly)return mo+(y0!==y1||long?" "+d.getUTCFullYear():"");
    return mo+" "+d.getUTCDate()+(y0!==y1?", "+d.getUTCFullYear():"");
  };
  best.day=best.kind==="timestamp"&&sameDay?MONTHS[new Date(D[0]).getUTCMonth()]+" "+new Date(D[0]).getUTCDate()+", "+y0:null;
  return best;
}

/* ---------------- keys and grain ---------------- */
function keyInfo(c,N){
  var seen=new Map(),blank=0,dup=0,i,k;
  if(c.keys){for(i=0;i<N;i++){k=c.keys[i];if(k==null||k===""){blank++;continue}var n0=seen.get(k)||0;if(n0===1)dup++;seen.set(k,n0+1)}}
  else if(c.codes){for(i=0;i<N;i++){k=c.codes[i];if(k<0){blank++;continue}var n1=seen.get(k)||0;if(n1===1)dup++;seen.set(k,n1+1)}}
  else return null;
  return {distinct:seen.size,blank:blank,repeated:dup,unique:seen.size===N-blank&&blank===0,counts:seen};
}
function keyAt(c,i){return c.keys?c.keys[i]:c.codes&&c.codes[i]>=0?c.labels[c.codes[i]]:""}
function uniqueTogether(parts,N,skip){var set=new Set();for(var i=0;i<N;i++){if(skip&&skip[i])continue;var s="";for(var p=0;p<parts.length;p++){var c=parts[p];s+=(c.t?c.t[i]:c.codes?c.codes[i]:c.keys?c.keys[i]:c.values?c.values[i]:"")+"\u0001"}if(set.has(s))return false;set.add(s)}return true}
/* codes and labels for any column that names things: a category as it is, an identifier or a whole-number label through its values */
function dimOf(c,N){
  if(c.codes&&c.labels)return c;if(c._dim)return c._dim;
  var map=new Map(),labels=[],counts=[],codes=new Int32Array(N).fill(-1);
  for(var i=0;i<N;i++){var k=c.keys?c.keys[i]:c.values?(c.values[i]===c.values[i]?String(c.values[i]):""):"";if(k==null||k==="")continue;var j=map.get(k);if(j===undefined){j=labels.length;map.set(k,j);labels.push(String(k));counts.push(0)}codes[i]=j;counts[j]++}
  c._dim=saidNumber({name:c.name,codes:codes,labels:labels,counts:counts,type:"category"});return c._dim;
}
/* one label per combination of several columns: "North \u00b7 Hinges" */
function comboDim(parts,N){
  if(parts.length===1)return parts[0];
  var map=new Map(),labels=[],counts=[],codes=new Int32Array(N).fill(-1);
  for(var i=0;i<N;i++){var bits=[],bad=false,key=0;for(var p=0;p<parts.length;p++){var e=parts[p].codes[i];if(e<0){bad=true;break}bits.push(parts[p].labels[e]);key=key*(parts[p].labels.length+1)+e}
    if(bad)continue;var j=map.get(key);if(j===undefined){j=labels.length;map.set(key,j);labels.push(bits.join(" \u00b7 "));counts.push(0)}codes[i]=j;counts[j]++}
  return {name:parts.map(function(c){return c.name}).join(" and "),type:"category",codes:codes,labels:labels,counts:counts,parts:parts.map(function(c){return c.name})};
}
/* how well a set of columns, with the date, tells the rows apart: is any cell of the date-by-thing grid filled twice, and how much of it is filled */
function panelFit(T,parts,N,skip){
  var kT=T?T.distinct.length:1,ix=null,seen=new Set(),n=0,dup=0,combos=new Set(),mult=1,p;if(T){ix=new Map();T.distinct.forEach(function(t,i){ix.set(t,i)})}
  for(p=0;p<parts.length;p++)mult*=parts[p].labels.length+1;if(mult*kT>9e15)return null;
  for(var i=0;i<N;i++){if(skip&&skip[i])continue;var ti=0;if(T){ti=ix.get(T.t[i]);if(ti==null)continue}
    var key=0,bad=false;for(p=0;p<parts.length;p++){var e=parts[p].codes[i];if(e<0){bad=true;break}key=key*(parts[p].labels.length+1)+e}
    if(bad)continue;n++;combos.add(key);var k2=key*kT+ti;if(seen.has(k2)){dup++;if(dup>2&&dup>.03*n&&n>30)return null}else seen.add(k2)}
  if(!combos.size)return null;
  return {dup:dup,n:n,things:combos.size,fill:seen.size/(kT*combos.size),per:seen.size/combos.size};
}
/* does the header name an amount of something (so the numbers are not labels)? */
var AMOUNT_WORD=/\b(qty|quantity|count|total|amount|number of|no\.? of|units|value|sales|cost|price|hours|days|weeks|months|years|minutes|score|rate|average|avg|mean|sum|stock|balance|volume|weight|height|length|width|depth|area|size|age|points|visits|spend|income|revenue|paid|due|people|staff|percent|pct|level|reading|temp|temperature|rain|rainfall)\b/;
/* whole numbers that act as labels: the same small set of values turns up on every date ("Machine" 1 to 4), or the first column numbers the rows */
function labelNumbers(cols,N,T,skip){
  var out=[];
  cols.forEach(function(c){
    if(!c.values||!c.ints||c.type!=="number"||c.unit||AMOUNT_WORD.test(norm(c.name))||(T&&T.col===c))return;
    if(!T||T.distinct.length<2)return;
    var d=dimOf(c,N),k=d.labels.length;if(k<2||k>200||k>N/2)return;
    var fit=panelFit(T,[d],N,skip);if(fit&&fit.fill>=.85&&fit.per>=2)out.push(c)});
  return out;
}
function regularSteps(T){var D=T.distinct,g=[],i;for(i=1;i<D.length;i++)g.push(D[i]-D[i-1]);if(!g.length)return 1;var s=g.slice().sort(function(a,b){return a-b}),m=s[Math.floor((s.length-1)/2)];return g.filter(function(x){return x<=1.35*m&&x>=.65*m}).length/g.length}
var HOLDS=/\b(apiary|site|farm|house|building|block|plot|field|ward|station|store|yard|barn|shed|school|location|area|zone|greenhouse|glasshouse|lake|river|bed|room|floor|depot|region|city|town|factory|plant|estate|park|wing|vineyard|orchard|pier|marina|deck)\b/;
/* "Code 140" beside "Conveyor stopped", one for one: the code stands for the label, not for a document the rows belong to */
function codeFor(c,dims,N,info){
  if(!(info.distinct>=2&&N/info.distinct>=2))return false;var at=function(x,i){return x.codes?(x.codes[i]>=0?String(x.labels[x.codes[i]]):""):x.keys?String(x.keys[i]==null?"":x.keys[i]).trim():x.values?(x.values[i]===x.values[i]?String(x.values[i]):""):""};
  return dims.some(function(d){if(d.name===c.name||d.labels.length!==info.distinct||!d.labels.some(function(l){return /[a-z]{3}/i.test(String(l))}))return false;var a={},b={},n=0;for(var i=0;i<N;i++){var x=at(c,i),y=d.codes[i]>=0?String(d.labels[d.codes[i]]):"";if(!x||!y)continue;n++;if(a[x]==null)a[x]=y;else if(a[x]!==y)return false;if(b[y]==null)b[y]=x;else if(b[y]!==x)return false}return n>=.8*N})}
function grainOf(sem,N,skip,cols){
  /* a category named like an identifier ("Order ID" with a repeat) can still be the key of a row */
  /* yes and no answer a question about the row; they never say what a row is */
  var dims=sem.dims.filter(function(d){return !yesNo(d)&&!sideDim(d)}),ids=sem.ids.concat(dims.filter(function(d){return RX.idish.test(norm(d.name))})),T=sem.time,i,j,h,info,fit;
  for(i=0;i<ids.length;i++){info=keyInfo(ids[i],N);if(!info)continue;ids[i]._key=info;
    if(info.unique&&!T&&/^(pos|position|rank|ranking|place|placing|no|nr|num|number|#|s\/?n|sr no|sl no)\.?$/.test(norm(ids[i].name))){var run=true;for(j=0;j<N&&run;j++)run=String(ids[i].keys?ids[i].keys[j]:ids[i].values?ids[i].values[j]:"").trim()===String(j+1);
      var who=run?dims.concat((cols||[]).filter(function(c){return c.type==="text"})).filter(function(c){if(c.name===ids[i].name)return false;var k9=keyInfo(c,N);return !!k9&&k9.unique&&/[a-z]{3}/i.test(String((c.labels||c.keys||c.raw||[""])[0]||""))&&!/\b(notes?|comments?|description|details|remarks?)\b/.test(norm(c.name))})[0]:null;
      if(who&&/^(pos|position|rank|ranking|place|placing)$/.test(norm(ids[i].name)))return {kind:"record",key:ids[i].name,who:who.name,noun:nounOf(who.name),unique:true,text:"one row per "+nounOf(who.name),status:"inferred",clue:"every \u201c"+who.name+"\u201d appears once, in order of \u201c"+ids[i].name+"\u201d"};
      if(who&&(who.codes||who.keys))return {kind:"entity",entity:who.name,noun:nounOf(who.name),text:"one row per "+nounOf(who.name),status:"inferred",clue:"every \u201c"+who.name+"\u201d appears once, and \u201c"+ids[i].name+"\u201d numbers them"}}
    var twin=info.unique&&!T?dims.filter(function(d){return d.name!==ids[i].name&&norm(d.name)===nounOf(ids[i].name)})[0]:null,tw=twin?keyInfo(twin,N):null;
    if(tw&&tw.unique)return {kind:"entity",entity:twin.name,noun:nounOf(twin.name),text:"one row per "+nounOf(twin.name),status:"inferred",clue:"every “"+twin.name+"” appears once, and “"+ids[i].name+"” numbers them"};
    if(info.unique)return {kind:"record",key:ids[i].name,noun:recordNoun(ids[i],cols),unique:true,text:"one row per "+recordNoun(ids[i],cols),status:"inferred",clue:"every \u201c"+ids[i].name+"\u201d appears once"}}
  for(i=0;i<ids.length;i++){info=ids[i]._key;if(info&&info.distinct>=.9*N&&info.repeated>0)
    return {kind:"record",key:ids[i].name,noun:recordNoun(ids[i],cols),unique:false,repeated:info.repeated,distinct:info.distinct,text:"one row per "+recordNoun(ids[i],cols)+", with "+info.repeated+" repeated",status:"unresolved",clue:N.toLocaleString("en-US")+" rows hold "+info.distinct.toLocaleString("en-US")+" distinct values of \u201c"+ids[i].name+"\u201d"}}
  var nums=labelNumbers(cols||[],N,T,skip),cand=dims.concat(ids.filter(function(c){return dims.indexOf(c)<0}),nums).filter(function(c){return c.codes||c.keys||c.values}).slice(0,9).map(function(c){return {c:c,d:dimOf(c,N)}}).filter(function(x){return x.d.labels.length>=1});
  if(T){
    /* the first column that is not a figure, nor the date a thing began, says what each row is */
    var head0=(cols||[]).slice(0,4).filter(function(c){return !(c.values&&/^(number|currency|percent|duration)$/.test(c.type))&&!(c===T.col&&OF_THING.test(norm(c.name)))})[0]||cols&&cols[0],own0=head0&&head0!==T.col&&(head0.type==="text"||head0.type==="category")&&T.kind==="date"&&!T.periodic&&!T.yearly&&N>=6?firstNames(head0,N):null;
    if(own0&&!/\b(note|notes|comment|comments|description|details|remarks?)\b/.test(norm(head0.name)))return {kind:"record",key:head0.name,noun:recordNoun(head0),unique:true,named:true,text:"one row per "+recordNoun(head0),status:"inferred",clue:"every \u201c"+head0.name+"\u201d appears once"};
    if(uniqueTogether([T],N,skip)){
      /* dates that fall anyhow, beside words that vary, are a list of things that happened; dates at a steady step are a series */
      var words=dims.filter(function(d){return d.labels.length>=2}).length+sem.texts.length;
      if(words&&T.kind==="date"&&!T.periodic&&!T.yearly&&N>=6&&regularSteps(T)<.5)return {kind:"rows",events:true,noun:"row",text:"each row is one dated entry",status:"inferred",clue:"the dates fall at irregular intervals and each row has its own description"};
      return {kind:"series",noun:T.unit,text:"one row per "+T.unit,time:T.name,status:"inferred",clue:"every \u201c"+T.name+"\u201d appears once"};
    }
    var best=null,test=function(parts){fit=panelFit(T,parts.map(function(x){return x.d}),N,skip);if(!fit||fit.dup>Math.max(1,.02*fit.n)||(fit.dup&&fit.fill<.8))return;
      if(fit.fill<=.5||fit.per<1.5)return;var sc=fit.fill-(fit.dup?.2:0);if(!best||sc>best.sc+.05)best={parts:parts,fit:fit,sc:sc}};
    var multi=cand.filter(function(x){return x.d.labels.length>=2});
    multi.forEach(function(x){test([x])});
    if(!best)for(i=0;i<multi.length;i++)for(j=i+1;j<multi.length;j++)test([multi[i],multi[j]]);
    if(!best)for(i=0;i<Math.min(6,multi.length);i++)for(j=i+1;j<Math.min(6,multi.length);j++)for(h=j+1;h<Math.min(6,multi.length);h++)test([multi[i],multi[j],multi[h]]);
    if(best&&best.parts.length===1){var ch=best.parts[0],cl=ch.d.plainLabels||ch.d.labels;if(cl.length<=60&&cl.every(function(l){return /^[A-Za-z]?\d{1,3}$|^[A-Z]$/.test(String(l).trim())})){
      var par=multi.filter(function(x){if(x===ch||!HOLDS.test(norm(x.c.name)))return false;var on=new Map(),pair={},kids=cl.map(function(){return {}}),bad=0,rows=0,r;
        for(r=0;r<N;r++){if(skip&&skip[r])continue;var a=x.d.codes[r],b=ch.d.codes[r],t9=T.t[r];if(a<0||b<0||t9!==t9)continue;rows++;if(on.has(t9)&&on.get(t9)!==a)bad++;else on.set(t9,a);pair[a+"|"+b]=1;kids[b][a]=1}
        var np=Object.keys(pair).length,twice=kids.filter(function(o){return Object.keys(o).length>1}).length;return rows&&bad<=.05*rows&&np>=1.4*cl.length&&twice>=.5*cl.length})[0];
      if(par){var pf2=panelFit(T,[par.d,ch.d],N,skip);if(pf2&&!pf2.dup)best={parts:[par,ch],fit:pf2,sc:best.sc}}}}
    if(best){
      var P=best.parts,names=P.map(function(x){return x.c.name}),nouns=names.map(nounOf),
        /* the grouping used for the story: the first key column in the sheet with a readable number of labels */
        lead=P.slice().sort(function(a,b){var ra=a.d.labels.length<=12?0:1,rb=b.d.labels.length<=12?0:1;return ra-rb||(ra?a.d.labels.length-b.d.labels.length:(cols||[]).indexOf(a.c)-(cols||[]).indexOf(b.c))})[0];
      var txt=nouns.length===1?nouns[0]:nouns.slice(0,-1).join(", ")+" and "+nouns[nouns.length-1];
      return {kind:"panel",entity:lead.c.name,entities:names,numeric:P.filter(function(x){return nums.indexOf(x.c)>=0}).map(function(x){return x.c.name}),noun:nounOf(lead.c.name),time:T.name,things:best.fit.things,fill:best.fit.fill,repeats:best.fit.dup,
        text:"one row per "+txt+" per "+T.unit,status:best.fit.dup?"unresolved":"inferred",
        clue:names.length===1?"each \u201c"+names[0]+"\u201d appears once on each \u201c"+T.name+"\u201d"+(best.fit.dup?", apart from "+best.fit.dup+" repeated "+(best.fit.dup===1?"pair":"pairs"):""):"\u201c"+names.join("\u201d, \u201c")+"\u201d and \u201c"+T.name+"\u201d together identify each row"};
    }
  }
  /* things read or served at dates of their own: too uneven for a grid, yet each thing has its own run of rows */
  var own=null;if(T)cand.forEach(function(x){if(x.d.labels.length<1||x.d.labels.length>N/3)return;fit=panelFit(T,[x.d],N,skip);if(fit&&!fit.dup&&fit.per>=3&&(!own||fit.per>own.fit.per))own={x:x,fit:fit}});
  if(own&&N>=6)return {kind:"rows",events:true,thing:own.x.c.name,noun:"row",text:"each row is one dated entry",status:"inferred",clue:"each \u201c"+own.x.c.name+"\u201d has rows on dates of its own"};
  /* a rank or a row number tells the rows apart, but the thing it numbers is what the row is about */
  var NUMBERING=/^(pos|position|rank|ranking|place|placing|no|nr|num|number|#|s\/?n|sr no|sl no|order|seq|sequence|row|line)\.?$/,counts=function(d){return NUMBERING.test(norm(d.name))&&d.labels.every(function(l){return /^#?\d+\.?$/.test(String(l).trim())})};
  dims=dims.filter(function(d){return !counts(d)}).concat(dims.filter(counts));
  for(i=0;i<dims.length;i++){info=keyInfo(dims[i],N);if(info&&(info.unique||(skip&&info.blank===0&&uniqueTogether([dims[i]],N,skip)))&&N>=2)return {kind:"entity",entity:dims[i].name,noun:nounOf(dims[i].name),text:"one row per "+nounOf(dims[i].name),status:"inferred",clue:"every \u201c"+dims[i].name+"\u201d appears once"}}
  for(i=0;i<ids.length;i++){info=ids[i]._key;if(info&&info.distinct>=2&&info.distinct<N&&info.distinct>=N/200)
    if(codeFor(ids[i],dims,N,info))continue;
    return {kind:"lines",key:ids[i].name,noun:nounOf(ids[i].name),distinct:info.distinct,text:"several rows per "+nounOf(ids[i].name),status:"inferred",clue:N.toLocaleString("en-US")+" rows hold "+info.distinct.toLocaleString("en-US")+" distinct values of \u201c"+ids[i].name+"\u201d"}}
  /* two or three columns that cross: one row for each combination ("each product at each depot") */
  if(!T){var g2=null,m2=cand.filter(function(x){return x.d.labels.length>=2&&x.d.labels.length<=N/2});
    var tryG=function(parts){fit=panelFit(null,parts.map(function(x){return x.d}),N,skip);if(!fit||fit.dup||fit.n<4)return;var cells=1;parts.forEach(function(x){cells*=x.d.labels.length});if(fit.things/cells<.5)return;if(!g2||fit.things/cells>g2.sc)g2={parts:parts,sc:fit.things/cells}};
    for(i=0;i<m2.length;i++)for(j=i+1;j<m2.length;j++)tryG([m2[i],m2[j]]);
    if(!g2)for(i=0;i<Math.min(5,m2.length);i++)for(j=i+1;j<Math.min(5,m2.length);j++)for(h=j+1;h<Math.min(5,m2.length);h++)tryG([m2[i],m2[j],m2[h]]);
    if(g2){var gn=g2.parts.map(function(x){return x.c.name}),gt=gn.map(nounOf);
      return {kind:"grid",entities:gn,entity:gn[0],noun:"row",text:"one row per "+gt.slice(0,-1).join(", ")+" and "+gt[gt.length-1],status:"inferred",clue:"\u201c"+gn.join("\u201d and \u201c")+"\u201d together identify each row"}}}
  return {kind:"rows",events:!!T,noun:"row",text:T?"each row is one dated entry":"rows are records with no unique key",status:T?"inferred":"unresolved",clue:T?"no column repeats once per date, so the rows are entries rather than a fixed list":"no column or pair of columns identifies a row"};
}
/* every row of the first column holds a name of its own */
function firstNames(c,N){var seen={},k=0,i,v,src=c.raw||c.texts||c.keys||null;
  if(c.codes&&c.labels){if(c.labels.length<N)return false;for(i=0;i<N;i++){if(c.codes[i]<0||seen[c.codes[i]])return false;seen[c.codes[i]]=1}return c.labels.every(function(l){return /[a-z]{2}/i.test(l)})}
  if(!src||src.length<N)return false;for(i=0;i<N;i++){v=String(src[i]==null?"":src[i]).trim().toLowerCase();if(!v||!/[a-z]{2}/.test(v)||seen["$"+v])return false;seen["$"+v]=1;k++}return k===N}
/* what one identified row is called: the header's own noun ("Order ID"), else a plain "record" when the header is only a code word */
function recordNoun(c){return nounOf(c.name)}

/* ---------------- what the numbers themselves show ---------------- */
/* how far a computed value may sit from a written one: whole numbers are exact, decimals were rounded to their last place */
function granOf(c){return Math.pow(10,-decimalsOf(c))}
function tolOf(c){return c._tol||(c._tol=c.ints?1e-6:.51*granOf(c))}
/* the rows of each thing in time order; rows on one date keep the order of the sheet */
function sequences(N,T,ent,skip){
  var g={},keys=[],i;
  for(i=0;i<N;i++){if(skip&&skip[i])continue;if(T&&T.t&&T.t[i]!==T.t[i])continue;var k=ent?ent.codes[i]:0;if(k<0)continue;if(!g[k]){g[k]=[];keys.push(k)}g[k].push(i)}
  return keys.map(function(k){var a=g[k];if(T&&T.t)a.sort(function(x,y){return T.t[x]-T.t[y]||x-y});return a});
}
/* a signed handful of columns that explains `need` in (nearly) every row: need[r] = sum of sign * column[r]. Blanks count as nothing moved. */
function signedSet(need,C,maxSize,tol,gran){
  var m=need.length,n=C.length,found=null,allow=m>=12?Math.floor(m*.08):0;
  function fits(set){var miss=0,r,k,s,used=new Array(set.length).fill(0),moved=0,t=tol;for(k=0;k<set.length;k++)t+=C[set[k][0]].tol;
    for(r=0;r<m;r++){s=0;for(k=0;k<set.length;k++){var x=C[set[k][0]].v[r];s+=set[k][1]*x;if(x)used[k]++}if(Math.abs(s-need[r])>t){if(++miss>allow)return false}else if(need[r])moved++}
    return moved>=Math.min(3,m-1)&&used.every(function(u){return u>=2||u>=.2*m})}
  function walk(start,set,size){if(found)return;if(set.length===size){if(fits(set))found=set.slice();return}
    for(var c=start;c<n&&!found;c++)for(var sg=1;sg>=-1&&!found;sg-=2){set.push([c,sg]);walk(c+1,set,size);set.pop()}}
  /* small whole numbers agree by luck: the match has to be one that chance would not give in a thousand tries */
  function span(v){var lo=Infinity,hi=-Infinity;v.forEach(function(x){if(x<lo)lo=x;if(x>hi)hi=x});return hi-lo}
  var room=span(need);C.forEach(function(x){room=Math.max(room,span(x.v))});var K=Math.max(1.5,room/gran+1),combos=1;
  for(var size=1;size<=Math.min(maxSize,n)&&!found;size++){combos=combos*2*(n-size+1)/size;if(m<size+3)break;if(size===3&&n>9||size===4&&n>7)break;if(Math.log(combos)-(m-allow)*Math.log(K)>Math.log(1e-3))continue;walk(0,[],size)}
  return found;
}
var OPENISH=/\b(open|opening|opened|start|starting|begin|beginning|brought|b\/?f|bfwd|b\/fwd|previous|prior|last (?:week|month|time|count))\b/,CLOSEISH=/\b(clos(?:e|ing)|end|ending|carried|c\/?f|cfwd|c\/fwd|left|remaining|on hand|balance|in stock|now|current)\b/;
var LEDGER_O=/\b(open|opening|start|starting|begin|beginning|brought|b\/?f|bfwd)\b/,LEDGER_C=/\b(clos(?:e|ing)|end|ending|carried|c\/?f|cfwd|left|remaining|on hand|balance|in stock)\b/;
/* Arithmetic the sheet itself keeps: a balance that moves by the amounts beside it, an opening that is the last closing, a column that is
   the sum, difference, product or ratio of others. Each says what a column is more surely than its header does. */
function identities(num,N,T,ent,skip){
  var out={role:{},derived:{},ratio:{},ledger:null};num=num.slice(0,14);if(num.length<2)return out;
  if(N<5||num.length>6)namedLedger();if(N<3||out.ledger)return out;
  function vec(c,rows){return rows.map(function(i){var x=c.values[i];return x===x?x:0})}
  function full(c){var k=0;for(var i=0;i<N;i++)if(c.values[i]===c.values[i])k++;return k>=.95*N}
  function set(name,role,text,by){if(!out.role[name])out.role[name]={role:role,text:text,by:by||[]}}
  function qn(c){return "\u201c"+c.name+"\u201d"}
  function named(S,C){return S.map(function(x){return C[x[0]].c})}
  /* few rows, but the headers say opening and closing, and the columns between them carry the one to the other in every row */
  function namedLedger(){if(!EA.ingest.signsFor)return;var O=num.filter(function(x){return LEDGER_O.test(norm(x.name))&&x.type!=="percent"&&full(x)}),Z=num.filter(function(x){return LEDGER_C.test(norm(x.name))&&!LEDGER_O.test(norm(x.name))&&x.type!=="percent"&&full(x)});
    O.some(function(o){return Z.some(function(z){var a=num.indexOf(o),b=num.indexOf(z),ok=function(x){return x!==o&&x!==z&&x.type!=="percent"&&!/%|\b(rate|total|net|average|change|movement|surplus|deficit|value|price|cost per)\b/i.test(norm(x.name))},mid=num.slice(Math.min(a,b)+1,Math.max(a,b)).filter(ok);if(!mid.length)mid=num.filter(ok);if(!mid.length||mid.length>8)return false;
      var rows9=[];for(var i=0;i<N&&rows9.length<400;i++)if(!(skip&&skip[i])&&o.values[i]===o.values[i]&&z.values[i]===z.values[i])rows9.push(i);if(!rows9.length)return false;
      var get=function(x){return rows9.map(function(i){return x.values[i]===x.values[i]?x.values[i]:0})},dp=Math.max.apply(null,[o,z].concat(mid).map(decimalsOf)),sg=EA.ingest.signsFor(get(o),get(z),mid.map(get),mid.map(function(x){return x.name}),rows9.map(function(){return dp}));if(!sg)return false;
      set(o.name,"level",qn(z)+" is "+qn(o)+" plus and minus the columns between",[z.name]);set(z.name,"level",qn(z)+" is "+qn(o)+" plus and minus the columns between",[o.name]);
      mid.forEach(function(x,k){set(x.name,"flow","it is "+(sg[k]>0?"added to":"taken from")+" "+qn(o)+" to give "+qn(z)+" in every row",[o.name,z.name])});
      out.ledger={open:o.name,close:z.name,moves:mid.map(function(x,k){return {name:x.name,sign:sg[k]}}),carry:false};return true})})}
  var cap=Math.min(N,3000),all=[],i,j;for(i=0;i<N&&all.length<cap;i++)if(!(skip&&skip[i]))all.push(i);
  var orders=[sequences(N,T,ent,skip)];if(!ent){orders.push([all]);orders.push([all.slice().reverse()])}
  /* an opening that repeats the closing of the row before */
  var ledgers=[];
  num.forEach(function(o){num.forEach(function(c){if(o===c||!full(o)||!full(c))return;
    orders.some(function(seqs){var ok=0,k=0,vals={};seqs.forEach(function(a){for(var r=1;r<a.length;r++){k++;var x=o.values[a[r]],y=c.values[a[r-1]];vals[x]=1;if(Math.abs(x-y)<=tolOf(o)+tolOf(c))ok++}});
      if(k>=3&&ok>=.8*k&&Object.keys(vals).length>=3&&ok*Math.log(Math.max(1.5,(o.stats.max-o.stats.min)*Math.pow(10,decimalsOf(o))+1))>Math.log(1e3*num.length*num.length)){ledgers.push({o:o,c:c,carry:true,ok:ok,k:k});return true}return false})})});
  if(!ledgers.length)num.forEach(function(o){if(!OPENISH.test(norm(o.name)))return;num.forEach(function(c){if(o!==c&&CLOSEISH.test(norm(c.name))&&!OPENISH.test(norm(c.name)))ledgers.push({o:o,c:c,carry:false})})});
  ledgers.sort(function(a,b){return (b.ok||0)-(a.ok||0)});
  ledgers.some(function(L){
    var need=all.map(function(i){return L.c.values[i]-L.o.values[i]});if(need.some(function(x){return x!==x}))return false;
    var C=num.filter(function(x){return x!==L.o&&x!==L.c&&x.type!=="percent"}).map(function(x){return {c:x,v:vec(x,all),tol:tolOf(x)}}),S=C.length?signedSet(need,C,4,tolOf(L.o)+tolOf(L.c),Math.max(granOf(L.o),granOf(L.c))):null;
    if(!S&&!L.carry)return false;
    /* "last week" beside "this week" repeats the row before as well; without the moves between, or a header that says opening or closing, it is only a copy */
    if(!S&&!(LEDGER_O.test(norm(L.o.name))&&LEDGER_C.test(norm(L.c.name)))){out.derived[L.o.name]={type:"lag",of:[{name:L.c.name,sign:1}],text:"it repeats \u201c"+L.c.name+"\u201d from the row before"};return false}
    set(L.o.name,"level",L.carry?"each row opens with the "+qn(L.c)+" of the row before":qn(L.c)+" is "+qn(L.o)+" plus and minus the columns between",[L.c.name]);
    set(L.c.name,"level",L.carry?"each row\u2019s "+qn(L.c)+" is the next row\u2019s "+qn(L.o):qn(L.c)+" is "+qn(L.o)+" plus and minus the columns between",[L.o.name]);
    if(S)named(S,C).forEach(function(x,k){set(x.name,"flow","it is "+(S[k][1]>0?"added to":"taken from")+" "+qn(L.o)+" to give "+qn(L.c)+" in every row",[L.o.name,L.c.name])});
    out.ledger={open:L.o.name,close:L.c.name,moves:S?S.map(function(x){return {name:C[x[0]].c.name,sign:x[1]}}):[],carry:L.carry};return true});
  /* a column that moves from row to row by exactly the amounts beside it */
  if(!out.ledger)num.some(function(b){if(!full(b)||(!T&&!RX.balance.test(norm(b.name))&&!RX.cumulative.test(norm(b.name))))return false;
    return orders.some(function(seqs){var need=[],rows=[],firsts=[];seqs.forEach(function(a){if(a.length)firsts.push(a[0]);for(var r=1;r<a.length;r++){need.push(b.values[a[r]]-b.values[a[r-1]]);rows.push(a[r])}});
      if(need.length<4||need.some(function(x){return x!==x}))return false;if(need.length>2000){need=need.slice(0,2000);rows=rows.slice(0,2000)}
      var C=num.filter(function(x){return x!==b&&x.type!=="percent"}).map(function(x){return {c:x,v:vec(x,rows),tol:tolOf(x)}}),S=signedSet(need,C,3,2*tolOf(b),granOf(b));if(!S)return false;
      var who=named(S,C),pos=S.every(function(x){return x[1]>0})&&who.every(function(x){return x.stats?x.stats.min>=0:false}),
        fresh=pos&&firsts.every(function(i){var t=0;who.forEach(function(x){var v=x.values[i];t+=v===v?v:0});return Math.abs(t-b.values[i])<=2*tolOf(b)});
      var by=who.map(qn).join(" and ");
      set(b.name,fresh?"running":"level",fresh?"it is "+by+" added up from the first row on":"it moves by "+by+" from each row to the next",who.map(function(x){return x.name}));
      who.forEach(function(x){set(x.name,"flow","it is the step from one "+qn(b)+" to the next",[b.name])});
      out.running={balance:b.name,moves:S.map(function(x){return {name:C[x[0]].c.name,sign:x[1]}}),fresh:fresh,order:seqs};return true})});
  /* a column that is the sum of a run of its neighbours, or a signed pair of others */
  var DER=/\b(total|totals|net|all|overall|combined|sum|variance|diff|difference|change|gap|profit|loss|margin|surplus|deficit|remaining|over|under|balance|gross)\b/;
  var order2=num.slice().sort(function(a,b){return (DER.test(norm(b.name))?1:0)-(DER.test(norm(a.name))?1:0)||num.indexOf(b)-num.indexOf(a)});
  var inUse={};if(out.ledger){inUse[out.ledger.open]=inUse[out.ledger.close]=1}if(out.running)inUse[out.running.balance]=1;
  /* beside a ledger, what was paid is often one of its movements plus something that never touches the balance: "Payment" is principal and interest */
  if(out.ledger&&out.ledger.moves.length&&N>=5)num.forEach(function(z){if(inUse[z.name]||z.type==="percent"||!full(z)||out.derived[z.name]||out.ledger.moves.some(function(m){return m.name===z.name})||DER.test(norm(z.name)))return;
    out.ledger.moves.some(function(mv){var a=num.filter(function(x){return x.name===mv.name})[0];return num.some(function(b){if(b===a||b===z||inUse[b.name]||b.type==="percent"||out.derived[b.name]||!full(b))return false;var ok=0;all.forEach(function(i){if(Math.abs(a.values[i]+b.values[i]-z.values[i])<=tolOf(z)+tolOf(a))ok++});if(ok<.92*all.length)return false;
      var two=num.indexOf(a)<num.indexOf(b)?[a,b]:[b,a];out.derived[z.name]={type:"sum",of:two.map(function(x){return {name:x.name,sign:1}}),text:"it is \u201c"+two[0].name+"\u201d + \u201c"+two[1].name+"\u201d in every row"};inUse[b.name]=1;return true})})});
  order2.forEach(function(z){
    if(inUse[z.name]||out.derived[z.name]||z.type==="percent"||!full(z))return;
    var others=num.filter(function(x){return x!==z&&x.type!=="percent"&&!(out.derived[x.name]&&out.derived[x.name].of.some(function(o){return o.name===z.name}))}),pz=num.indexOf(z),run=null;
    /* neighbours: the longest run of three or more columns beside it that add up to it; two are enough for a column that calls itself a total */
    var tot9=/\b(totals?|sum|overall|combined|all)\b/.test(norm(z.name));
    [[-1,pz-1],[1,pz+1]].forEach(function(d){for(var len=Math.min(12,d[0]<0?pz:num.length-pz-1);len>=(tot9?2:3)&&!run;len--){var set2=[];for(var q=0;q<len;q++)set2.push(num[d[1]+d[0]*q]);if(set2.some(function(x){return x.type==="percent"||inUse[x.name]}))continue;
      var t=tolOf(z),ok=0,k=0;set2.forEach(function(x){t+=tolOf(x)});for(var r=0;r<all.length&&k-ok<=Math.max(0,.08*all.length);r++){var i=all[r],zz=z.values[i],s=0;if(zz!==zz)continue;k++;set2.forEach(function(x){var v=x.values[i];s+=v===v?v:0});if(Math.abs(s-zz)<=t)ok++}
      if(k>=3&&k===all.filter(function(i){return z.values[i]===z.values[i]}).length&&(len>2?ok>=.92*k:ok===k))run=set2.map(function(x){return {name:x.name,sign:1}})}});
    if(!run&&others.length>=2&&all.length>=5){var need=all.map(function(i){return z.values[i]});if(!need.some(function(x){return x!==x})){
      var C=others.map(function(x){return {c:x,v:vec(x,all),tol:tolOf(x)}}).filter(function(x){return !out.derived[x.c.name]}),S=signedSet(need,C,Math.min(3,C.length),tolOf(z),granOf(z));
      if(S&&S.length>=2)run=S.map(function(x){return {name:C[x[0]].c.name,sign:x[1]}})}}
    if(run){var plus=run.filter(function(x){return x.sign>0}),minus=run.filter(function(x){return x.sign<0});
      out.derived[z.name]={type:minus.length?"net":"sum",of:run,text:"it is "+plus.map(function(x){return "\u201c"+x.name+"\u201d"}).join(" + ")+(minus.length?" \u2212 "+minus.map(function(x){return "\u201c"+x.name+"\u201d"}).join(" \u2212 "):"")+" in every row"}}});
  Object.keys(out.derived).forEach(function(zn){var d=out.derived[zn];if(!d||d.type!=="net")return;
    if(/\b(pts|points?|score|rating|rank|ranking|position|pos|place)\b/.test(norm(zn))){delete out.derived[zn];return}
    var key=[zn].concat(d.of.map(function(o){return o.name})).sort().join("\u0001");if(Object.keys(out.derived).some(function(y){var e=out.derived[y];return y!==zn&&e.type==="sum"&&[y].concat(e.of.map(function(o){return o.name})).sort().join("\u0001")===key}))delete out.derived[zn]});
  /* One column divided by another, as a percentage, a share of one, or a plain ratio. Where the three make a product ("litres \u00d7 price per litre =
     cost") any of them could be written as a quotient of the others; the one whose header names a rate is the rate, and the other two are amounts. */
  out.product={};out.factor={};
  if(all.length>=4){
    var isRate=function(c){return c.type==="percent"||RATE_WORD.test(norm(c.name))||/\//.test(c.name)||!!EA.book&&/\b(?:a|an|per) (?:litre|liter|kilo|kg|night|unit|gallon|tonne|ton|lb|pound|metre|meter|mile|km|bag|box|head|person)\b/i.test(c.name)},found=[];
    num.forEach(function(r){
      if(out.derived[r.name]||out.role[r.name])return;var dp=decimalsOf(r),seen={};all.forEach(function(i){seen[r.values[i]]=1});if(Object.keys(seen).length<3)return;
      num.forEach(function(x){if(x===r||x.type==="percent")return;num.forEach(function(y){if(y===r||y===x||y.type==="percent")return;
        [100,1,1000].some(function(k){var ok=0,n2=0,bad=0,ones=0,moved={};for(var q=0;q<all.length&&bad<=.08*all.length;q++){var i=all[q],a=x.values[i],b2=y.values[i],v=r.values[i];if(a!==a||b2!==b2||v!==v||!b2)continue;n2++;if(b2===1)ones++;moved[b2]=1;if(Math.abs(k*a/b2-v)<=.51*Math.pow(10,-dp)+1e-9*Math.abs(v)||(r.type==="percent"&&dp<=2&&Math.abs(k*a/b2-v)<=.0051&&k===100))ok++;else bad++}
          /* a divisor that is always one makes any two equal columns look like a rate */
          if(n2>=4&&n2>=.6*all.length&&ok>=.92*n2&&ones<=.7*n2&&Object.keys(moved).length>=2){found.push({r:r,x:x,y:y,k:k,n:n2});return true}return false})})})});
    found.sort(function(a,b){return (isRate(b.r)?1:0)-(isRate(a.r)?1:0)||(a.k===100?0:1)-(b.k===100?0:1)});
    var done1={};found.forEach(function(t){
      var r=t.r,y=t.y,x=t.x;if(out.ratio[r.name]||done1[[r.name,x.name,y.name].sort().join("\u0001")])return;
      if(t.k===1&&!isRate(r)&&isRate(y)){r=t.y;y=t.r}                        /* litres = cost \u00f7 price: the price is the rate */
      if(t.k===1&&!isRate(r)&&!isRate(y)&&!isRate(x)&&decimalsOf(y)>decimalsOf(r)&&(y.type==="currency"||r.ints)){var sw=r;r=y;y=sw}
      if(isRate(x)&&!isRate(r)||r.ints&&!isRate(r)&&t.k!==100)return;
      if(out.ratio[x.name]||out.ratio[y.name]&&t.k!==1)return;
      done1[[r.name,x.name,y.name].sort().join("\u0001")]=1;
      if(out.ratio[r.name])return;
      out.ratio[r.name]={num:x.name,den:y.name,k:t.k,text:"it is \u201c"+x.name+"\u201d \u00f7 \u201c"+y.name+"\u201d in every row"};
      if(t.k===1&&!out.role[x.name]&&!out.derived[x.name]){out.product[x.name]=out.product[x.name]||{of:[y.name,r.name],text:"it is \u201c"+y.name+"\u201d \u00d7 \u201c"+r.name+"\u201d in every row"};
        if(!out.role[y.name]&&!out.derived[y.name]&&!isRate(y))out.factor[y.name]=out.factor[y.name]||{product:x.name,rate:r.name,text:"it is the amount that \u201c"+r.name+"\u201d is charged or measured on"}}
    })}
  return out;
}
var RATE_WORD=/\b(per|price|rate|avg|average|avge|ave|each|unit cost|unit price|cost each|pct|percent|ratio|share|mean|speed|yield|density|economy|sr|strike)\b|%/;
/* Does a column drift, as a level does, or jump about, as activity does? The squared steps between dates set against the spread of the
   values, pooled over things: near 2 when each value stands alone, well under 1 when each date starts from the last. */
function jumpiness(c,seqs){
  var a=0,b=0,steps=0,mean=0,n=0,sq=0;
  seqs.forEach(function(rows){var v=[];rows.forEach(function(i){var x=c.values[i];if(x===x)v.push(x)});if(v.length<5)return;var m=0,j;v.forEach(function(x){m+=x});m/=v.length;
    for(j=0;j<v.length;j++){b+=(v[j]-m)*(v[j]-m);mean+=Math.abs(v[j]);n++}for(j=1;j<v.length;j++){a+=(v[j]-v[j-1])*(v[j]-v[j-1]);steps++}});
  if(steps<8||!b||!mean)return null;return {ratio:a/b,steps:steps,spread:Math.sqrt(b/n)/(mean/n)};
}
/* the same value on every date for each thing: a fixed property, not something counted afresh */
function fixedPerThing(c,seqs){var k=0,vals={};var ok=seqs.every(function(rows){var v=null;return rows.every(function(i){var x=c.values[i];if(x!==x)return true;if(v==null){v=x;return true}k++;return x===v})&&(vals[v]=1)});return ok&&k>=3&&Object.keys(vals).length>=1}

/* ---------------- measures ---------------- */
var META_PARTICIPLE=/^(updated|revised|checked|prepared|printed|compiled|amended|corrected|approved|audited|unaudited|estimated|rounded|adjusted|provided|supplied|copied|typed|entered|recorded|noted|listed|dated|signed|exported|downloaded|saved|sorted|grouped|weighed|measured|counted|based|combined|included|excluded)$/;
function decimalsOf(c){var dp=0,v=c.values,n=Math.min(v.length,4000);for(var i=0;i<n;i++){var x=v[i];if(x!==x)continue;var s=String(+x.toFixed(6)),k=s.indexOf(".");if(k>=0)dp=Math.max(dp,s.length-k-1)}return Math.min(dp,6)}
/* nouns that name a quantity without saying whether it was counted on a date or during a period */
var FLOW_WEAK=/\b(units|quantity|qty|volume|amount|count|hours|gross|net|tickets|leads)\b/g;
/* the shape of a running total: one sequence in time that almost always rises, by steps far smaller than the readings themselves */
function runningShapeBy(c,T,N,ent){
  if(!T||!T.t||!c.values||!ent||!ent.labels||!ent.codes)return null;var k=ent.labels.length,sum={up:0,down:0,steps:0,med:0,maxDown:0},e,i;
  for(e=0;e<k;e++){var idx=[];for(i=0;i<N;i++)if(ent.codes[i]===e&&T.t[i]===T.t[i]&&c.values[i]===c.values[i])idx.push(i);
    if(idx.length<4)return null;idx.sort(function(a,b){return T.t[a]-T.t[b]});
    var up=0,down=0,rel=[],steps=idx.length-1;
    for(i=1;i<idx.length;i++){var a=c.values[idx[i-1]],b=c.values[idx[i]],d=b-a;if(a<0||b<0)return null;if(d>0){up++;rel.push(d/Math.max(a,b))}else if(d<0)down++}
    if(up<Math.ceil(.8*steps)||!rel.length)return null;rel.sort(function(x,y){return x-y});var md=rel[Math.floor((rel.length-1)/2)];if(md>.2)return null;
    sum.up+=up;sum.down+=down;sum.steps+=steps;sum.med=Math.max(sum.med,md);sum.maxDown=Math.max(sum.maxDown,down)}
  return sum;
}
/* how many steps there are, when every one of them goes up, however far; otherwise 0 */
function risesAlways(c,T,N){
  if(!T||!T.t||!c.values)return 0;var ix=[],i;for(i=0;i<N;i++)if(T.t[i]===T.t[i]&&c.values[i]===c.values[i])ix.push(i);ix.sort(function(a,b){return T.t[a]-T.t[b]});
  for(i=1;i<ix.length;i++)if(!(c.values[ix[i]]>c.values[ix[i-1]]))return 0;return Math.max(0,ix.length-1)}
function runningShape(c,T,N){
  if(!T||!T.t||!c.values)return null;var idx=[],i;for(i=0;i<N;i++)if(T.t[i]===T.t[i]&&c.values[i]===c.values[i])idx.push(i);
  if(idx.length<5)return null;idx.sort(function(a,b){return T.t[a]-T.t[b]});
  var up=0,down=0,rel=[],steps=idx.length-1;
  for(i=1;i<idx.length;i++){var a=c.values[idx[i-1]],b=c.values[idx[i]],d=b-a;if(a<0||b<0)return null;if(d>0){up++;rel.push(d/Math.max(a,b))}else if(d<0)down++}
  if(up<Math.ceil(.8*steps)||!rel.length)return null;rel.sort(function(x,y){return x-y});
  if(rel[Math.floor((rel.length-1)/2)]>.2)return null;
  return {up:up,down:down,steps:steps,med:rel[Math.floor((rel.length-1)/2)],maxDown:down};
}
var STATE_PARTICIPLE=/^(enrolled|enroled|employed|unemployed|occupied|registered|installed|stored|held|housed|parked|staffed|booked|reserved|owned|leased|rented|deployed|allocated|assigned|committed|listed|stocked|kept|owed|required|needed|planned|expected|budgeted|scheduled|hospitali[sz]ed|detained|displaced|vaccinated|insured|covered|subscribed|infected|affected|involved|included|excluded|attached|connected|engaged|exposed|estimated|projected|adjusted|weighted|combined|authori[sz]ed|permitted|licen[sc]ed|retired|married|aged|based|related|limited|advanced|detailed|unpaid|unfilled|unsold|unused|unclaimed|unresolved)$/;
var EVENT_IRREGULAR=/^(sold|sent|paid|built|made|given|taken|spent|caught|bought|brought|found|written|drawn|won|lost|sown|grown|flown|driven|eaten|drunk|shot|cut|run|read|fed|led|met)$/;
/* the plain past of a verb of doing: with a particle ("Went out", "Got back") or after a noun ("Letters went") it names something that happened */
var EVENT_PAST=/^(came|went|got|took|gave|ran|flew|drove|rode|swam|sang|saw|ate|drank|wrote|drew|threw|broke|stole|spoke|chose|told|lent|bought|brought|caught|taught|found|won)$/;
function eventTail(b){
  var w=String(b).replace(/[^a-z ]+/g," ").trim().split(/\s+/),tail="";if(w.length>1&&/^(out|in|up|off|away|back|down|over|through)$/.test(w[w.length-1]))tail=" "+w.pop();
  var last=w[w.length-1]||"";if(STATE_PARTICIPLE.test(last))return null;
  return (/^[a-z]{3,}ed$/.test(last)&&!NOT_PARTICIPLE.test(last))||(w.length>1&&EVENT_IRREGULAR.test(last))||(EVENT_PAST.test(last)&&(tail||w.length>1))?last+tail:null;
}
var AVGISH=/price|rate|score|rating|\bage\b|days|avg|average|mean|pct|percent|ratio|margin|temp|duration|time|length|height|speed|index|rank|level|stars|points|marks|grade|share|\bper\b|hours|minutes|years|months|weeks/;
/* words for a reading of a condition, a price, a mark or an average: such numbers are compared, never added */
/* how long a contract runs, how wide a room is, how far the station is: a property of the row, in a unit of time or length */
var LASTS=/\b(term|contract|notice|warranty|guarantee|tenancy|lease|lead time|turnaround|(?:walk|drive|distance|miles) (?:to|from)|height|width|depth|thickness|diameter|dbh|girth|circumference|radius|altitude|elevation)\b/,
  LASTS_IN=/\((?:months?|mths?|years?|yrs?|weeks?|wks?|days?|min(?:ute)?s?|hours?|hrs?|m|cm|mm|km|miles?|ft|feet|in|inch(?:es)?|metres?|meters?)\)|[ _](?:months|years|weeks|days|mins?|minutes|cm|mm|km|miles|ft|m)\s*$/i;
var INTENSIVE=/\b(pm ?\d+(?:\.\d+)?|no2|nox|so2|o3|co2|aqi|ppm|ppb|ozone|dust|smoke|nitrates?|phosphates?|chlorine|alkalinity|decibels?|lux|climb|ascent|gradient|temp|temps|temperature|humidity|pressure|ph|acidity|salinity|conductivity|turbidity|moisture|density|concentration|clarity|brightness|noise|loudness|speed|velocity|pace|pulse|heart rate|bpm|systolic|diastolic|bmi|iq|score|scores|rating|ratings|mark|marks|grade|grades|gpa|stars|rank|ranking|position|percentile|index|ratio|rate|rates|price|prices|fare|fares|wage|wages|tariff|efficiency|utili[sz]ation|satisfaction|nps|age|latitude|longitude|lat|lon|lng|angle|slope|bearing|voltage|frequency|latency|handicap|odds|probability|average|avg|mean|median|typical|percent|percentage|pct|share|proportion|max|maximum|minimum|peak|highest|lowest|fastest|slowest|longest|shortest|slump|strength|avge|ave|economy|strike rate|sr|hardness|viscosity|purity|brix|abv|gravity|voltage|temper|hba1c|glucose|cholesterol|spo2|oxygen|p\d{2}|sys|dia|every|interval|tare|bmr|fev1|inr|egfr|crp|ct|cq|od\d*|absorbance|gain|snr|rssi|kd|octane)\b|^min\b|%|\b(0|1)\s?(?:-|\u2013|to)\s?(?:3|4|5|6|7|9|10|20|100)\b|\/\s?(?:5|10|20|25|50|100)\)?\s*$|\bout of (?:5|10|20|25|50|100)\b/;
/* the size of a thing: a property of it, compared from thing to thing */
var PHYSICAL=/\b(weight|height|length|width|breadth|depth|thickness|diameter|radius|circumference|girth|altitude|elevation|wingspan|wing|dbh|bore|gauge|tall|size)\b/;
/* small lengths measure one thing at a time, unless they measure rain or something cut to length */
var SMALL_LENGTH=/^(mm|cm|in|inches|\u00b5m|um|micron|microns)$/,LENGTH_ADDS=/\b(rain|rainfall|precip|precipitation|snow|snowfall|cut|laid|dug|planted|used|sold|total)\b/;
/* units that measure a condition rather than an amount, at the end of a header or in brackets */
var INTENSIVE_UNIT=/^(\u00b0\s?[cfk]?|deg(?:rees)?\.?\s?[cfk]?|celsius|fahrenheit|ph|pp[mbt]|ntu|psi|bar|k?pa|hpa|mbar|mmhg|dba?|lux|rpm|bpm|k?hz|mhz|k?v|kva|mph|km\s?\/\s?h|kph|knots?|ms|msec|m\s?\/\s?s|volts?|amps?|mv|ohms?|%|[a-z\u00b5\u03bc\u00a3$\u20ac]+\d?\s?(?:\/|per)\s?[a-z0-9 ]+)$/i;
var TOTAL_HEAD=/^(?:(?:grand|overall|annual|yearly|monthly|weekly|daily|combined|(?:19|20)\d\d) )?totals?(?: (?:19|20)\d\d)?$/,
  SCORED=/\b(person|people|names?|pupil|student|learner|child|player|team|club|squad|side|house|school|competitor|contestant|candidate|applicant|driver|rider|runner|swimmer|climber|archer|golfer|bowler|crew|pair|couple|entrant|entry|plan|option|model|make|quote|offer|supplier|builder|contractor|bidder|tender|tenderer|provider|package|venue|hotel|tariff|car|phone|laptop|flat|property|test|exam|paper|subject|measure|metric|answer|question|recipe|dish|judge|athlete|participant|finisher|racer|skater|gymnast|dancer|singer|act|horse|dog|boat|yacht)$/;
var EFFORT=/^(?:total |actual |no of |number of )?(hours?|hrs|minutes|mins|miles|kms?|kilomet(?:er|re)s|laps|lengths|pages|reps)$/;
/* time that was spent or booked is an amount; time something took is a reading */
var TIME_SPENT=/\b(days|hours|hrs|minutes|mins|nights|shifts|sessions)\s+(worked|absent|lost|booked|used|taken|sold|played|logged|spent|hired|rented|charged|billed|off|sick|stayed|volunteered|trained|taught|flown|run|driven|open)\b|\b(absence|sick|leave|working|training|machine|labou?r|staff|volunteer|overtime|contact|teaching|flying|driving|paid|billable)\s+(days|hours|hrs|minutes|mins)\b|\b(overtime|man hours|person hours)\b/;
var TIME_TAKEN=/\b(time|duration|minutes|mins|hours|hrs|days|weeks|secs?|seconds)\b.*\b(wait|waiting|queue|open|overdue|outstanding|in stock|to|since|late|early|delay|taken|between|until|elapsed)\b|\b(wait|waiting|queue|response|turnaround|lead|travel|journey|cycle|delivery|finish|race|lap|delay|elapsed)\s+(time|times|minutes|mins|hours|days|secs?|seconds)\b|^(time|duration)( taken)?$|\btime taken\b/;
function unitTail(name){var m=/\(([^)]{1,14})\)\s*$/.exec(name);if(m)return m[1].trim();var p=String(name).trim().split(/[\s_]+/);return p.length>1?p[p.length-1]:""}
/* "New members", "Members joined", "Stock sold": a level's noun with what happened to it counts the event */
function eventOf(b){var et=eventTail(b);if(et&&META_PARTICIPLE.test(et.split(" ")[0]))et=null;if(et)return et;var m=/^(new|extra|additional|added|gained|lost|removed)\b/.exec(b);if(m)return m[0];m=/\b(joined|joining|leaving|starters|joiners|leavers|arrivals|departures|admissions|discharges|births|deaths|sales|purchases|receipts|deliveries|issues|movements?)$/.exec(b);return m?m[0]:null}
function countNoun(b){var w=b.replace(/\([^)]*\)/g," ").replace(/[^a-z ]+/g," ").trim().split(/\s+/),l=w[w.length-1]||"";return (/[a-z]{2,}[^su]s$/.test(l)||/^(children|people|men|women|sheep|geese|mice)$/.test(l))&&!/(?:[a-z]ics|maths)$/.test(l)&&!INTENSIVE.test(b)?l:null}
var SCORES_OF=/^(\d{1,3}s|[a-z]*(fifties|hundreds|sixes|fours|threes|twos|aces|birdies))$/;
/* a level when a column is headed so; in a sentence about the sheet these words mean too little */
var LEVEL_HEAD=/\b(empty|void|voids|alive|free|let)\b|\bfree$/;
/* a true level of these drifts from one date to the next; a column that jumps about under such a name counts visits by them */
var WHO_LEVEL=/\b(members?|subscribers?|population|assets|stock|inventory|balance)\b/;
function classify(c,env){
  var rs,u=unitOf(c),b=norm(u.bare||c.name),full=norm(c.name),ev=[],kind=null,alt=null,status="inferred",m,shape=null,viaAgg=false,dated=env.panel||env.series,extra={},I=env.ids||{role:{},derived:{},ratio:{}};
  function hit(rx){var x=rx.exec(b);return x?x[0]:null}
  function unclear(text){kind="ambiguous";status=dated||env.events?"unresolved":"inferred";ev.push(text);alt="balance";
    var rs=env.running?env.running(c):null;if(rs){shape="running";alt="cumulative";ev.push("it rises in "+rs.up+" of "+rs.steps+" steps and each reading is many times the change between readings, as a running total would be")}}
  /* dated entries that start each time from about where the last one ended behave as a level, whatever the header */
  function drifts(){if(!env.events||c.type==="currency")return false;if(env.running&&env.running(c))return true;var j=env.jumps?env.jumps(c):null;return !!(j&&j.steps>=8&&j.ratio<=.6)}
  function done(){return {kind:kind,status:status,evidence:ev,alt:alt,unit:u,shape:shape,viaAgg:viaAgg,ratioOf:extra.ratioOf||null,property:!!extra.property,unsaid:!!extra.unsaid,generic:!!extra.generic,captioned:!!extra.captioned,capBy:extra.capBy||null,capName:extra.capName||null,fixedEach:!!extra.fixedEach,product:extra.product||null,option:!!extra.option}}
  /* a bare "Value" takes its name from the tab or the title that says what the figures are ("Entries", "Loans by stop") */
  function named(t){var bits=String(t).split(/\s+[-\u2013\u2014|]\s+|:\s+|;\s+/),hit=bits.filter(function(x){var n=norm(x);return RX.balance.test(n)||INTENSIVE.test(n)||LIVING_WEIGHT.test(n)||RX.flow.test(n.replace(FLOW_WEAK," "))})[0];if(bits.length>1&&!hit)return;var w=(hit||bits[0]).replace(/\s*%\s*$/,"").replace(/\s*\([^)]*\)/g,"").replace(/\s+(?:by|per|at each|in each|for each|at|on|in|for|from|to|,|-|\u2013)\s+.*$/i,"").trim();if(w&&w.split(/\s+/).length<=5&&!/\d{4}/.test(w)&&!RX.generic.test(norm(w))){extra.capName=w;extra.capBy=t}}
  function reading(text,prop){kind="rate";alt=null;ev.push(text);if(prop)extra.property=true}
  if(env.each&&env.hasTime&&/\b(fees?|salary|salaries|rent|pay|wages?|subscription|premium|charge|rate|allowance|income|costs?|payment|price|contribution|membership|pension)\b/.test(b)&&(m=/\b(monthly|annual|yearly|weekly|daily|hourly|quarterly|per (?:month|year|week|day|hour|annum|quarter)|pcm|pw|pa|p\/a|salary|salaries)\b/.exec(norm(c.name)))){reading("\u201c"+m[1]+"\u201d says it comes round again: it belongs to each "+(env.thing||"row")+" and is never added across the dates on the sheet",true);return done()}
  if(env.each&&(c.type==="currency"||c.type==="number")&&(m=/\b(hammer(?: price)?|sale price|sold price|sold for|price paid|purchase price|price achieved|winning bid|final bid)\b/.exec(b))){kind="flow";ev.push("\u201c"+m[1]+"\u201d is what changed hands for each "+(env.thing||"row")+", so the rows add up");alt="rate";return done()}
  if(env.statement&&dated&&RX.generic.test(b)){kind="flow";ev.push("the lines are a statement of what came in and what went out, and the sheet\u2019s own sums run across them");alt="balance";return done()}
  if(c.tally){kind="flow";ev.push("\u201c"+c.name+"\u201d stands beside a list of names, so it says how many there are of each");alt="separate";return done()}
  if(env.metrics&&c.type!=="percent"){reading("each row is a different measure (\u201c"+env.metrics+"\u201d), so the column is never added up");return done()}
  if(env.options&&env.options.cols.indexOf(c.name)>=0){reading("the rows are things to choose between, so the column is compared and never added up");extra.option=true;return done()}
  if(c.pair&&c.pairKind==="reading"){reading("each cell holds two numbers that are read together");return done()}
  if(c.pair&&c.pairKind==="score"){kind="flow";ev.push("it is one side of a score");return done()}
  if((m=RX.offset.exec(String(c.name)))){kind="offset";ev.push("the header measures "+m[2].toLowerCase()+" "+m[3].toLowerCase()+" "+m[4]);return {kind:kind,status:status,evidence:ev,alt:null,unit:u,offset:{subject:m[1].trim(),unit:m[2].toLowerCase().replace(/s$/,""),rel:m[3].toLowerCase(),ref:m[4].trim()}}}
  /* arithmetic the sheet keeps comes before any word: a balance that moves by the amounts beside it is a balance whatever it is called */
  var role=I.role[c.name];
  if(role){kind=role.role==="level"?"balance":role.role==="running"?"cumulative":"flow";ev.push(role.text);alt=kind==="flow"?"balance":"flow";return done()}
  if(I.product&&I.product[c.name]&&!RX.balance.test(b)&&!RX.plan.test(b)&&!RX.cumulative.test(b)){kind="flow";ev.push(I.product[c.name].text);alt="balance";extra.product=I.product[c.name];return done()}
  if(I.factor&&I.factor[c.name]&&!RX.balance.test(b)&&!RX.plan.test(b)&&!INTENSIVE.test(full)&&!(LASTS.test(full)&&LASTS_IN.test(c.name))){kind="flow";ev.push(I.factor[c.name].text);alt="balance";return done()}
  if(I.ratio[c.name]){extra.ratioOf=I.ratio[c.name];reading(I.ratio[c.name].text+", so it is weighted by "+"\u201c"+I.ratio[c.name].den+"\u201d and never averaged as it stands");return done()}
  var tail=unitTail(c.name),adds=env.authorAdds&&env.authorAdds(c.name);
  if(dated&&/^(ticket |bus |ferry |train )?fares( taken)?$/.test(b)&&(c.type==="currency"||u.kind==="currency")){kind="flow";ev.push("the header says \u201cfares\u201d, and each "+(env.unit||"date")+" has one figure, so it is what was taken in fares");alt="rate";return done()}
  function capSays(t){return env.tab===t?"the tab is called \u201c"+t+"\u201d":"a note on the sheet says \u201c"+t+"\u201d"}
  /* "Blackmere", "Cold Edge" on a tab called "Percent full": the header names the thing, the title says what the numbers are */
  function byCaption(){var r=null;env.captions.some(function(t){var n=norm(t),y;if(!/[a-z]/.test(n)||n.split(" ").length>9)return false;
      if(RX.balance.test(n)&&!eventTail(n))r=["balance",capSays(t),t];else if(INTENSIVE.test(n)||LIVING_WEIGHT.test(n))r=["rate",capSays(t)+", which is a reading or a rate",t];else if((y=RX.flow.exec(n.replace(FLOW_WEAK," ").replace(UNIT_ONLY," "))))r=["flow",capSays(t),t];return !!r});return r}
  if(dated&&!adds&&c.type==="number"&&c.stats&&c.stats.n>=20&&c.stats.min===0&&c.stats.max===1&&onesOnly(c)){kind="flow";ev.push("every figure is 1 or 0, a mark for each "+(env.thing&&env.thing!=="row"?env.thing:"row")+" on each "+(env.unit||"date")+", so the ones are counted");alt="balance"}
  else if(RX.generic.test(b)){
    var cap=env.captions.filter(function(t){return RX.balance.test(norm(t))}),fcap=cap.length?null:env.captions.map(function(t){var y=RX.flow.exec(norm(t).replace(FLOW_WEAK," "));return y?{t:t,w:y[0]}:null}).filter(Boolean)[0],icap=cap.length?null:env.captions.filter(function(t){return INTENSIVE.test(norm(t))})[0];
    var body=env.captions.filter(function(t){return LIVING_WEIGHT.test(norm(t))})[0];
    if(c.type==="percent"||u.percent)reading("the figures are percentages, which are compared and never added");
    else if(body){reading(capSays(body)+", which are readings");named(body)}
    else if(dated&&!adds&&METERED(u)&&env.running&&(rs=env.running(c))&&rs.down===0&&rs.steps>=6&&rs.med<=.12){kind="cumulative";ev.push("it rises at every one of "+rs.steps+" steps, each a small part of the reading itself, as a meter does");alt="flow"}
    else if(dated&&!adds&&env.running&&env.captions.some(function(t){return DIAL.test(norm(t))})&&(rs=env.running(c))&&rs.down===0&&rs.steps>=4){kind="cumulative";ev.push(capSays(env.captions.filter(function(t){return DIAL.test(norm(t))})[0])+", and the readings never go down, as on a meter");alt="flow"}
    else if(cap.length){kind="balance";ev.push(capSays(cap[0]));alt="flow";named(cap[0])}
    else if(icap){reading(capSays(icap)+", which is a reading or a rate");named(icap)}
    else if(adds){kind="flow";ev.push(adds);alt="balance"}
    else if(env.rowSays&&dated){kind="flow";ev.push("the rows are named for amounts of a period (\u201c"+env.rowSays.hit.join("\u201d, \u201c")+"\u201d)");alt="balance"}
    else if(fcap){kind="flow";ev.push(capSays(fcap.t));alt="balance";named(fcap.t)}
    /* "2019 t", "2020 t": a weight, a volume or an energy that jumps from period to period was made or used afresh in each */
    else if(dated&&(u.kind==="quantity"||u.kind==="energy"||/^(t|tonnes?|kg|kwh|mwh|litres?)$/i.test((/\(([^)]+)\)\s*$/.exec(c.name)||["",""])[1]))&&env.jumps&&(rs=env.jumps(c))&&rs.steps>=10&&rs.ratio>=.9){kind="flow";ev.push("it is a measured amount for each "+(env.unit||"date")+", and the values jump about from one to the next, as what is made or used does");alt="balance"}
    else if(env.each&&!dated&&/^values?$/.test(b)&&!(c.stats&&c.stats.min<0)){kind="flow";ev.push("each row is a "+(env.thing&&env.thing!=="row"?env.thing:"record")+" of its own, and the header gives its value");alt="balance"}
    else{unclear("the header \u201c"+c.name+"\u201d does not say whether the numbers can be added");extra.generic=c.type!=="currency"&&!c.unit}
  }
  else if(SCORES_OF.test(full)){kind="flow";ev.push("the header names a kind of score, and each row counts how many");alt="balance"}
  else if(dated&&!adds&&!I.derived[c.name]&&c.type!=="currency"&&u.kind!=="currency"&&/\btotal$/.test(b)&&/\b(list|members?|membership|subs|subscribers?|followers?|contacts?|users?|customers?|accounts?|readers|fans|people|population|stock|inventory|fleet|herd|flock|staff)\b/.test(b)){kind="balance";ev.push("the header says how many there are in all (\u201c"+c.name+"\u201d), which is a level on each date");alt="flow"}
  else if(/\btotal$/.test(b)&&c.type!=="currency"&&u.kind!=="currency"&&dated&&!adds&&env.running&&(rs=env.running(c))&&rs.down===0&&rs.steps>=6&&rs.med<=.1){kind="cumulative";ev.push("the header says \u201ctotal\u201d and it rises at every one of "+rs.steps+" steps, each a small part of the reading itself");alt="balance"}
  else if(/\btotal$/.test(b)&&c.type!=="currency"&&u.kind!=="currency"&&dated&&!adds&&!I.derived[c.name]&&env.jumps&&(rs=env.jumps(c))&&rs.steps>=8&&rs.ratio<=.3){kind="balance";ev.push("the header says \u201ctotal\u201d and the values drift from one "+(env.unit||"date")+" to the next, as a level does");alt="flow"}
  /* consumption that only ever climbs, reading after reading, is a meter: an amount used afresh each time would fall now and then */
  else if(env.running&&(u.kind==="energy"||/^(m\u00b3|L|ml|km|mi|m|kWh|MWh|Wh|m3|litres?|liters?|gallons?|gal|miles?|hours?|hrs)$/i.test(u.label||""))&&!eventTail(b)&&!adds&&(rs=env.running(c))&&rs.down===0&&rs.steps>=6&&rs.med<=.12){kind="cumulative";ev.push("it rises at every one of "+rs.steps+" steps, each a small part of the reading itself, as a meter does");alt="flow"}
  else if((m=hit(RX.cumulative))&&/\b(budget|budgeted|plan|planned|target|forecast)\b/.test(b)){kind="plan";ev.push("the header says \u201c"+/\b(budget|budgeted|plan|planned|target|forecast)\b/.exec(b)[0]+"\u201d")}
  else if(m&&!dated&&!env.events&&/to date|so far|ytd/.test(m)){kind="flow";ev.push("the header says \u201c"+m+"\u201d: it is the amount so far for each "+(env.entity||"row")+", so the rows add up");alt="balance"}
  else if(m){kind="cumulative";ev.push("the header says \u201c"+m+"\u201d");alt="flow"}
  /* "counter", "clock" or "dial" alone could be many things; with readings that only climb, and by a small part of themselves, it is a running total */
  else if(env.running&&(m=hit(RX.cumWeak))&&(rs=env.running(c))){kind="cumulative";ev.push("the header says \u201c"+m+"\u201d");ev.push("it rises in "+rs.up+" of "+rs.steps+" steps, each a small part of the reading itself");alt="flow"}
  else if(u.kind==="power"){kind="power";ev.push("the unit "+u.label+" is a rate of energy, so readings are averaged or converted, never added as they stand");alt="flow"}
  else if(c.type==="percent"){kind="rate";ev.push("the values are percentages");alt=null}
  /* "Hours", "Miles" on its own beside a date: what was done that day. A meter or a running total never goes down; this does */
  else if(dated&&!adds&&c.type==="number"&&EFFORT.test(full)&&!env.snapshots&&env.falls&&env.falls(c)){kind="flow";ev.push("\u201c"+c.name+"\u201d is written afresh for each "+(env.unit||"date")+" and goes down as well as up, so it is what was done each time, not a meter or a running total");alt="balance"}
  else if((m=TIME_SPENT.exec(full))){kind="flow";ev.push("the header says \u201c"+m[0]+"\u201d, time that was spent");alt="rate"}
  else if((m=TIME_TAKEN.exec(full)))reading("the header says \u201c"+m[0]+"\u201d, how long something took");
  else if(/^[a-z\u00a3$\u20ac]{1,4}\s?\/\s?[a-z0-9]{1,6}$/i.test(String(c.name).trim()))reading("the header \u201c"+c.name+"\u201d is one unit per another, so it is a rate or a price");
  else if(tail&&SMALL_LENGTH.test(norm(tail))&&norm(tail)!==full&&!LENGTH_ADDS.test(full)&&(norm(tail)!=="in"||/\)\s*$/.test(c.name)||PHYSICAL.test(full)))reading("the unit \u201c"+tail+"\u201d measures the size of one thing at a time, so readings are compared, not added",true);
  else if(norm(tail)==="g"&&/\b(wt|weight|mass)\b/.test(full))reading("a weight in grams is a property of one thing, compared rather than added",true);
  else if(tail&&INTENSIVE_UNIT.test(tail)&&norm(tail)!==full)reading("the unit \u201c"+tail+"\u201d measures a condition or a rate, not an amount");
  else if(!adds&&(m=/\b(unit cost|unit price|(?:cost|price) (?:each|per unit|per item)|sleep)\b/.exec(full)))reading(m[1]==="sleep"?"a night\u2019s sleep is compared with other nights, not added up":"the header says \u201c"+m[0]+"\u201d, what one of them costs, so it is compared and never added");
  else if((m=INTENSIVE.exec(full))&&!(m[0]==="share"&&c.type==="currency")&&!/\blate marks?\b/.test(full))reading("the header says \u201c"+m[0]+"\u201d, which is compared, never added");
  else if(c.type==="number"&&(m=LASTS.exec(full))&&(LASTS_IN.test(c.name)))reading("\u201c"+m[0]+"\u201d describes each row, so it is compared and never added");
  else if(!dated&&c.type==="number"&&SIZE_HEAD.test(full))reading("the header gives the size of one "+SIZE_HEAD.exec(full)[1]+", which is compared, never added",true);
  else if(/\brequests$/.test(b)&&c.type!=="currency"&&u.kind!=="currency"&&!/\b(open|pending|outstanding|unanswered|waiting)\b/.test(b)){kind="flow";ev.push("the header counts requests, and each one was made once");alt="balance"}
  else if((m=hit(RX.pending))){kind="pending";ev.push("the header says \u201c"+m+"\u201d")}
  else if((m=hit(RX.commit))){kind="commit";ev.push("the header says \u201c"+m+"\u201d")}
  else if((m=hit(RX.plan))){kind="plan";ev.push("the header says \u201c"+m+"\u201d")}
  else if(env.entity&&env.planned&&/^(actuals?|achieved|outturn|delivered|reached|made)$/.test(b)&&u.code===env.planned.code){kind="flow";ev.push("it is set against \u201c"+env.planned.name+"\u201d in every row");alt="rate"}
  else if((m=hit(RX.balance)||(LEVEL_HEAD.test(b)&&!/\bfree (tickets?|entry|places?|meals?|samples?|gifts?|of charge)\b/.test(b)?hit(LEVEL_HEAD):null))){var evt=eventOf(b);
    var jw=WHO_LEVEL.test(m)&&dated&&env.jumps?env.jumps(c):null;
    if(!evt&&jw&&jw.steps>=20&&jw.ratio>=1.1&&(jw.spread>=.25||jw.ratio>=1.5&&jw.spread>=.1)){kind="flow";ev.push("the values jump about from "+(env.unit||"date")+" to "+(env.unit||"date")+", so they count what "+m+" did each time; a level of "+m+" would drift");alt="balance"}
    else if(evt&&!/\b(on|at|in) (hand|stock|store|the books)\b/.test(b)){kind="flow";ev.push("the header says \u201c"+evt+"\u201d, something that happened");alt="balance"}
    else{kind="balance";ev.push("the header says \u201c"+m+"\u201d");alt="flow";
    env.captions.forEach(function(t){if(RX.balance.test(norm(t))&&ev.length<2)ev.push("a note on the sheet says \u201c"+t+"\u201d")})}}
  else if(dated&&env.fixed&&c.type!=="currency"&&env.fixed(c)){kind="balance";ev.push("it is the same on every date for each "+(env.thing||"row"));alt="flow";extra.fixedEach=true}
  else if(dated&&/\bweight\b/.test(full)&&!adds&&!eventOf(b)&&env.series&&c.stats&&c.stats.min>0&&(c.stats.max-c.stats.min)<=.2*c.stats.max&&env.jumps&&(rs=env.jumps(c))&&rs.ratio<=.7)reading("it drifts within a narrow band from one "+(env.unit||"date")+" to the next, as the weight of one body does",true);
  else if((m=PHYSICAL.exec(full))&&!adds&&!eventOf(b)&&(env.entity||(dated&&!/\bweight\b/.test(m[0]))||!/\b(weight|length|size)\b/.test(m[0])))reading("the header says \u201c"+m[0]+"\u201d, a property of each "+(env.entity||"row")+" that is compared, not added",true);
  else if(c.agg==="avg"&&env.entity&&!(dated&&env.snapshots)&&c.type==="number"&&!c.level&&!AVGISH.test(b)&&/[a-z]{3,}[^s]s$/.test(b)&&!/(ics|maths)$/.test(b)){kind="flow";ev.push("the header counts things and each row is one "+env.entity+", so the counts add up");alt="rate"}
  else if((c.agg==="avg"||c.agg==="wavg")&&!(hit(RX.flow)&&!c.level&&!AVGISH.test(b))&&!(!c.level&&c.type==="number"&&(countNoun(b)||/^(no|w|d|l|p|n)$/.test(b))&&!EA.stats.AVG_HINT.test(EA.stats.hintName(c.name)))){kind="rate";var cb=c.type==="number"&&!c.unit?byCaption():null;if(cb&&cb[0]==="rate"){ev.push("the header names a thing, and "+cb[1]);extra.captioned=true;extra.capBy=cb[2]}else{viaAgg=true;ev.push("the header reads as a level or a rate, so it is averaged")}}
  else if((m=hit(RX.flow))){
    /* a verb of activity or an event noun is evidence; a bare quantity noun is not, once rows are dated */
    var strong=RX.flow.exec(b.replace(FLOW_WEAK," "));
    /* Readings that only ever climb, each by a small part of itself, behave as a running total whatever count noun heads the column ("clicks").
       A header that says what was done in the period ("Pages printed") or an amount of money settles it the other way; otherwise the reader is asked. */
    if((dated||env.events)&&env.running&&c.type!=="currency"&&u.kind!=="currency"&&!eventTail(b)&&!adds&&(rs=env.running(c))&&rs.med<=.1&&rs.maxDown<=1&&(rs.down===0||rs.steps>=10)){kind="ambiguous";status="unresolved";shape="running";alt="cumulative";
      ev.push("the header \u201c"+c.name+"\u201d names a quantity, not whether it is counted afresh each time");ev.push("it rises in "+rs.up+" of "+rs.steps+" steps and each reading is many times the change between readings, as a running total would be")}
    else if(dated&&!adds&&strong&&/^(raised|collected|donated|pledged|banked|saved)$/.test(b)&&env.rises&&(rs=env.rises(c))>=6){kind="ambiguous";status="unresolved";shape="running";alt="cumulative";ev.push("the header \u201c"+c.name+"\u201d does not say whether each figure is for that "+(env.unit||"date")+" alone or the total so far");ev.push("it is higher at every one of "+rs+" steps, as a total so far would be")}
    else if(strong||(!dated&&!drifts())){var did=dated?eventTail(b):null;if(did&&META_PARTICIPLE.test(did.split(" ")[0]))did=null;kind="flow";ev.push(did?"the header says \u201c"+did+"\u201d, something that happened during each period":"the header says \u201c"+(strong?strong[0]:m)+"\u201d");alt="balance"}
    else if(adds){kind="flow";ev.push(adds);alt="balance"}
    else{var j1=env.jumps?env.jumps(c):null;
      /* "hours", "tickets", "quantity": where the values jump about from date to date they were counted afresh each time; a level would drift from one date to the next */
      if(env.snapshots&&/^(count|counts|number|no|qty|quantity|amount|units)$/.test(m))unclear("the header \u201c"+c.name+"\u201d names an amount, and it was taken on single days weeks apart, so it may be how many there were on each day");
      else if(j1&&(j1.ratio>=1.4||j1.steps>=20&&j1.ratio>=1)&&j1.spread>=.15){kind="flow";ev.push("the header names an amount (\u201c"+m+"\u201d) and the values jump about from "+(env.unit||"date")+" to "+(env.unit||"date")+", as activity does; a level would drift");alt="balance"}
      else unclear("the header \u201c"+c.name+"\u201d names a quantity, not whether it was counted on each date or during each period"+(j1&&j1.ratio<=.7?", and the values drift from one date to the next, as a level would":""))}}
  /* "Meals served", "Letters handed out": a noun followed by what was done to it names an event, which happens during a period.
     A state said the same way ("Staff employed", "Beds occupied") is a level, and a participle in front ("Estimated population") is only a modifier. */
  else if(dated&&(m=eventTail(b))){kind="flow";ev.push("the header says \u201c"+m+"\u201d, something that happened during each period");alt="balance"}
  else if(adds){kind="flow";ev.push(adds);alt="balance"}
  else if(dated){var j2=env.jumps?env.jumps(c):null;
    if(j2&&!(env.snapshots&&c.type!=="currency")&&(j2.steps>=20&&j2.ratio>=1&&j2.spread>=.2||j2.steps>=10&&j2.ratio>=1.4&&j2.spread>=.3)&&(u.kind==="quantity"||u.kind==="energy"||c.type==="currency"||u.kind==="currency"||countNoun(b))){kind="flow";ev.push("the values jump about from "+(env.unit||"date")+" to "+(env.unit||"date")+", as activity does; a level would drift from one to the next");alt="balance"}
    else if(c.type!=="currency"&&!c.unit&&(rs=byCaption())){kind=rs[0];ev.push("the header names a thing, and "+rs[1]);if(kind!=="rate")alt=kind==="flow"?"balance":"flow";extra.captioned=true;extra.capBy=rs[2]}
    else{unclear("the header \u201c"+c.name+"\u201d does not say whether the numbers can be added across dates"+(j2&&j2.ratio<=.7?", and the values drift from one date to the next, as a level would":""));extra.generic=c.type!=="currency"&&!c.unit&&!countNoun(b)}}
  else if(drifts())unclear("the header \u201c"+c.name+"\u201d does not say whether the numbers can be added, and each entry starts from about where the last one ended, as a level would");
  /* undated rows: money, counted things and measured amounts add up; a word that says none of these is compared, not totalled */
  else if((c.type==="currency"||u.kind==="currency")&&env.sized&&!hit(RX.flow))reading("it stands beside the size of one (\u201c"+env.sized+"\u201d), so it is what one costs, which is compared and never added",true);
  else if(c.type==="currency"||u.kind==="currency"){kind="flow";ev.push("each row is its own record, so amounts of money add up");alt="balance"}
  else if((m=countNoun(b))&&(c.ints||c.type!=="number")){kind="flow";ev.push("the header counts things (\u201c"+m+"\u201d) and each row is its own record, so the counts add up");alt="balance"}
  else if(env.entity&&!eventTail(b)&&/^(m|cm|mm|km|ft|in|mi|miles?|metres?|meters?|feet|inches|yards?)$/i.test(u.code||c.unit||"")){reading("a length in \u201c"+(u.label||c.unit)+"\u201d belongs to each "+env.entity+", so it is compared, not added",true);extra.unsaid=true;alt="flow"}
  else if(eventTail(b)||u.kind==="quantity"||u.kind==="energy"||c.unit){kind="flow";ev.push("each row is its own record, so amounts add up");alt="balance"}
  /* "Total" by region, by reason, by invoice: each row is a part of the whole. A person's total is a score as often as an amount, and rival offers are never added */
  else if(env.entity&&TOTAL_HEAD.test(b)&&!SCORED.test(norm(env.entity))){kind="flow";ev.push("the header says \u201c"+c.name+"\u201d and each row is one "+env.entity+", so the totals add up");alt="rate"}
  else if(env.entity){reading("the header \u201c"+c.name+"\u201d does not say that the numbers can be added, so each "+env.entity+" is compared with the others",true);extra.unsaid=true;alt="flow"}
  else{kind="flow";ev.push("each row is its own record, so amounts add up");alt="balance"}
  return done();
}

/* ---------------- relationships ---------------- */
function isCount(c){var v=c.values;for(var i=0;i<v.length;i++){var x=v[i];if(x!==x)continue;if(x<0||x!==Math.floor(x))return false}return true}
/* A part of a whole is named as a state of the same things: a bare state ("Paid", "In stock"), or the whole's own noun with a state added
   ("Orders shipped" of "Orders"). A header that brings its own noun ("Trucks loaded" beside "Meals served") counts something else. */
var STATE_WORD=/^(sold|sent|paid|unpaid|won|lost|kept|held|left|built|made|given|taken|seen|shown|done|begun|born|withdrawn|spent|met|caught|bought|brought|taught|found|gone|known|grown|drawn|written|broken|chosen|frozen|stolen|worn|torn|late|early|absent|present|overdue)$/;
var FUNC_WORD=/^(on|time|not|yet|fully|partly|still|already|never|no|of|the|a|number|count|total|in|who|that|were|was|and|up|out|off|away|back|down|over|through)$/;
var NOT_PARTICIPLE=/^(hundred|shed|sled|bed|red|shred|kindred|sacred|naked|wicked|hatred|speed|feed|seed|need|breed|weed|deed|greed|reed|bleed|steed)$/;
function nameWords(n){return norm(n).replace(/[^a-z0-9 ]+/g," ").split(/\s+/).filter(Boolean)}
function singular(w){return w.length>3&&/s$/.test(w)&&!/ss$/.test(w)?w.replace(/ies$/,"y").replace(/s$/,""):w}
function isState(w){return STATE_WORD.test(w)||EVENT_PAST.test(w)||(/^[a-z]{3,}ed$/.test(w)&&!NOT_PARTICIPLE.test(w))||RX.num.test(w)}
function partOf(a,b){
  var A=nameWords(a),B=nameWords(b).map(singular),states=A.filter(isState),nouns=A.filter(function(w){return !isState(w)&&!FUNC_WORD.test(w)});
  if(!states.length&&!RX.num.test(norm(a)))return 0;                                   /* a plain noun: it counts its own things */
  if(!nouns.length)return 3;                                                           /* a bare state: "Paid", "In stock", "Not yet paid" */
  if(nouns.every(function(w){return B.indexOf(singular(w))>=0}))return 3;              /* the whole's own noun, with a state added */
  return 0;
}
/* two bare headers that everyone reads as a part and its whole, however few the rows: places and booked, applied and accepted, booked and no-shows */
var WHOLE_HEAD=/^(?:total |no of |number of |available )?(places|seats|spaces|slots|beds|rooms|berths|capacity|applied|applications|applicants|booked|bookings|appointments|entries|entered|invited|ordered|planted|sown|laid|set|offered|issued|registered|eligible|sent out)(?: available| offered| on sale| received| made)?$/,
  PART_HEAD=/^(?:(?:tickets?|seats?|places?|spaces?|slots?|beds?|rooms?|berths?|appointments?) )?(?:no.?shows?|did not attend|dna|sold|booked|filled|taken|used|let|occupied|attended|came|turned up|arrived|accepted|offered|admitted|enrolled|appointed|hired|passed|finished|completed|returned|replied|responded|hatched|germinated|survived|came up|received|delivered|collected|cancell?ed|refused|rejected|declined|withdrawn)$/;
function bareHead(n){return norm(n).replace(/-/g," ").replace(/ (count|total|number|qty|quantity)$/,"").trim()}
function rateRelation(ms,env){
  var best=null,level=function(m){if(m.kind==="cumulative")return true;if(!env||!env.jumps)return false;if(env.running&&env.running(m.col))return true;var j=env.jumps(m.col);return !!(j&&j.steps>=8&&j.ratio<=.5)};
  ms.forEach(function(a){ms.forEach(function(b){
    if(a===b||a.unit.kind==="currency"||b.unit.kind==="currency")return;
    var still=!(env&&env.dated)&&PART_HEAD.test(bareHead(a.name))&&WHOLE_HEAD.test(bareHead(b.name));   /* undated: beds and beds occupied, as they stand */
    if(!(a.kind==="flow"||a.kind==="ambiguous"||a.viaAgg||a.unsaid||still&&a.kind==="balance")||!(b.kind==="flow"||b.kind==="ambiguous"||b.unsaid||still&&b.kind==="balance"))return;
    if(a.col.type==="percent"||b.col.type==="percent"||!isCount(a.col)||!isCount(b.col))return;
    var na=RX.num.test(norm(a.name)),db=RX.den.test(norm(b.name)),po=partOf(a.name,b.name),both=PART_HEAD.test(bareHead(a.name))&&WHOLE_HEAD.test(bareHead(b.name)),vocab=na&&db||both;if(!vocab&&!po)return;
    var le=0,lt=0,k=0,A=a.col.values,B=b.col.values;for(var i=0;i<A.length;i++){if(A[i]!==A[i]||B[i]!==B[i])continue;k++;if(A[i]<=B[i])le++;if(A[i]<B[i])lt++}
    if(!k||le<k||!lt||(!vocab&&k<4)||both&&!(na&&db)&&k<2)return;if(level(b)&&!level(a))return;
    if(ms.some(function(c){if(c===a||c===b||!RX.den.test(norm(c.name))||c.unit.kind==="currency"||c.col.type!=="number"||!isCount(c.col)||c.ratioOf)return false;var C=c.col.values,n=0,up=0,dn=0;for(var i=0;i<C.length;i++){if(C[i]!==C[i]||A[i]!==A[i]||B[i]!==B[i])continue;n++;if(C[i]<A[i]||C[i]>B[i])return false;if(C[i]>A[i])up++;if(C[i]<B[i])dn++}return n>=3&&up>=.8*n&&dn>=.8*n}))return;
    var score=(vocab?4:0)+po+(db?1:0);if(!best||score>best.score)best={type:"rate",num:a.name,den:b.name,score:score,status:"inferred",clue:"\u201c"+a.name+"\u201d never exceeds \u201c"+b.name+"\u201d in any row"};
  })});
  return best;
}
/* Steps that people or things pass through: three or more counts in order, each named as a state ("Sent", "Delivered", "Opened"), each holding
   no more than the one before it in every row. An outcome that means leaving ("Declined", "Bounced") is not a further step. */
var LEFT_OUT=/\b(declin|defer|reject|fail|lost|cancel|refus|absent|late|overdue|return|refund|bounc|unsub|damag|spoil|wast|miss|no.?show|drop|withdr|expired|unpaid|unsold|not )/;
function stepsRelation(ms,derived){
  var ok=function(m){return m.unit.kind!=="currency"&&m.col.type==="number"&&m.kind!=="cumulative"&&m.kind!=="balance"&&isCount(m.col)&&!m.ratioOf},best=null;
  for(var i=0;i<ms.length;i++){if(!ok(ms[i])||LEFT_OUT.test(norm(ms[i].name)))continue;var run=[ms[i]];
    for(var j=i+1;j<ms.length&&ok(ms[j]);j++){var a=run[run.length-1].col.values,b=ms[j].col.values,le=0,lt=0,k=0,r;if(LEFT_OUT.test(norm(ms[j].name))||partOf(ms[j].name,run[0].name)<3&&partOf(ms[j].name,run[run.length-1].name)<3)break;
      for(r=0;r<a.length;r++){if(a[r]!==a[r]||b[r]!==b[r])continue;k++;if(b[r]<=a[r])le++;if(b[r]<a[r])lt++}
      if(k<3||le<k||lt<.5*k)break;run.push(ms[j])}
    if(run.length>=3&&(!best||run.length>best.length))best=run}
  if(!best)return null;var z=derived&&derived[best[0].name];if(z&&z.type==="sum")return null;      /* parts that add back up to the first column are a split of it, not steps */
  return {type:"steps",stages:best.map(function(m){return m.name}),status:"inferred",clue:"each of these "+best.length+" counts is no larger than the one before it in every row"};
}
/* Like columns: the parts of a column the sheet itself adds up, or several bare headers over dated rows that give no more clue than each other.
   Either way they are one question, not one each. */
var WHO_CAME=/^(adult|child|concession|conc|senior|student|junior|infant|toddler|teen|youth|pensioner|oap|member|non.?member|guest|famil(?:y|ie)|group|school|public|men|women|man|woman|boy|girl|male|female|local|visitor|under.?\d+|over.?\d+|\d+.?(?:to|-).?\d+)$/;
function q0(t){return "\u201c"+t+"\u201d"}
function families(sem,byName){
  var out=[],used={},D=sem.identities.derived,free=function(m){return m&&!used[m.name]&&m.col.type!=="percent"&&!m.ratioOf&&m.kind!=="cumulative"&&m.kind!=="rate"};
  Object.keys(D).forEach(function(zn){var d=D[zn];if(d.type!=="sum")return;var ps=d.of.map(function(o){return byName[o.name]}),z=byName[zn];
    if(!free(z)||!ps.every(free)||ps.every(function(m){return periodHead(m.name)}))return;var K=ps[0].kind;if(!ps.every(function(m){return m.kind===K})||!/^(flow|balance|ambiguous)$/.test(K))return;
    var said=norm(zn).replace(/\b(grand|sub)?-?totals?\b|\b(overall|combined|all|sum|of)\b/g," ").replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();
    out.push({type:"family",key:zn,cols:ps.map(function(m){return m.name}).sort(function(a,b){return order(a)-order(b)}),total:zn,name:said?zn.replace(/\b(grand|sub)?[- ]?totals?\b(\s+of)?/ig," ").replace(/\s+/g," ").trim()||zn:zn,said:said||null,dim:"column",kind:K,status:K==="ambiguous"?"unresolved":"inferred",evidence:[d.text]});
    used[zn]=1;ps.forEach(function(m){used[m.name]=1})});
  /* "Adults", "Children", "Members": the same visit counted by who came */
  var who=sem.measures.filter(function(m){return free(m)&&m.kind==="flow"&&m.unit.kind!=="currency"&&isCount(m.col)&&WHO_CAME.test(norm(m.name).replace(/s$/,"").replace(/^childre?n?$/,"child"))});
  if(who.length>=2&&who.some(function(m){return /^(adult|child|concession|senior|student|junior|infant|men|women|boy|girl|under|over)/.test(norm(m.name))})&&!who.some(function(m){return D[m.name]})){var wi=who.map(function(m){return sem.measures.indexOf(m)}),near=wi.every(function(x,i){return !i||x-wi[i-1]===1});
    if(near){out.push({type:"family",key:who[0].name,cols:who.map(function(m){return m.name}),total:null,name:"People",said:"people",people:true,dim:"kind",kind:"flow",status:"inferred",evidence:["the columns count the same visits by who came"]});who.forEach(function(m){used[m.name]=1})}}
  /* columns named for places or things on a tab called "Loans by stop": one count, spread sideways */
  var capd=sem.measures.filter(function(m){return m.captioned&&(free(m)&&/^(flow|balance)$/.test(m.kind)||m.kind==="rate"&&!used[m.name]&&m.col.type==="number")}),cs={};capd.forEach(function(m){cs[m.kind+"|"+m.capBy]=(cs[m.kind+"|"+m.capBy]||[]).concat([m])});
  Object.keys(cs).forEach(function(k){var g=cs[k],K=g[0].kind,t=g[0].capBy||"",i0,i1;if(g.length<3)return;i0=sem.measures.indexOf(g[0]);i1=sem.measures.indexOf(g[g.length-1]);
    /* a neighbour in the middle of the run that reads the same way belongs with it */
    g=sem.measures.slice(i0,i1+1).filter(function(m){return (K==="rate"?!used[m.name]&&!m.ratioOf:free(m))&&m.kind===K&&m.unit.code===capd[0].unit.code&&!m.product&&!D[m.name]});if(g.length!==i1-i0+1||g.some(function(m){return periodHead(m.name)}))return;
    var by=/^(.*?)\s+(?:by|per|at each|in each|for each)\s+(?:each\s+)?([a-z][a-z \-]{1,24})$/i.exec(t.trim()),what=(by?by[1]:t).replace(/\(.*?\)/g,"").trim();
    out.push({type:"family",key:g[0].name,cols:g.map(function(m){return m.name}),total:null,name:what||"Total",said:lcFirst(what)||null,dim:by?norm(by[2]).replace(/s$/,""):"column",kind:K,status:"inferred",evidence:["the tab or title "+q0(t)+" says what the "+g.length+" columns hold"]});g.forEach(function(m){used[m.name]=1})});
  if(sem.grain.kind==="series"){var am=sem.measures.filter(function(m){return free(m)&&m.kind==="ambiguous"&&m.generic&&!periodHead(m.name)&&!RX.generic.test(norm(m.name))}),shapes={};am.forEach(function(m){shapes[m.shape||""]=1});
    if(am.length>=3){var look=function(n){return String(n).trim().replace(/[A-Z]+/g,"A").replace(/[a-z]+/g,"a").replace(/\d+/g,"9").replace(/[+\-\u2212]/g,"+")},l0=look(am[0].name);if(am.every(function(m){return look(m.name)===l0}))sem.measures.forEach(function(m){if(am.indexOf(m)<0&&!used[m.name]&&m.kind==="rate"&&(m.viaAgg||m.unsaid||/^the header reads as a level or a rate/.test((m.evidence||[])[0]||""))&&!m.ratioOf&&m.col.type===am[0].col.type&&look(m.name)===l0){m.kind="ambiguous";m.status="unresolved";m.alt=am[0].alt;m.generic=true;m.viaAgg=m.unsaid=m.property=false;m.shape=am[0].shape;m.evidence=["the header \u201c"+m.name+"\u201d does not say whether the numbers can be added across dates"];am.push(m)}});
      am.sort(function(a,b){return sem.measures.indexOf(a)-sem.measures.indexOf(b)});var mids=am.map(function(m){var v=[];m.col.values.forEach(function(x){if(x===x)v.push(Math.abs(x))});v.sort(function(a,b){return a-b});return v.length?v[v.length>>1]:0}).filter(function(x){return x>0});if(mids.length&&Math.max.apply(null,mids)>60*Math.min.apply(null,mids))am=[]}
    if(am.length>=3&&Object.keys(shapes).length===1)out.push({type:"family",key:am[0].name,cols:am.map(function(m){return m.name}),total:null,name:"Figures",said:null,dim:"column",kind:"ambiguous",shape:am[0].shape,status:"unresolved",evidence:["the headers name "+am.length+" things, not what was counted for them"].concat(am[0].shape?am[0].evidence.slice(-1):[])})}
  return out;
  function order(n){for(var i=0;i<sem.measures.length;i++)if(sem.measures[i].name===n)return i;return 99}
}
/* A wide layout: one measure spread over columns named for periods ("Spring", "Summer"; "Jan", "Feb"; "Q1" to "Q4"; "2025", "2026"; "Week 1").
   The headers say when, not what, so the columns are added together only when a title or note on the sheet says they hold activity.
   With no such note, or one that marks a level, each column keeps its own page and no figure is formed across them. */
var SEASONS=/^(spring|summer|autumn|fall|winter)$/,WEEKDAYS=/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/;
function periodHead(name){
  var s=norm(name).replace(/[.']/g,"").trim();
  if(/^(fy ?)?(19|20)\d{2}$/.test(s))return "year";
  s=s.replace(/[ \-\/]*(19|20)\d{2}$/,"").replace(/ (term|season|session|half|quarter|period|shift)$/,"").trim();
  if(monthIndex(s)>=0)return "month";if(SEASONS.test(s))return "season";if(WEEKDAYS.test(s))return "weekday";
  if(/^q[1-4]$/.test(s)&&!EA.noQuarters)return "quarter";if(/^h[12]$/.test(s))return "half-year";
  var m=/^(week|wk|day|month|period|term|session|round|year|yr) ?#? ?\d{1,3}$/.exec(s);return m?(m[1]==="wk"?"week":m[1]==="yr"?"year":m[1]):null;
}
/* ---------------- the same thing on two or more occasions, a column for each ---------------- */
/* "Sales 2024", "Old price", "Weight before (kg)", "This year": the header holds a time and, beside it, what was measured. */
var MONTH_WORD="jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december",
  OCC_MONTH=new RegExp("(?:^|[^a-z])(("+MONTH_WORD+")\\.?(?:\\s*'?((?:19|20)\\d{2}|\\d{2}))?)(?![a-z0-9])","i"),
  OCC_YEAR=/(?:^|[^0-9a-z])((?:fy\s?)?((?:19|20)\d{2})(?:\s?[\/\u2013-]\s?(?:(?:19|20)\d{2}|\d{2}))?)(?![0-9a-z])/i,OCC_FY=/(?:^|[^a-z])(fy\s?(\d{2}))(?![0-9])/i,OCC_Q=/(?:^|[^a-z])(q([1-4])(?:\s*(?:fy)?\s*'?((?:19|20)\d{2}|\d{2}))?)(?![0-9a-z])/i,
  OCC_DAY=new RegExp("(?:^|[^a-z0-9])((\\d{1,2})(?:st|nd|rd|th)?\\s("+MONTH_WORD+")\\.?(?:\\s'?((?:19|20)\\d{2}|\\d{2}))?)(?![a-z0-9])","i"),
  OCC_N=/(?:^|[^a-z])((week|wk|day|round|term|wave|visit|test|attempt|session|exam|trial|month|year)\s?#?\s?(\d{1,2}))(?![0-9a-z])/i,
  OCC_WORD=/(?:^|[^a-z])((?:(last|previous|prior|this|current)\s+(year|month|week|quarter|season|term|period))|before|after|old|new|previous|prior|current|pre|post|then|now|initial|final|baseline|follow[ -]?up|original|revised)(?![a-z])/i,
  OCC_THEN=/^(before|old|previous|prior|pre|then|initial|baseline|original|last .*|previous .*|prior .*)$/i,OCC_BASE=/^(year|month|week|quarter|season|term|period|half|fy|session|day|in|for|the|of)?$/i;
function occasion(name){
  var s=" "+String(name).replace(/_+/g," ").replace(/([a-z])((?:19|20)\d{2})/g,"$1 $2").replace(/\s+/g," ").trim()+" ",unit="",m,o=null;
  s=s.replace(/\s*[\(\[]\s*([^)\]]*?)\s*[\)\]]\s*$/,function(all,x){if(OCC_YEAR.test(" "+x)||OCC_MONTH.test(" "+x)||/^(before|after|old|new|previous|current|pre|post)$/i.test(x))return " "+x+" ";unit=x;return " "});
  var yr=function(x){return x==null||x===""?0:+x<100?2000+ +x:+x};
  if((m=OCC_DAY.exec(s)))o={cls:"day",ord:372*yr(m[4])+31*monthIndex(m[3].toLowerCase())+ +m[2],when:m[1]};
  else if((m=OCC_MONTH.exec(s))){var y9=m[3];if(!y9){var e=OCC_YEAR.exec(s.replace(m[1]," "));if(e)y9=null}o={cls:"month",ord:12*yr(m[3])+monthIndex(m[2].toLowerCase()),when:m[1]};if(!m[3]&&OCC_YEAR.test(s.replace(m[1],"")))return null}
  else if(!EA.noQuarters&&(m=OCC_Q.exec(s)))o={cls:"quarter",ord:4*yr(m[3])+ +m[2],when:m[1]};
  else if((m=OCC_YEAR.exec(s)))o={cls:"year",ord:+m[2],when:m[1]};
  else if((m=OCC_FY.exec(s)))o={cls:"year",ord:2000+ +m[2],when:m[1]};
  else if((m=OCC_WORD.exec(s)))o={cls:"word",ord:OCC_THEN.test(m[1])?0:1,when:m[1]};
  else if((m=OCC_N.exec(s)))o={cls:"n:"+m[2].toLowerCase(),ord:+m[3],when:m[1]};
  if(!o)return null;
  var b=s.replace(o.when," ").replace(/\s+/g," ").trim().replace(/^[\s\-\u2013:,\/|]+|[\s\-\u2013:,\/|]+$/g,"").replace(/^(in|for|of|at|on|as at|as of|by)\s+/i,"").replace(/\s+(in|for|of|at|on|as at|as of|by)$/i,"").trim();
  o.when=o.when.trim();o.base=OCC_BASE.test(b)?"":b;o.unit=unit;return o;
}
function twiceRelations(sem){
  var fam={},out=[];
  sem.measures.forEach(function(m){if(/^(separate|offset|power)$/.test(m.kind)&&m.status!=="confirmed"||m.convertedFrom||m.inCurrencies||m.col.signsApart)return;var o=occasion(m.name);if(!o)return;
    var k=[o.cls,o.base.toLowerCase(),m.unit.code||o.unit.toLowerCase(),m.col.type].join("|");(fam[k]||(fam[k]=[])).push({m:m,o:o})});
  Object.keys(fam).forEach(function(k){
    var g=fam[k],o0=g[0].o,i;if(g.length<2||g.length>12)return;g.sort(function(x,y){return x.o.ord-y.o.ord});for(i=1;i<g.length;i++)if(g[i].o.ord===g[i-1].o.ord)return;
    if(/^n:/.test(o0.cls)&&g.length>=3&&g.every(function(x){return x.m.col.type==="percent"||x.m.percentage||x.m.unit&&x.m.unit.percent})){out.push({type:"curve",cols:g.map(function(x){return x.m.name}),when:g.map(function(x){return x.o.when}),status:"inferred",clue:g.length+" headers number the steps of one course, and the figures are percentages"});return}
    if(o0.cls==="word"&&g.length!==2||/^n:/.test(o0.cls)&&!o0.base&&g.length!==2)return;
    /* "new customers" and "old customers" are two kinds of customer, not one group counted twice */
    if(/^(old|new)$/i.test(g[0].o.when)&&g[0].m.col.ints&&g[0].m.col.type==="number"&&countNoun(o0.base.toLowerCase()))return;
    var ms=g.map(function(x){return x.m}),pct=ms.some(function(m){return m.col.type==="percent"||m.percentage||m.ratioOf}),sure=function(m){return /^(flow|plan|commit|pending)$/.test(m.kind)},open=function(m){return m.kind==="ambiguous"||m.unsaid||m.viaAgg},
      flat=!sem.time||sem.time.distinct.length<2,level=ms.every(function(m){return m.kind==="balance"}),reads=ms.some(function(m){return m.kind==="rate"&&!open(m)});
    var adds=pct||reads?"no":ms.every(sure)?"yes":ms.some(sure)&&ms.every(function(m){return sure(m)||open(m)})?"yes":level?(flat&&/^(entity|grid|record)$/.test(sem.grain.kind)?"yes":"no"):"if";
    out.push({type:"twice",key:(o0.base||"these figures")+" by "+(o0.cls==="word"?"occasion":o0.cls.replace(/^n:/,"")),cols:ms.map(function(m){return m.name}),when:g.map(function(x){return x.o.when}),base:o0.base,cls:o0.cls,adds:adds,status:"inferred",
      clue:ms.map(function(m){return "\u201c"+m.name+"\u201d"}).slice(0,3).join(", ")+(ms.length>3?" and "+(ms.length-3)+" more":"")+" name the same thing at different times"})});
  return out}
/* "Paid in" and "Paid out", "Opened" and "Closed": two directions of one movement, a column for each */
var DIRECTIONS=[[/^(paid |money |cash |stock |goods |amount |total )?in$/,/^(paid |money |cash |stock |goods |amount |total )?out$/,"came in","went out"],[/^credits?( amount)?$/,/^debits?( amount)?$/,"was credited","was debited"],[/^(deposits?|deposited)$/,/^(withdrawals?|withdrawn)$/,"was paid in","was taken out"],
  [/^(income|money in|takings|receipts|earnings)$/,/^(expenses?|expenditure|spending|outgoings|costs|payments|money out)$/,"came in","went out"],[/^(stock )?received$/,/^(stock )?(issued|used|dispatched|sent|shipped|given out)$/,"came in","went out"],[/^arrivals?|arrived$/,/^departures?|departed$/,"arrived","left"],
  [/^(joined|joiners|starters|new starters|hires|new hires)$/,/^(left|leavers)$/,"joined","left"],[/^((tickets?|cases?|jobs?|calls?) )?(opened|raised|logged)$/,/^((tickets?|cases?|jobs?|calls?) )?(closed|resolved)$/,"were opened","were closed"],[/^inflows?$/,/^outflows?$/,"came in","went out"],[/^added$/,/^removed$/,"were added","were removed"]];
function inoutRelation(ms){
  var out=null;DIRECTIONS.some(function(D){var a=null,b=null;ms.forEach(function(m){if(m.col.type==="percent"||m.ratioOf||m.col.stats&&m.col.stats.min<0||/^(balance|cumulative|plan)$/.test(m.kind)||m.status==="confirmed"&&m.kind!=="flow")return;var n=norm(m.unit.bare||m.name).replace(/\s*\([^)]*\)\s*$/,"").trim();if(!a&&D[0].test(n))a=m;else if(!b&&D[1].test(n))b=m});
    if(!a||!b||a.unit.code!==b.unit.code||a.col.type!==b.col.type)return false;
    [a,b].forEach(function(m){if(m.kind!=="flow"){m.kind="flow";m.status="inferred";m.shape=null;m.viaAgg=m.unsaid=m.property=false;m.alt="balance";m.evidence=["\u201c"+a.name+"\u201d and \u201c"+b.name+"\u201d are the two directions of one movement"]}});
    out={type:"inout",in:a.name,out:b.name,inWord:D[2],outWord:D[3],status:"inferred",clue:"\u201c"+a.name+"\u201d and \u201c"+b.name+"\u201d name two directions of one movement"};return true});
  return out}
/* open, high, low and close of one thing on each date are four readings of one price: the close stands for the day, the high and the low are its range */
function rangeRelation(ms,time){
  if(!time)return null;var by={},W={open:"open",opening:"open",high:"high",highest:"high",low:"low",lowest:"low",close:"close",closing:"close",last:"close"};
  ms.forEach(function(m){var n=norm(m.unit.bare||m.name).replace(/\b(price|rate|value|adj|adjusted)\b/g,"").trim();if(W[n]&&!by[W[n]])by[W[n]]=m});if(!by.high||!by.low||!by.close)return null;
  var h=by.high.col.values,l=by.low.col.values,c=by.close.col.values,o=by.open?by.open.col.values:null,n=0,ok=0,e;for(var i=0;i<h.length;i++){if(h[i]!==h[i]||l[i]!==l[i]||c[i]!==c[i])continue;n++;e=1e-9*Math.max(1,Math.abs(h[i]));if(l[i]<=c[i]+e&&c[i]<=h[i]+e&&(!o||o[i]!==o[i]||l[i]<=o[i]+e&&o[i]<=h[i]+e))ok++}
  if(n<5||ok<.98*n)return null;
  return {type:"range",close:by.close.name,high:by.high.name,low:by.low.name,open:by.open?by.open.name:null,status:"inferred",clue:"in every row the close lies between the low and the high"}}
function wideRelation(sem,cols){
  if(sem.time)return null;
  var fam={},best=null;
  sem.measures.forEach(function(m){var f=periodHead(m.name);if(!f||m.col.type==="percent"||!(m.kind==="flow"||m.kind==="ambiguous"||m.viaAgg||m.unsaid))return;(fam[f]||(fam[f]=[])).push(m)});
  Object.keys(fam).forEach(function(f){var g=fam[f];if(g.length>=2&&g.every(function(m){return m.unit.code===g[0].unit.code&&m.col.type===g[0].col.type})&&(!best||g.length>best.ms.length))best={f:f,ms:g}});
  if(!best)return null;
  var cue=null,cap=null,level=null,unit=null,from=null,named=null;
  /* what the columns hold is said in a title or note above the table, or in brackets in the header of the label column ("item (units sold)") */
  var notes=sem.captions.map(function(t){return {t:t,from:"note",show:t}});
  (cols||[]).forEach(function(c){var p=/\(([^)]{3,40})\)/.exec(String(c.name));if(p&&(c.type==="category"||c.type==="id"||c.type==="text"))notes.push({t:p[1],from:"header",show:c.name})});
  notes.forEach(function(n){var t=n.t,b=norm(t).replace(/[^a-z ]+/g," ").replace(/\s+/g," ").trim();if(RX.balance.test(b))level=level||t;
    var x=RX.flow.exec(b.replace(FLOW_WEAK," ")),e=eventTail(b);if(e&&META_PARTICIPLE.test(e.split(" ")[0]))e=null;if(!e&&x)e=x[0];
    if(e&&!cue){cue=e;cap=n.show;from=n.from;if(n.from==="header"&&b.split(" ").length<=4)named=b}
    var u=/\bin ([a-z0-9]+)\b/i.exec(t);if(u&&UNIT_WORD.test(u[1])&&!unit)unit=u[1]});
  return {type:"wide",cols:best.ms.map(function(m){return m.name}),family:best.f,status:"inferred",cue:level?null:cue,caption:level?null:cap,from:from,named:level?null:named,level:level,unit:unit,
    clue:best.ms.length+" columns are named for "+plural(best.f,2)+(cue&&!level?", and a note on the sheet says \u201c"+cue+"\u201d":"")};
}
/* Several plan columns ("Full-year budget", "Budget to date", "Forecast"): the actual column is set against the one the sheet itself takes away
   from it, or the one that says it covers the same stretch of time. A forecast is never the budget when both are there. */
var STRETCH=/\b(to date|ytd|so far|(?:full|whole)[ -]year|annual|yearly|(?:this|last) (?:week|month|quarter|year)|weekly|monthly|quarterly|q[1-4]|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*)\b/,FORECAST=/\b(forecast|outturn|projected|projection|expected|latest estimate|revised estimate)\b/;
function stretch(m){var x=STRETCH.exec(norm(m.name).replace(/\bytd\b/g,"to date").replace(/\bso far\b/g,"to date"));return x?x[1].replace("-"," "):""}
function planRelation(ms,derived){
  var plan=ms.filter(function(m){return m.kind==="plan"}),actual=ms.filter(function(m){return m.kind==="flow"&&RX.actual.test(norm(m.name))}),D=derived||{},hit=null,gap=null,by={};
  if(!plan.length)return null;ms.forEach(function(m){by[m.name]=m});
  Object.keys(D).forEach(function(z){var d=D[z];if(d.type!=="net"||d.of.length!==2)return;var two=d.of.map(function(o){return by[o.name]}),p=two.filter(function(m){return m&&m.kind==="plan"})[0],a=two.filter(function(m){return m&&m.kind==="flow"})[0];
    if(p&&a&&a.unit.code===p.unit.code&&(!hit||!FORECAST.test(norm(p.name))&&FORECAST.test(norm(hit.plan.name)))){hit={plan:p,actual:a};gap=z}});
  if(!hit&&actual.length&&plan.length>1){
    var bud=plan.filter(function(m){return !FORECAST.test(norm(m.name))}),pool=bud.length?bud:plan,pairs=[];
    actual.forEach(function(a){pool.forEach(function(p){if(p.unit.code===a.unit.code&&stretch(p)===stretch(a))pairs.push({plan:p,actual:a})})});
    if(pairs.length===1)hit=pairs[0];
    else if(pool.length===1){var a1=actual.filter(function(a){return a.unit.code===pool[0].unit.code})[0];if(a1)hit={plan:pool[0],actual:a1}}}
  if(hit){plan=[hit.plan];actual=[hit.actual]}
  if(plan.length!==1||!actual.length)return null;
  var u=plan[0].unit.code;actual=actual.filter(function(m){return m.unit.code===u});if(!actual.length)return null;
  /* the budget for the whole year beside what the year is now expected to come to */
  var rest=ms.filter(function(m){return m.kind==="plan"&&m!==plan[0]&&m.unit.code===u}),fc=rest.filter(function(m){return FORECAST.test(norm(m.name))}),wb=rest.filter(function(m){return !FORECAST.test(norm(m.name))&&/\b(budget|plan|target|allocation)\b/.test(norm(m.name))}),later=fc.length===1&&wb.length===1&&stretch(plan[0])!==stretch(wb[0])?{plan:wb[0].name,forecast:fc[0].name}:null;
  var commit=ms.filter(function(m){return m.kind==="commit"&&m.unit.code===u})[0]||null,pending=ms.filter(function(m){return m.kind==="pending"&&m.unit.code===u})[0]||null;
  return {type:"plan",diff:gap,later:later,plan:plan[0].name,actual:actual[0].name,commit:commit?commit.name:null,pending:pending?pending.name:null,status:"inferred",clue:"\u201c"+plan[0].name+"\u201d and \u201c"+actual[0].name+"\u201d share a unit and a row"};
}
/* same-unit interval measures on a regular clock: sources against loads */
function clockRelation(ms,T){
  if(!T||!T.regular||T.kind==="date")return null;
  var groups={};ms.forEach(function(m){if(m.kind!=="power"&&!(m.unit.code&&m.kind==="flow")&&!(RX.supply.test(norm(m.name))||RX.demand.test(norm(m.name))))return;var k=m.unit.code||"count";(groups[k]=groups[k]||[]).push(m)});
  var key=Object.keys(groups).sort(function(a,b){return groups[b].length-groups[a].length})[0];if(!key||groups[key].length<2)return null;
  var g=groups[key],supply=[],demand=[],unknown=[];
  g.forEach(function(m){var b=norm(m.unit.bare||m.name);if(RX.supply.test(b))supply.push(m.name);else if(RX.demand.test(b))demand.push(m.name);else unknown.push(m.name)});
  if(!supply.length||(!demand.length&&!unknown.length))return null;
  return {type:"clock",unit:g[0].unit,supply:supply,demand:demand,unknown:unknown,stepMin:T.kind==="clock"?T.step:T.step/6e4,status:"inferred",clue:"the columns share the unit "+(g[0].unit.label||"count")+" and a regular "+(T.kind==="clock"?T.step:Math.round(T.step/6e4))+"-minute clock"};
}
/* identifiers that read as positions: a letter group and a number, filling most of a grid */
function positionRelation(ids,N){
  for(var i=0;i<ids.length;i++){var c=ids[i];if(!c.keys||!c._key||!c._key.unique)continue;
    var rows={},order=[],maxN=0,ok=0;for(var r=0;r<N;r++){var m=/^([A-Za-z]{1,3})[-\s]?(\d{1,3})$/.exec(String(c.keys[r]).trim());if(!m)continue;ok++;var L=m[1].toUpperCase(),n=+m[2];if(!rows[L]){rows[L]=0;order.push(L)}rows[L]++;if(n>maxN)maxN=n}
    if(ok<N||order.length<2||maxN<2||N/(order.length*maxN)<.6)continue;
    return {type:"positions",id:c.name,rows:order.slice().sort(),perRow:maxN,status:"inferred",clue:"every \u201c"+c.name+"\u201d is a letter and a number, filling "+order.length+" rows of up to "+maxN};
  }
  return null;
}
/* a league table: points beside games won and lost */
function standingRelation(ms,g){
  if(g.kind!=="entity"&&!(g.kind==="record"&&g.unique))return null;var by=function(rx){return ms.filter(function(m){return rx.test(norm(m.name))})[0]||null},nm=function(m){return m?m.name:null};
  var pts=by(/^(pts|points|pnts|league points|total points)$/),w=by(/^(w|won|wins)$/),l=by(/^(l|lost|losses)$/);if(!pts||!w||!l)return null;
  return {type:"standing",points:pts.name,won:w.name,lost:l.name,drawn:nm(by(/^(d|drawn|draws|t|tied|ties)$/)),played:nm(by(/^(p|pl|pld|played|gp|g|games|games played|mp|matches|matches played)$/)),scored:nm(by(/^(f|gf|pf|rf|for|goals for|points for|runs for|scored)$/)),conceded:nm(by(/^(a|ga|pa|ra|against|goals against|points against|runs against|conceded)$/)),diff:nm(by(/^(gd|pd|diff|difference|goal difference|points difference|\+\/-)$/)),status:"inferred",clue:"\u201c"+pts.name+"\u201d stands beside games won and lost"}}
/* amounts with no currency on them, beside countries that do not share one */
var COUNTRY={uk:"GBP","united kingdom":"GBP","great britain":"GBP",gb:"GBP",england:"GBP",scotland:"GBP",wales:"GBP","northern ireland":"GBP",ireland:"EUR",eire:"EUR",germany:"EUR",france:"EUR",spain:"EUR",italy:"EUR",netherlands:"EUR","the netherlands":"EUR",belgium:"EUR",austria:"EUR",portugal:"EUR",finland:"EUR",greece:"EUR",luxembourg:"EUR",slovakia:"EUR",slovenia:"EUR",estonia:"EUR",latvia:"EUR",lithuania:"EUR",malta:"EUR",cyprus:"EUR",croatia:"EUR",usa:"USD",us:"USD","united states":"USD","u.s.":"USD",america:"USD",canada:"CAD",mexico:"MXN",brazil:"BRL",argentina:"ARS",chile:"CLP",switzerland:"CHF",japan:"JPY",china:"CNY",india:"INR",australia:"AUD","new zealand":"NZD",sweden:"SEK",norway:"NOK",denmark:"DKK",iceland:"ISK",poland:"PLN",czechia:"CZK","czech republic":"CZK",hungary:"HUF",romania:"RON",turkey:"TRY","t\u00fcrkiye":"TRY",singapore:"SGD","hong kong":"HKD","south korea":"KRW",korea:"KRW",thailand:"THB",indonesia:"IDR",malaysia:"MYR",philippines:"PHP",vietnam:"VND","south africa":"ZAR",kenya:"KES",nigeria:"NGN",egypt:"EGP",israel:"ILS",uae:"AED","united arab emirates":"AED","saudi arabia":"SAR"};
function foreignRelation(sem,pick){
  if(sem.relations.some(function(r){return r.type==="currency"})||sem.measures.some(function(m){return m.unit.kind==="currency"}))return null;
  var m=sem.measures.filter(function(x){return x.kind==="flow"&&x.status!=="confirmed"&&x.col.type==="number"&&/^(amount|amt|total|price|value|cost|paid|payment|fee|invoice|invoice (amount|total|value)|grant|award|net|gross|balance|due|amount (due|paid|owed)|total (due|paid|price|amount|cost))$/.test(norm(x.name))});if(!m.length)return null;
  for(var i=0;i<sem.dims.length;i++){var d=sem.dims[i];if(!/\b(country|nation|territory|market|region|location)\b/.test(norm(d.name))||d.labels.length<2)continue;
    var at=d.labels.map(function(l){return COUNTRY[norm(l).trim()]||null}),known=at.filter(Boolean),set={};known.forEach(function(c){set[c]=1});
    if(known.length>=.8*d.labels.length&&Object.keys(set).length>=2){if(pick("ccy:"+d.name)==="one")return null;return {type:"foreign",said:pick("ccy:"+d.name)==="own",dim:d.name,measures:m.map(function(x){return x.name}),codes:at,currencies:Object.keys(set),status:"unresolved",clue:"\u201c"+d.name+"\u201d holds countries that use "+Object.keys(set).length+" currencies, and no header names one"}}}
  return null}
/* "Cost" beside "Qty" with no total: the price of one, or of the whole line? */
function eachRelation(sem,pick){
  if(!/^(record|entity|rows)$/.test(sem.grain.kind))return null;
  var c=sem.measures.filter(function(m){return m.kind==="flow"&&(m.unit.kind==="currency"||m.col.type==="currency")&&/^(costs?|price|est cost|cost est|estimate|quote)$/.test(norm(m.unit.bare||m.name).replace(/[^a-z ]/g," ").trim())})[0],
    qn=sem.measures.filter(function(m){return m!==c&&/^(qty|quantity|no|number|count|how many|units?|pcs|pieces)$/.test(norm(m.unit.bare||m.name))&&isCount(m.col)&&m.col.stats&&m.col.stats.max>1})[0];
  if(!c||!qn||c.product||c.status==="confirmed"&&c.kind!=="flow"||sem.measures.some(function(m){return m!==c&&(m.unit.kind==="currency"||m.col.type==="currency")}))return null;
  var said=pick("each:"+c.name);if(said==="line")return null;
  if(said==="each"){c.kind="rate";c.property=true;c.status="confirmed";c.evidence=["you said it is the price of one"]}
  return {type:"each",said:said==="each",cost:c.name,qty:qn.name,status:"unresolved",clue:"\u201c"+c.name+"\u201d stands beside \u201c"+qn.name+"\u201d and no column multiplies the two"}}
var NOT_MONEY=/\b(count|number|no|qty|quantity|units?|pieces|items|packs|boxes|cases|pallets|copies|seats|places|tickets|hours|hrs|days|nights|weeks|months|minutes|mins|miles|km|kg|weight|mass|volume|litres|distance|size|area|age|year|stars?|rating|score|rank|stock|people|guests|staff|heads?)\b/,
  PRICED=/\b(price|cost|fee|fees|rate|fare|rent|tariff|quote|bid|offer|premium|salary|wage|charge)\b/;
function currencyRelation(dims,ms){
  for(var i=0;i<dims.length;i++){var d=dims[i];if(!d.labels||d.labels.length<2||d.labels.length>12)continue;
    if(!ccyDim(d))continue;d=oneCase(d);if(d.labels.length<2)continue;
    /* the codes belong to the money, not to the minutes or the copies on the same row */
    var target=ms.filter(function(m){return (m.kind==="flow"||m.kind==="balance"||m.kind==="ambiguous")&&m.unit.kind!=="currency"&&!m.convertedFrom&&!m.col.signsApart}),cash=function(m){var n=norm(m.name);
        return m.product||m.col.signs?2:/\b(amount|amt|total|price|value|cost|revenue|sales|income|paid|payment|fee|fees|shipping|postage|tax|vat|charge|charges|balance|net|gross|spend|spent|salary|wage|due|owed|credit|debit|takings|refund|tip|deposit|invoice|budget)\b/.test(n)&&!/\b(count|number|qty|quantity|units|hours|days|nights|minutes)\b/.test(n)?1:0};
    if(target.some(cash))target=target.filter(cash).sort(function(a,b){return cash(b)-cash(a)||ms.indexOf(a)-ms.indexOf(b)});
    /* pieces, hours or kilos beside a price in a currency are not money: the codes belong to the price */
    else target=target.filter(function(m){return !(m.unit.kind==="noun"||m.unit.kind==="quantity"||m.unit.code&&m.unit.kind!=="none")&&!NOT_MONEY.test(norm(m.name))&&!ms.some(function(o){return o!==m&&o.unit.kind!=="currency"&&o.kind==="rate"&&PRICED.test(norm(o.name))})});
    if(target.length)return {type:"currency",dim:d.name,codes:d.labels.map(ccyName),measures:target.map(function(m){return m.name}),status:"inferred",clue:target[0].col.signs?"\u201c"+target[0].name+"\u201d is written with "+d.labels.length+" currency signs":"\u201c"+d.name+"\u201d holds "+d.labels.length+" currency codes"}}
  return null;
}
/* rows that repeat an earlier row in every column. A numbered row ("Lot 5") written twice with the same details is one row, whichever heading
   it stands under: the column of headings was added while reading and is not part of what the row says */
function repeatedRows(cols,N,headsCol){
  if(N>200000)return [];
  var seen=new Map(),out=[],at=function(c,i){return c.values?c.values[i]:c.codes?c.codes[i]:c.keys?c.keys[i]:""},
    held=headsCol?cols.filter(function(c){return c.name===headsCol})[0]:null,own=held?cols.filter(function(c){var k=c!==held&&keyInfo(c,N);if(!k||k.distinct<.9*N)return false;for(var r=0;r<N;r++){var l=String(keyAt(c,r)||"").trim();if(l&&!/^[a-z]{0,6}[\s\-\/#.]?\d[\w\-\/.]*$/i.test(l))return false}return true})[0]:null;
  for(var i=0;i<N;i++){var k9=own?String(at(own,i)):"",loose=!!own&&k9!==""&&k9!=="NaN"&&k9!=="-1"&&k9!=="null",s="";for(var j=0;j<cols.length;j++){var c=cols[j];s+=(loose&&c===held?"":at(c,i))+"\u0001"}
    if(seen.has(s))out.push({row:i,first:seen.get(s)});else seen.set(s,i)}
  return out;
}
/* a percent that is the missing factor in z = x * y * (1 - d) */
function deductionRelation(ms,cols){
  var byName={};cols.forEach(function(c){byName[c.name]=c});var out=null;
  ms.forEach(function(z){var d=z.col.derivedFrom;if(out||!d||d.length!==2||z.col.sumOf)return;var x=byName[d[0]],y=byName[d[1]];if(!x||!y||!x.values||!y.values)return;
    ms.forEach(function(p){if(out||p.col.type!=="percent")return;var k=0,okc=0,P=p.col.values,Z=z.col.values;
      for(var i=0;i<Z.length&&k<400;i++){var g=x.values[i]*y.values[i];if(!(g>0)||Z[i]!==Z[i]||P[i]!==P[i])continue;k++;if(Math.abs(Z[i]/g-(1-P[i]/100))<.006)okc++}
      if(k>=20&&okc/k>=.95)out={type:"deduction",rate:p.name,result:z.name,of:[d[0],d[1]],status:"inferred",clue:"\u201c"+z.name+"\u201d equals \u201c"+d[0]+"\u201d \u00d7 \u201c"+d[1]+"\u201d less \u201c"+p.name+"\u201d row by row"}})});
  return out;
}

/* What one column settles for another: the two sides of a rate are the same kind of thing, a part of a level is a level, a value that always lies
   between a lowest and a highest reading is a reading, a header that is only a currency repeats the column before it, and a load weighed with its lorry
   is not an amount delivered. Each keeps its reason. */
var CAPACITY=/^(?:no of |number of |total )?(?:beds?|seats?|capacity|cap|spaces?|berths?|bays?|pitches|rooms?|places|slots|staff|headcount|fte|desks?|lanes?|courts?|tables|chairs)(?: (?:available|offered|open|set up))?$/;
/* one count that is never more than another and usually a fair part of it */
function partly(a,b){var k=0,le=0,x=0,y=0;for(var i=0;i<a.values.length;i++){var u=a.values[i],w=b.values[i];if(u!==u||w!==w)continue;k++;x+=u;y+=w;if(u<=w)le++}return k>=4&&le===k&&y>0&&x>=.15*y}
function settleTogether(sem,byName,env,N){
  var ms=sem.measures,q=function(n){return "\u201c"+n+"\u201d"},set=function(m,kind,text,extra){m.kind=kind;m.status="inferred";m.shape=null;m.viaAgg=m.unsaid=m.generic=false;m.property=false;m.alt=kind==="flow"?"balance":kind==="balance"?"flow":null;m.evidence=[text];if(extra)for(var k in extra)m[k]=extra[k]};
  var weak=function(m){return m.kind==="ambiguous"||m.viaAgg||m.unsaid},fixed=function(m){return m.kind==="balance"&&/^it is the same on every date/.test(m.evidence[0]||"")},soft=function(m){return m.kind==="balance"&&/\u201c(available|let|free|open|capacity|members?)\u201d$/.test(m.evidence[0]||"")};
  ms.forEach(function(r){var R=r.ratioOf;if(!R)return;var a=byName[R.num],b=byName[R.den];if(!a||!b)return;
    if(a.kind==="flow"&&(weak(b)||fixed(b)||soft(b))&&b.kind!=="flow")set(b,"flow",q(r.name)+" is "+q(a.name)+" out of "+q(b.name)+", so both count the same period");
    else if(b.kind==="flow"&&weak(a))set(a,"flow",q(r.name)+" is "+q(a.name)+" out of "+q(b.name)+", so both count the same period");
    else if(b.kind==="balance"&&!fixed(b)&&weak(a)&&R.k===100)set(a,"balance",q(r.name)+" is "+q(a.name)+" out of "+q(b.name)+", which is a level");
    else if(a.kind==="ambiguous"&&b.kind==="ambiguous"){var ja=env.jumps?env.jumps(a.col):null,jb=env.jumps?env.jumps(b.col):null;if(ja&&jb&&ja.ratio>.7&&jb.ratio>.7||!env.jumps)[a,b].forEach(function(m){set(m,"flow",q(r.name)+" is "+q(a.name)+" \u00f7 "+q(b.name)+", and both jump about from one date to the next, as activity does")})}});
  /* "Sold" beside a fixed "Cap" that it never passes, higher at every single date for every thing: sold so far, or sold since the last date? */
  if(env.panel&&env.fixed)ms.forEach(function(m){if(m.kind!=="flow"||m.unit.kind==="currency"||m.col.type!=="number")return;var cap=ms.filter(function(b){return b!==m&&b.col.type==="number"&&isCount(b.col)&&env.fixed(b.col)})[0];if(!cap||!isCount(m.col))return;
    var up=0,down=0;env.runs().forEach(function(rows){for(var r=1;r<rows.length;r++){var d=m.col.values[rows[r]]-m.col.values[rows[r-1]];if(d>0)up++;else if(d<0)down++}});var k=0,le=0;for(var i=0;i<N;i++){var x=m.col.values[i],y=cap.col.values[i];if(x!==x||y!==y)continue;k++;if(x<=y)le++}
    if(up>=8&&!down&&le===k){m.kind="ambiguous";m.status="unresolved";m.shape="running";m.alt="cumulative";m.capacity=cap.name;m.evidence=["it is higher at every one of "+up+" steps and never passes "+q(cap.name)+", as a running total would be","the header "+q(m.name)+" does not say whether it starts afresh each time"]}});
  /* "outstanding", "open" or "not yet billed" is a promise only beside the plan it draws on; elsewhere it is what is still owed or undone */
  if(!ms.some(function(m){return m.kind==="plan"}))ms.forEach(function(m){if((m.kind==="commit"||m.kind==="pending")&&/\b(outstanding|overdue|unpaid|due|owed)\b/.test(norm(m.name)))set(m,"balance",m.evidence[0])});
  /* "Open" beside "Closed": opened during the week, or still open at the end of it? Without an "Opened" column the pair does not say. */
  if(env.dated)ms.forEach(function(m){if(m.kind!=="balance"||m.status==="confirmed"||!/^opens?$/.test(norm(m.name))||m.derived)return;var c=ms.filter(function(b){return b.kind==="flow"&&/^(closed|completed|resolved|done|finished|fixed)$/.test(norm(b.name))})[0];if(!c||ms.some(function(b){return /^(opened|new|raised|received|reported|logged)$/.test(norm(b.name))}))return;
    m.kind="ambiguous";m.status="unresolved";m.shape=null;m.alt="flow";m.evidence=[q(m.name)+" beside "+q(c.name)+" can mean opened during that time or still open at the end of it"]});
  /* beds, seats or staff on every row of a log: the same ones may be there each time, so they are counted, not added, unless a count beside them is measured out of them */
  if(!env.dated&&env.events)ms.forEach(function(m){if(m.kind!=="flow"||m.status==="confirmed"||m.unit.kind==="currency"||!isCount(m.col)||!CAPACITY.test(norm(m.unit.bare||m.name))||m.derived)return;
    if(ms.some(function(b){return b!==m&&(b.ratioOf&&b.ratioOf.den===m.name||b.kind==="flow"&&isCount(b.col)&&partly(b.col,m.col))}))return;
    set(m,"balance","the header says how many there are ("+q(m.name)+"), and the same ones can be there on the next row",{property:true});m.standing=true});
  /* "Over 6 weeks" beside "Waiting": some of the same people, on the same day */
  ms.forEach(function(a){if(!(a.kind==="ambiguous"||a.kind==="balance"&&!a.derived&&!a.limit)||!isCount(a.col)||!/^(over|under|more than|less than|longer than|>|<|\u2265|\u2264|of which|of these|of them|incl(uding|udes)?)\b|^[<>\u2265\u2264]|\b(overdue|breach(es|ed)?|urgent|long[- ]?wait\w*|over \d+|\d+\+)\b/.test(norm(a.name)))return;
    ms.some(function(b){if(b.kind!=="balance"||b===a||!isCount(b.col))return false;var k=0,ok=0;for(var i=0;i<N;i++){var x=a.col.values[i],y=b.col.values[i];if(x!==x||y!==y)continue;k++;if(x<=y)ok++}if(k<4||ok<k||partly(b.col,a.col))return false;
      if(a.kind==="ambiguous")set(a,"balance","it is never more than "+q(b.name)+", which is a level, so it is part of that level");a.partOf=b.name;return true})});
  /* the reading itself, beside the lowest and the highest since the last one */
  var lo=ms.filter(function(m){return /(^|\s)(min|minimum|low|lowest)(\s|$)/.test(norm(m.name))}),hi=ms.filter(function(m){return /(^|\s)(max|maximum|high|highest)(\s|$)/.test(norm(m.name))});
  if(lo.length===1&&hi.length===1&&lo[0]!==hi[0])ms.forEach(function(m){if(m===lo[0]||m===hi[0])return;var tl=norm(unitTail(m.name)),k=0,ok=0;
    for(var i=0;i<N;i++){var x=m.col.values[i],a=lo[0].col.values[i],b=hi[0].col.values[i];if(x!==x||a!==a||b!==b)continue;k++;if(a<=x&&x<=b)ok++}
    if(k>=6&&ok>=.9*k){if(m.kind!=="rate")set(m,"rate","it lies between "+q(lo[0].name)+" and "+q(hi[0].name)+", so it is the reading they are the extremes of");m.extremes={lo:lo[0].name,hi:hi[0].name};lo[0].extremeOf=m.name;hi[0].extremeOf=m.name}});
  /* "In EUR" after "Balance": the same money in another currency */
  ms.forEach(function(m,i){var h=/^(?:in|as)?\s*\(?([a-z]{3}|[\u20ac\u00a3$\u00a5])\)?(?:\s+(?:equiv(?:alent)?|value|amount))?$/i.exec(String(m.name).trim());if(!h||!(CCY.test(h[1].toUpperCase())||/[\u20ac\u00a3$\u00a5]/.test(h[1]))||!i)return;var b=ms[i-1];
    if(weak(m)||m.kind==="flow"){if(/^(flow|balance|ambiguous|plan)$/.test(b.kind)){set(m,b.kind,"the header names only a currency, so it is read like "+q(b.name)+" beside it");if(b.kind==="ambiguous")m.status=b.status;m.convertedFrom=b.name}}});
  ms.forEach(function(m){if(m.convertedFrom||m.unit.kind!=="currency")return;var b=ms.filter(function(x){return x!==m&&x.unit.kind!=="currency"&&x.kind===m.kind&&(norm(m.name).indexOf(norm(x.name))===0)})[0];if(b&&/^(flow|balance)$/.test(m.kind)&&ccyCols(sem).length)m.convertedFrom=b.name});
  /* a register that climbs by exactly what the one beside it falls: what has been used so far, and what is left (a top-up now and then breaks the step) */
  if(env.dated&&sem.time&&sem.time.t&&sem.grain.kind==="series"){var ix9=[];for(var i9=0;i9<N;i9++)if(sem.time.t[i9]===sem.time.t[i9])ix9.push(i9);ix9.sort(function(a,b){return sem.time.t[a]-sem.time.t[b]});
    if(ix9.length>=9)ms.forEach(function(a){if(a.kind!=="ambiguous"&&a.kind!=="cumulative")return;ms.forEach(function(b){if(b===a||b.unit.code!==a.unit.code||b.col.type!==a.col.type||!/^(flow|ambiguous|balance)$/.test(b.kind)||b.derived&&b.derived.type!=="lag")return;
      var n9=0,same=0,down=0,fell=0,k,x=a.col.values,y=b.col.values;for(k=1;k<ix9.length;k++){var p=ix9[k-1],r=ix9[k],da=x[r]-x[p],db=y[r]-y[p];if(da!==da||db!==db)continue;n9++;if(da<0)down++;if(db<0)fell++;if(da>0&&Math.abs(da+db)<=.006+1e-7*Math.abs(x[r]))same++}
      if(n9>=8&&!down&&same>=.7*n9&&fell>=.6*n9){set(a,"cumulative","it climbs by exactly what "+q(b.name)+" falls on "+same+" of "+n9+" steps, so it is the total so far");set(b,"balance","it falls by exactly what "+q(a.name)+" climbs on "+same+" of "+n9+" steps, so it is what is left")}})})}
  /* gross and tare on a weighbridge ticket: only the difference was delivered */
  ms.forEach(function(z){var d=z.derived;if(!d||d.type!=="net")return;var t=d.of.filter(function(o){return o.sign<0&&/\btare\b/.test(norm(o.name))})[0];if(!t)return;
    d.of.forEach(function(o){var m=byName[o.name];if(m)set(m,"rate",o===t?"it is the empty weight that is taken off":"it includes the empty weight in "+q(t.name)+", so it is never added up",{property:true})})});
  /* the least or the most that is allowed, beside the level it is about */
  ms.forEach(function(m){var h=norm(m.unit.bare||m.name).replace(/(\w) (?:m|cm|mm|c|f|kg|l|mg|kpa|bar|db|ppm)$/,"$1"),side=/^(min|minimum|re-?order( level| point| at)?|par|par level|safety stock|floor|(?:low|order|warn|alert)(?: more)? (?:at|below|when below)|(?:min|minimum|lowest) (?:stock|level|allowed|permitted|safe)|trigger level)$/.test(h)?"min":/^(max|maximum|limit|upper limit|ceiling|cap|(?:max|maximum|highest) (?:allowed|permitted|safe)|(?:flood |high )?(?:warning|alarm|alert|danger)(?: level| line)?)$/.test(h)&&(!/warning|alarm|alert|danger/.test(h)||m.col.stats&&m.col.stats.min>0&&m.col.stats.max>1&&(m.col.stats.min===m.col.stats.max||env.fixed&&env.fixed(m.col)))?"max":null,said9=/\b(allowed|permitted|safe)$|^(?:flood |high )?(?:warning|alarm|alert|danger)\b/.test(h);
    var own=side?null:/^(?:the )?(?:(upper|lower|max|maximum|min|minimum|legal|safe) )?(?:limit|threshold)(?: for| of| on)? (.+)$/.exec(h)||(/^(.+?) (?:(upper|lower|legal|safe) )?(?:limit|threshold)$/.exec(h)||[]).slice(0).reverse().concat([null]);
    if(!side&&own&&own[0]){var who9=own.filter(function(x,i){return x&&x!==h&&!/^(upper|lower|max|maximum|min|minimum|legal|safe)$/.test(x)})[0],hit9=who9?ms.filter(function(b){return b!==m&&norm(b.unit.bare||b.name)===who9})[0]:null;if(hit9&&!m.extremeOf&&hit9.kind!=="flow"){m.limit={side:/\b(lower|min|minimum)\b/.test(h)?"min":"max",of:hit9.name};if(m.kind!=="rate")set(m,"rate","it is the limit for "+q(hit9.name));if(hit9.kind==="ambiguous")set(hit9,"rate","it has a limit of its own, "+q(m.name)+", so it is a reading that is checked and never added")}return}
    if(!side||m.extremeOf)return;
    /* a level that is counted in things is never held against what they are worth */
    var nm8=function(b){return norm(b.unit.bare||b.name)},WORTH=/\b(value|cost|price|worth|amount|spend|revenue|sales|takings|budget)\b/,HELD=/\b(on hand|in stock|stock|qty|quantity|available|balance|level|units|count|holding|soh|free|current|left|remaining|have|got)\b/,
      may=ms.filter(function(b){return b!==m&&(b.kind==="balance"||b.unsaid||b.kind==="flow"&&!env.dated||(said9||env.fixed&&env.fixed(m.col)&&!isCount(b.col))&&b.kind==="ambiguous"||said9&&b.kind==="rate"&&!b.ratioOf&&!b.limit&&!b.extremeOf)&&(b.unit.code===m.unit.code||said9&&!m.unit.code)&&b.col.type===m.col.type&&!b.product&&!b.derived}),
      of=may.filter(function(b){return HELD.test(nm8(b))&&!WORTH.test(nm8(b))})[0]||may.filter(function(b){return !WORTH.test(nm8(b))})[0]||(/reorder|re-order|par|safety/.test(h)?null:may[0]);if(of){m.limit={side:side,of:of.name};if(of.kind==="ambiguous")set(of,"rate","it has a level of its own to be held against, "+q(m.name)+", so it is a reading that is checked and never added");if(/^(flow|ambiguous|balance)$/.test(m.kind))set(m,"rate","it is the "+(side==="min"?"least":"most")+" that is wanted of "+q(of.name)+" on each row, so it is never added up")}});
}
var UNIT_ONLY=/\b(tonnes?|tons?|kg|kilos?|grams?|litres?|liters?|gallons?|kwh|mwh|m3|bales?|units?)\b/g;
var DIAL=/\b(on the (?:dial|clock|meter)|(?:dial|meter|counter|odometer) readings?|meters? read|totali[sz]er)\b/;
/* "Pot L", "Jar g", "Pack size (kg)": how big one of them is */
var SIZE_HEAD=/^(pot|jar|bottle|pack|packet|bag|tin|can|tub|tube|carton|sack|drum|cask|keg|barrel|crate|box|pouch|sachet|roll|reel|tray|punnet|bucket|container|serving|portion)(?: (?:size|volume|weight|capacity))? ?\(?(l|ml|cl|litres?|liters?|g|kg|mg|oz|lbs?|cm|mm|m|pt|pints?|gal|gallons?)\)?$/;
var PERIOD_WORD=/^(week|month|year|day|quarter|period|age|no|number|count|staff|fte|headcount)\b/;
function onesOnly(c){for(var i=0;i<c.values.length;i++){var x=c.values[i];if(x===x&&x!==0&&x!==1)return false}return true}
/* a column headed "Cur" or "Currency" holds currencies, also those whose codes are words ("GEL", "TRY", "ALL") */
function ccyCols(sem){return sem.dims.filter(function(d){return d.labels&&d.labels.length>=1&&d.labels.length<=12&&ccyDim(d)}).map(oneCase)}
function ccyDim(d){return d.labels.every(isCcy)||/^(cur|curr|ccy|currency|currencies)$/.test(norm(d.name))&&d.labels.every(function(l){return isCcy(l)||/^\s*[A-Za-z]{3}\s*$/.test(String(l))})}
/* "GEL", "gel" and "Gel" are one currency: a code means the same in any case */
function oneCase(d){var at={},labels=[],map=d.labels.map(function(l){var k=ccyName(l);if(at[k]==null){at[k]=labels.length;labels.push(k)}return at[k]});if(labels.length===d.labels.length)return d;
  var codes=Array.prototype.map.call(d.codes,function(c){return c<0?c:map[c]}),counts=labels.map(function(){return 0});codes.forEach(function(c){if(c>=0)counts[c]++});return Object.assign({},d,{labels:labels,codes:codes,counts:counts,distinct:labels.length})}

function yesNo(d){return !!d.labels&&d.labels.length>=1&&d.labels.length<=4&&d.labels.some(function(l){return /^(yes|y|no|n|true|false)$/i.test(String(l).trim())})&&d.labels.every(function(l){return /^(yes|y|no|n|true|false|n\/?a|unknown)$/i.test(String(l).trim())})}
/* labels that are only numbers are said with the name of the thing they number */
function saidNumber(d){
  if(d.plainLabels||!d.labels||!d.labels.length||d.labels.length>200||!d.labels.every(function(l){return /^\d{1,7}$/.test(String(l).trim())}))return d;
  var n=nounOf(d.name);if(!/^[a-z][a-z \-]{1,15}$/i.test(n)||/^(no|nr|num|number|id|code|ref|pos|position|rank|row|value|year|day|month|week|quarter|date|time|score|rating|qty|quantity|answer|record|item)$/i.test(n))return d;
  return Object.assign({},d,{labels:d.labels.map(function(l){return n+" "+String(l).trim()}),plainLabels:d.labels})}
/* units a meter counts in, and weights or heights that belong to someone */
function METERED(u){return !!u&&(u.kind==="energy"||/^(m\u00b3|L|ml|km|mi|m|kWh|MWh|Wh|m3|litres?|liters?|gallons?|gal|miles?|hours?|hrs)$/i.test(u.label||u.abbr||""))}
var LIVING_WEIGHT=/\b(residents?|patients?|children|bab(?:y|ies)|pupils|students|players?|members?|athletes?|people|animals?|calves|pigs?|piglets|cattle|cows?|sheep|lambs?|dogs?|pupp(?:y|ies)|cats?|kittens|horses?|birds?|chicks|fish)\b.*\b(weights?|heights?|lengths?|temperatures?)\b|\b(weights?|heights?|temperatures?) of (?:the )?(residents?|patients?|children|bab(?:y|ies)|pupils|animals?|calves|pigs?|cattle|cows?|sheep|lambs?|dogs?|cats?|horses?|birds?)\b/;
/* a column that says what each quantity is counted in ("kg", "each", "m2"): amounts in different units are never added together */
var UNIT_COL=/^(units?|uom|u\/m|unit of (?:measure|issue|sale)|measure|sold (?:by|as)|per|counted in|pack(?:ed)? as)$/,UNIT_LABEL=/^(kg|kgs|kilos?|g|grams?|t|tonnes?|tons?|lbs?|oz|l|ltr|litres?|liters?|ml|cl|gal|gallons?|pints?|m|mm|cm|metres?|meters?|lm|ft|feet|in|yd|yards?|m2|m3|sqm|sq m|sqft|cum|m\u00b2|m\u00b3|ea|each|items?|no|nr|nos|pcs?|pieces?|units?|pairs?|prs?|sets?|sum|ls|lump sum|box(?:es)?|packs?|pkts?|packets?|bags?|sacks?|rolls?|tins?|cans?|jars?|bottles?|btl|tubs?|tubes?|trays?|crates?|cases?|kegs?|barrels?|dozen|doz|bunch(?:es)?|loaves|loaf|sheets?|reams?|hrs?|hours?|days?|weeks?|loads?|pallets?|drums?|sachets?|tbsps?|tablespoons?|tsps?|teaspoons?|cups?|pinch(?:es)?|cloves?|slices?|handfuls?|sprigs?|sticks?|dl|quarts?|bars?|portions?|servings?)\.?$/i;
function unitDim(sem){return sem.dims.filter(function(d){if(!UNIT_COL.test(norm(d.name))||d.labels.length<2||d.labels.length>30)return false;var k=d.labels.filter(function(l){return UNIT_LABEL.test(String(l).trim())}).length;return k>=2&&k>=(/^(units?|uom)$/.test(norm(d.name))?.5:.7)*d.labels.length})[0]||null}

var OF_THING=/\b(joined|join date|joining date|start(?:ed|ing)?|hired?|employed|since|born|birth|dob|birthday|enrolled|enrolment|registered|registration|founded|established|built|installed|commissioned|launched|appointed|elected|adopted|planted|signed up|service date)\b/;
var EVENT_KEY=/\b(invoice|inv|order|po|transaction|txn|trans|receipt|payment|entry|booking|ticket|ref|reference|line|claim|case|incident|event|visit|response|row|sale|job|delivery|shipment|trip|donation|expense|item)\b/;
/* ---------------- a short list of unlike figures, and things set side by side to choose from ---------------- */
var UNIT_TAIL=/^(\u00a3|\$|\u20ac|\u00a5|%|per ?cent|pct|p|pence|cents?|k?cal|calories|kj|\u00b5g|\u03bcg|ug|mcg|mg|g|gms?|grams?|kgs?|kilos?|kilograms?|t|tonnes?|lbs?|oz|st|stone|ml|cl|dl|l|litres?|liters?|pints?|gallons?|mm|cm|m|metres?|meters?|km|miles?|mi|in|inch(?:es)?|ft|feet|yards?|yds?|s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|nights?|weeks?|months?|years?|yrs?|kb|gb|mb|tb|w|kw|kwh|mw|mwh|v|volts?|a|amps?|ah|mah|hz|mhz|ghz|db|\u00b0 ?[cf]|c|f|bar|psi|rpm|bhp|hp|nm|mph|kph|km\/h|m\/s|mpg|min\/km|min\/mile|bpm|mm ?hg|mmol\/l|mmol\/mol|g\/l|g\/dl|u\/l|iu\/l|10\^9\/l|m2|m\u00b2|sq\.? ?m|sq\.? ?ft|m3|m\u00b3|ha|hectares?|acres?|px|pixels?|dpi|people|points?|pts|\/ ?\d+|out of \d+)\.?$/i;
function listUnit(l){var m=/^(.*\S)\s*\(([^()]{1,16})\)\s*$/.exec(String(l));return m&&UNIT_TAIL.test(m[2].trim())?{name:m[1],unit:m[2].trim()}:{name:String(l),unit:""}}
function unitKey(u){return u.toLowerCase().replace(/\.$/,"").replace(/^(hrs?|h)$/,"hour").replace(/^mins?$/,"minute").replace(/^secs?$/,"s").replace(/^(kgs?|kilos?|kilograms?)$/,"kg").replace(/^(gms?|grams?)$/,"g").replace(/^(per ?cent|pct)$/,"%").replace(/^(m2|m\u00b2|sq\.? ?m)$/,"sq m").replace(/^(.{3,})s$/,"$1")}
var FACT_KEY=/^((key |quick |vital |main |other )?(facts?|figures?|stats?|statistics?|numbers)|overview|at a glance|highlights?|nutrients?|nutrition|specs?|specifications?|measures?|metrics?|kpis?|indicators?|variables?|parameters?|analytes?|headlines?)( name)?$/,
  STAT_WORD=/^(the )?(mean|average|avg|median|mode|min(imum)?|max(imum)?|highest|lowest|biggest|smallest|largest|longest|shortest|fastest|slowest|range|std\.?( ?dev(iation)?)?|standard deviation|variance|(lower|upper) quartile|percentile|iqr)\b/i,
  FOR_ONE=/\b(per (?!diem|bank|statement|books?|ledger|cash|agreement|contract|attached|invoice|schedule|policy)[a-z]+|unit (?:price|cost)|(?:price|cost) each|(?:average|avg|mean|median) (?!or\b|and\b|to\b)[a-z]+|(?:interest|exchange|tax|vat|growth|conversion|occupancy|success|response|churn|hourly|daily|click|open|return|pass|attendance|retention|win) rate|percentage|a head|a person|an? (?:litre|liter|kilo|kg|night|unit|gallon|tonne|ton|lb|pound|metre|meter|mile|km|bag|box))\b|, (?:a|an|each|per) [a-z]+$|, each$/i,
  START_WORD=/^(the )?(opening|start(ing)?|before|previous|beginning|initial|last (year|month|week|quarter))( (balance|stock|figure|count|value|reading|weight|number|cash|price|level|total|amount|position|height|time|score))?$/i,END_WORD=/^(the )?(closing|end(ing)?|after|current|final|latest|now|this (year|month|week|quarter))( (balance|stock|figure|count|value|reading|weight|number|cash|price|level|total|amount|position|height|time|score))?$/i,
  AIM_WORD=/^(the |our |annual |fundraising |sales |total )?(target|goal|budget|quota|limit|allowance|entitlement|capacity)( (amount|total|figure|spend|income))?$/i,
  DONE_WORD=/^(actual|raised|spent|achieved|used|taken|sold|booked|collected|received|reached|completed|paid|committed|remaining|left|still|available|attended|so far)\b/i;
/* "Measure, Saving (\u00a3)": every figure is money of one kind, whatever the rows are called */
function addsUp(nums){return nums.length>0&&nums.every(function(c){return (c.type==="currency"||unitOf(c).kind==="currency")&&RX.flow.test(norm(c.name).replace(FLOW_WEAK," ").replace(/\b(amount|value|figure)s?\b/g," "))||/\b(savings?|cost|spend|grant)\b/.test(norm(c.name))&&unitOf(c).kind==="currency"})}
/* each row once, no dates, and the labels or the cells say that the rows are not amounts of one thing */
function unlikeRows(sem,cols,N,read){
  var g=sem.grain;if(N<2||N>40||sem.time||read.moves||read.lines&&read.lines.net||!(g.kind==="entity"||g.kind==="record"&&g.unique))return null;
  var key=cols.filter(function(c){return c.name===(g.entity||g.key)})[0];if(!key)return null;
  var lab=[],i;for(i=0;i<N;i++){var l=key.codes&&key.labels?(key.codes[i]>=0?key.labels[key.codes[i]]:""):key.keys?key.keys[i]:"";if(l==null||l==="")return null;lab.push(String(l).trim())}
  if(!lab.some(function(l){return /[a-z]{2}/i.test(l)}))return null;
  var nums=cols.filter(function(c){return c!==key&&c.values&&/^(number|currency|percent)$/.test(c.type)&&!c.code});if(!nums.length)return null;
  var kinds={},ks=[],have=0,bare=lab.map(function(l){var u=listUnit(l);if(u.unit){have++;var k=unitKey(u.unit);if(!kinds[k]){kinds[k]=u.unit;ks.push(k)}}return u.name}),out=function(rule,why){return {rule:rule,why:why,key:key.name}},cnt=function(rx){return bare.filter(function(l){return rx.test(l)}).length};
  /* "Labour (hours)" beside an amount in pounds says what was bought, not what the amount is in */
  var cash=nums.filter(function(c){return c.type==="currency"||unitOf(c).kind==="currency"}),signed9=ks.some(function(k){return /[\u00a3$\u20ac\u00a5]/.test(k)});
  if(ks.length>=2&&have>=.5*N&&!(cash.length&&!signed9))return out("units","The rows are in different units ("+ks.slice(0,4).map(function(k){return kinds[k]}).join(", ")+(ks.length>4?" and more":"")+")");
  var marks=nums.some(function(c){if(!c.typed)return false;var p=0,m=0,big=0;c.typed.forEach(function(s,x){s=String(s==null?"":s);if(!s)return;if(/%/.test(s))p++;else if(/[\u00a3$\u20ac\u00a5]/.test(s))m++;else if(Math.abs(c.values[x])>100)big++});return p&&(m||big)});
  if(marks)return out("marks","Some of the figures are percentages and others are not");
  if(FACT_KEY.test(norm(key.name))&&!addsUp(nums))return out("header","Each row is a different measure");
  var st=cnt(STAT_WORD);if(st>=2&&st>=.4*N)return out("statistics","The rows are different statistics of one set of figures");
  /* in a column of money, "Average donations box" is one more thing that brought some in */
  var one=cash.length===nums.length?bare.filter(function(l){return FOR_ONE.test(l)&&!/^(average|avg|mean|median)\b/i.test(l)}).length:cnt(FOR_ONE),pers={};bare.forEach(function(l){var m=/\bper ([a-z]+)/i.exec(l);if(m)pers[m[1].toLowerCase()]=1});
  if(N<=16&&(one&&one<N||one===N&&Object.keys(pers).length>=2))return out("for_one","Some of the figures are averages, rates or prices for one, and others are not");
  if(N<=6&&cnt(START_WORD)&&cnt(END_WORD))return out("ends","The rows are the same thing at different times");
  if(N<=8&&cnt(AIM_WORD)&&cnt(DONE_WORD))return out("aim","One row is what was aimed for and another what came of it");
  return null}
var CHOICE_KEY=/^(options?|alternatives?|choices?|quotes?|quotations?|bids?|bidders?|tenders?|tenderers?|tariffs?|scenarios?|packages?|offers?|candidate (?:sites?|venues?|suppliers?)|shortlist(?:ed)?(?: \w+)?)( (?:name|no|number))?$/,
  SELLER_KEY=/\b(suppliers?|contractors?|vendors?|company|companies|firms?|builders?|installers?|trades?(?:man|person|people)|plumbers?|electricians?|roofers?|caterers?|providers?|lenders?|insurers?|brokers?|agenc(?:y|ies)|retailers?|shops?|stores?|sellers?|manufacturers?|garages?|dealers?|printers?|tenderers?|bidders?)\b/,
  QUOTED=/\b(quotes?|quoted|quotation|bids?|tender(?:ed)?|offer(?:ed)?(?: price)?|estimated? (?:price|cost))\b/,
  DESCRIBES=/\b(price|rating|score|stars|weight|height|width|length|depth|capacity|sleeps|bedrooms?|bathrooms?|beds|seats|doors|screen|storage|memory|ram|battery|range|speed|power|mpg|co2|warranty|guarantee|lead time|delivery time|contract|notice|deposit|rent|walk(?:ing)? (?:to|time)|distance (?:to|from)|drive (?:to|time)|miles (?:to|from)|min(?:ute)?s (?:to|from)|commute|travel time|unit rate|standing charge|interest rate|rate|apr|aer|monthly|per (?:month|year|week|night|head|person|day|unit|annum)|a (?:month|year)|pcm|annual (?:cost|fee|premium|price)|estimated (?:year|annual|cost|price)|excess|premium|hire fee|fees?|set-?up|data|minutes|texts|floor area|sq ?(?:m|ft)|age|year built|mileage|total (?:over|cost over|for|after)|quotes?|quoted|bids?|tender|lumens|watts|wattage|resolution|megapixels|noise|efficiency|each|a head|door to door|on site|payload|load space|boot space|towing|top speed|charge to|charging time|vat|gst|for \d+|for (?:all|everyone)|all (?:\d+ )?of us|all in)\b/,
  NO_CHOICE=/\b(people|persons?|names?|students?|pupils?|members?|employees?|staff|volunteers?|customers?|clients?|child(?:ren)?|players?|drivers?|guests?|donors?|tenants?|runners?|swimmers?|teams?|class(?:es)?|groups?|departments?|dept|region|month|week|day|date|rooms?|categor(?:y|ies)|types?|parcels?|parts?|pieces?|materials?|box(?:es)?|crates?|pallets?|loads?|batch(?:es)?|animals?|cows?|sheep|bales?|sacks?|catch|subscriptions?|bills?|services?|memberships?|accounts?|outgoings?|direct debits?|standing orders?)\b/;
/* quotes, tariffs, flats, laptops: every column describes the thing on its row, so the rows are compared and never added up */
/* litres, degrees, weeks and a price side by side: in how many different units the columns are */
function unlikeUnits(nums){var seen={},k=0;nums.forEach(function(c){var u=unitOf(c),code=u.kind==="currency"||c.type==="currency"?"money":c.type==="percent"?"%":(u.code||(/^(kw|w|kwh|cm|mm|kg|g|l|m)$/.test(norm(c.name))?norm(c.name):""));if(!code){var m=/\(([^)]{1,12})\)\s*$/.exec(String(c.name));code=m?m[1].toLowerCase():""}if(code&&!seen[code]){seen[code]=1;k++}});return k}
function optionsOf(sem,cols,N){
  var g=sem.grain;if(N<2||N>15||sem.time||!(g.kind==="entity"||g.kind==="record"&&g.unique))return null;
  var key=cols.filter(function(c){return c.name===(g.entity||g.key)})[0];if(!key)return null;var kn=norm(key.name);if(NO_CHOICE.test(kn)||EVENT_KEY.test(kn)&&!CHOICE_KEY.test(kn))return null;
  var nums=cols.filter(function(c){return c!==key&&c.values&&/^(number|currency|percent)$/.test(c.type)&&!c.code});if(!nums.length)return null;
  var nm=nums.map(function(c){return norm(c.name).replace(/\((?!\s*(?:over|for|per)\b)[^)]*\)/g," ").replace(/\s+/g," ").trim()});if(nm.some(function(n){return /\b(budget|budgeted|planned|target|actual|paid|spent|sold|stock|qty|quantity|orders?|sales|votes?|responses?|count|takings|revenue|income|profit)\b/.test(n)}))return null;
  var says=nm.filter(function(n,k){return DESCRIBES.test(n)||/\b(size|area)\b/.test(n)&&listUnit(nums[k].name).unit}).length,strong=CHOICE_KEY.test(kn),sold=SELLER_KEY.test(kn)&&nm.some(function(n){return QUOTED.test(n)});
  /* what it costs beside what it is like: two amounts of money alone may just as well be a rent roll */
  var money9=nums.filter(function(c){return c.type==="currency"||unitOf(c).kind==="currency"}).length,rated=nm.some(function(n){return /\b(rating|score|stars)\b/.test(n)});
  if(!(strong&&says||sold||says===nm.length&&nm.length>=2&&(money9&&money9<nums.length||rated)||nm.length>=5&&says>=.6*nm.length&&money9&&money9<=.5*nums.length||nm.some(function(n){return /\bprice\b/.test(n)})&&unlikeUnits(nums)>=4))return null;
  return {key:key.name,cols:nums.map(function(c){return c.name}),apart:strong||sold?"These are alternatives, so no total is given.":"Each column describes the "+nounOf(key.name)+" on its row, so nothing is added up."}}

/* ---------------- interpret ---------------- */
/* input: {cols, N, read, config, exclude, related:[{name, cols, n}]} */
function interpret(I){
  var cols=(I.cols||[]).filter(function(c){return !(I.exclude&&I.exclude[c.name])}),N=I.N||0,read=I.read||{},bk=(I.config&&I.config.book)||{},picks=bk.choices||{},basis=bk.basis||{};
  var sem={n:N,measures:[],dims:[],ids:[],texts:[],clocks:[],time:null,grain:null,relations:[],choices:[],captions:[],stale:[]};
  /* the name of a tab is a title too, unless it is only "Sheet1", "Data" or a month */
  var tab=I.tab?String(I.tab).trim():"";if(tab&&(/^(sheet|tab|table|data|export|report|list|raw|main|new|copy|import|results?|output|summary|master|log|records?|untitled|book|page|worksheet|details?)[ _\-]*\d*$/i.test(tab)||periodHead(tab)||/\.(csv|tsv|txt|xlsx?|ods)$/i.test(tab)||!/[a-z]{3}/i.test(tab)))tab="";
  if(read.corner)sem.captions.push("("+read.corner+")");
  (read.skipped||[]).forEach(function(e){if(e&&e.text&&(e.kind==="title"||e.kind==="note"||e.kind==="footer"))String(e.text).split(" \u00b7 ").forEach(function(t){t=t.trim();if(t&&!/^source note$/i.test(t))sem.captions.push(t)})});
  cols.forEach(function(c){
    if(c.type==="category"&&c.codes&&c.labels)sem.dims.push(c);
    else if(c.type==="id")sem.ids.push(c);
    else if(c.type==="text")sem.texts.push(c);
    else if(c.type==="time")sem.clocks.push(c);
  });
  if(tab){sem.captions.push(tab);sem.tab=tab}
  var ax9=(I.read||{}).wide;if(ax9&&ax9.applied&&ax9.axis)cols.forEach(function(c){if(c.name===ax9.columns.period)c.axis=ax9.axis});
  sem.time=timeAxis(cols);
  /* the sheet gives no year: the one that was assumed keeps the dates in order and is not said, unless leaving it out makes two dates read alike */
  var rd9=I.read||{},T9=sem.time;if(T9&&T9.kind==="date"&&!T9.yearly&&!T9.periodic&&(rd9.wide&&rd9.wide.applied&&rd9.wide.noYear&&!rd9.wide.yearSaid||(rd9.noYear||[]).indexOf(T9.name)>=0&&!rd9.yearSaid)){T9.noYear=true;var al9={};if(T9.distinct.some(function(v){var l=T9.label(v);if(al9[l])return true;al9[l]=1;return false}))T9.noYear=false}
  sem.statement=!!(read.lines&&read.lines.net&&read.lines.lines&&read.lines.lines.some(function(l){return /\b(sales|revenue|income|turnover|takings|receipts|fees|donations?|grants?|subscriptions)\b/i.test(l.label)&&!/\b(cost|tax|paid)\b/i.test(l.label)}));
  /* a year column that orders the rows is the time axis, not one more grouping or amount */
  if(sem.time&&(sem.time.yearly||sem.time.periodic)){sem.dims=sem.dims.filter(function(d){return d!==sem.time.col});sem.ids=sem.ids.filter(function(d){return d!==sem.time.col})}
  sem.dims=sem.dims.map(saidNumber);
  /* rows that repeat an earlier row exactly do not stop the rest from showing what one row is */
  var rep=repeatedRows(cols,N,read.headsCol),copies=null;if(rep.length){copies=new Uint8Array(N);rep.forEach(function(r){copies[r.row]=1})}
  sem.grain=grainOf(sem,N,copies,cols);
  var gk=sem.grain.kind,env={statement:sem.statement,panel:gk==="panel",series:gk==="series",dated:gk==="panel"||gk==="series",captions:sem.captions,tab:sem.tab||null,entity:gk==="entity"?sem.grain.noun:null,unit:sem.time?sem.time.unit:null,thing:sem.grain.noun,
    each:(gk==="record"||gk==="entity")&&!cols.some(function(c){return /^(metric|measure|measurement|indicator|kpi|parameter|variable|test|analyte|statistic|stat|unit|units|uom|sensor|reading type|type of reading|question|item measured)$/.test(norm(c.name))})};
  var mh=cols.filter(function(c){return (c.type==="category"||c.type==="text"||c.type==="id")&&/^(measures?|metrics?|kpis?|indicators?|statistics?|variables?|parameters?|analytes?)( name)?$/.test(norm(c.name))})[0];
  if(mh&&gk==="entity"&&sem.grain.entity===mh.name&&!addsUp(cols.filter(function(c){return c.values&&/^(number|currency|percent)$/.test(c.type)&&!c.code}))){env.metrics=mh.name;sem.metrics=true}
  env.sized=(cols.filter(function(c){return c.values&&c.type==="number"&&SIZE_HEAD.test(norm(c.name))})[0]||{}).name||null;
  sem.unlike=unlikeRows(sem,cols,N,read);if(sem.unlike){env.metrics=sem.unlike.key;sem.metrics=true}else{sem.options=optionsOf(sem,cols,N);env.options=sem.options}
  var pc9=cols.filter(function(c){return c.values&&/^(number|currency)$/.test(c.type)&&RX.plan.test(norm(c.name))})[0];if(pc9)env.planned={name:pc9.name,code:unitOf(pc9).code};
  /* each SKU, plate or account once and no date anywhere: every row is a thing of its own, so what each holds can be added */
  if(gk==="record"&&sem.grain.unique&&!sem.time&&!cols.some(function(c){return c.type==="date"})&&!EVENT_KEY.test(norm(sem.grain.key)))sem.grain.things=true;
  /* a model year or a founding year beside each named thing is one of its properties: with nothing on the sheet that says it happened in that year, the years are not a time line */
  if(gk==="record"&&sem.grain.unique&&sem.time&&sem.time.yearly&&!EVENT_KEY.test(norm(sem.grain.key))&&!cols.some(function(c){return c.type==="date"&&c!==sem.time.col})&&!cols.some(function(c){return c.values&&/^(number|currency)$/.test(c.type)&&c!==sem.time.col&&(RX.flow.test(norm(c.name).replace(FLOW_WEAK," "))||RX.plan.test(norm(c.name)))})){sem.grain.things=true;env.year=sem.time.name;sem.yearOf=sem.time.name;sem.time=null}
  if((gk==="record"&&sem.grain.unique||gk==="entity")&&sem.time&&sem.time.kind==="date"&&!sem.time.periodic&&OF_THING.test(norm(sem.time.name))&&!EVENT_KEY.test(norm(sem.grain.key||sem.grain.entity||""))){sem.grain.things=true;sem.dateOf=sem.time.name;sem.time=null}
  if(sem.grain.things)env.entity=sem.grain.noun;env.hasTime=!!sem.time;
  /* one row per thing per date: a repeated row is that thing's reading written twice, so levels take it once (amounts keep it until the reader decides) */
  sem.copies=copies&&/^(panel|series|entity|grid)$/.test(gk)?copies:null;
  /* whole numbers that tell the rows apart ("Machine" 1 to 4) are labels, not amounts */
  (sem.grain.numeric||[]).forEach(function(n){var c=cols.filter(function(x){return x.name===n})[0];if(c&&c.values){var d=saidNumber(dimOf(c,N));sem.dims.push(d);sem.numericKeys=(sem.numericKeys||[]).concat([n])}});
  env.events=!!sem.grain.events;
  if(sem.time&&sem.time.unit==="date"&&sem.time.distinct.length>=3){var dz=sem.time.distinct,gz=[];for(var iz=1;iz<dz.length;iz++)gz.push(dz[iz]-dz[iz-1]);gz.sort(function(a,b){return a-b});
    env.snapshots=gz[gz.length>>1]>=20*DAY&&!dz.every(function(x){var d8=new Date(x),e8=new Date(x+DAY);return d8.getUTCDate()===1||e8.getUTCDate()===1})}
  var keyDims=(sem.grain.entities||(sem.grain.thing?[sem.grain.thing]:[])).map(function(n){var c=sem.dims.filter(function(x){return x.name===n})[0]||cols.filter(function(x){return x.name===n})[0];return c?dimOf(c,N):null}).filter(Boolean);
  var full=keyDims.length?comboDim(keyDims,N):null;sem.thing=full;
  (function(){var ld=full&&!full.parts?full:keyDims.length===1?keyDims[0]:null;if(!ld||!ld.labels||ld.labels.length<2||ld.labels.length>30)return;var fl=0,bal=0,hit=[];ld.labels.forEach(function(l){var s=norm(l);if(RX.balance.test(s)||/\b(cash|bank|debtors|creditors|stock|loans?|equity|reserves)\b/.test(s))bal++;else if(RX.flow.exec(s.replace(FLOW_WEAK," "))||/\b(overheads?|cogs|materials|marketing|insurance|utilities|travel|depreciation|interest|subscriptions?)\b/.test(s)){fl++;hit.push(l)}});
    if(fl>=2&&fl>=.6*ld.labels.length&&!bal)env.rowSays={hit:hit.slice(0,2),col:ld.name}})();
  var seqs=null;function runs(){return seqs||(seqs=sequences(N,sem.time,full,copies))}
  var single=env.series||(env.events&&!full&&uniqueTogether([sem.time],N,copies));
  sem.grain.single=!!single;
  if(single){env.running=function(c){return runningShape(c,sem.time,N)};env.rises=function(c){return risesAlways(c,sem.time,N)}}
  if((env.panel||env.events)&&full)env.running=function(c){return runningShapeBy(c,sem.time,N,full)};
  if(sem.time)env.falls=function(c){var f=0,s=0;runs().forEach(function(rows){var p=null;rows.forEach(function(i){var x=c.values[i];if(x!==x)return;if(p!=null){s++;if(x<p)f++}p=x})});return f>=1&&f>=.15*s};
  if(single||env.panel||(env.events&&full)){env.jumps=function(c){return jumpiness(c,runs())};if(env.panel){env.fixed=function(c){return fixedPerThing(c,runs())};env.runs=runs}}
  var isKey=function(c){return !!(sem.numericKeys&&sem.numericKeys.indexOf(c.name)>=0)};
  env.ids=identities(cols.filter(function(c){return c.values&&/^(number|currency|percent)$/.test(c.type)&&!c.code&&!isKey(c)&&!(sem.time&&sem.time.col===c)}),N,sem.time,full,copies);
  var mv9=read.moves&&read.moves.names;if(mv9&&!(env.ids.ledger&&env.ids.ledger.moves&&env.ids.ledger.moves.length)){var by9=function(n){return cols.filter(function(c){return c.name===n||c.srcName===n})[0]},o9=by9(mv9.open),z9=by9(mv9.close),l9=mv9.moves.map(function(x){return {c:by9(x.name),sign:x.sign}});
    if(o9&&z9&&l9.length&&l9.every(function(x){return x.c})){var r9=env.ids.role,t9="\u201c"+z9.name+"\u201d is \u201c"+o9.name+"\u201d plus and minus the lines between";r9[o9.name]={role:"level",text:t9,by:[z9.name]};r9[z9.name]={role:"level",text:t9,by:[o9.name]};l9.forEach(function(x){r9[x.c.name]={role:"flow",text:"it is "+(x.sign>0?"added to":"taken from")+" \u201c"+o9.name+"\u201d to give \u201c"+z9.name+"\u201d",by:[o9.name,z9.name]}});
      env.ids.ledger={open:o9.name,close:z9.name,moves:l9.map(function(x){return {name:x.c.name,sign:x.sign}}),carry:false}}}
  sem.identities=env.ids;
  env.authorAdds=function(name){var a=read.adds&&read.adds[name];if(a)return "the sheet\u2019s own \u201c"+a+"\u201d row adds it up";
    if(read.wide&&read.wide.applied&&read.wide.columns&&read.wide.columns.value===name&&read.wide.adds)return "the sheet\u2019s own \u201c"+read.wide.adds+"\u201d column adds the "+(sem.time?sem.time.unit+"s":"periods")+" up";return null};
  /* "Revenue budget monitoring (\u00a3000)": the title gives the unit of every amount under it that does not name its own */
  sem.titleUnit=wearTitle(cols,sem.captions,sem.time);
  cols.forEach(function(c){
    if(!c.values||c.type==="date"||c.type==="id"||c.code||(sem.time&&sem.time.col===c)||env.year===c.name||isKey(c))return;
    var k=classify(c,env),m={name:c.name,col:c,kind:k.kind,status:k.status,evidence:k.evidence,alt:k.alt,unit:k.unit,fmt:fmtOf(c,k.unit),dp:decimalsOf(c),blanks:c.missing||0,shape:k.shape||null,viaAgg:!!k.viaAgg,ratioOf:k.ratioOf||null,property:!!k.property,unsaid:!!k.unsaid,generic:!!k.generic,captioned:!!k.captioned,capBy:k.capBy||null,capName:k.capName||null,fixedEach:k.fixedEach||!!(env.fixed&&k.kind==="balance"&&env.fixed(c)),product:k.product||null,option:!!k.option,apart:k.option?env.options.apart:undefined,derived:env.ids.derived[c.name]||null};
    if(c.type==="number"&&!m.unit.kind&&!m.unit.abbr&&m.dp>=1&&m.dp<=2&&(m.dp===2||!/\b(total|value|net|gross|balance|approved|raised|margin|variance|loss|profit)\b/.test(norm(c.name)))&&MONEY_NAME.test(norm(c.name))&&!(/\b(net|gross)\b/.test(norm(c.name))&&cols.some(function(o){return /\btare\b/.test(norm(o.name))}))&&!/\b(index|score|rate|ratio|percent|share|hours?|days?|units?|qty|quantity|count|number)\b/.test(norm(c.name))){m.cash=true;m.dp=2;m.fmt={t:"number",fixed:true}}
    /* "Percent full" over bare columns: the figures are percentages, and are shown as such */
    if((m.captioned||m.capName)&&m.kind==="rate"&&c.type==="number"&&/%|\bper ?cent(age)?\b|\bpct\b/i.test(m.capBy||"")&&c.stats&&c.stats.min>=0&&c.stats.max<=100){m.fmt={t:"percent"};m.percentage=true}
    if(k.offset)m.offset=k.offset;
    if(m.unit&&m.unit.percent)m.percentage=true;
    if(m.fmt&&(m.fmt.t==="currency"||m.unit.kind==="currency")&&!m.fmt.scale&&m.dp===1)m.dp=2;      /* money written to the penny in one row is shown to the penny in all */
    sem.measures.push(m);
  });
  var byName={};sem.measures.forEach(function(m){byName[m.name]=m});
  /* "Cost" is "Litres" times "$/L", so it is in dollars; a column headed "Rand" or "EUR" is money by its own name */
  sem.measures.forEach(function(m){if(m.unit.kind||m.unit.code||m.col.type!=="number"||(m.fmt&&m.fmt.suffix))return;
    var nm0=String(m.name).trim().replace(/^(kr|z\u0142|K\u010d|Ft|Rs)\.$/i,"$1"),sign9=/^(kr|z\u0142|k\u010d)$/i.test(nm0)?moneyToken(nm0,true,true):null,own=sign9||/^[A-Za-z\u20ac\u00a3$\u00a5\u20b9\u0142]{1,14}$/.test(nm0)&&(CCY_WORD[nm0.toLowerCase()]||CCY.test(nm0)&&/^[A-Z]{3}$/.test(nm0)||/^[\u20ac\u00a3$\u00a5\u20b9]$/.test(nm0))?moneyToken(nm0,true,true):null,u=own,p=(env.ids.product||{})[m.name];
    if(!u&&p)p.of.some(function(n){var x=/^\s*\(?([^\s\/()]{1,4})\s*(?:\/|\bper\b)\s*[A-Za-z0-9\u00b2\u00b3 ]{1,12}\)?\s*$/.exec(n)||/\(\s*([^\s\/()]{1,4})\s*(?:\/|\bper\b)[^()]{1,14}\)\s*$/.exec(n);u=x?moneyToken(x[1],true):null;return !!u});
    if(!u||u.scale)return;m.unit=Object.assign({},u,{bare:own?"":m.name});m.fmt=fmtOf(m.col,m.unit);if(m.dp===1)m.dp=2;m.moneyBy=own?"name":"price";if(own)m.capName="Amount"});
  settleTogether(sem,byName,env,N);
  /* a sum and its parts are the same kind of number: what is settled for one settles the others */
  Object.keys(env.ids.derived).forEach(function(zn){var d=env.ids.derived[zn],z=byName[zn],parts=d.of.map(function(o){return byName[o.name]});if(!z||parts.some(function(x){return !x}))return;
    var open=function(m){return m.kind==="ambiguous"},settled=function(m){return /^(flow|balance)$/.test(m.kind)};
    if(d.type==="lag"){if(settled(parts[0])||open(parts[0])){z.kind=parts[0].kind;z.status=parts[0].status;z.evidence=[d.text]}return}
    var known=[z].concat(parts).filter(settled),kinds={};known.forEach(function(m){kinds[m.kind]=1});
    if(known.length&&Object.keys(kinds).length===1){var K=known[0].kind,why=known[0].name;[z].concat(parts).forEach(function(m){if(open(m)||m.viaAgg||(m!==z&&m.unsaid&&d.type==="sum")){m.kind=K;m.status="inferred";m.shape=null;m.viaAgg=false;m.alt=K==="flow"?"balance":"flow";
      m.evidence=[m===z?d.text:"it is part of \u201c"+zn+"\u201d"].concat(why!==m.name?["\u201c"+why+"\u201d "+(K==="flow"?"is activity":"is a level")]:[])}})}});
  if(sem.grain.kind==="entity"||sem.grain.things){var quiet=sem.measures.filter(function(m){return m.kind==="rate"&&m.unsaid&&m.col.stats&&m.col.type==="number"});
    if(quiet.length>=2)sem.measures.forEach(function(m){if(m.kind!=="flow"||m.status==="confirmed"||m.col.type!=="number"||m.unit.kind||!m.col.stats||!/header counts things/.test(m.evidence[0]||""))return;
      var like=quiet.filter(function(o){var a=o.col.stats,b=m.col.stats,w=Math.min(a.max,b.max)-Math.max(a.min,b.min);return w>=.5*Math.max(a.max-a.min,b.max-b.min)&&(o.dp||0)===(m.dp||0)});
      if(like.length>=2&&like.length===quiet.length){m.kind="rate";m.unsaid=true;m.property=true;m.alt="flow";m.evidence=["it stands beside "+like.slice(0,2).map(function(o){return "\u201c"+o.name+"\u201d"}).join(" and ")+", which cover the same range and do not say that they add up, so it is compared like them"]}})}
  var MARKED=/\b(marks?|scores?|points?|rating|grades?|quiz|exams?|tests?|midterm|assignments?|papers?|rank|average|index)\b/;
  if(/^(entity|grid)$/.test(sem.grain.kind)||sem.grain.things)Object.keys(env.ids.derived).forEach(function(zn){var d=env.ids.derived[zn],z=byName[zn],ps=d.of.map(function(o){return byName[o.name]});
    if(d.type!=="sum"||!z||ps.length<2||ps.some(function(p){return !p})||!/\b(totals?|sum|overall|combined|all)\b/.test(norm(zn)))return;var g=[z].concat(ps);
    /* marks in two subjects add up for one pupil, never across the pupils */
    if(SCORED.test(norm(sem.grain.noun||""))&&!ps.every(function(p){return periodHead(p.name)}))return;
    if(g.some(function(m){return m.kind!=="rate"||!(m.unsaid||m.viaAgg)||m.ratioOf||m.col.type==="percent"||m.percentage||MARKED.test(norm(m.name))}))return;
    g.forEach(function(m){m.kind="flow";m.status="inferred";m.viaAgg=m.unsaid=m.property=false;m.alt="rate";m.evidence=[m===z?d.text+", so the sheet itself adds them up":"\u201c"+zn+"\u201d adds it to the columns beside it in every row"]})});
  sem.families=families(sem,byName);
  var famOf={};sem.families.forEach(function(F){F.cols.concat(F.total?[F.total]:[]).forEach(function(n){famOf[n]=F})});
  /* the reader's confirmations override inference; a confirmation made for another unit is set aside */
  function confirmed(id,unit){var v=picks[id];if(v==null)return null;if(basis[id]!=null&&unit!=null&&basis[id]!==unit){sem.stale.push(id);return null}return v}
  sem.measures.forEach(function(m){
    var id="kind:"+m.name,v=confirmed(id,m.unit.code);if(v==null&&famOf[m.name])v=confirmed("kind:"+famOf[m.name].key,m.unit.code);
    if(v==="balance"||v==="flow"||v==="separate"||v==="cumulative"||v==="rate"){m.kind=v;m.status="confirmed";m.evidence=["you confirmed it"];m.viaAgg=m.unsaid=m.property=m.generic=false;m.shape=null;if(v!=="rate")m.ratioOf=null;m.alt=v==="flow"?"balance":"flow"}
  });
  /* a family keeps together only while all its columns are read the same way */
  sem.families=sem.families.filter(function(F){var ks={};F.cols.forEach(function(n){ks[byName[n].kind]=1});var k=Object.keys(ks);if(k.length!==1)return false;F.kind=k[0];F.status=byName[F.cols[0]].status;if(F.status==="confirmed")F.evidence=["you confirmed it"];return /^(flow|balance|ambiguous|separate)$/.test(F.kind)||F.kind==="rate"&&F.dim==="column"&&!F.total});
  sem.measures.forEach(function(m){if(m.kind!=="cumulative"||m.status==="confirmed")return;var Q0=runs();
    sem.measures.some(function(y){if(y===m||y.kind!=="flow"||y.col.type==="percent")return false;var k=0,ok=0,tol=Math.pow(10,-Math.min(decimalsOf(m.col),decimalsOf(y.col)))*.51;
      Q0.forEach(function(rows){for(var r=1;r<rows.length;r++){var d=m.col.values[rows[r]]-m.col.values[rows[r-1]],x=y.col.values[rows[r]];if(d!==d)continue;k++;if(Math.abs(d-(x===x?x:0))<=tol)ok++}});
      if(k>=6&&ok>=.96*k){m.runsOn=y.name;return true}return false})});
  /* a relation that needs activity does not hold for a column the reader has read another way */
  var rel,free=function(n){var mm=byName[n];return !(mm&&mm.status==="confirmed"&&mm.kind!=="flow")};
  if((rel=stepsRelation(sem.measures,env.ids.derived))&&rel.stages.every(free)){sem.relations.push(rel);rel.stages.forEach(function(n){var mm=byName[n];if(mm.status!=="confirmed"){mm.kind="flow";mm.status="inferred";mm.viaAgg=mm.unsaid=mm.property=false;mm.shape=null;mm.alt="balance";mm.evidence=[rel.clue]}})}
  if((rel=planRelation(sem.measures,env.ids.derived)))sem.relations.push(rel);
  if((rel=rateRelation(sem.measures,env))&&free(rel.num)&&free(rel.den)){sem.relations.push(rel);
    [rel.num,rel.den].forEach(function(n){var mm=byName[n];if(mm&&mm.kind!=="flow"){mm.kind="flow";mm.status="inferred";mm.alt=null;mm.shape=null;mm.viaAgg=false;mm.property=mm.unsaid=false;
      mm.evidence=["\u201c"+rel.num+"\u201d never exceeds \u201c"+rel.den+"\u201d in any row, so the two are read as a part and its whole"]}})}
  if((rel=clockRelation(sem.measures,sem.time)))sem.relations.push(rel);
  if((rel=standingRelation(sem.measures,sem.grain))){sem.relations.push(rel);var pm=byName[rel.points];if(pm.status!=="confirmed"){pm.kind="rate";pm.status="inferred";pm.property=true;pm.viaAgg=pm.unsaid=false;pm.shape=null;pm.alt="flow";pm.evidence=["points place each side against the others; adding them up over the whole table says nothing"]}}
  if((rel=positionRelation(sem.ids,N)))sem.relations.push(rel);
  if((rel=currencyRelation(sem.dims,sem.measures))){sem.relations.push(rel);
    /* one row to a date, each in a currency of its own, is a list of separate amounts and not one level read again and again */
    if(/^(series|record|rows|lines)$/.test(sem.grain.kind))rel.measures.forEach(function(n){var mm=byName[n];if(mm&&mm.kind==="ambiguous"&&mm.status!=="confirmed"){mm.kind="flow";mm.status="inferred";mm.shape=null;mm.alt="balance";mm.viaAgg=mm.unsaid=mm.property=false;mm.evidence=["each row is in the currency of its own row, so the rows are separate amounts"]}})}
  if((rel=rangeRelation(sem.measures,sem.time)))sem.relations.push(rel);
  if((rel=foreignRelation(sem,confirmed)))sem.relations.push(rel);
  if((rel=eachRelation(sem,confirmed)))sem.relations.push(rel);
  if((rel=deductionRelation(sem.measures,cols)))sem.relations.push(rel);
  if((rel=wideRelation(sem,cols))){sem.relations.push(rel);
    if(!rel.cue&&!rel.level){var zt=Object.keys(env.ids.derived).filter(function(zn){var d=env.ids.derived[zn];return d.type==="sum"&&byName[zn]&&byName[zn].kind==="flow"&&rel.cols.every(function(n){return d.of.some(function(o){return o.name===n})})})[0];if(zt){rel.cue="total";rel.caption=zt;rel.from="total";rel.sum=zt}}
    if(rel.cue)rel.cols.forEach(function(n){var mm=byName[n];if(mm&&mm.status!=="confirmed"){mm.kind="flow";mm.viaAgg=false;mm.property=mm.unsaid=false;mm.alt="balance";mm.evidence=[rel.from==="total"?"the sheet\u2019s own \u201c"+rel.caption+"\u201d column adds them up":(rel.from==="header"?"the header \u201c"+rel.caption+"\u201d":"a note on the sheet")+" says \u201c"+rel.cue+"\u201d, which is activity","the column is named for a "+rel.family]}})}
  /* bills and readings that each cover their own stretch of dates, one after the other */
  var fr=cols.filter(function(c){return c.type==="date"&&c.values&&/^(from|start|starts|start date|date from|from date|period start|period from|start of period)$/.test(norm(c.name))})[0],to9=cols.filter(function(c){return c.type==="date"&&c.values&&/^(to|until|end|ends|end date|date to|to date|period end|period to|end of period)$/.test(norm(c.name))})[0];
  if(fr&&to9&&N>=3){var ix9=[],k9=0,j9=0;for(var i9=0;i9<N;i9++)if(fr.values[i9]===fr.values[i9]&&to9.values[i9]===to9.values[i9]&&to9.values[i9]>=fr.values[i9])ix9.push(i9);ix9.sort(function(a,b){return fr.values[a]-fr.values[b]});
    for(i9=1;i9<ix9.length;i9++){var gd9=(fr.values[ix9[i9]]-to9.values[ix9[i9-1]])/DAY;j9++;if(gd9>=-.01&&gd9<=1.01)k9++}
    if(ix9.length>=.9*N&&j9>=2&&k9>=.8*j9){sem.tiled={from:fr.name,to:to9.name};if(sem.grain.noun==="date"){sem.grain.noun="period";sem.grain.text="one row per period, from \u201c"+fr.name+"\u201d to \u201c"+to9.name+"\u201d"}sem.measures.forEach(function(m){if(m.status==="confirmed")return;
      var same=0,n9=0;for(var r9=0;r9<N;r9++){var v9=m.col.values[r9],d9=(to9.values[r9]-fr.values[r9])/DAY;if(v9!==v9||d9!==d9)continue;n9++;if(Math.abs(v9-d9)<.01||Math.abs(v9-d9-1)<.01)same++}
      if(n9>=3&&same>=.9*n9){m.lengthOf=true;m.kind="flow";m.viaAgg=m.unsaid=m.property=false;m.evidence=["it is the number of days from \u201c"+fr.name+"\u201d to \u201c"+to9.name+"\u201d"];return}
      if(m.kind==="ambiguous"&&(!m.generic||/\b(kwh|mwh|wh|therms?|m3|cubic|litres?|liters?|gallons?|miles|km|kilometres?|hours?|nights?|used|usage)\b/.test(norm(m.name)))){m.kind="flow";m.status="inferred";m.shape=null;m.viaAgg=m.unsaid=m.property=m.generic=false;m.alt="balance";m.evidence=["each row covers its own dates, from \u201c"+fr.name+"\u201d to \u201c"+to9.name+"\u201d, so the amounts add up"]}})}}
  if((rel=inoutRelation(sem.measures)))sem.relations.push(rel);
  if(!sem.relations.some(function(r){return /^(currency|foreign|standing)$/.test(r.type)})){if((rel=sidesRelation(sem,N,confirmed)))sem.relations.push(rel);if((rel=stoodRelation(sem,N,confirmed,cols)))sem.relations.push(rel)}
  /* several currencies: the same two rules hold inside each of them, and for a column that is already in one currency */
  else{var cc9=sem.relations.filter(function(r){return r.type==="currency"})[0];if(cc9){var inC=function(m){return cc9.measures.indexOf(m.name)>=0},home=function(m){return !inC(m)};
    if((rel=sidesRelation(sem,N,confirmed,inC))){rel.type="sidesIn";sem.relations.push(rel)}if((rel=stoodRelation(sem,N,confirmed,cols,inC))){rel.type="stoodIn";sem.relations.push(rel)}
    if(sem.measures.some(function(m){return home(m)&&(moneyM(m)||m.convertedFrom)})){if((rel=sidesRelation(sem,N,confirmed,home)))sem.relations.push(rel);if((rel=stoodRelation(sem,N,confirmed,cols,home)))sem.relations.push(rel)}}}
  twiceRelations(sem).forEach(function(r){sem.relations.push(r)});
  if(rep.length)sem.relations.push({type:"repeat",rows:rep,status:"unresolved",clue:rep.length+" "+(rep.length===1?"row repeats":"rows repeat")+" an earlier row in every column"});
  sem.measures.forEach(function(m){if(m.kind==="cumulative")sem.relations.push({type:"meter",measure:m.name,status:"inferred",clue:m.evidence[0]})});
  if(!sem.measures.length&&(sem.dims.length||sem.texts.length))sem.relations.push({type:"register",status:"inferred",clue:"no column holds quantities"});
  (I.related||[]).forEach(function(R){var j=joinRelation(cols,N,R);if(j)sem.relations.push(j)});
  sem.rel=function(type){for(var i=0;i<sem.relations.length;i++)if(sem.relations[i].type===type)return sem.relations[i];return null};
  sem.measure=function(name){return byName[name]||null};
  sem.pick=function(id,unit){return confirmed(id,unit)};
  sem.dateOrder=read.dateOrder||null;
  return sem;
}

/* ---------------- one column of amounts, and a label that says how each one counts ---------------- */
/* "Income" and "Expense", "Invoice" and "Payment", "IN" and "OUT": every amount is written as a positive number, and only the label says which way it went.
   a and b name the two sides outright and both must be present; as and bs join a side once it is certain that there are two */
var SIDES=[
  {t:"account",a:/^(invoices?|invoiced|charges?|charged|bills?|billed|(?:rent|service|monthly) (?:charge|due)s?|rent due|amount due)$/,b:/^(payments?|receipts?|payments? received|credit ?notes?|write[- ]?offs?)$/,as:/^(fees?|late fees?|interest|debit notes?|opening balance|statements?)$/,bs:/^(paid|received|credits?|refunds?|discounts?|adjustments?)$/},
  {t:"cash",a:/^(income|incomes|incoming|incomings|money in|cash in|paid in|in|credits?|cr|c|deposits?|deposited|receipts?|received|revenues?|earnings?|inflows?|takings|top[- ]?ups?|haben|h)$/,b:/^(expenses?|expenditures?|outgoings?|money out|cash out|paid out|out|debits?|dr|d|withdrawals?|withdrawn|spend|spending|spent|costs?|outflows?|bills?|payments?|soll|s)$/,
    as:/^(interest|dividends?|salary|wages?|refunds?|grants?|donations?|gifts?|sales?|cashback|contributions?|interest (?:earned|received|paid in)|direct credits?|bank credits?|faster payments? in)$/,bs:/^(fees?|charges?|bank (?:fees?|charges?)|tax|direct debits?|standing orders?|card payments?|card purchases?|atm|cash machine|cheques?|purchases?|subscriptions?|rent|loan repayments?|repayments?|faster payments? out|interest charged|pos)$/},
  {t:"cash",head:/\b(type|direction|kind|transaction|txn|movement|in out)\b/,a:/^(received|receive)$/,b:/^(paid|sent|send|given)$/},
  {t:"trade",a:/^(buys?|bought|purchased?|purchases|b)$/,b:/^(sells?|sold|sales?|s)$/},
  {t:"border",a:/^(imports?|imported|import (?:kwh|energy)|from grid)$/,b:/^(exports?|exported|export (?:kwh|energy)|to grid)$/},
  {t:"stock",a:/^(in|received|receipts?|stock in|goods in|transfers? in|delivery|deliveries|delivered|bought|made|produced|added|restock(?:ed)?|purchases?)$/,b:/^(out|issued?|issues|stock out|goods out|transfers? out|sold|sales?|used|usage|dispatch(?:ed)?|shipped|waste|wasted|wastage|damaged?|damages|broken|expired|spoil(?:ed|t|age)|removed|taken|consumed|write[- ]?offs?|written off)$/},
  {t:"loan",a:/^(loans?|drawdowns?|drawn|advances?|borrow(?:ed|ing|ings)?|lent)$/,b:/^(repayments?|repaid|paid back|payments?|repay)$/,as:/^(interest|fees?)$/},
  {t:"worth",a:/^(assets?|savings and investments|own|owned)$/,b:/^(liabilit(?:y|ies)|debts?|owed?)$/},
  {t:"owe",a:/^(receivables?|debtors?|owed to (?:me|us)|owes (?:me|us)|they owe(?: me| us)?)$/,b:/^(payables?|creditors?|(?:i|we) owe(?: them)?|owed by (?:me|us))$/},
  {t:"refund",a:/^(sales?|sold|orders?|purchases?|charges?|payments?|bookings?|subscriptions?|renewals?|donations?|tickets?|new|online|in[- ]?store|store|shop|retail|wholesale|trade|web|phone|gift cards?|vouchers?|cash sales?|card sales?)$/,b:/^(refunds?|refunded|returns?|credit ?notes?|chargebacks?|reversals?|cancellations?|voids?|voided)$/}];
var LETTERED=/\b[a-z]{1,6}\s*[\/|]\s*[a-z]{1,6}\b|soll|haben|\bs\/h\b/,NEUTRAL=/^(transfers?|internal transfers?|between accounts|opening(?: balance)?|brought forward|b\/f|adjust\w*|corrections?|exchanges?|others?|misc\w*|n\/?a|unknown|tbc|savings?|stock ?take|count|none|-)$/,
  SIDE_HEAD=/\b(type|kind|transaction|txn|direction|side|movement|in out|entry|category|class|flow|status|action|nature|dr cr|cr dr|debit credit|credit debit|buy sell|import export)\b/,
  /* how something was paid for is not which way the money went */
  HOW_PAID=/\b(cards?|methods?|means|tender|pay(?:ment)? type|payment|paid (?:by|with|via)|pay by|account type)\b/,
  HOME_LINE=/\b(groceries|grocery|mortgage|eating out|council tax|childcare|pocket money|clothes|clothing|gym|netflix|spotify|takeaways?|pets?|household|haircuts?|holidays?|school|kids|date nights?|entertainment|fun)\b/,
  TRADE_LINE=/\b(vat|corporation tax|marketing|advertising|payroll|staff|supplies|stock|materials|equipment|business rates|accountan\w+|software|hosting|contractors?|inventory|packaging|cost of (?:sales|goods))\b/,
  COST_WORD=/\b(rent|mortgage|groceries|grocery|food|utilities|electricity|electric|gas|water|bills?|transport|travel|train|bus|fuel|petrol|car|insurance|clothes|clothing|entertainment|fun|eating out|restaurants?|phone|mobile|internet|broadband|council tax|tax|childcare|subscriptions?|gifts?|health|medical|gym|coffee|household|supplies|materials|equipment|printing|venue|catering|postage|marketing|advertising|repairs?|maintenance|software|hosting|wages|salaries|staff|fees|loan|debt|holidays?|pets?|cleaning|stationery|expenses?|costs?|hire|licen[cs]es?|savings?|kids|school)\b/,
  IN_LINE=/^(income|total income|other income|revenue|turnover|takings)$/,PAY_LINE=/^(salary|salaries|paycheck|pay ?check|net pay|take[- ]?home(?: pay)?|wages|pension)$/,SUM_LINE=/\b(total|subtotal|net (?!pay)|net$|profit|surplus|deficit|balance|left over|remaining)\b/;
function sideWord(l){return norm(l).replace(/[.:*()]+/g,"").trim()}
/* "Income: salary" and "Expense - rent" name the side first */
function sideHead(l){var m=/^\s*([A-Za-z ]{2,14}?)\s*(?:[:\u2013\u2014>\/]|\s-\s)\s*\S/.exec(String(l));return m?sideWord(m[1]):null}
function sidesOf(sem,N,amounts){
  var out=null;[false,true].some(function(among){return sem.dims.some(function(d){
    if(!d.codes||!d.labels||d.labels.length<2||d.labels.length>40)return false;
    var L=d.labels.map(sideWord),used=L.map(function(){return 0}),hn=norm(d.name).replace(/[\/_-]+/g," "),raw=norm(d.name),i;for(i=0;i<N;i++)if(d.codes[i]>=0)used[d.codes[i]]++;
    if(!among){if(HOW_PAID.test(hn)&&!/\b(debit credit|credit debit|dr cr|cr dr|in out|transaction|direction)\b/.test(hn))return false;
      var heads=d.labels.map(sideHead),prefixed=heads.every(function(h,j){return !used[j]||h})&&heads.some(Boolean);
      return (L.length<=10||prefixed)&&SIDES.some(function(S){if(S.head&&!S.head.test(hn))return false;var a=[],b=[],o=[],sa=0,sb=0;
        L.forEach(function(w0,j){if(!used[j])return;var w=prefixed?heads[j]:w0,one=w.length===1&&!LETTERED.test(raw)&&!SIDE_HEAD.test(hn);
          if(one)o.push(j);else if(S.b.test(w)){b.push(j);sb++}else if(S.a.test(w)){a.push(j);sa++}else if(S.bs&&S.bs.test(w))b.push(j);else if(S.as&&S.as.test(w))a.push(j);else o.push(j)});
        if(!sa||!sb||o.length>2||o.some(function(j){return !NEUTRAL.test(prefixed?heads[j]:L[j])}))return false;
        /* "Refund" among kinds of sale: only where the column says what kind of entry a row is */
        if(S.t==="refund"&&!SIDE_HEAD.test(hn))return false;
        out={d:d,t:S.t,a:a,b:b,o:o,assumed:false,words:prefixed?heads:null};return true})}
    /* "Income" or "Salary" as one line among the costs of a budget */
    if(!/^(category|categories|type|kind|heading|item|line|budget line|description|account|head|budget heading|budget|what for|what|column \d+)$/.test(hn))return false;
    var inc=[],rest=[],home=0,cost=0,trade=0,sums=L.map(function(){return 0}),pay=false;L.forEach(function(w,j){if(!used[j])return;if(IN_LINE.test(w)||PAY_LINE.test(w)){inc.push(j);if(!IN_LINE.test(w))pay=true}else{rest.push(j);if(HOME_LINE.test(w))home++;if(COST_WORD.test(w))cost++;if(TRADE_LINE.test(w))trade++}});
    if(!L.some(function(w,j){return used[j]&&(/^(income|total income)$/.test(w)||PAY_LINE.test(w)||SUM_LINE.test(w)&&!IN_SURE.test(w))})){
      var am9=amounts?amounts():null,s9=L.map(function(){return 0});if(am9)for(i=0;i<N;i++)if(d.codes[i]>=0&&am9[i]===am9[i])s9[d.codes[i]]+=am9[i];
      var ls=lineSides(L,used,am9?s9:null);
      if(ls&&ls.odd.length<=2&&ls.odd.length<=.34*ls.n){out={d:d,t:"cash",a:ls.a,b:ls.b,o:[],odd:ls.odd,rest:"costs",assumed:true};return true}
      if(ls){out={d:d,unsure:true,a:ls.a,b:ls.b,o:[],odd:ls.odd,assumed:true};return true}}
    if(!inc.length||rest.length<3||cost<.5*rest.length||L.some(function(w,j){return used[j]&&!PAY_LINE.test(w)&&!IN_LINE.test(w)&&SUM_LINE.test(w)}))return false;
    if(!inc.some(function(j){return IN_LINE.test(L[j])})){
      /* "Wages" is a cost in a business and an income at home: only a household's own lines settle it, and only when it is the largest line */
      if(home<2||trade)return false;
      var am=amounts?amounts():null;if(!am)return false;for(i=0;i<N;i++)if(d.codes[i]>=0&&am[i]===am[i])sums[d.codes[i]]+=am[i];
      var top9=Math.max.apply(null,inc.map(function(j){return sums[j]}));if(rest.some(function(j){return sums[j]>=top9}))return false}
    else if(pay&&trade)inc=inc.filter(function(j){return IN_LINE.test(L[j])}),rest=L.map(function(w,j){return j}).filter(function(j){return used[j]&&inc.indexOf(j)<0});
    out={d:d,t:"cash",a:inc,b:rest,o:[],assumed:true};return true})});
  return out}
/* a list of lines that holds what came in as well as what went out. "Ticket sales" and "Takings" came in whatever stands beside them; "Sales" may be
   a department, and "Donations" may be given or received, so those need more around them. A line that is neither is left to the reader. */
var IN_SURE=/^((?:net |total |gross |ticket |door |bar |online |food |drinks? |shop |merchandise |merch |book |cake )sales|(?:bar|door|ticket|gate) (?:takings|income|receipts)|fees earned|fee income|(?:donations?|grants?|fees|subs|interest|payments?) received|raffle|fundraising|(?:other |rental |rent |investment |total |room hire |ticket |membership |trading )?income|revenue|turnover|takings)$/,
  IN_PERHAPS=/^(donations?|grants?|membership fees|memberships?|sponsorship|sponsors|tickets?|subs)$/,
  COST_LINE=/^cost of |\b(wages|salaries|staff|payroll|rent|rates|insurance|utilities|electric\w*|gas|water|marketing|advertising|materials|supplies|hire|venue|catering|printing|postage|equipment|repairs?|maintenance|software|hosting|accountan\w+|travel|fuel|stock|expenses?|overheads?|costs?|depreciation|tax|loan|bank charges|cleaning|food|band|dj|security|licen[cs]es?|prizes|decorations|refreshments|speakers?|sound|lighting|transport|bills|mortgage|groceries|premises)\b/,
  CORE_COST=/^cost of |\b(rent|rates|wages|salaries|staff|payroll|insurance|utilities|electric\w*|hire|venue|catering|printing|band|materials|stock|postage|security|premises)\b/;
function lineSides(L,used,sums){
  var I=[],S=[],W=[],C0=[],odd=[],core=0,home=0,n=0;L.forEach(function(w,j){if(used&&!used[j])return;n++;if(HOME_LINE.test(w))home++;if(CORE_COST.test(w))core++;
    if(IN_SURE.test(w))I.push(j);else if(/^(sales|fees)$/.test(w))S.push(j);else if(IN_PERHAPS.test(w))W.push(j);else if(COST_LINE.test(w)||COST_WORD.test(w))C0.push(j);else odd.push(j)});
  if(C0.length<2)return null;
  if(!I.length){var top=sums?Math.max.apply(null,sums):null,led=S.length&&core>=2&&(!sums||S.some(function(j){return sums[j]===top})),kind=W.filter(function(j){return /^(donations?|grants?|sponsor)/.test(L[j])}).length>=2&&!home&&core>=1;if(!led&&!kind)return null}
  return {a:I.concat(S).concat(home?[]:W),b:C0.concat(home?W:[]),odd:odd,n:n}}
function bothSides(labels){return !!lineSides((labels||[]).map(sideWord))}
/* a column that only says "in" or "out", "debit" or "credit" names a direction, never the thing a row is about */
function sideDim(d){if(!d.labels||d.labels.length<2||d.labels.length>4)return false;var L=d.labels.map(sideWord),h=norm(d.name).replace(/[\/_-]+/g," ");return SIDES.some(function(S){return S.t!=="refund"&&L.some(function(w){return S.a.test(w)})&&L.some(function(w){return S.b.test(w)})&&L.every(function(w){return (w.length>1||LETTERED.test(norm(d.name))||SIDE_HEAD.test(h))&&(S.a.test(w)||S.b.test(w))})})}
var PLAIN_AMOUNT=/^(amount|amt|value|total|sum|net|gross|quantity|qty|units?|shares?|pieces|pcs|number|no|count|how many|volume|net amount|gross amount|line total|total amount|consideration|proceeds|balance|worth|current value)$/;
function moneyM(m){return !!m.cash||m.col.type==="currency"||!!(m.unit&&m.unit.kind==="currency")||m.col.type==="number"&&!m.unit.kind&&/^(amount|amt|value|total amount|net amount|gross amount|price paid|cost|total cost|net|gross|vat|budget|actual|total|sum|worth|current value|balance)$/.test(norm(m.unit.bare||m.name))}
function sidesRelation(sem,N,pick,among){
  var ours=among||function(){return true},S=sidesOf(sem,N,function(){var x=sem.measures.filter(function(m){return ours(m)&&moneyM(m)})[0]||sem.measures.filter(ours)[0];return x?x.col.values:null});if(!S)return null;
  /* too many lines could be either: the figures are set side by side, and no total is given */
  if(S.unsure){if(!sem.time&&!among)sem.measures.filter(moneyM).forEach(function(m){if(!/^(flow|ambiguous)$/.test(m.kind)||m.status==="confirmed")return;m.kind="rate";m.alt="flow";m.unsaid=true;m.apart="Money in and money out are listed together, so no total is given.";m.evidence=["money in and money out are listed together under \u201c"+S.d.name+"\u201d"]});return null}
  /* a line that could be either is asked about; until then it is on neither side */
  var open=[];(S.odd||[]).forEach(function(j){var p=pick("side:"+S.d.name+":"+S.d.labels[j]);if(p==="in")S.a.push(j);else if(p==="out")S.b.push(j);else open.push(S.d.labels[j])});
  var d=S.d,sd=d.labels.map(function(){return 0});S.a.forEach(function(j){sd[j]=1});S.b.forEach(function(j){sd[j]=-1});
  var T=sem.time,dated=!!(T&&T.distinct&&T.distinct.length>1),level=S.t==="worth"||S.t==="owe";
  var ms=sem.measures.filter(function(m){
    if(!ours(m)||m.col.type==="percent"||m.percentage||m.ratioOf||m.convertedFrom&&!among||m.limit||m.lengthOf||/^(rate|cumulative|separate|offset|power)$/.test(m.kind)||m.kind==="balance"&&!level||m.status==="confirmed"&&m.kind!=="flow"&&!level)return false;
    if(S.assumed&&!moneyM(m)&&!/^value$/.test(norm(m.name)))return false;
    if(!among&&!moneyM(m)&&!PLAIN_AMOUNT.test(norm(m.unit.bare||m.name))&&!(m.unit.kind==="quantity"&&/^(trade|stock|border)$/.test(S.t))&&!/^(border|refund)$/.test(S.t))return false;
    /* a side that is written with minus signs already carries its direction; a few corrections inside a side do not change it */
    var pa=0,pb=0,na=0,nb=0;for(var i=0;i<N;i++){var v=m.col.values[i],s=d.codes[i]<0?0:sd[d.codes[i]];if(v!==v||!s||!v)continue;if(s>0){if(v<0)na++;else pa++}else{if(v<0)nb++;else pb++}}
    return pa>0&&pb>0&&na<=.2*(pa+na)&&nb<=.2*(pb+nb)});
  if(!ms.length)return null;
  var lab=function(ix){return ix.map(function(j){return d.labels[j]})},said=pick("sides:"+d.name),t=S.t,m0=ms.filter(moneyM)[0]||ms[0];
  /* the two halves of a journal are equal by design */
  if(t==="cash"&&S.a.concat(S.b).every(function(j){return /^(credits?|cr|c|debits?|dr|d|soll|haben|s|h)$/.test(sideWord(d.labels[j]))})){var A=0,B=0;for(var i=0;i<N;i++){var v=m0.col.values[i];if(v===v&&d.codes[i]>=0){if(sd[d.codes[i]]>0)A+=v;else if(sd[d.codes[i]]<0)B+=v}}if(N>=4&&Math.abs(A-B)<=.0005*Math.max(A,B))t="journal"}
  if(said!=="all"&&!level)ms.forEach(function(m){if(m.kind==="ambiguous"){m.kind="flow";m.status="inferred";m.shape=null;m.viaAgg=m.unsaid=m.property=m.generic=false;m.alt="balance";m.evidence=["\u201c"+d.name+"\u201d sorts the rows into "+lab(S.a).slice(0,2).join(" and ")+" and "+lab(S.b).slice(0,2).join(" and ")+", which happen during a period"]}
    if(m.kind!=="plan"&&m.evidence&&m.evidence.length<3)m.evidence=m.evidence.concat(["\u201c"+d.name+"\u201d says which way each one went, so the two directions are kept apart"])});
  /* "add every row together" is an answer to whether the amounts can be added at all */
  if(said==="all"&&!level)ms.forEach(function(m){if(m.kind==="ambiguous"){m.kind="flow";m.status="confirmed";m.shape=null;m.viaAgg=m.unsaid=m.property=m.generic=false;m.alt="balance";m.evidence=["you asked for every row to be added together"]}});
  if(said!=="all"&&level)ms.forEach(function(m){if(m.kind!=="balance"){m.kind="balance";m.status="inferred";m.shape=null;m.viaAgg=m.unsaid=m.property=m.generic=false;m.alt="flow";m.evidence=["what is owned and what is owed is a level at a moment"]}});
  return {type:"sides",dim:d.name,d:d,t:t,side:sd,a:lab(S.a),b:lab(S.b),o:lab(S.o),odd:open,settled:(S.odd||[]).map(function(j){return d.labels[j]}).filter(function(l){return open.indexOf(l)<0}),rest:S.rest||null,aw:S.a.map(function(j){return S.words?S.words[j]:sideWord(d.labels[j])}),bw:S.b.map(function(j){return S.words?S.words[j]:sideWord(d.labels[j])}),assumed:S.assumed,level:level&&dated,measures:ms.map(function(m){return m.name}),off:said==="all",status:said?"confirmed":"inferred",
    clue:S.assumed?lab(S.a).map(function(l){return "\u201c"+l+"\u201d"}).join(" and ")+" stands among the costs under \u201c"+d.name+"\u201d":"\u201c"+d.name+"\u201d sorts the rows into opposite directions, and every amount is written as a positive number"}}
/* an order that was cancelled, a deal that was lost, a claim that was turned down: the amount is on the sheet but it did not stand */
var GONE=/\b(cancell?ed|void|voided|refunded|declined|rejected|lost|withdrawn|no[- ]?shows?|did not attend|failed|bounced|written off|reversed|abandoned|denied|refused|unsuccessful|disqualified|not (?:approved|accepted|awarded|successful|proceeding))\b/,
  STILL=/\b(pending|open|proposal|negotiat\w*|leads?|qualif\w*|prospect\w*|quoted?|draft|submitted|await\w*|in progress|new|on hold|waiting|wait ?list(?:ed)?|processing|unpaid|outstanding|sent|review|discovery|demo|contacted|verbal|provisional|tentative|reserved|scheduled|upcoming|overdue|due|unconfirmed|part(?:ly|ially)?[- ]paid|to do|backlog|queued|requested|interested|follow[- ]?up|not (?:yet|started|paid|sent|decided)|undecided|tbc|enquiry|inquiry|applied|opportunity|pitch\w*|shortlist\w*)\b/,
  STOOD=/\b(completed?|paid|won|approved|accepted|confirmed|delivered|shipped|fulfilled|settled|success(?:ful)?|succeeded|active|done|attended|collected|dispatched|received|signed|granted|cleared|processed|invoiced|funded|awarded|sold|checked (?:in|out)|stayed|billed|captured|posted|closed|live|finished|booked|agreed|reimbursed|reconciled|authori[sz]ed|renewed|converted|placed|ok|valid)\b/,
  LAPSED=/\b(expired|lapsed|timed out|superseded|no response|no reply|ghosted)\b/,
  /* money that changed hands, or was spent whatever came of it, is not undone by a status */
  SPENT=/\b(costs?|postage|shipping|delivery|freight|spend|spent|expenses?|wages?|labou?r|fuel|fines?|prizes?|winnings?|pay ?outs?|refund\w*|deposits?|loss(?:es)?|penalt\w+|stakes?|paid|received|collected|repaid|charged|damages?|raised|awarded|granted|approved)\b/;
function standClass(l){var w=norm(l);return GONE.test(w)?3:STILL.test(w)?2:STOOD.test(w)?1:0}
var ENDED=/^(?:date )?(left|leaver|cancell?ed|resigned|terminated|churned|ended|moved out|departed|quit|withdrawn|deactivated)(?: (?:on|date|at))?$|^(leaving|end|termination|cancellation|leave|exit|move[- ]out|contract end|membership end|last day) date$|^date (?:of )?(leaving|termination|cancellation)$/,
  RECURS=/\b(monthly|annual|yearly|weekly|quarterly|per (?:month|year|week|annum)|pcm|pa|salary|salaries|rent|fees?|subscription|wages?|pay|premium|mrr|arr|allowance|fte|contracted hours|hours per week)\b/;
function endedRelation(sem,N,pick,cols){
  if(!/^(entity|record)$/.test(sem.grain.kind)||/\b(order|sale|transaction|payment|invoice|visit|ticket)s?\b/.test(norm(sem.grain.noun||"")))return null;
  var c=(cols||[]).filter(function(x){return x.type==="date"&&x.values&&ENDED.test(norm(x.name))})[0];if(!c)return null;
  var gone=0,i,row=new Uint8Array(N),codes=new Int32Array(N);for(i=0;i<N;i++){var y=c.values[i]===c.values[i];codes[i]=y?1:0;row[i]=y?3:1;if(y)gone++}if(!gone||gone===N)return null;
  var ms=sem.measures.filter(function(m){return m.kind==="flow"&&!m.ratioOf&&RECURS.test(norm(m.name))&&!/\b(paid|received|collected|to date|total)\b/.test(norm(m.name))&&(moneyM(m)||/\b(fte|hours)\b/.test(norm(m.name)))});if(!ms.length)return null;
  var nm=EA.stats.nice(c.name);
  return {type:"stood",dim:c.name,d:{name:c.name,labels:["No \u201c"+nm+"\u201d date","\u201c"+nm+"\u201d date given"],codes:codes},cls:[1,3],row:row,word:null,phr:{1:"with no \u201c"+nm+"\u201d date",3:"with a \u201c"+nm+"\u201d date"},fell:"ended",measures:ms.map(function(m){return m.name}),off:pick("stood:"+c.name)==="all",status:pick("stood:"+c.name)?"confirmed":"inferred",clue:"\u201c"+nm+"\u201d gives a date for the ones that have ended"}}
function stoodRelation(sem,N,pick,cols,among){
  var ours=among||function(){return true},en9=among?null:endedRelation(sem,N,pick,cols);if(en9)return en9;
  if(sem.grain.kind==="series")return null;var out=null,i,noun=norm((sem.grain.noun||"")+" "+(sem.grain.key||"")+" "+(sem.tab||""));
  if(/\b(match|game|bout|fight|race|fixture|tournament|player|team|exam|test|experiment|trial|run)(?:e?s)?\b/.test(noun))return null;
  var sold=/\b(order|sale|purchase|transaction|item|product|basket|booking|reservation)s?\b/.test(noun);
  sem.dims.some(function(d){if(!d.codes||!d.labels||!d.labels.length||d.labels.length>14)return false;var used=d.labels.map(function(){return 0}),hn=norm(d.name),cl=null,word=null;for(i=0;i<N;i++)if(d.codes[i]>=0)used[d.codes[i]]++;
    var yes=d.labels.every(function(l){return /^(y|n|yes|no|true|false|x|\u2713|0|1)$/i.test(String(l).trim())});
    if(yes){var g=/\b(cancell?ed|refunded|voided|void|declined|rejected|withdrawn|returned|reversed|refused|lost|bounced|written off|no[- ]?show)\b/.exec(hn.replace(/\?/g,""));if(!g||g[1]==="returned"&&!sold)return false;word=g[1]==="void"?"voided":g[1];cl=d.labels.map(function(l){return /^(y|yes|true|x|\u2713|1)$/i.test(String(l).trim())?3:1})}
    else{if(d.labels.length<2)return false;cl=d.labels.map(standClass);
      /* an expired membership was paid for; an expired quote or offer came to nothing */
      if(/\b(quote|quotation|offer|proposal|bid|tender|estimate|application|deal|lead|opportunit)/.test(noun+" "+hn))d.labels.forEach(function(l,j){if(LAPSED.test(norm(l)))cl[j]=3});
      /* "Returned" is money given back only where the other labels follow a sale */
      if(d.labels.some(function(l,j){return used[j]&&cl[j]===1&&/\b(delivered|completed?|shipped|sold|paid|fulfilled|dispatched)\b/.test(norm(l))}))d.labels.forEach(function(l,j){if(/\breturned\b/.test(norm(l)))cl[j]=3});
      /* "Left" beside "Active" is someone who is no longer there */
      if(d.labels.some(function(l,j){return used[j]&&/^(active|current|employed)$/.test(norm(l))}))d.labels.forEach(function(l,j){if(/^(left|leaver|former|inactive|terminated|resigned|retired|departed)$/.test(norm(l)))cl[j]=3;else if(/^(current|employed|on leave)$/.test(norm(l)))cl[j]=1});
      if(cl.some(function(c,j){return used[j]&&!c}))return false}
    var has=[0,0,0,0];cl.forEach(function(c,j){if(used[j])has[c]++});if(!has[3]||!(has[1]||has[2]||word))return false;
    var row=new Uint8Array(N);for(i=0;i<N;i++)row[i]=d.codes[i]<0?(word?1:0):cl[d.codes[i]];
    var ms=sem.measures.filter(function(m){if(!ours(m)||!/^(flow|plan|commit|pending)$/.test(m.kind)||m.ratioOf||m.convertedFrom&&!among||m.col.type==="percent"||m.lengthOf||SPENT.test(norm(m.name))&&!/\b(claim|expense|reimbursement|request|application)s?\b/.test(noun))return false;var g3=0,neg=0;for(var k=0;k<N;k++){var v=m.col.values[k];if(v!==v)continue;if(v<0)neg++;if(row[k]===3)g3+=v}return g3>0&&!neg});
    if(!ms.length)return false;
    out={type:"stood",dim:d.name,d:d,cls:cl,row:row,word:word,measures:ms.map(function(m){return m.name}),off:pick("stood:"+d.name)==="all",status:pick("stood:"+d.name)?"confirmed":"inferred",clue:"\u201c"+d.name+"\u201d marks rows that did not go ahead"};return true});
  return out}

/* ---------------- joins ---------------- */
/* a shared column name between two tables: is the key unique on each side, and what matches? */
function joinRelation(cols,N,R){
  if(!R||!R.cols)return null;
  var best=null;
  cols.forEach(function(a){if(!(a.keys||a.codes))return;R.cols.forEach(function(b){if(!(b.keys||b.codes)||norm(a.name)!==norm(b.name))return;
    var A=keyInfo(a,N),B=keyInfo(b,R.n);if(!A||!B)return;
    var la={},lb={};A.counts.forEach(function(n,k){la[a.keys?k:a.labels[k]]=n});B.counts.forEach(function(n,k){lb[b.keys?k:b.labels[k]]=n});
    var matched=[],leftOnly=[],rightOnly=[],many=[];
    Object.keys(la).forEach(function(k){if(lb[k]){matched.push(k);if(la[k]>1&&lb[k]>1)many.push({key:k,left:la[k],right:lb[k]})}else leftOnly.push(k)});
    Object.keys(lb).forEach(function(k){if(!la[k])rightOnly.push(k)});
    var score=matched.length/(Object.keys(la).length+rightOnly.length);
    if(!matched.length)return;
    if(!best||score>best.score)best={type:"join",placed:!!R.placed,key:a.name,other:R.name||"the second table",score:score,left:{rows:N,keys:Object.keys(la).length,repeats:A.repeated,counts:la},right:{rows:R.n,keys:Object.keys(lb).length,repeats:B.repeated,counts:lb},
      matched:matched,leftOnly:leftOnly,rightOnly:rightOnly,many:many,status:"unresolved",clue:"both tables have a column named \u201c"+a.name+"\u201d",rcols:R.cols,rn:R.n};
  })});
  if(best&&best.many.length&&!R.placed&&matchedOnAll(cols,N,R))return null;
  return best;
}
/* the text of one cell, for matching one table with another */
function cellKey(c,i){return c.codes?(c.codes[i]>=0?String(c.labels[c.codes[i]]):""):c.keys?String(c.keys[i]==null?"":c.keys[i]):c.values?(c.values[i]===c.values[i]?String(c.values[i]):""):""}
/* columns the two tables have in common that name rows (labels, identifiers, dates), not amounts */
function sharedCols(cols,R){var out=[];cols.forEach(function(a){if(!(a.codes||a.keys||a.type==="date"))return;var b=R.cols.filter(function(x){return norm(x.name)===norm(a.name)&&(x.codes||x.keys||x.type==="date")})[0];if(b)out.push([a,b])});return out}
function matchedOnAll(cols,N,R){
  var sh=sharedCols(cols,R);if(sh.length<2)return false;
  var one=function(k,n){var seen=new Set();for(var i=0;i<n;i++){var s="";for(var j=0;j<sh.length;j++)s+=cellKey(sh[j][k],i).trim().toLowerCase()+"\u0001";if(seen.has(s))return false;seen.add(s)}return true};
  return one(0,N)&&one(1,R.n)}

/* counters mixed in one column: read from top to bottom they fall, read thing by thing (each car, each pitch) they never do */
function ownCount(sem,m,N){
  var T=sem.time,v=m.col.values;if(!T||!T.t)return null;var ix=[],i;for(i=0;i<N;i++)if(T.t[i]===T.t[i]&&v[i]===v[i])ix.push(i);ix.sort(function(a,b){return T.t[a]-T.t[b]||a-b});var all=0;for(i=1;i<ix.length;i++)if(v[ix[i]]<v[ix[i-1]])all++;if(all<3)return null;
  return sem.dims.filter(function(d){if(!d.labels||!d.codes||d.labels.length<2||d.labels.length>12||d.labels.length>N/3)return false;var last={},n={},ok=true;ix.forEach(function(r){var c=d.codes[r];if(c<0)return;n[c]=(n[c]||0)+1;if(last[c]!=null&&v[r]<last[c])ok=false;last[c]=v[r]});return ok&&Object.keys(n).every(function(k){return n[k]>=2})})[0]||null}
EA.semantics={ownCount:ownCount,oneCase:oneCase,LASTS:LASTS,ccyCols:ccyCols,NOT_MONEY:NOT_MONEY,listUnit:listUnit,unitOne:unitOne,were:were,yesNo:yesNo,bothSides:bothSides,moneyM:moneyM,dress:dress,CCY:CCY,isCcy:isCcy,ccyFmt:ccyFmt,ccyName:ccyName,unhump:unhump,moneyToken:moneyToken,titleUnitOf:titleUnitOf,interpret:interpret,saidNumber:saidNumber,cellKey:cellKey,sharedCols:sharedCols,unitDim:unitDim,dimOf:dimOf,comboDim:comboDim,sequences:sequences,identities:identities,jumpiness:jumpiness,panelFit:panelFit,unitOf:unitOf,fmtOf:fmtOf,classify:classify,timeAxis:timeAxis,keyInfo:keyInfo,keyAt:keyAt,nounOf:nounOf,plural:plural,countWord:countWord,
  clockMin:clockMin,clockLabel:clockLabel,norm:norm,lcFirst:lcFirst,RX:RX,MONTHS:MONTHS,MONTHS_LONG:MONTHS_LONG,CCY_SYM:CCY_SYM,decimalsOf:decimalsOf};
if(typeof module!=="undefined"&&module.exports)module.exports=EA;
})(typeof self!=="undefined"?self:globalThis);
