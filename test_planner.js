// The sensor planner (spec docs/superpowers/specs/2026-12-08-sensor-planner-design.md): the Plan sensors button and
// team password, planning mode and its saved plan, moving/adding/removing sensors, the base station, links and panel.
// Run: ./test_pages.sh test_planner.js      (BW_PLAN_WORD overrides the placeholder password)
const {chromium}=require('playwright');
const fs=require('fs');
const BASE=process.env.BW_BASE||'http://127.0.0.1:8765/';
const WORD=process.env.BW_PLAN_WORD||'tanod';
const assert=(c,m)=>{if(!c){console.error("FAIL:",m);process.exitCode=1;}else console.log("ok  ",m);};
const U=BASE+'bahawatch_dashboard.html';
const up=pg=>pg.waitForFunction(()=>document.body.dataset.ready&&document.body.dataset.ready!=="",null,{timeout:15000}).then(()=>pg.waitForTimeout(300));
const menu=async pg=>{if(await pg.evaluate(()=>innerWidth<900&&$("p-menu").getAttribute("aria-expanded")==="false"))await pg.click('#p-menu');};
async function unlock(pg,word=WORD){await menu(pg);await pg.click('#p-plan');await pg.fill('#plan-pw input[type=password]',word);await pg.click('#plan-pw button[type=submit]');await pg.waitForTimeout(400);}

async function task2(b,w){
  const ctx=await b.newContext({viewport:{width:w,height:w<900?812:900}});
  await ctx.addInitScript(()=>{try{localStorage.setItem("bw-asked:tv","1");}catch(e){}});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(U+'#tv');await up(pg);await menu(pg);
  let s=await pg.evaluate(()=>{const b=document.getElementById('p-plan');if(!b)return null;const r=b.getBoundingClientRect();return {t:b.textContent.trim(),h:r.height,vis:r.width>0&&getComputedStyle(b).visibility!=="hidden"};});
  assert(s&&s.t==="Plan sensors"&&s.h>=48&&s.vis,`${w}px: a visible "Plan sensors" button, 48 px or taller: `+JSON.stringify(s));
  await pg.click('#p-plan');await pg.waitForTimeout(200);
  s=await pg.evaluate(()=>{const f=document.getElementById('plan-pw');const i=f&&f.querySelector('input[type=password]');
    return f&&{shown:!f.hidden,label:i&&i.labels[0]&&i.labels[0].textContent.trim(),btns:[...f.querySelectorAll('button')].map(b=>b.textContent.trim()),focus:document.activeElement===i};});
  assert(s&&s.shown&&s.label==="Team password"&&s.btns.join("|")==="Open planner|Cancel"&&s.focus,"the form: Team password, Open planner, Cancel; focus in the field: "+JSON.stringify(s));
  await pg.fill('#plan-pw input[type=password]','wrong');await pg.click('#plan-pw button[type=submit]');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>{const a=document.querySelector('#plan-pw [role=alert]');return {msg:a&&a.textContent.trim(),plan:document.body.dataset.plan||""};});
  assert(s.msg==="That password didn't match. Ask your team lead for it."&&!s.plan,"a wrong word is refused with the plain message: "+JSON.stringify(s));
  await pg.keyboard.press('Escape');await pg.waitForTimeout(150);
  const back=()=>pg.evaluate(()=>({hidden:document.getElementById('plan-pw').hidden,focus:document.activeElement.id,
    want:document.getElementById('p-plan').offsetParent?"p-plan":"p-menu"}));   // on a phone the menu has closed: the ☰ button
  s=await back();
  assert(s.hidden&&s.focus===s.want,"Escape closes the form and returns focus to the button (or ☰ on a phone): "+JSON.stringify(s));
  await menu(pg);await pg.click('#p-plan');await pg.click('#plan-pw button[type=button]');
  s=await back();
  assert(s.hidden&&s.focus===s.want,"Cancel does the same: "+JSON.stringify(s));
  await unlock(pg);
  s=await pg.evaluate(()=>({plan:document.body.dataset.plan,un:sessionStorage.getItem('bw-plan-unlocked')}));
  assert(s.plan==="1"&&s.un==="1","the right word opens the planner and is remembered for the session: "+JSON.stringify(s));
  assert(!errs.length,"no page errors: "+errs.join(" | "));
  await ctx.close();
}

async function task3(b){
  const ctx=await b.newContext({viewport:{width:1280,height:900}});
  await ctx.addInitScript(()=>{try{for(const k of ["tv","pup"])localStorage.setItem("bw-asked:"+k,"1");sessionStorage.setItem("bw-plan-unlocked","1");}catch(e){}});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(U+'#tv');await up(pg);
  const before=await pg.evaluate(()=>({ans:document.getElementById('p-headline').textContent,ids:HOUSEHOLD.map(s=>s.id+"@"+s.x+","+s.y).join(";")}));
  await pg.click('#p-plan');await pg.waitForTimeout(300);
  let s=await pg.evaluate(()=>{const bar=document.getElementById('plan-bar'),shown=id=>{const e=document.getElementById(id);return !!(e&&e.offsetParent);};
    return {on:PLANNER.on,bar:bar&&!bar.hidden&&bar.textContent.replace(/\s+/g," ").trim(),area:shown('p-area'),answer:shown('p-answer'),list:shown('p-col-list'),
      scen:!!document.querySelector('.p-scen button[data-sc="typhoon"]')};});
  assert(s.on&&s.bar==="Planning mode — only you see this Exit planner"&&!s.area&&!s.answer&&!s.list&&s.scen,"planning mode: the bar, the public answer and street list hidden, the weather kept: "+JSON.stringify(s));
  // the weather reaches the planned sensors (Review Focus 5)
  const d0=await pg.evaluate(()=>HOUSEHOLD.map(h=>h.depth).join());
  await pg.evaluate(()=>{document.querySelector('.p-scen [data-sc="typhoon"]').click();tMin=300;step(0,true);});
  const d1=await pg.evaluate(()=>HOUSEHOLD.map(h=>h.depth).join());
  assert(d0!==d1,"changing the weather and time changes the planned sensors' readings");
  await pg.evaluate(()=>{document.querySelector('.p-scen [data-sc="monsoon"]').click();tMin=0;step(0,true);});
  await pg.click('#plan-exit');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>({on:PLANNER.on,plan:document.body.dataset.plan||"",ans:document.getElementById('p-headline').textContent,
    ids:HOUSEHOLD.map(s=>s.id+"@"+s.x+","+s.y).join(";"),area:!!document.getElementById('p-area').offsetParent}));
  assert(!s.on&&!s.plan&&s.ids===before.ids&&s.ans===before.ans&&s.area,"Exit planner restores the published sensors and the answer: "+JSON.stringify(s));
  // a saved plan comes back; a broken one is ignored (Review Focus 1)
  await pg.evaluate(()=>{const p=HOUSEHOLD[0],m=mapToLonLat(DATA.bbox,W,H,p.x+40,p.y);
    localStorage.setItem('bw-plan-tv',JSON.stringify({v:1,sensors:HOUSEHOLD.map((h,i)=>i?{id:h.id,x:h.x,y:h.y,lon:h.lon,lat:h.lat}:{id:h.id,x:h.x+40,y:h.y,lon:m.lon,lat:m.lat}),removed:[],base:null,mesh:false,baseM:2000,meshM:300}));});
  await pg.click('#p-plan');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>({x:HOUSEHOLD[0].x,px:PLANNER.published[0].x,n:HOUSEHOLD.length}));
  assert(Math.abs(s.x-(s.px+40))<1e-6&&s.n===8,"a saved plan reopens where it was left: "+JSON.stringify(s));
  await pg.click('#plan-exit');
  await pg.evaluate(()=>localStorage.setItem('bw-plan-tv','{'));
  await pg.click('#p-plan');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>HOUSEHOLD.map(s=>s.id+"@"+s.x+","+s.y).join(";"));
  assert(s===before.ids,"a broken saved plan is ignored: the planner opens from the published layout");
  // leaving the place while planning (Review Focus 2)
  await pg.evaluate(()=>{location.hash='#pup';});await up(pg);await pg.waitForTimeout(500);
  s=await pg.evaluate(()=>({on:PLANNER.on,site:SITE,n:HOUSEHOLD.length,pub:HOUSEHOLD.every((h,i)=>h.id===DATA.sensors[i].id&&h.x===DATA.sensors[i].x),plan:document.body.dataset.plan||""}));
  assert(!s.on&&s.site==="pup"&&s.n===8&&s.pub&&!s.plan,"switching place while planning exits the planner; PUP opens with its published sensors: "+JSON.stringify(s));
  // 3D switches off while planning and the button comes back after
  s=await pg.evaluate(async()=>{if(!(window.V3D&&SITEGL.state==="on"))return "no-gl";v3dSet(true);await new Promise(r=>setTimeout(r,500));
    document.getElementById('p-plan').click();await new Promise(r=>setTimeout(r,400));const a={v3d:V3D.on,btn:document.getElementById('v3d-btn').hidden};
    document.getElementById('plan-exit').click();a.after=document.getElementById('v3d-btn').hidden;return a;});
  assert(s==="no-gl"||(!s.v3d&&s.btn&&!s.after),"entering the planner leaves 3D and hides the 3D button until exit: "+JSON.stringify(s));
  assert(!errs.length,"no page errors: "+errs.join(" | "));
  await ctx.close();
}

// screen position of a planned sensor (the overlay canvas's own transform, as endPtr's hit test uses)
const scr=(pg,i)=>pg.evaluate(i=>{const r=document.getElementById('overlay').getBoundingClientRect(),h=HOUSEHOLD[i];return {x:r.left+view.ox+h.x*view.sc,y:r.top+view.oy+h.y*view.sc};},i);
async function drag(pg,a,dx,dy){await pg.mouse.move(a.x,a.y);await pg.mouse.down();for(let k=1;k<=6;k++)await pg.mouse.move(a.x+dx*k/6,a.y+dy*k/6);await pg.mouse.up();await pg.waitForTimeout(250);}
async function task4(b){
  const ctx=await b.newContext({viewport:{width:1280,height:900}});
  await ctx.addInitScript(()=>{try{localStorage.setItem("bw-asked:tv","1");localStorage.removeItem("bw-plan-tv");sessionStorage.setItem("bw-plan-unlocked","1");}catch(e){}});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(U+'#tv');await up(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);
  await pg.evaluate(()=>document.getElementById('overlay').scrollIntoView({block:"center"}));
  // drag a sensor: only it moves; the map does not pan
  let z0=await pg.evaluate(()=>[ZOOM.cx,ZOOM.cy,HOUSEHOLD[2].x]);
  await drag(pg,await scr(pg,2),60,0);
  let s=await pg.evaluate(()=>[ZOOM.cx,ZOOM.cy,HOUSEHOLD[2].x,document.getElementById('plan-msg').textContent]);
  assert(s[0]===z0[0]&&s[1]===z0[1]&&(s[2]!==z0[2]||/street/.test(s[3])),"dragging a sensor moves only the sensor, not the map: "+JSON.stringify([z0,s]));
  // dragging empty map pans and moves no sensor
  const xs=await pg.evaluate(()=>HOUSEHOLD.map(h=>h.x).join());
  const r=await pg.evaluate(()=>{const b=document.getElementById('overlay').getBoundingClientRect();return {x:b.left+8,y:b.bottom-8};});
  await drag(pg,r,40,-30);
  s=await pg.evaluate(()=>[ZOOM.cx,HOUSEHOLD.map(h=>h.x).join()]);
  assert(s[0]!==z0[0]&&s[1]===xs,"dragging empty map pans and moves no sensor");
  // a pinch that starts on a sensor zooms; the sensor stays (Review Focus 3)
  s=await pg.evaluate(()=>{const o=document.getElementById('overlay');o.setPointerCapture=()=>{};   // synthetic pointers can't be captured
    const r=o.getBoundingClientRect(),h=HOUSEHOLD[3],x=r.left+view.ox+h.x*view.sc,y=r.top+view.oy+h.y*view.sc,x0=h.x,z=ZOOM.z;
    const ev=(t,id,px,py)=>o.dispatchEvent(new PointerEvent(t,{pointerId:id,clientX:px,clientY:py,isPrimary:id===1,pointerType:"touch",bubbles:true}));
    ev("pointerdown",1,x,y);ev("pointerdown",2,x+40,y);for(let k=1;k<=5;k++){ev("pointermove",1,x-8*k,y);ev("pointermove",2,x+40+8*k,y);}ev("pointerup",2,x+80,y);ev("pointerup",1,x-40,y);
    return {moved:HOUSEHOLD[3].x!==x0,zoomed:ZOOM.z!==z};});
  assert(!s.moved&&s.zoomed,"a two-finger gesture that starts on a sensor zooms and leaves the sensor: "+JSON.stringify(s));
  // pick up and drop in place: the reading is unchanged
  s=await pg.evaluate(()=>HOUSEHOLD[1].depth);
  const a1=await scr(pg,1);await pg.mouse.move(a1.x,a1.y);await pg.mouse.down();await pg.mouse.up();await pg.waitForTimeout(200);
  assert(Math.abs((await pg.evaluate(()=>HOUSEHOLD[1].depth))-s)<0.001,"picking a sensor up and dropping it in place leaves its reading");
  // a drop far from any street goes back, with the plain message
  s=await pg.evaluate(()=>{let far=null;for(let gy=0;gy<GH&&!far;gy+=3)for(let gx=0;gx<GW&&!far;gx+=3)if(!snapToStreet(STREETMASK,GW,GH,gx,gy,PLAN.SNAP_M/CELL_M))far={x:(gx+0.5)*W/GW,y:(gy+0.5)*H/GH};
    if(!far)return "no-far-spot";const x0=HOUSEHOLD[0].x,ok=planMove(0,far.x,far.y);return {ok,msg:document.getElementById('plan-msg').textContent,stayed:HOUSEHOLD[0].x===x0};});
  assert(s==="no-far-spot"||(s.ok===false&&s.stayed&&s.msg==="Sensors go near a street. Drop it closer to one."),"a drop with no street within 100 m is refused with the message: "+JSON.stringify(s));
  // add: the next tap places "New sensor 1"; the 41st is refused
  await pg.click('#plan-add');
  const c=await pg.evaluate(()=>{const r=document.getElementById('overlay').getBoundingClientRect(),h=HOUSEHOLD[4];return {x:r.left+view.ox+(h.x+30)*view.sc,y:r.top+view.oy+h.y*view.sc};});
  await pg.mouse.click(c.x,c.y);await pg.waitForTimeout(250);
  s=await pg.evaluate(()=>({n:HOUSEHOLD.length,last:HOUSEHOLD[HOUSEHOLD.length-1].short,finite:HOUSEHOLD.every(h=>Number.isFinite(h.depth))}));
  assert(s.n===9&&s.last==="New sensor 1"&&s.finite,"Add sensor, then a tap, adds New sensor 1: "+JSON.stringify(s));
  s=await pg.evaluate(()=>{const h=HOUSEHOLD[4];let n=0;while(HOUSEHOLD.length<40&&n<60){planAdd(h.x+(n%6)*4,h.y+Math.floor(n/6)*4);n++;}const ok=planAdd(h.x,h.y);return {n:HOUSEHOLD.length,ok,msg:document.getElementById('plan-msg').textContent};});
  assert(s.n===40&&s.ok===false&&s.msg==="A plan can hold up to 40 sensors.","the 41st sensor is refused: "+JSON.stringify(s));
  // remove a published sensor: it asks first; Keep changes nothing
  await pg.evaluate(()=>{planSelect(0);});await pg.click('#plan-remove');
  s=await pg.evaluate(()=>({q:document.getElementById('plan-confirm-q').textContent,btns:[...document.querySelectorAll('#plan-confirm button')].map(b=>b.textContent).join("|")}));
  assert(s.q==="Remove BW-H01 (Maginhawa Street) from this plan? Reset brings it back."&&s.btns==="Remove|Keep","removing a published sensor asks, naming it: "+JSON.stringify(s));
  await pg.click('#plan-confirm-no');assert(await pg.evaluate(()=>HOUSEHOLD.length===40&&HOUSEHOLD[0].id==="BW-H01"),"Keep changes nothing");
  // remove everything: no error, no water; one back brings the flood back (Review Focus 4)
  s=await pg.evaluate(()=>{while(HOUSEHOLD.length)planRemove(0,true);document.querySelector('.p-scen [data-sc="typhoon"]').click();tMin=300;step(0,true);   // a weather change restarts the clock
    const wet=()=>{let n=0;for(let i=0;i<depth.length;i++)if(depth[i]>0.01)n++;return n;};const a={n:HOUSEHOLD.length,wet:wet()};
    const p=PLANNER.published[0];planAdd(p.x,p.y);step(0,true);a.n2=HOUSEHOLD.length;a.wet2=wet();return a;});
  assert(s.n===0&&s.wet===0&&s.n2===1&&s.wet2>0,"with every sensor removed there is no water and no error; one back brings it back: "+JSON.stringify(s));
  // keyboard: the list, arrows move one cell, Shift five; Escape deselects
  await pg.focus('#plan-list button');
  const k0=await pg.evaluate(()=>HOUSEHOLD[0].x);await pg.keyboard.press('ArrowRight');await pg.waitForTimeout(150);
  s=await pg.evaluate(k0=>({dx:HOUSEHOLD[0].x-k0,cell:W/GW,sel:PLANNER.sel}),k0);
  assert(Math.abs(s.dx-s.cell)<1e-6&&s.sel===0,"ArrowRight on a listed sensor moves it one model cell: "+JSON.stringify(s));
  await pg.keyboard.press('Shift+ArrowLeft');await pg.waitForTimeout(150);
  s=await pg.evaluate(k0=>({dx:HOUSEHOLD[0].x-k0,cell:W/GW}),k0);
  assert(Math.abs(s.dx+4*s.cell)<1e-6,"Shift+ArrowLeft moves it five cells: "+JSON.stringify(s));
  await pg.keyboard.press('Escape');assert(await pg.evaluate(()=>PLANNER.sel===null),"Escape deselects");
  // outside planning, a tap still opens the sensor card
  await pg.click('#plan-exit');await pg.waitForTimeout(300);
  const t=await scr(pg,1);await pg.mouse.click(t.x,t.y);await pg.waitForTimeout(300);
  assert(await pg.evaluate(()=>!document.getElementById('s-card').hidden),"outside the planner a tap on a sensor opens its card as before");
  assert(!errs.length,"no page errors: "+errs.join(" | "));
  await ctx.close();
}

(async()=>{
  const b=await chromium.launch({executablePath:process.env.BW_CHROMIUM||'/opt/pw-browsers/chromium',args:['--no-sandbox']});
  assert(!fs.readFileSync(__dirname+'/bahawatch_dashboard.html','utf8').includes('"'+WORD+'"'),"the page holds only the password's hash, not the word");
  for(const w of [375,1280])await task2(b,w);
  await task3(b);
  await task4(b);
  await b.close();
})();
