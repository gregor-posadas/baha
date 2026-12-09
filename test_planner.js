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
  assert(s.n===40&&s.ok===false&&s.msg==="A plan can hold up to 40 sensors. Remove one to add another.","the 41st sensor is refused: "+JSON.stringify(s));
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

async function task5(b,w){
  const ctx=await b.newContext({viewport:{width:w,height:w<900?812:900}});
  await ctx.addInitScript(()=>{try{for(const k of ["tv","pup"]){localStorage.setItem("bw-asked:"+k,"1");localStorage.removeItem("bw-plan-"+k);}sessionStorage.setItem("bw-plan-unlocked","1");}catch(e){}});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  // PUP: the base station starts at the university; the summary is network() on the published layout
  await pg.goto(U+'#pup');await up(pg);await menu(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);
  let s=await pg.evaluate(()=>{const c=SITE_CFG.campus,n=network(HOUSEHOLD,PLANNER.base,{mesh:false,baseM:2000,meshM:300}),k=HOUSEHOLD.length-n.connected;
    return {base:PLANNER.base.lon===c.lon&&PLANNER.base.lat===c.lat,sum:document.getElementById('plan-sum').textContent,
      want:`${HOUSEHOLD.length} sensors · ${n.connected} reach${n.connected===1?"es":""} the base station`+(k?` · ${k} ${k===1?"has":"have"} no link`:""),
      note:!document.getElementById('plan-note').hidden};});
  assert(s.base&&s.sum===s.want&&!s.note,`${w}px PUP: base station at the university; summary "${s.sum}" matches network() ("${s.want}")`);
  // sliders, mesh switch, the assumption line
  s=await pg.evaluate(()=>{const r=id=>{const i=document.getElementById(id);return i&&{type:i.type,min:+i.min,max:+i.max,step:+i.step,val:+i.value,label:i.labels[0]&&i.labels[0].textContent.replace(/\s+/g," ").trim(),shown:!!i.offsetParent};};
    const m=document.getElementById('plan-mesh');return {base:r('plan-base-m'),mesh:r('plan-mesh-m'),sw:m&&{type:m.type,checked:m.checked,label:m.labels[0].textContent.trim()},
      assume:document.querySelector('.plan-assume').textContent.trim()};});
  assert(s.base.type==="range"&&s.base.min===200&&s.base.max===5000&&s.base.step===100&&s.base.val===2000&&s.base.label==="Reach to base station 2,000 m"&&!s.mesh.shown
    &&s.sw.type==="checkbox"&&!s.sw.checked&&s.sw.label==="Sensors relay for each other (mesh)"&&s.assume==="Assumed ranges. Replace them with the radio's tested range.",
    "the base-station range slider (2,000 m; 200–5,000; step 100), the mesh switch off, the assumption line: "+JSON.stringify(s));
  await pg.check('#plan-mesh');await pg.waitForTimeout(150);
  s=await pg.evaluate(()=>{const i=document.getElementById('plan-mesh-m');return {shown:!!i.offsetParent,min:+i.min,max:+i.max,step:+i.step,val:+i.value,label:i.labels[0].textContent.replace(/\s+/g," ").trim(),
    links:network(HOUSEHOLD,PLANNER.base,{mesh:true,baseM:PLANNER.baseM,meshM:PLANNER.meshM}).links.length};});
  assert(s.shown&&s.min===100&&s.max===1000&&s.step===50&&s.val===300&&s.label==="Reach between sensors 300 m","mesh on shows the between-sensors slider (300 m; 100–1,000; step 50): "+JSON.stringify(s));
  // a smaller reach leaves sensors without a link: they are listed
  await pg.evaluate(()=>{const i=document.getElementById('plan-base-m');i.value=200;i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));});
  s=await pg.evaluate(()=>({nolink:document.getElementById('plan-nolink').textContent,n:network(HOUSEHOLD,PLANNER.base,{mesh:true,baseM:200,meshM:300}).hops.filter(h=>h===null).length,saved:JSON.parse(localStorage.getItem('bw-plan-pup')).baseM}));
  assert(s.n>0&&s.nolink.startsWith("No link to base station: ")&&s.saved===200,"sensors out of reach are listed under No link to base station, and the range is saved: "+JSON.stringify(s));
  // the selected sensor's details
  await pg.evaluate(()=>planSelect(0));
  s=await pg.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#plan-sel-dl dt')].map(d=>[d.textContent,d.nextElementSibling.textContent])));
  assert(/^[\d.]+ m above sea level$/.test(s["Ground"])&&/^\d+ cm$/.test(s["Peak in this weather"])&&/[\d,]+ m to the base station/.test(s["Signal (estimate)"])&&/^\d+$/.test(s["Links to other sensors"]),"the selected sensor shows ground, peak, signal with distance to the base station and (mesh on) its links: "+JSON.stringify(s));
  // Reset asks, then restores the published layout and the default ranges
  await pg.evaluate(()=>{planMove(0,HOUSEHOLD[0].x+20,HOUSEHOLD[0].y);});
  await pg.click('#plan-reset');
  s=await pg.evaluate(()=>document.getElementById('plan-reset-q').textContent);
  assert(s==="Replace your plan with the 8 proposed spots?","Reset asks first: "+s);
  await pg.click('#plan-reset-yes');await pg.waitForTimeout(200);
  s=await pg.evaluate(()=>({same:HOUSEHOLD.every((h,i)=>h.id===PLANNER.published[i].id&&h.x===PLANNER.published[i].x),baseM:PLANNER.baseM,mesh:PLANNER.mesh,stored:localStorage.getItem('bw-plan-pup')}));
  assert(s.same&&s.baseM===2000&&!s.mesh&&s.stored===null,"Reset restores the proposed spots and default ranges and clears the saved plan: "+JSON.stringify(s));
  // an empty plan reads "0 sensors"
  s=await pg.evaluate(()=>{while(HOUSEHOLD.length)planRemove(0,true);return document.getElementById('plan-sum').textContent;});
  assert(s==="0 sensors","an empty plan's summary: "+s);
  // layout: no sideways scroll; panel controls 48 px or taller
  s=await pg.evaluate(()=>({sw:document.documentElement.scrollWidth,iw:innerWidth,small:[...document.querySelectorAll('#plan-panel button,#plan-panel input,#plan-bar button')].filter(e=>e.offsetParent&&e.type!=="checkbox"&&e.getBoundingClientRect().height<48).map(e=>e.id||e.textContent)}));
  assert(s.sw<=s.iw&&!s.small.length,`${w}px: no sideways scroll and every planner control 48 px or taller: `+JSON.stringify(s));
  // Teachers Village: no university in the data — the middle of the map, with the note; the base drags freely
  await pg.click('#plan-exit');await pg.goto(U+'#tv');await up(pg);await menu(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>{const b=DATA.bbox;return {mid:Math.abs(PLANNER.base.lon-(b[0]+b[2])/2)<1e-9&&Math.abs(PLANNER.base.lat-(b[1]+b[3])/2)<1e-9,
    note:document.getElementById('plan-note').hidden?null:document.getElementById('plan-note').textContent};});
  assert(s.mid&&s.note==="Drag the base station to where it will be installed.","Teachers Village: the base station starts in the middle, with the note: "+JSON.stringify(s));
  s=await pg.evaluate(()=>{const o=document.getElementById('overlay');o.setPointerCapture=()=>{};const r=o.getBoundingClientRect(),m=lonLatToMap(DATA.bbox,W,H,PLANNER.base.lon,PLANNER.base.lat),
    x=r.left+view.ox+m.x*view.sc,y=r.top+view.oy+m.y*view.sc,ev=(t,px,py)=>o.dispatchEvent(new PointerEvent(t,{pointerId:1,clientX:px,clientY:py,isPrimary:true,pointerType:"mouse",bubbles:true}));
    const z=[ZOOM.cx,ZOOM.cy];ev("pointerdown",x,y);for(let k=1;k<=5;k++)ev("pointermove",x+7*k,y+3*k);ev("pointerup",x+35,y+15);
    const n=lonLatToMap(DATA.bbox,W,H,PLANNER.base.lon,PLANNER.base.lat);return {dx:(n.x-m.x)*view.sc,dy:(n.y-m.y)*view.sc,map:ZOOM.cx===z[0]&&ZOOM.cy===z[1]};});
  assert(Math.abs(s.dx-35)<0.5&&Math.abs(s.dy-15)<0.5&&s.map,"the base station drags to exactly where it is dropped (no street snap), and the map stays: "+JSON.stringify(s));
  assert(!errs.length,"no page errors: "+errs.join(" | "));
  await ctx.close();
}

// final review fixes (2026-12-08)
async function reviewFixes(b){
  const ctx=await b.newContext({viewport:{width:1280,height:900}});
  await ctx.addInitScript(()=>{try{localStorage.setItem("bw-asked:tv","1");sessionStorage.setItem("bw-plan-unlocked","1");}catch(e){}});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(U+'#tv');await up(pg);
  const enter=()=>pg.evaluate(async()=>{if(PLANNER.on)planExit();localStorage.removeItem('bw-plan-tv');document.getElementById('p-plan').click();await new Promise(r=>setTimeout(r,250));});
  await enter();
  let s=await pg.evaluate(()=>{planSelect(0);document.getElementById('plan-remove').click();planMove(4,HOUSEHOLD[4].x+4,HOUSEHOLD[4].y);
    const shown=!document.getElementById('plan-confirm').hidden;return {shown,ids:HOUSEHOLD.map(h=>h.id).join()};});
  assert(!s.shown&&s.ids.includes('BW-H01')&&s.ids.includes('BW-H05'),"a remove question closes when another sensor is moved; nothing is removed: "+JSON.stringify(s));
  await enter();
  s=await pg.evaluate(()=>{planSelect(0);const pk=document.getElementById('plan-sel-dl').textContent;document.querySelector('.p-scen [data-sc="typhoon"]').click();tMin=300;step(0,true);
    return {changed:document.getElementById('plan-sel-dl').textContent!==pk,list:document.querySelector('#plan-list button[data-i="0"] span:last-child').textContent,want:Math.round(HOUSEHOLD[0].depth*100)+" cm"};});
  assert(s.changed&&s.list===s.want,"the panel's peak and readings follow the weather and the clock: "+JSON.stringify(s));
  await pg.evaluate(()=>document.querySelector('.p-scen [data-sc="monsoon"]').click());
  await enter();
  s=await pg.evaluate(()=>{const pub=PLANNER.published[2],far=PLANNER.published[6];planMove(2,far.x+6,far.y);return {street:HOUSEHOLD[2].street,old:pub.street,head:document.getElementById('plan-sel-h').textContent};});
  assert(s.street!==s.old&&!/BW-H03 · BW-H03/.test(s.head),"a moved sensor takes the street it now sits on: "+JSON.stringify(s));
  await enter();
  s=await pg.evaluate(()=>{const p=PLANNER.published[1],gx=Math.floor(p.x/W*GW),gy=Math.floor(p.y/H*GH);planMove(1,(gx+0.5)*W/GW,(gy+0.5)*H/GH);
    return {same:HOUSEHOLD[1].cx===p.cx&&HOUSEHOLD[1].cy===p.cy&&HOUSEHOLD[1].gElev===p.gElev};});
  assert(s.same,"a nudge within the sensor's own cell keeps its published model cell and reading");
  await enter();
  s=await pg.evaluate(()=>{setView('details');const a={on:PLANNER.on};setView('public');return a;});
  assert(!s.on,"opening Details ends planning");
  await enter();
  s=await pg.evaluate(async()=>{planRemove(2,true);selectTab('try');await new Promise(r=>setTimeout(r,600));return {on:PLANNER.on,n:HOUSEHOLD.length};});
  assert(!s.on&&s.n===8,"the Try reporting tab ends planning and restores the published sensors: "+JSON.stringify(s));
  // a saved plan with bad x/y, an off-street new sensor and a malformed id opens cleanly
  await pg.evaluate(()=>{const b=DATA_ALL.tv.bbox;localStorage.setItem('bw-plan-tv',JSON.stringify({v:1,sensors:[{id:'BW-H01',x:-50,y:-9999,lon:b[0]*0.7+b[2]*0.3,lat:b[1]*0.4+b[3]*0.6},
    {id:'BW-N03',x:5,y:5,lon:b[0]+1e-5,lat:b[3]-1e-5,fresh:true},{id:'zz',x:5,y:5,lon:(b[0]+b[2])/2,lat:(b[1]+b[3])/2,fresh:true}],removed:[],base:null,mesh:false,baseM:2000,meshM:300}));});
  await pg.goto(U+'#tv');await up(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>({ids:HOUSEHOLD.map(h=>h.id).join(),inside:HOUSEHOLD.every(h=>h.x>=0&&h.y>=0&&h.x<=W&&h.y<=H&&h.cx>=0&&h.cy>=0)}));
  assert(s.inside&&!s.ids.includes('BW-N03')&&!s.ids.includes('zz'),"a saved plan is placed from lon/lat; off-street and malformed new sensors are dropped: "+JSON.stringify(s));
  assert(!errs.length,"no page errors: "+errs.join(" | "));
  await ctx.close();
  // phones: exiting returns focus to the menu button
  const m=await b.newContext({viewport:{width:375,height:812}});
  await m.addInitScript(()=>{try{localStorage.setItem("bw-asked:tv","1");localStorage.removeItem("bw-plan-tv");sessionStorage.setItem("bw-plan-unlocked","1");}catch(e){}});
  const mp=await m.newPage();await mp.goto(U+'#tv');await up(mp);await menu(mp);await mp.click('#p-plan');await mp.waitForTimeout(300);await mp.click('#plan-exit');await mp.waitForTimeout(300);
  assert(await mp.evaluate(()=>document.activeElement.id==="p-menu"),"375px: exiting the planner returns focus to the menu button");
  await m.close();
}

// planner details (2026-12-08, second round)
async function planCtx(b,w,motion='reduce'){const ctx=await b.newContext({viewport:{width:w,height:w<900?812:900},reducedMotion:motion});   // tips fade 150 ms; reduce turns that off
  await ctx.addInitScript(()=>{try{for(const k of ["tv","pup"]){localStorage.setItem("bw-asked:"+k,"1");}sessionStorage.setItem("bw-plan-unlocked","1");}catch(e){}});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));return {ctx,pg,errs};}
async function details2(b,w){
  const {ctx,pg,errs}=await planCtx(b,w);
  await pg.goto(U+'#tv');await up(pg);await pg.evaluate(()=>localStorage.removeItem('bw-plan-tv'));await menu(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);
  const over=id=>pg.evaluate(id=>{const e=document.getElementById(id).getBoundingClientRect(),t=document.elementFromPoint(e.left+e.width/2,e.top+e.height/2);return t&&t.id;},id);
  if(w>=900){const s=await over('plan-exit');assert(s==="plan-exit",`${w}px: nothing covers Exit planner (top element: ${s})`);}
  else{await pg.evaluate(()=>window.bwSetSheet&&bwSetSheet(false));await pg.waitForTimeout(400);
    const s=await over('plan-back');assert(s==="plan-back",`${w}px: with the sheet lowered, Back to the map is in view and uncovered (top element: ${s})`);
    await pg.evaluate(()=>window.bwSetSheet&&bwSetSheet(true));await pg.waitForTimeout(400);}
  let s;
  s=await pg.evaluate(()=>{const b=document.getElementById('plan-back');return b&&{t:b.textContent.trim(),h:b.getBoundingClientRect().height,inPanel:!!b.closest('#plan-panel')};});
  assert(s&&s.t==="‹ Back to the map"&&s.h>=48&&s.inPanel,`${w}px: the panel has "‹ Back to the map", 48 px or taller: `+JSON.stringify(s));
  await pg.click('#plan-back');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>({on:PLANNER.on,f:document.activeElement.id}));
  assert(!s.on&&(s.f==="p-plan"||s.f==="p-menu"),`${w}px: Back leaves planning and focus returns to Plan sensors or ☰: `+JSON.stringify(s));
  assert(!errs.length,"no page errors: "+errs.join(" | "));await ctx.close();
}

async function details3(b){
  const {ctx,pg,errs}=await planCtx(b,1280);
  const rows=sel=>pg.evaluate(sel=>Object.fromEntries([...document.querySelectorAll(sel+' dt')].map(d=>[d.textContent,d.nextElementSibling.textContent])),sel);
  await pg.goto(U+'#tv');await up(pg);await pg.evaluate(()=>localStorage.removeItem('bw-plan-tv'));await pg.click('#p-plan');await pg.waitForTimeout(300);
  // an installed sensor
  await pg.evaluate(()=>planSelect(HOUSEHOLD.findIndex(h=>h.id==="BW-H01")));let r=await rows('#plan-sel-dl');
  let want=await pg.evaluate(()=>{const h=HOUSEHOLD.find(o=>o.id==="BW-H01"),B=PLANNER.base;const d=distM(B.lat,B.lon,h.lat,h.lon);return {sig:signalEstimate(d,PLANNER.baseM)+" · "+Math.round(d).toLocaleString("en-US")+" m to the base station",mount:h.bld?"Post":"Gate post"};});
  assert(r["Status"]&&r["Mount"]===want.mount&&/^(Good|Low|Replace soon) · \d\.\d\d V$/.test(r["Battery"])&&r["Signal (estimate)"]===want.sig&&r["Location"]&&r["Ground"]&&r["Peak in this weather"],"an installed sensor's rows: "+JSON.stringify(r));
  // a new sensor
  s=await pg.evaluate(()=>{const h=HOUSEHOLD[4];return planAdd(h.x+30,h.y);});assert(s===true,"the planned sensor was added");r=await rows('#plan-sel-dl');
  assert(/^Planned, not installed/.test(r["Status"])&&r["Mount"]==="Not installed"&&!("Battery" in r),"a planned sensor says it is not installed and has no battery: "+JSON.stringify(r));
  // a moved sensor
  await pg.evaluate(()=>{const p=PLANNER.published[2],f=PLANNER.published[6];planMove(2,f.x+6,f.y);});r=await rows('#plan-sel-dl');
  assert(/\(simulated here\)/.test(r["Status"])&&"Battery" in r,"a moved sensor's reading is simulated at its new spot and it keeps its battery: "+JSON.stringify(r));
  // caretaker: typing survives the clock; saved; back after reload
  await pg.evaluate(()=>planSelect(HOUSEHOLD.findIndex(h=>h.id==="BW-H01")));await pg.fill('#plan-care','Aling Nena');
  let s=await pg.evaluate(()=>{for(let k=0;k<5;k++)step(0,true);return {v:document.getElementById('plan-care').value,f:document.activeElement.id};});
  assert(s.v==="Aling Nena"&&s.f==="plan-care","typing a caretaker survives the clock's redraws: "+JSON.stringify(s));
  await pg.locator('#plan-care').blur();
  await pg.reload();await up(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);
  s=await pg.evaluate(()=>{const i=HOUSEHOLD.findIndex(h=>h.id==="BW-H01");planSelect(i);return document.getElementById('plan-care').value;});
  assert(s==="Aling Nena","the caretaker is back after a reload: "+s);
  s=await pg.evaluate(()=>{planRemove(HOUSEHOLD.findIndex(h=>h.id==="BW-H01"),true);return JSON.parse(localStorage.getItem('bw-plan-tv')).caretakers||{};});
  assert(!("BW-H01" in s),"a removed sensor's caretaker is dropped: "+JSON.stringify(s));
  // the base station: a tap selects it
  s=await pg.evaluate(()=>{const o=document.getElementById('overlay');o.setPointerCapture=()=>{};const r=o.getBoundingClientRect(),m=lonLatToMap(DATA.bbox,W,H,PLANNER.base.lon,PLANNER.base.lat),x=r.left+view.ox+m.x*view.sc,y=r.top+view.oy+m.y*view.sc;
    planSelect(0);const ev=t=>o.dispatchEvent(new PointerEvent(t,{pointerId:1,clientX:x,clientY:y,isPrimary:true,pointerType:"mouse",bubbles:true}));ev("pointerdown");ev("pointerup");
    return {base:!document.getElementById('plan-base').hidden,sel:document.getElementById('plan-sel').hidden,idx:PLANNER.sel};});
  assert(s.base&&s.sel&&s.idx===null,"a tap on the base station shows its block and deselects the sensor: "+JSON.stringify(s));
  r=await rows('#plan-base-dl');
  assert(r["Type"]==="LoRaWAN gateway"&&r["Location"]&&/directly/.test(r["Sensors in reach"])&&r["Farthest direct link"],"the base station's rows: "+JSON.stringify(r));
  await pg.fill('#plan-site','Barangay hall roof');await pg.fill('#plan-op','Barangay Teachers Village East');await pg.locator('#plan-op').blur();
  await pg.reload();await up(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);await pg.click('#plan-base-btn');
  s=await pg.evaluate(()=>({base:!document.getElementById('plan-base').hidden,site:document.getElementById('plan-site').value,op:document.getElementById('plan-op').value,h:document.getElementById('plan-base-h').textContent}));
  assert(s.base&&s.site==="Barangay hall roof"&&s.op==="Barangay Teachers Village East"&&s.h==="Barangay hall roof","Move base station selects it; site name and operator are back after a reload: "+JSON.stringify(s));
  s=await pg.evaluate(()=>{planSelect(1);return document.getElementById('plan-base').hidden&&!document.getElementById('plan-sel').hidden;});
  assert(s,"selecting a sensor hides the base station block");
  // reset clears every name
  await pg.click('#plan-reset');await pg.click('#plan-reset-yes');
  s=await pg.evaluate(()=>({c:PLANNER.caretakers,b:PLANNER.baseInfo}));
  assert(!Object.keys(s.c).length&&!s.b.name&&!s.b.operator,"Reset clears the typed names: "+JSON.stringify(s));
  assert(!errs.length,"no page errors: "+errs.join(" | "));await ctx.close();
  // 375: a long name doesn't widen the page; a tap on a sensor opens the sheet
  const m=await planCtx(b,375);await m.pg.goto(U+'#tv');await up(m.pg);await m.pg.evaluate(()=>localStorage.removeItem('bw-plan-tv'));await menu(m.pg);await m.pg.click('#p-plan');await m.pg.waitForTimeout(300);
  await m.pg.click('#plan-base-btn');await m.pg.fill('#plan-site','x'.repeat(80));
  s=await m.pg.evaluate(()=>{const p=document.getElementById('plan-panel');return {h:document.getElementById('plan-base-h').textContent.length,sw:document.documentElement.scrollWidth,iw:innerWidth,psw:p.scrollWidth,pcw:p.clientWidth};});
  assert(s.h===80&&s.sw<=s.iw&&s.psw<=s.pcw,"375px: an 80-character site name (shown as the heading) widens neither the page nor the panel: "+JSON.stringify(s));
  s=await m.pg.evaluate(async()=>{bwSetSheet(false);await new Promise(r=>setTimeout(r,400));const o=document.getElementById('overlay');o.setPointerCapture=()=>{};const r=o.getBoundingClientRect(),h=HOUSEHOLD[2],x=r.left+view.ox+h.x*view.sc,y=r.top+view.oy+h.y*view.sc;
    const ev=t=>o.dispatchEvent(new PointerEvent(t,{pointerId:1,clientX:x,clientY:y,isPrimary:true,pointerType:"touch",bubbles:true}));ev("pointerdown");ev("pointerup");await new Promise(r=>setTimeout(r,400));
    return {sel:PLANNER.sel,open:document.getElementById('p-panel').classList.contains('open')};});
  assert(s.sel===2&&s.open,"375px: a tap on a sensor selects it and opens the sheet to its details: "+JSON.stringify(s));
  assert(!m.errs.length,"no page errors (375): "+m.errs.join(" | "));await m.ctx.close();
}

const TIPS={"About reach to base station":"How far a sensor's radio can send to the base station. In a city, LoRaWAN often reaches 1 to 3 km, less between tall buildings. Sensors beyond this get a dashed ring.",
  "About sensors relay for each other (mesh)":"Sensors pass messages along to each other, so a sensor too far from the base station can still get through by way of a nearer one. Plain LoRaWAN doesn't do this; some sensor networks do.",
  "About reach between sensors":"How far one sensor's radio reaches another. Usually shorter than the reach to the base station: sensors sit low on gate posts with small antennas."};
async function details4(b,w){
  const {ctx,pg,errs}=await planCtx(b,w);
  await pg.goto(U+'#tv');await up(pg);await pg.evaluate(()=>localStorage.removeItem('bw-plan-tv'));if(w<900)await menu(pg);await pg.click('#p-plan');await pg.waitForTimeout(300);
  await pg.evaluate(()=>{const m=document.getElementById('plan-mesh');if(!m.checked)m.click();});   // shows the third control
  let s=await pg.evaluate(()=>[...document.querySelectorAll('#plan-panel .plan-info')].map(b=>{const r=b.getBoundingClientRect(),t=document.getElementById(b.getAttribute('aria-describedby'));
    return {n:b.getAttribute('aria-label'),w:r.width,h:r.height,role:t&&t.getAttribute('role'),t:t&&t.textContent.trim(),inLabel:!!b.closest('label')};}));
  assert(s.length===3&&s.every(x=>TIPS[x.n]===x.t&&x.role==="tooltip"&&x.w>=48&&x.h>=48&&!x.inLabel),`${w}px: three ⓘ buttons, 48 px, named "About …", each described by its tip with the spec's copy, none inside a label: `+JSON.stringify(s));
  const tipOf='#plan-panel .plan-info[aria-label="About sensors relay for each other (mesh)"]';
  const shown=()=>pg.evaluate(sel=>{const b=document.querySelector(sel),t=document.getElementById(b.getAttribute('aria-describedby')),cs=getComputedStyle(t),r=t.getBoundingClientRect();
    return {vis:cs.visibility==="visible"&&+cs.opacity>0,exp:b.getAttribute('aria-expanded'),in:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,mesh:document.getElementById('plan-mesh').checked};},tipOf);
  await pg.locator(tipOf).scrollIntoViewIfNeeded();
  await pg.click(tipOf);s=await shown();
  assert(s.vis&&s.exp==="true"&&s.in&&s.mesh,`${w}px: a tap opens the tip inside the viewport and leaves the mesh box ticked: `+JSON.stringify(s));
  await pg.click(tipOf);s=await shown();assert(!s.vis&&s.exp==="false",`${w}px: a second tap closes it: `+JSON.stringify(s));
  await pg.click(tipOf);await pg.click('#plan-h');s=await shown();assert(!s.vis,`${w}px: a tap elsewhere closes it`);
  await pg.click(tipOf);s=await shown();assert(s.vis,`${w}px: the tip is open before Escape`);
  await pg.keyboard.press('Escape');
  s=await pg.evaluate(sel=>({f:document.activeElement===document.querySelector(sel),on:PLANNER.on}),tipOf);const v=await shown();
  assert(s.f&&s.on&&!v.vis,`${w}px: Escape closes the tip, keeps focus on its button and stays in the planner: `+JSON.stringify([s,v]));
  // an open tip closes when focus moves on, so it never covers the next control
  await pg.click(tipOf);await pg.keyboard.press('Tab');s=await shown();
  assert(!s.vis&&s.exp==="false",`${w}px: tabbing away from an open tip closes it: `+JSON.stringify(s));
  // a tip shown by hover closes with Escape wherever focus is
  if(w>=900){await pg.hover(tipOf);await pg.evaluate(()=>document.activeElement.blur());await pg.keyboard.press('Escape');s=await shown();
    assert(!s.vis,"Escape hides a tip shown by hover");await pg.mouse.move(0,0);}
  if(w>=900){await pg.mouse.move(0,0);await pg.hover(tipOf);s=await shown();assert(s.vis,"hover shows the tip");await pg.mouse.move(0,0);}
  assert(!errs.length,"no page errors: "+errs.join(" | "));await ctx.close();
}

// final-review fixes (2026-12-08)
async function detailsFixes(b){
  const {ctx,pg,errs}=await planCtx(b,1280);
  await pg.goto(U+'#tv');await up(pg);await pg.evaluate(()=>localStorage.removeItem('bw-plan-tv'));await pg.click('#p-plan');await pg.waitForTimeout(300);
  let s=await pg.evaluate(()=>{const orig=window.drawMap;let last=null;window.drawMap=function(){last=PLANNER.selBase;return orig.apply(this,arguments);};
    const out={};planSelectBase();const h=HOUSEHOLD[4];out.added=planAdd(h.x+30,h.y);out.add=last;
    planSelectBase();last=null;const p=PLANNER.published[2];planMove(2,p.x+6,p.y);out.move=last;window.drawMap=orig;return out;});
  assert(s.added&&s.add===false&&s.move===false,"adding or moving a sensor after selecting the base station draws one selection only: "+JSON.stringify(s));
  s=await pg.evaluate(()=>{const o=window.planShow;let n=0;window.planShow=function(){n++;return o.apply(this,arguments);};planSelect(null);
    document.querySelector('#plan-list button').focus();const list=n;n=0;document.getElementById('plan-base-btn').click();const btn=n;window.planShow=o;return {list,btn};});
  assert(s.list===0&&s.btn===0,"keyboard selection (sensor list, Move base station) doesn't scroll the panel away from the focused control: "+JSON.stringify(s));
  await pg.evaluate(()=>planSelect(0));await pg.click('#plan-care');await pg.keyboard.type('Aling Nena');await pg.keyboard.press('Escape');
  s=await pg.evaluate(()=>({sel:PLANNER.sel,hidden:document.getElementById('plan-sel').hidden,f:document.activeElement.id}));
  assert(s.sel===0&&!s.hidden&&s.f==="plan-care","Escape in the caretaker field keeps the sensor's block and the focus: "+JSON.stringify(s));
  // a name typed just before leaving is kept
  s=await pg.evaluate(()=>{const id=HOUSEHOLD[0].id;planSelect(0);const c=document.getElementById('plan-care');c.value='Aling Rosa';c.dispatchEvent(new Event('input',{bubbles:true}));planExit();
    return (JSON.parse(localStorage.getItem('bw-plan-tv')).caretakers||{})[id];});
  assert(s==="Aling Rosa","exiting right after typing keeps the name: "+s);
  await pg.click('#p-plan');await pg.waitForTimeout(300);
  // the base station deselects like a sensor
  s=await pg.evaluate(()=>{const o=document.getElementById('overlay');o.setPointerCapture=()=>{};const r=o.getBoundingClientRect(),m=lonLatToMap(DATA.bbox,W,H,PLANNER.base.lon,PLANNER.base.lat);
    const tap=(x,y)=>{for(const t of["pointerdown","pointerup"])o.dispatchEvent(new PointerEvent(t,{pointerId:1,clientX:x,clientY:y,isPrimary:true,pointerType:"mouse",bubbles:true}));};
    const bx=r.left+view.ox+m.x*view.sc,by=r.top+view.oy+m.y*view.sc,out={};tap(bx,by);out.one=PLANNER.selBase;tap(bx,by);out.two=PLANNER.selBase;
    tap(bx,by);const ex=r.right-40,ey=r.bottom-40;out.empty=planHit(ex,ey)===null;tap(ex,ey);out.afterEmpty=PLANNER.selBase;return out;});
  assert(s.one&&!s.two&&s.empty&&!s.afterEmpty,"a second tap, or a tap on empty map, deselects the base station: "+JSON.stringify(s));
  // Reset only mentions names that would be saved
  s=await pg.evaluate(()=>{const i=HOUSEHOLD.findIndex(h=>!PLANNER.caretakers[h.id]);planSelect(i);const c=document.getElementById('plan-care');c.value='Mang Tomas';c.dispatchEvent(new Event('input',{bubbles:true}));
    for(const id of Object.keys(PLANNER.caretakers))planRemove(HOUSEHOLD.findIndex(h=>h.id===id),true);document.getElementById('plan-reset').click();const q=document.getElementById('plan-reset-q').textContent;document.getElementById('plan-reset-no').click();return q;});
  assert(!/names/.test(s),"Reset doesn't mention names when only removed sensors had them: "+s);
  // with relaying on, every reachable sensor says how
  s=await pg.evaluate(()=>{const m=document.getElementById('plan-mesh');if(!m.checked)m.click();const n=planNet(),i=n.hops.findIndex(h=>h===1);planSelect(i);
    return [...document.querySelectorAll('#plan-sel-dl dt')].find(d=>d.textContent==='Signal (estimate)').nextElementSibling.textContent;});
  assert(/^(Strong|Fair|Weak) · direct · [\d,]+ m to the base station$/.test(s),"with relaying on, a direct sensor says direct: "+s);
  s=await pg.evaluate(()=>{const b=document.getElementById('plan-back');return {hidden:b.querySelector('[aria-hidden="true"]')?.textContent.trim(),name:[...b.childNodes].filter(n=>!(n.nodeType===1&&n.getAttribute('aria-hidden'))).map(n=>n.textContent).join('').trim()};});
  assert(s.hidden==="‹"&&s.name==="Back to the map","screen readers hear Back to the map, not the arrow: "+JSON.stringify(s));
  assert(!errs.length,"no page errors: "+errs.join(" | "));await ctx.close();
}

// packets: one dot per reading, travelling to the base station (2026-12-08)
async function packets(b){
  const {ctx,pg,errs}=await planCtx(b,1280,'no-preference');
  await pg.goto(U+'#tv');await up(pg);await pg.evaluate(()=>localStorage.removeItem('bw-plan-tv'));await pg.click('#p-plan');await pg.waitForTimeout(300);
  const run=n=>pg.evaluate(n=>{const a={p:mapDrawn.planPackets||0,r:mapDrawn.planRings||0};setPlay(true);for(let k=0;k<n;k++)step(16,false);return {p:(mapDrawn.planPackets||0)-a.p,r:(mapDrawn.planRings||0)-a.r};},n);
  for(const sp of[60,240,720]){await pg.evaluate(sp=>{speed=sp;},sp);const s=await run(sp===60?400:120);
    assert(s.p>0&&s.r>0,`at ${sp}× dots travel and the mast shows rings: `+JSON.stringify(s));}
  let s=await pg.evaluate(()=>{const net=planNet(),B=PLANNER.base,d=HOUSEHOLD.map((h,i)=>net.next[i]===-1?distM(B.lat,B.lon,h.lat,h.lon):Infinity),near=d.indexOf(Math.min(...d));
    speed=720;setPlay(true);let f=0;for(let k=0;k<52;k++){step(16,false);if(window.__planPackets.some(q=>q.i===near))f++;}return f;});
  assert(s>=18,"at 720× the sensor nearest the mast is seen sending for at least 0.3 s per window (frames: "+s+")");
  s=await pg.evaluate(()=>{setPlay(false);step(0,true);const a=JSON.stringify(window.__planPackets);step(0,true);return {a,b:JSON.stringify(window.__planPackets),n:window.__planPackets.length};});
  assert(s.n>0&&s.a===s.b,"paused, the dots stay where they are: "+JSON.stringify(s));
  s=await pg.evaluate(()=>{const e=document.getElementById('plan-base-m');e.value=200;e.dispatchEvent(new Event('input',{bubbles:true}));
    for(const [a,b] of [[0.05,0.05],[0.95,0.05],[0.05,0.95],[0.95,0.95]])if(planBaseTo(W*a,H*b)&&planNet().next.every(x=>x===null))break;   // a corner out of everyone's reach
    const n=planNet();
    const r0=mapDrawn.planRings||0;setPlay(true);let fromLinked=0,seen=0,minR=99,maxR=0;
    for(let k=0;k<200;k++){step(16,false);for(const q of window.__planPackets){if(n.next[q.i]!==null)fromLinked++;seen++;const h=HOUSEHOLD[q.i],r=Math.hypot(q.x-(view.ox+h.x*view.sc),q.y-(view.oy+h.y*view.sc));minR=Math.min(minR,r);maxR=Math.max(maxR,r);}}
    return {rings:(mapDrawn.planRings||0)-r0,fromLinked,linked:n.next.filter(x=>x!==null).length,seen,minR,maxR};});
  assert(s.linked===0&&s.rings===0&&s.fromLinked===0&&s.seen>0,"with nothing in reach, no rings and only no-link dots: "+JSON.stringify(s));
  assert(s.minR>=12.5&&s.maxR>=28,"a no-link dot starts outside its marker and crosses the dashed ring (17 px): "+JSON.stringify(s));
  s=await pg.evaluate(()=>{const B=PLANNER.base,m=lonLatToMap(DATA.bbox,W,H,B.lon,B.lat);planBaseTo(m.x+40,m.y);planRemove(0,true);
    const e=document.getElementById('plan-base-m');e.value=1500;e.dispatchEvent(new Event('input',{bubbles:true}));for(let k=0;k<30;k++)step(16,false);return true;});
  assert(!errs.length,"the network changing mid-trip throws nothing: "+errs.join(" | "));
  s=await pg.evaluate(()=>{planExit();const a=mapDrawn.planPackets||0;for(let k=0;k<60;k++)step(16,false);return (mapDrawn.planPackets||0)-a;});
  assert(s===0,"after leaving the planner no dots are drawn: "+s);
  await ctx.close();
  // reduce motion: none at all
  const m=await planCtx(b,1280);await m.pg.goto(U+'#tv');await up(m.pg);await m.pg.click('#p-plan');await m.pg.waitForTimeout(300);
  s=await m.pg.evaluate(()=>{speed=240;setPlay(true);for(let k=0;k<200;k++)step(16,false);return {p:mapDrawn.planPackets||0,r:mapDrawn.planRings||0};});
  assert(s.p===0&&s.r===0,"with reduce motion on, no dots and no rings: "+JSON.stringify(s));
  await m.ctx.close();
}

(async()=>{
  const b=await chromium.launch({executablePath:process.env.BW_CHROMIUM||'/opt/pw-browsers/chromium',args:['--no-sandbox']});
  assert(!new RegExp('\\b'+WORD+'\\b','i').test(fs.readFileSync(__dirname+'/bahawatch_dashboard.html','utf8')),"the page holds only the password's hash, not the word (not even in a comment)");
  for(const w of [375,1280])await task2(b,w);
  await task3(b);
  await task4(b);
  for(const w of [375,1280])await task5(b,w);
  await reviewFixes(b);
  for(const w of [375,1280])await details2(b,w);
  await details3(b);
  for(const w of [375,1280])await details4(b,w);
  await detailsFixes(b);
  await packets(b);
  await b.close();
})();
