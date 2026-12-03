// Press and hover feedback (Gregor, 2026-12-01 redesign; replaces the hard-shadow "raised and sunk" buttons of
// 2026-09-30). A pressed button dips (scale .96) and comes back; cards on the homepage lift on hover; nothing uses the
// old hard offset shadow; under reduced motion nothing moves. Run: ./test_pages.sh test_raise.js
const {chromium}=require('playwright');
const BASE=process.env.BW_BASE||'http://127.0.0.1:8765/';
const assert=(c,m)=>{if(!c){console.error("FAIL:",m);process.exitCode=1;}else console.log("ok  ",m);};
const U=BASE+'bahawatch_dashboard.html';
const ready=(pg,v)=>pg.waitForFunction(x=>document.body.dataset.ready===x,v,{timeout:15000});
const tf=(pg,sel)=>pg.evaluate(s=>getComputedStyle(document.querySelector(s)).transform,sel);
const flat=t=>t==="none"||t==="matrix(1, 0, 0, 1, 0, 0)";
(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
  const errs=[];
  for(const w of [1280,375]){
    const ctx=await b.newContext({viewport:{width:w,height:900}});
    await ctx.addInitScript(()=>{try{for(const k of ["tv","sjq"])localStorage.setItem("bw-asked:"+k,"1");}catch(e){}});
    const pg=await ctx.newPage();pg.on('pageerror',e=>errs.push(e.message));
    await pg.goto(U+'#tv');await ready(pg,"tv");
    if(!(await pg.locator('#p-theme').isVisible()))await pg.click('#p-menu');
    const box=await pg.locator('#p-theme').boundingBox();
    await pg.mouse.move(box.x+box.width/2,box.y+box.height/2);await pg.mouse.down();await pg.waitForTimeout(350);
    const down=await tf(pg,'#p-theme');await pg.mouse.up();await pg.waitForTimeout(350);const up=await tf(pg,'#p-theme');
    assert(/matrix\(0\.96, 0, 0, 0\.96, 0, 0\)/.test(down)&&(flat(up)||/1\.04/.test(up)),`${w}: a pressed button dips and comes back (to rest, or to its hover lift): ${down} → ${up}`);
    const hard=await pg.evaluate(()=>[...document.querySelectorAll('button,a')].filter(e=>e.offsetParent&&/[3-5]px [3-5]px 0px/.test(getComputedStyle(e).boxShadow)).length);
    assert(hard===0,`${w}: no control keeps the old hard offset shadow: ${hard}`);
    await pg.goto(U+'#home/explore');await ready(pg,"home");await pg.waitForTimeout(600);
    const sh=await pg.evaluate(()=>getComputedStyle(document.querySelector('.hm-cards a')).boxShadow);
    assert(sh!=="none",`${w}: explore cards sit on a soft shadow`);
    if(w===1280){await pg.hover('.hm-cards a');await pg.waitForTimeout(400);const h=await tf(pg,'.hm-cards a');
      assert(!flat(h),`${w}: an explore card lifts on hover: ${h}`);}
    assert(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${w}: no sideways scroll`);
    await ctx.close();
  }
  {const ctx=await b.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
   await ctx.addInitScript(()=>{try{localStorage.setItem("bw-asked:tv","1");}catch(e){}});
   const pg=await ctx.newPage();pg.on('pageerror',e=>errs.push(e.message));
   await pg.goto(U+'#tv');await ready(pg,"tv");
   const box=await pg.locator('#p-theme').boundingBox();
   await pg.mouse.move(box.x+box.width/2,box.y+box.height/2);await pg.mouse.down();await pg.waitForTimeout(100);
   const s=await tf(pg,'#p-theme');await pg.mouse.up();
   await pg.goto(U+'#home/explore');await ready(pg,"home");await pg.waitForTimeout(300);await pg.hover('.hm-cards a');await pg.waitForTimeout(200);
   const h=await tf(pg,'.hm-cards a');
   assert(flat(s)&&flat(h),"reduced motion: a press and a hover move nothing: "+JSON.stringify({s,h}));
   await ctx.close();}
  assert(errs.length===0,"no page errors: "+errs.join(" | "));
  await b.close();
})();
