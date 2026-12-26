/* Invented sample data: wholesale and online orders for a made-up tea supplier.
   Built from a fixed seed so every visitor sees the same report. No real company or person.
   The same 12 columns as before. Planted so the report shows off the newer analyses:
   - headline numbers: 23 months of orders, so the latest month has a previous month, the same month last year and year to date;
   - a driver: a holiday promotion lifts Online orders in the latest month, so most of that month's change comes from one channel;
   - a ratio: revenue per unit (Revenue / Units) drifts up as matcha, the priciest line, takes a growing share of units (mix). */
(function(root){
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function makeSample(){
  var R=rng(20266),i,m;
  function norm(){return Math.sqrt(-2*Math.log(1-R()))*Math.cos(6.283185307*R())}
  var A=["Marlow","Bluegate","Juniper","Copperline","Oakfield","Harrow","Linden","Saltmarsh","Kestrel","Ashby","Ridgeway","Wren","Calloway","Thistle","Larkspur","Stonebridge","Meadowlark","Quill","Greyfriar","Pinecrest","Emberly"],
      B=["Cafes","Grocers","Hotels","Provisions","Markets","Kitchens","Tea Rooms","Dining","Co-op","Bakery"],
      REG=["North","East","South","West"],LINES=[["Loose leaf",18],["Tea bags",9],["Matcha",32],["Herbal",12],["Teaware",26]];
  var cust=[],tw=0;
  for(i=0;i<42;i++){var w=1/Math.pow(i+1,.8);tw+=w;cust.push({name:A[i%21]+" "+B[(i*7+Math.floor(i/21)*4)%10],w:w,region:REG[[0,1,0,2,3,1,0,2,1,3,0,2][i%12]],big:i<5})}
  function pick(ws,tot){var x=R()*tot;for(var j=0;j<ws.length;j++){x-=ws[j];if(x<=0)return j}return ws.length-1}
  var cw=cust.map(function(c){return c.w}),rows=[],id=10001,LAST=22;
  function order(m,y,mo,dim,promo){
    var c=cust[pick(cw,tw)],day=1+Math.floor(R()*dim),dow=new Date(Date.UTC(y,mo,day)).getUTCDay();
    if((dow===0||dow===6)&&R()<.62)day=Math.max(1,Math.min(dim,day+(dow===6?-1:1)*(1+Math.floor(R()*2))));
    var ch=promo?"Online":c.big?(R()<.86?"Wholesale":"Retail partner"):(R()<Math.min(.62,.2+.021*m)?"Online":R()<.55?"Retail partner":"Wholesale");
    /* matcha's share of units grows over the two years; tea bags give way */
    var LW=[.34,.27-.007*m,.10+.009*m,.17,.10],L=LINES[pick(LW,LW.reduce(function(s,x){return s+x},0))],price=Math.round(L[1]*(1+.08*norm())*100)/100;
    var base=ch==="Wholesale"?34:ch==="Online"?9:20,units=Math.max(1,Math.round(base*Math.exp(.42*norm())));
    if(R()<.004)units*=4+Math.floor(R()*3);
    var disc=ch==="Wholesale"?8+Math.floor(R()*11):promo?10:R()<.45?0:Math.floor(R()*11);
    var rev=Math.round(units*price*(1-disc/100)*100)/100;
    var days=Math.max(1,Math.round(({North:2.8,East:3.4,South:4.1,West:6.6})[c.region]+1.3*Math.abs(norm())+(ch==="Online"?-.4:.3)));
    var sat=Math.max(1,Math.min(5,Math.round(4.75-.36*(days-3)+.62*norm()))),rr=R();
    var satS=rr<.062?"":rr<.072?"N/A":String(sat);
    var reg=c.region==="West"&&R()<.05?"west":c.region;
    rows.push([Date.UTC(y,mo,day),"TS-"+(id++),y+"-"+(mo<9?"0":"")+(mo+1)+"-"+(day<10?"0":"")+day,c.name,reg,ch,L[0],units,"$"+price.toFixed(2),disc+"%","$"+rev.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}),days,satS]);
  }
  for(m=0;m<=LAST;m++){
    var y=2025+Math.floor(m/12),mo=m%12,dim=new Date(Date.UTC(y,mo+1,0)).getUTCDate();
    var season=mo>=10?1.14:mo===9?1.06:mo===6?.93:mo===0?.95:1;
    var count=Math.round(46*Math.pow(1.027,m)*season*(1+.05*norm()));
    for(i=0;i<count;i++)order(m,y,mo,dim,false);
    /* the latest month: a holiday promotion brings in extra online orders */
    if(m===LAST)for(i=0;i<12;i++)order(m,y,mo,dim,true);
  }
  rows.sort(function(a,b){return a[0]-b[0]});
  [211,640,1033].forEach(function(k){if(rows[k])rows.splice(k+1,0,rows[k].slice())});
  var out=["Order ID,Order date,Customer,Region,Channel,Product line,Units,Unit price,Discount,Revenue,Delivery days,Satisfaction"];
  rows.forEach(function(r){out.push(r.slice(1).map(function(v){v=String(v);return /[",]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(","))});
  return out.join("\n");
}
/* Four more kinds of sheet people keep, so a visitor without a file to hand can see the one nearest their own. All of it is invented, each
   from its own fixed seed: no real person, school, shop or bank. */
function csv(head,rows){return [head].concat(rows).map(function(r){return r.map(function(v){v=String(v);return /[",]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(",")}).join("\n")}
function normal(R){return Math.sqrt(-2*Math.log(1-R()))*Math.cos(6.283185307*R())}
function two(n){return (n<10?"0":"")+n}
function makeGrades(){
  var R=rng(411),names=["Ada","Bruno","Cleo","Dev","Elif","Farah","Gus","Hana","Ivo","Jun","Kaya","Leo","Mina","Nico","Opal","Priya","Quinn","Rosa","Sami","Tess","Uma","Vera","Wes","Yara"],mean=[88,79,71,85,76],rows=[];
  names.forEach(function(n){var skill=8*normal(R);rows.push([n].concat(mean.map(function(m){return Math.max(35,Math.min(100,Math.round(m+skill+6*normal(R))))})))});
  return csv(["Student","Homework","Quiz 1","Midterm","Project","Final exam"],rows)}
function makeSurvey(){
  var R=rng(77),T=[["Support",2.7,.2],["Sales",4.1,.24],["Design",4.3,.13],["Warehouse",3.4,.28],["Finance",3.7,.15]],rows=[],i;
  function five(m){return Math.max(1,Math.min(5,Math.round(m+.85*normal(R))))}
  for(i=0;i<140;i++){var x=R(),k=0;while(k<4&&(x-=T[k][2])>0)k++;var t=T[k],h=five(t[1]);
    rows.push(["2026-11-"+two(3+Math.floor(i/14)),t[0],h,five(k===0?2.3:3.6),Math.max(0,Math.min(10,Math.round(h*2+.9*normal(R))))])}
  return csv(["Date","Team","How happy are you at work? (1-5)","Is your workload fair? (1-5)","Would you recommend working here? (0-10)"],rows)}
function makeStock(){
  var R=rng(905),L=[["Monstera","House plants",14],["Snake plant","House plants",9],["Pothos","House plants",5.5],["Peace lily","House plants",7.25],["Fiddle leaf fig","House plants",32],["ZZ plant","House plants",12],["Calathea","House plants",11],["String of pearls","Succulents",6.5],["Aloe","Succulents",4.25],["Jade plant","Succulents",5],["Echeveria","Succulents",3.1],["Haworthia","Succulents",3.6],["Olive tree","Trees",48],["Lemon tree","Trees",41],["Bay tree","Trees",37],["Japanese maple","Trees",64],
    ["Terracotta pot, small","Pots",2.2],["Terracotta pot, large","Pots",6.8],["Glazed planter","Pots",18.5],["Hanging basket","Pots",9.75],["Potting mix, 10 L","Supplies",4.6],["Orchid bark","Supplies",5.2],["Plant food","Supplies",3.9],["Watering can","Supplies",12.4],["Pruning shears","Supplies",10.9],["Moss pole","Supplies",3.3]];
  return csv(["Item","Category","On hand","Reorder at","Unit cost"],L.map(function(x){var at=x[2]>30?4:x[2]>10?10:24,n=Math.max(0,Math.round(at*(.5+2.3*R())));return [x[0],x[1],n,at,"$"+x[2].toFixed(2)]}))}
function makeBank(){
  var R=rng(3108),bal=2140.55,rows=[],m,E=[["Groceries",["Corner Grocer","Green Basket","Market Hall"],7,62,14],["Eating out",["Noodle Bar","Sunny Cafe","Pizza Corner"],5,27,9],["Transport",["City Transit","Fuel Stop"],4,31,8],["Shopping",["Book Nook","Home Goods","Shoe Shop"],2,68,26]];
  for(m=6;m<=11;m++){var t=[[1,"Rent","Housing",-1250],[1,"Payroll","Income",3180],[4,"Power and water","Bills",-(96+Math.round(1400*R())/100)],[9,"Phone plan","Bills",-38],[12,"Film streaming","Subscriptions",-15.99],[14,"Music streaming","Subscriptions",-10.99],[21,"Gym","Subscriptions",-34]];
    E.forEach(function(e){var k=e[2]+(R()<.4?1:0);for(var i=0;i<k;i++)t.push([1+Math.floor(28*R()),e[1][Math.floor(e[1].length*R())],e[0],-Math.max(4,Math.round(100*(e[3]*(e[0]==="Eating out"?1+.13*(m-6):1)+e[4]*normal(R)))/100)])});
    if(m===8)t.push([17,"Flights","Travel",-412.4]);t.sort(function(a,b){return a[0]-b[0]});
    t.forEach(function(x){bal=Math.round(100*(bal+x[3]))/100;rows.push(["2026-"+two(m)+"-"+two(x[0]),x[1],x[2],(x[3]<0?"-$":"$")+Math.abs(x[3]).toFixed(2),"$"+bal.toFixed(2)])})}
  return csv(["Date","Description","Category","Amount","Balance"],rows)}
var LIST=[{id:"tea",label:"Shop orders",name:"Fernhill Tea Supply orders",title:"Fernhill Tea Supply: orders review",make:makeSample},
  {id:"bank",label:"Bank statement",name:"Everyday account",title:"Everyday account, June to November",make:makeBank},
  {id:"grades",label:"Class grades",name:"Class 7B grades",title:"Class 7B: grades this term",make:makeGrades},
  {id:"survey",label:"Staff survey",name:"Staff survey",title:"Staff survey, November 2026",make:makeSurvey},
  {id:"stock",label:"Shop stock",name:"Plant shop stock",title:"Plant shop: stock on hand",make:makeStock}];
var S={name:LIST[0].name,make:makeSample,list:LIST};
if(typeof module==="object"&&module.exports)module.exports=S;else root.SampleData=S;
})(typeof self!=="undefined"?self:this);
