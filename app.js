/* دفتر — shift ledger */
(function(){
'use strict';
var API='https://script.google.com/macros/s/AKfycbyzpOjLXbHqWveSnK3_yan2Nh49NqJhnrxKYx7yRF21187uPg4FDrYQHk2LMRtdONFS/exec';
var K={sh:'df.shifts',q:'df.queue',dr:'df.drivers',last:'df.lastDriver'};
var MONTHS=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
function $(s,r){return (r||document).querySelector(s)}
function load(k,d){try{var v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
var shifts=load(K.sh,[])||[];
var queue=load(K.q,[])||[];
var drivers=load(K.dr,null)||[{id:'mostafa',name:'مصطفي'},{id:'youssef',name:'يوسف'}];
var screen='entry',range=7,editId=null,curDriver=load(K.last,null)||drivers[0].id;
var syncing=false,errFlag=false,dirty=false,instEv=null,app=null;

/* ---------- helpers ---------- */
function pad(n){return (n<10?'0':'')+n}
function numOrNull(v){if(v==null)return null;var s=String(v).replace(/[^\d.\-]/g,'');if(s===''||s==='-')return null;var n=parseFloat(s);return isFinite(n)?n:null}
function num(v){var n=numOrNull(v);return n==null?0:n}
function fmt0(n){return Math.round(n).toLocaleString('en-US')}
function fmt1(n){return (Math.round(n*10)/10).toLocaleString('en-US')}
function fmt2(n){return (Math.round(n*100)/100).toLocaleString('en-US',{maximumFractionDigits:2})}
function tm(s){var p=String(s||'').split(':');if(p.length<2)return null;var h=parseInt(p[0],10),m=parseInt(p[1],10);if(!isFinite(h)||!isFinite(m))return null;return h*60+m}
function minsOf(e){var a=tm(e.start),b=tm(e.end);if(a==null||b==null)return 0;var d=b-a;if(d<0)d+=1440;return d}
function hm(m){m=Math.max(0,Math.round(m));return Math.floor(m/60)+':'+pad(m%60)}
function isoOf(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function todayISO(){return isoOf(new Date())}
function parseISO(s){var p=String(s||'').split('-');if(p.length<3)return new Date();return new Date(+p[0],+p[1]-1,+p[2])}
function shiftDay(d,n){var x=new Date(d.getTime());x.setDate(x.getDate()+n);return x}
function dateAr(s){var d=parseISO(s);return d.getDate()+' '+MONTHS[d.getMonth()]+' '+d.getFullYear()}
function shortAr(s){var d=parseISO(s);return d.getDate()+' '+MONTHS[d.getMonth()]}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function uid(){return 's'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}

function calc(e){
  var mins=minsOf(e);
  var a=numOrNull(e.odoA),b=numOrNull(e.odoB);
  var km=(a!=null&&b!=null&&b>=a)?(b-a):0;
  var ap=numOrNull(e.appKm);
  var gapKm=(ap!=null&&km>0)?(km-ap):null;
  var gapPct=(ap!=null&&km>0)?((km-ap)/km*100):null;
  var rev=num(e.revenue),sp=num(e.spent),net=rev-sp;
  return {mins:mins,km:km,gapKm:gapKm,gapPct:gapPct,rev:rev,spent:sp,net:net,perHour:mins>0?net/(mins/60):0};
}
function byId(id){for(var i=0;i<shifts.length;i++)if(shifts[i].id===id)return shifts[i];return null}
function driverIdx(id){for(var i=0;i<drivers.length;i++)if(drivers[i].id===id)return i;return 0}
function driverName(id){var d=drivers[driverIdx(id)];return d?d.name:id}
function driverColor(id){return 'var(--c'+(driverIdx(id)%4)+')'}
function driverRows(drv,from,to){return shifts.filter(function(e){return e.driver===drv&&e.date>=from&&e.date<=to})}
function sumRows(rows){var o={net:0,mins:0,km:0,rev:0,spent:0};rows.forEach(function(e){var c=calc(e);o.net+=c.net;o.mins+=c.mins;o.km+=c.km;o.rev+=c.rev;o.spent+=c.spent});return o}
function avgGap(drv,days){
  days=days||7;
  var to=todayISO(),from=isoOf(shiftDay(new Date(),-(days-1)));
  var vals=driverRows(drv,from,to).map(function(e){return calc(e).gapPct}).filter(function(v){return v!=null});
  if(!vals.length)return null;
  return vals.reduce(function(a,b){return a+b},0)/vals.length;
}

/* ---------- sync ---------- */
function enqueue(op){queue.push(op);save(K.q,queue)}
function statusInfo(){
  if(!API)return {label:'مش متزامن',ok:false,tip:'مفيش رابط سيرفر'};
  if(!navigator.onLine)return {label:'أوفلاين',ok:false,tip:'مفيش نت — الشفتات بتتحفظ على الجهاز وهتترفع لوحدها'};
  if(syncing||queue.length)return {label:'بيحفظ…',ok:true,tip:'بيتم الرفع'};
  if(errFlag)return {label:'مش متزامن',ok:false,tip:'آخر محاولة فشلت'};
  return {label:'متزامن',ok:true,tip:'كل حاجة مرفوعة'};
}
function paintStatus(){
  var s=statusInfo(),el=$('#syncchip');
  if(!el)return;
  el.innerHTML='<i class="'+(s.ok?'':'warn')+'"></i>'+s.label;
  el.title=s.tip;
}
function flush(){
  if(!queue.length)return Promise.resolve();
  var op=queue[0];
  return fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(op)})
    .then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json().catch(function(){return {ok:true}})})
    .then(function(j){if(j&&j.ok===false)throw new Error('rejected');queue.shift();save(K.q,queue);return flush()});
}
function tstr(v){
  v=String(v==null?'':v);
  var m=v.match(/T(\d\d):(\d\d)/);
  return m?(m[1]+':'+m[2]):v.slice(0,5);
}
function normalize(e){
  return {id:String(e.id||''),driver:String(e.driver||''),date:String(e.date||'').slice(0,10),start:tstr(e.start),end:tstr(e.end),
    odoA:num(e.odoA),odoB:num(e.odoB),appKm:(e.appKm===''||e.appKm==null)?null:num(e.appKm),
    revenue:num(e.revenue),spent:num(e.spent),note:String(e.note||''),updatedAt:+(e.updatedAt||0)};
}
function pull(){
  return fetch(API+(API.indexOf('?')<0?'?':'&')+'t='+Date.now(),{cache:'no-store'})
    .then(function(r){if(!r.ok)throw new Error('http '+r.status);return r.json()})
    .then(function(j){
      if(j&&j.rows&&j.rows.length!==undefined){
        shifts=j.rows.map(normalize).filter(function(e){return e.id});
        save(K.sh,shifts);
      }
    });
}
function sync(){
  if(!API||syncing)return;
  if(!navigator.onLine){paintStatus();return}
  syncing=true;paintStatus();
  flush().then(pull).then(function(){errFlag=false}).catch(function(){errFlag=true}).then(function(){
    syncing=false;paintStatus();
    if(!(screen==='entry'&&dirty))render(true);
  });
}

/* ---------- view: shell ---------- */
function header(){
  var st=statusInfo();
  var inst=instEv?'<button class="tbtn" data-act="install" aria-label="ثبت على الشاشة" title="ثبت على الشاشة"><svg viewBox="0 0 24 24"><path d="M12 4v9M8.5 10l3.5 3.5L15.5 10M5 19h14"/></svg></button>':'';
  return '<header class="top"><div class="brand"><img class="logo" src="favicon.svg" alt=""><div>'+
    '<div class="bname">دفتر</div><div class="bsub">حسابات الشفتات</div></div></div>'+
    '<div class="topright">'+inst+
    '<span class="sync" id="syncchip" title="'+st.tip+'"><i class="'+(st.ok?'':'warn')+'"></i>'+st.label+'</span>'+
    '<button class="tbtn" data-act="theme" aria-label="الوضع">'+
      '<svg class="i-moon" viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg>'+
      '<svg class="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/></svg>'+
    '</button></div></header>';
}
function tabs(){
  var t=[['entry','شفت جديد','<circle cx="12" cy="12" r="9"/><path d="M12 8.5v7M8.5 12h7"/>'],
         ['log','السجل','<path d="M9 6h11M9 12h11M9 18h7"/><circle cx="4.5" cy="6" r="1.3"/><circle cx="4.5" cy="12" r="1.3"/><circle cx="4.5" cy="18" r="1.3"/>'],
         ['charts','الرسوم','<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 15.5l4-5 3 2.5 4-6"/>']];
  return '<nav class="tabs">'+t.map(function(x){
    return '<button class="tab'+(screen===x[0]?' on':'')+'" data-nav="'+x[0]+'"><svg viewBox="0 0 24 24">'+x[2]+'</svg><span>'+x[1]+'</span></button>';
  }).join('')+'</nav>';
}

/* ---------- view: entry ---------- */
function viewEntry(){
  var e=editId?byId(editId):null;
  var date=e?e.date:todayISO();
  var drv=e?e.driver:(curDriver||drivers[0].id);
  curDriver=drv;
  var chips=drivers.map(function(d){
    return '<button class="chip'+(d.id===drv?' on':'')+'" data-drv="'+esc(d.id)+'"><i class="dot" style="--c:'+driverColor(d.id)+'"></i>'+esc(d.name)+'</button>';
  }).join('')+'<button class="chip add" data-add-driver>+ اسم جديد</button>';
  var v=function(x){return e&&e[x]!=null?esc(e[x]):''};
  return '<section class="screen">'+
    '<div class="head"><h1>'+(e?'تعديل شفت':'شفت جديد')+'</h1><span class="today">'+(e?dateAr(date):'اليوم · '+shortAr(date))+'</span></div>'+
    '<div class="chips">'+chips+'</div>'+
    '<div class="card"><div class="cardrow"><span class="lbl">التاريخ</span>'+
      '<div class="tapwrap"><div class="fakeinput date" id="d-date">'+dateAr(date)+'</div>'+
      '<input id="f-date" type="date" class="ghost" value="'+date+'"></div></div></div>'+
    '<div class="card"><div class="two">'+
      '<label class="field"><span>بداية الشفت</span><div class="tapwrap"><div class="fakeinput'+(v('start')?'':' empty')+'" id="d-start">'+(v('start')||'--:--')+'</div><input id="f-start" type="time" class="ghost" value="'+v('start')+'"></div></label>'+
      '<label class="field"><span>نهاية الشفت</span><div class="tapwrap"><div class="fakeinput'+(v('end')?'':' empty')+'" id="d-end">'+(v('end')||'--:--')+'</div><input id="f-end" type="time" class="ghost" value="'+v('end')+'"></div></label></div>'+
      '<div class="calc"><span>عدد ساعات العمل</span><b id="c-hours">0:00<i>ساعة</i></b></div></div>'+
    '<div class="card"><div class="ctitle">عداد العربية <span>تكتبه كل شفت</span></div>'+
      '<div class="two">'+
        '<label class="field"><span>قبل</span><input id="f-a" type="number" inputmode="numeric" step="1" placeholder="0" value="'+(e&&e.odoA?e.odoA:'')+'"></label>'+
        '<label class="field"><span>بعد</span><input id="f-b" type="number" inputmode="numeric" step="1" placeholder="0" value="'+(e&&e.odoB?e.odoB:'')+'"></label>'+
      '</div>'+
      '<div class="calc"><span>المسافة من العداد</span><b id="c-km">0<i>كم</i></b></div>'+
      '<label class="field mt"><span>مسافة البرنامج</span><input id="f-app" type="number" inputmode="decimal" step="0.1" placeholder="من inDrive" value="'+(e&&e.appKm!=null?e.appKm:'')+'"></label>'+
      '<div class="gapstrip"><div><span>الفرق</span><b id="c-gap">—</b></div><div><span>النسبة</span><b id="c-pct" dir="ltr">—</b></div><div><span>متوسط 7 أيام</span><b id="c-avg" dir="ltr">—</b></div></div></div>'+
    '<div class="card">'+
      '<div class="mfield"><span>الواصل</span><div class="inwrap"><input class="money" id="f-rev" type="number" inputmode="decimal" step="0.01" placeholder="0" value="'+(e&&e.revenue?e.revenue:'')+'"><i>جنيه</i></div></div>'+
      '<div class="mfield mt"><span>المنصرف</span><div class="inwrap"><input id="f-sp" type="number" inputmode="decimal" step="0.01" placeholder="0" value="'+(e&&e.spent?e.spent:'')+'"><i>جنيه</i></div>'+
        '<div class="hint">العمولة والبنزين والرسوم كلها بتتسجل هنا</div></div>'+
      '<div class="mfield mt"><span>ملاحظات</span><div class="inwrap"><input class="txt" id="f-note" type="text" placeholder="مثال: بنزين 200 · عمولة 140" value="'+v('note')+'"></div></div></div>'+
    '<div class="net"><div class="nlbl">الصافي</div><div class="nval"><b id="c-net">0</b><i>جنيه</i></div><div class="nmeta" id="c-meta">—</div></div>'+
    '<div class="err" id="f-err"></div>'+
    '<button class="save" data-save>'+(e?'حفظ التعديل':'حفظ الشفت')+'</button>'+
    (e?'<button class="del" data-del>حذف الشفت</button>':'')+
    '</section>';
}
function formVals(){
  var g=function(id){var n=$('#'+id);return n?n.value:''};
  return {date:g('f-date'),start:g('f-start'),end:g('f-end'),odoA:g('f-a'),odoB:g('f-b'),appKm:g('f-app'),revenue:g('f-rev'),spent:g('f-sp'),note:g('f-note')};
}
function syncLabels(){
  var v=formVals();
  var setT=function(id,txt,empty){var n=$('#'+id);if(!n)return;n.textContent=txt;n.classList.toggle('empty',!!empty)};
  setT('d-start',v.start||'--:--',!v.start);
  setT('d-end',v.end||'--:--',!v.end);
  if(v.date)setT('d-date',dateAr(v.date),false);
}
function refreshCalc(){
  if(!$('#f-start'))return;
  syncLabels();
  var v=formVals(),c=calc(v);
  var set=function(id,html){var n=$('#'+id);if(n)n.innerHTML=html};
  set('c-hours',hm(c.mins)+'<i>ساعة</i>');
  set('c-km',fmt0(c.km)+'<i>كم</i>');
  set('c-gap',c.gapKm==null?'—':fmt1(c.gapKm)+' كم');
  set('c-pct',c.gapPct==null?'—':fmt1(c.gapPct)+'%');
  var a=avgGap(curDriver,7);
  set('c-avg',a==null?'—':fmt1(a)+'%');
  set('c-net',fmt0(c.net));
  set('c-meta',c.mins>0?fmt0(c.perHour)+' جنيه في الساعة · '+hm(c.mins)+' ساعة':'اكتب وقت البداية والنهاية');
}
function fail(msg){var n=$('#f-err');if(n){n.textContent=msg;n.classList.add('on')}window.scrollTo(0,document.body.scrollHeight)}
function clearErr(){var n=$('#f-err');if(n){n.textContent='';n.classList.remove('on')}}
function doSave(){
  clearErr();
  var v=formVals();
  if(!curDriver)return fail('اختار السواق');
  if(!v.date)return fail('اكتب التاريخ');
  if(!v.start||!v.end)return fail('اكتب بداية ونهاية الشفت');
  var a=numOrNull(v.odoA),b=numOrNull(v.odoB);
  if(a==null||b==null)return fail('اكتب قراءة العداد قبل وبعد');
  if(b<a)return fail('قراءة العداد بعد لازم تكون أكبر من قبل');
  var obj={id:editId||uid(),driver:curDriver,date:v.date,start:v.start,end:v.end,odoA:a,odoB:b,
    appKm:numOrNull(v.appKm),revenue:num(v.revenue),spent:num(v.spent),note:String(v.note||'').trim(),updatedAt:Date.now()};
  var i=-1;for(var k=0;k<shifts.length;k++)if(shifts[k].id===obj.id)i=k;
  if(i>=0)shifts[i]=obj;else shifts.unshift(obj);
  save(K.sh,shifts);
  enqueue({op:'put',entry:obj});
  toast(editId?'تم التعديل':'تم حفظ الشفت');
  editId=null;dirty=false;screen='log';
  render();sync();
}
function deleteRow(id){
  var e=null;for(var i=0;i<shifts.length;i++)if(shifts[i].id===id)e=shifts[i];
  if(!e)return;
  if(!window.confirm('أحذف شفت '+shortAr(e.date)+'؟'))return;
  shifts=shifts.filter(function(x){return x.id!==id});
  save(K.sh,shifts);
  enqueue({op:'del',id:id});
  toast('تم الحذف');
  render();sync();
}
function doDelete(){
  if(!editId)return;
  if(!window.confirm('أحذف الشفت ده؟'))return;
  var id=editId;
  shifts=shifts.filter(function(e){return e.id!==id});
  save(K.sh,shifts);
  enqueue({op:'del',id:id});
  editId=null;dirty=false;screen='log';
  toast('تم الحذف');
  render();sync();
}

/* ---------- view: log ---------- */
function monthsList(){
  var set={},t=new Date();
  set[isoOf(t).slice(0,7)]=1;
  shifts.forEach(function(e){if(e.date)set[e.date.slice(0,7)]=1});
  return Object.keys(set).sort().reverse();
}
function viewLog(){
  var t=new Date();
  var m=(viewLog._m)||isoOf(t).slice(0,7);
  var list=monthsList();
  if(list.indexOf(m)<0)m=list[0]||isoOf(t).slice(0,7);
  var rows=shifts.filter(function(e){return (e.date||'').slice(0,7)===m}).sort(function(a,b){
    if(a.date!==b.date)return a.date<b.date?1:-1;
    return (b.start||'').localeCompare(a.start||'');
  });
  var sum=sumRows(rows);
  var opts=list.map(function(x){
    var y=+x.slice(0,4),mo=+x.slice(5,7)-1;
    return '<option value="'+x+'"'+(x===m?' selected':'')+'>'+MONTHS[mo]+' '+y+'</option>';
  }).join('');
  var body='';
  if(!shifts.length){
    body='<div class="card empty"><b>لسه مفيش شفتات</b><span>أول شفت تكتبه من تبويب «شفت جديد» هيظهر هنا.</span></div>';
  }else if(!rows.length){
    body='<div class="card empty"><b>مفيش شفتات الشهر ده</b><span>اختار شهر تاني من فوق.</span></div>';
  }else{
    var byDay={},order=[];
    rows.forEach(function(e){if(!byDay[e.date]){byDay[e.date]=[];order.push(e.date)}byDay[e.date].push(e)});
    body=order.map(function(d){
      var items=byDay[d].map(function(e){
        var c=calc(e);
        return '<article class="entry" data-edit="'+esc(e.id)+'">'+
          '<i class="dot" style="--c:'+driverColor(e.driver)+'"></i>'+
          '<div class="emain"><div class="ename">'+esc(driverName(e.driver))+'</div>'+
          '<div class="emeta">'+esc(e.start||'')+' – '+esc(e.end||'')+' · '+hm(c.mins)+' ساعة</div></div>'+
          '<div class="eamt"><div class="enet">'+fmt0(c.net)+'</div>'+
          '<div class="ekm">'+fmt0(c.km)+' كم · فرق <span dir="ltr">'+(c.gapPct==null?'—':fmt1(c.gapPct)+'%')+'</span></div></div>'+
          '<div class="eacts">'+
            '<button class="eact" data-edit="'+esc(e.id)+'" aria-label="تعديل" title="تعديل"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>'+
            '<button class="eact danger" data-delrow="'+esc(e.id)+'" aria-label="حذف" title="حذف"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>'+
          '</div></article>';
      }).join('');
      var isToday=d===todayISO();
      return '<div class="daylbl">'+(isToday?'اليوم · ':'')+shortAr(d)+'<i></i></div><div class="group">'+items+'</div>';
    }).join('');
  }
  return '<section class="screen">'+
    '<div class="head"><h1>السجل</h1><label class="monthpick"><select id="f-month">'+opts+'</select></label></div>'+
    '<div class="card totals">'+
      '<div class="t"><b>'+fmt0(sum.net)+'</b><span>صافي الشهر</span></div>'+
      '<div class="t"><b>'+hm(sum.mins)+'</b><span>ساعات</span></div>'+
      '<div class="t"><b>'+fmt0(sum.km)+'</b><span>كم</span></div></div>'+
    '<div class="card"><div class="ctitle">تصدير الشهر <span>'+MONTHS[+m.slice(5,7)-1]+' '+m.slice(0,4)+'</span></div>'+
      '<div class="exbtns"><button class="exbtn" data-export="csv">Excel (CSV)</button><button class="exbtn" data-export="pdf">PDF</button></div></div>'+
    body+'</section>';
}

/* ---------- view: charts ---------- */
function seriesFor(drv,metric,rg){
  var out=[],t=new Date(),i,d,rows;
  if(rg===1){
    rows=shifts.filter(function(e){return e.driver===drv&&e.date===todayISO()})
      .sort(function(a,b){return (a.start||'').localeCompare(b.start||'')});
    rows.forEach(function(e){var c=calc(e);out.push(metric==='money'?c.net:metric==='hours'?c.mins/60:c.km)});
  }else{
    for(i=rg-1;i>=0;i--){
      d=isoOf(shiftDay(t,-i));
      rows=shifts.filter(function(e){return e.driver===drv&&e.date===d});
      var s=sumRows(rows);
      out.push(metric==='money'?s.net:metric==='hours'?s.mins/60:s.km);
    }
  }
  return out;
}
function prevSum(drv,rg){
  var t=new Date(),rows;
  if(rg===1){
    rows=shifts.filter(function(e){return e.driver===drv&&e.date===isoOf(shiftDay(t,-1))});
  }else{
    var to=isoOf(shiftDay(t,-rg)),from=isoOf(shiftDay(t,-2*rg+1));
    rows=shifts.filter(function(e){return e.driver===drv&&e.date>=from&&e.date<=to});
  }
  return sumRows(rows);
}
function tick(drv,metric,label,unit,formatter){
  var vals=seriesFor(drv,metric,range);
  var total=vals.reduce(function(a,b){return a+b},0);
  var prev=prevSum(drv,range);
  var p=metric==='money'?prev.net:metric==='hours'?prev.mins/60:prev.km;
  var delta='';
  if(p>0){
    var pct=(total-p)/p*100;
    delta='<div class="tdelta '+(pct>=0?'up':'down')+'">'+(pct>=0?'▲':'▼')+' '+fmt1(Math.abs(pct))+'%</div>';
  }else{
    delta='<div class="tdelta">—</div>';
  }
  var shown=metric==='hours'?hm(total*60):fmt0(total);
  return '<div class="tick" style="--c:'+driverColor(drv)+'">'+
    '<div class="tl"><div class="tname">'+label+'</div>'+
    '<div class="tval"><b>'+shown+'</b><i>'+unit+'</i></div>'+delta+'</div>'+
    '<div class="spark" data-vals="'+vals.map(function(v){return Math.round(v*100)/100}).join(',')+'"></div></div>';
}
function viewCharts(){
  var win;
  if(range===1){
    win=shifts.filter(function(e){return e.date===todayISO()});
  }else{
    var to=todayISO(),from=isoOf(shiftDay(new Date(),-(range-1)));
    win=shifts.filter(function(e){return e.date>=from&&e.date<=to});
  }
  var seg=[[1,'يوم'],[7,'7 أيام'],[30,'30 يوم']].map(function(x){
    return '<button class="'+(range===x[0]?'on':'')+'" data-range="'+x[0]+'">'+x[1]+'</button>';
  }).join('');
  var blocks='';
  if(!win.length){
    blocks='<div class="card empty"><b>'+(range===1?'مفيش شفتات النهاردة':'مفيش شفتات في الفترة دي')+'</b><span>الرسوم بتترسم من الشفتات اللي بتسجلها.</span></div>';
  }else{
    drivers.forEach(function(d){
      var rows=win.filter(function(e){return e.driver===d.id});
      if(!rows.length)return;
      blocks+='<div class="dhead"><i class="dot" style="--c:'+driverColor(d.id)+'"></i><span class="dn">'+esc(d.name)+'</span>'+
        '<span class="ds">'+(range===1?'النهاردة':'آخر '+range+' يوم')+'</span></div>'+
        tick(d.id,'money','الفلوس','جنيه')+
        tick(d.id,'hours','الساعات','ساعة')+
        tick(d.id,'km','المسافة','كم');
    });
  }
  var foot=range===1?'كل نقطة = شفت النهاردة':'كل نقطة = يوم · آخر '+range+' يوم لكل سواق بلونه.';
  return '<section class="screen">'+
    '<div class="head"><h1>الرسوم</h1><div class="range">'+seg+'</div></div>'+
    blocks+'<div class="tfoot">'+foot+'</div></section>';
}

/* ---------- sparklines ---------- */
function path(pts){
  var d='M'+pts[0][0].toFixed(2)+','+pts[0][1].toFixed(2);
  for(var i=1;i<pts.length;i++){
    var x0=pts[i-1][0],y0=pts[i-1][1],x1=pts[i][0],y1=pts[i][1],cx=(x0+x1)/2;
    d+=' C'+cx.toFixed(2)+','+y0.toFixed(2)+' '+cx.toFixed(2)+','+y1.toFixed(2)+' '+x1.toFixed(2)+','+y1.toFixed(2);
  }
  return d;
}
function drawSparks(){
  var gid=0;
  Array.prototype.forEach.call(document.querySelectorAll('.spark'),function(host){
    var raw=host.getAttribute('data-vals')||'';
    var vals=raw.split(',').filter(function(s){return s!==''}).map(Number);
    if(!vals.length)vals=[0];
    var W=Math.max(60,host.clientWidth||150),H=Math.max(24,host.clientHeight||46),pad2=5;
    var min=Math.min.apply(null,vals),max=Math.max.apply(null,vals),span=(max-min)||1;
    var pts;
    if(vals.length===1){pts=[[pad2,H/2],[W-pad2,H/2]]}
    else{pts=vals.map(function(v,i){return [pad2+i*(W-pad2*2)/(vals.length-1),H-pad2-((v-min)/span)*(H-pad2*2)]})}
    var d=path(pts),id='g'+(++gid),last=pts[pts.length-1];
    var area=d+' L'+last[0].toFixed(2)+','+H+' L'+pts[0][0].toFixed(2)+','+H+' Z';
    host.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" width="100%" height="100%">'+
      '<defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1">'+
        '<stop offset="0" stop-color="currentColor" stop-opacity=".28"/>'+
        '<stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>'+
      '<path d="'+area+'" fill="url(#'+id+')"/>'+
      '<path d="'+d+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'+
      pts.map(function(pt,i){
        var r=(i===pts.length-1)?3.2:2.2;
        var op=(i===pts.length-1)?1:.55;
        return '<circle cx="'+pt[0].toFixed(2)+'" cy="'+pt[1].toFixed(2)+'" r="'+r+'" fill="currentColor" fill-opacity="'+op+'"/>';
      }).join('')+'</svg>';
  });
}

/* ---------- export ---------- */
function monthRows(m){
  return shifts.filter(function(e){return (e.date||'').slice(0,7)===m}).sort(function(a,b){
    if(a.date!==b.date)return a.date<b.date?-1:1;
    return (a.start||'').localeCompare(b.start||'');
  });
}
function csvCell(v){
  v=(v==null?'':String(v));
  return /[",\n\r;]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
}
function doExportCSV(){
  var m=viewLog._m||isoOf(new Date()).slice(0,7);
  var rows=monthRows(m);
  if(!rows.length){toast('مفيش شفتات تتصدّر');return}
  var head=['التاريخ','السواق','البداية','النهاية','الساعات','العداد قبل','العداد بعد','المسافة','مسافة البرنامج','الفرق كم','الفرق %','الواصل','المنصرف','ملاحظات','الصافي','جنيه في الساعة'];
  var lines=[head.map(csvCell).join(',')];
  rows.forEach(function(e){
    var c=calc(e);
    lines.push([e.date,driverName(e.driver),e.start,e.end,hm(c.mins),e.odoA,e.odoB,c.km,
      (e.appKm==null?'':e.appKm),(c.gapKm==null?'':fmt2(c.gapKm)),(c.gapPct==null?'':fmt1(c.gapPct)),
      c.rev,c.spent,e.note,c.net,fmt0(c.perHour)].map(csvCell).join(','));
  });
  var sum=sumRows(rows);
  var pn=function(n){return String(Math.round(n*100)/100)};
  lines.push(['الإجمالي','','','',hm(sum.mins),'','',pn(sum.km),'','','',pn(sum.rev),pn(sum.spent),'',pn(sum.net),'']);
  var csv='\ufeff'+lines.join('\r\n');
  var blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  var url=URL.createObjectURL(blob);
  var a=document.createElement('a');
  a.href=url;a.download='daftar-'+m+'.csv';
  document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(url);if(a.parentNode)a.parentNode.removeChild(a)},1500);
  toast('اتصدّر ملف Excel');
}
function doExportPDF(){
  var m=viewLog._m||isoOf(new Date()).slice(0,7);
  var rows=monthRows(m);
  if(!rows.length){toast('مفيش شفتات تتصدّر');return}
  var sum=sumRows(rows);
  var old=document.getElementById('printsheet');
  if(old&&old.parentNode)old.parentNode.removeChild(old);
  var body='<table><thead><tr>'+
    ['التاريخ','السواق','من','إلى','ساعات','كم','فرق','الواصل','المنصرف','الصافي','جنيه/ساعة','ملاحظات']
      .map(function(h){return '<th>'+h+'</th>'}).join('')+
    '</tr></thead><tbody>'+
    rows.map(function(e){
      var c=calc(e);
      return '<tr><td dir="ltr">'+esc(e.date)+'</td><td>'+esc(driverName(e.driver))+'</td>'+
        '<td dir="ltr">'+esc(e.start||'')+'</td><td dir="ltr">'+esc(e.end||'')+'</td>'+
        '<td dir="ltr">'+hm(c.mins)+'</td><td dir="ltr">'+fmt0(c.km)+'</td>'+
        '<td dir="ltr">'+(c.gapPct==null?'—':fmt1(c.gapPct)+'%')+'</td>'+
        '<td dir="ltr">'+fmt0(c.rev)+'</td><td dir="ltr">'+fmt0(c.spent)+'</td>'+
        '<td dir="ltr"><b>'+fmt0(c.net)+'</b></td><td dir="ltr">'+fmt0(c.perHour)+'</td>'+
        '<td class="note">'+esc(e.note||'')+'</td></tr>';
    }).join('')+
    '</tbody><tfoot><tr><td colspan="4">الإجمالي · '+rows.length+' شفت</td>'+
      '<td dir="ltr">'+hm(sum.mins)+'</td><td dir="ltr">'+fmt0(sum.km)+'</td><td></td>'+
      '<td dir="ltr">'+fmt0(sum.rev)+'</td><td dir="ltr">'+fmt0(sum.spent)+'</td>'+
      '<td dir="ltr">'+fmt0(sum.net)+'</td><td></td><td></td></tr></tfoot></table>';
  var d=document.createElement('div');
  d.id='printsheet';
  d.innerHTML='<h1>دفتر — '+MONTHS[+m.slice(5,7)-1]+' '+m.slice(0,4)+'</h1>'+
    '<div class="pmeta">حسابات الشفتات · اتصدّر '+dateAr(isoOf(new Date()))+'</div>'+body;
  document.body.appendChild(d);
  setTimeout(function(){window.print()},120);
}

/* ---------- render ---------- */
function render(keepScroll){
  var y=keepScroll?window.scrollY:0;
  app.innerHTML=header()+(screen==='entry'?viewEntry():screen==='log'?viewLog():viewCharts())+tabs();
  document.body.setAttribute('data-screen',screen);
  if(screen==='entry')refreshCalc();
  if(screen==='charts')drawSparks();
  window.scrollTo(0,y);
}
function toast(msg){
  var t=$('#toast');
  if(!t)return;
  t.textContent=msg;t.classList.add('on');
  clearTimeout(toast._t);
  toast._t=setTimeout(function(){t.classList.remove('on')},2200);
}

/* ---------- events ---------- */
function go(s){
  if(s===screen&&s!=='entry')return;
  if(s!==screen)dirty=false;
  screen=s;
  if(s==='entry'&&!editId)clearErr();
  render();
}
document.addEventListener('click',function(ev){
  var n=ev.target.closest?ev.target.closest('[data-nav],[data-drv],[data-add-driver],[data-range],[data-delrow],[data-edit],[data-act],[data-save],[data-del],[data-export]'):null;
  if(!n)return;
  if(n.hasAttribute('data-nav')){go(n.getAttribute('data-nav'));return}
  if(n.hasAttribute('data-drv')){
    curDriver=n.getAttribute('data-drv');save(K.last,curDriver);
    Array.prototype.forEach.call(document.querySelectorAll('.chip[data-drv]'),function(c){c.classList.toggle('on',c===n)});
    refreshCalc();return;
  }
  if(n.hasAttribute('data-add-driver')){
    var name=(window.prompt('اسم السواق الجديد')||'').trim();
    if(!name)return;
    var id='d'+Date.now().toString(36);
    drivers.push({id:id,name:name});save(K.dr,drivers);
    curDriver=id;save(K.last,id);render();return;
  }
  if(n.hasAttribute('data-range')){range=+n.getAttribute('data-range');render();return}
  if(n.hasAttribute('data-delrow')){deleteRow(n.getAttribute('data-delrow'));return}
  if(n.hasAttribute('data-edit')){editId=n.getAttribute('data-edit');dirty=false;screen='entry';render();return}
  if(n.hasAttribute('data-export')){
    var k=n.getAttribute('data-export');
    if(k==='csv')doExportCSV();else doExportPDF();
    return;
  }
  if(n.hasAttribute('data-save')){doSave();return}
  if(n.hasAttribute('data-del')){doDelete();return}
  if(n.hasAttribute('data-act')){
    var a=n.getAttribute('data-act');
    if(a==='theme'){
      var dark=document.documentElement.classList.toggle('dark');
      save('df.theme',dark?'dark':'light');
      var m=$('#tc');if(m)m.setAttribute('content',dark?'#080D14':'#EDEFF3');
      return;
    }
    if(a==='install'&&instEv){instEv.prompt();instEv=null;render(true);return}
  }
});
document.addEventListener('input',function(ev){
  if(screen==='entry'&&ev.target&&ev.target.id&&ev.target.id.indexOf('f-')===0){dirty=true;clearErr();refreshCalc()}
});
document.addEventListener('change',function(ev){
  if(ev.target&&ev.target.id==='f-month'){
    viewLog._m=ev.target.value;render();
  }
});
window.addEventListener('online',function(){sync()});
document.addEventListener('visibilitychange',function(){if(!document.hidden)sync()});
setInterval(function(){if(!document.hidden)sync()},30000);
window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();instEv=e;if(screen)render(true)});
window.addEventListener('appinstalled',function(){instEv=null;toast('اتثبت على الشاشة')});

/* ---------- boot ---------- */
app=$('#app');
try{var qs=new URLSearchParams(location.search).get('s');if(qs==='entry'||qs==='log'||qs==='charts')screen=qs}catch(e){}
document.body.setAttribute('data-screen',screen);
render();
if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){})})}
sync();
})();
