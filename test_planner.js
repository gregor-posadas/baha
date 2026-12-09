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

(async()=>{
  const b=await chromium.launch({executablePath:process.env.BW_CHROMIUM||'/opt/pw-browsers/chromium',args:['--no-sandbox']});
  assert(!fs.readFileSync(__dirname+'/bahawatch_dashboard.html','utf8').includes('"'+WORD+'"'),"the page holds only the password's hash, not the word");
  for(const w of [375,1280])await task2(b,w);
  await b.close();
})();
