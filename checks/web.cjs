// Local Expo web build only. Run from the CI browser step.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
async function smoke() {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    if (process.argv.includes('--family')) { await familyChecks(browser); return; }
    await studioChecks(browser);
    for (const width of [375,1280]) {
      const page = await browser.newPage({viewport:{width,height:812}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*',route => new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8090');
      const text = label => page.getByText(label,{exact:true});
      try {
        await text('Log in').click({timeout:10000});
        await text('Welcome back!').waitFor({timeout:5000});
        await text('Create account').click({timeout:5000});
        await text('Create your account').waitFor({timeout:5000});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        console.log('Account screens passed',width);
      } finally {
        assert.deepEqual(errors,[]);
        await page.close();
      }
    }
  } finally { await browser.close(); }
}
smoke().catch(e=>{console.error(e);process.exitCode=1});
async function familyChecks(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(()=>{
    if(localStorage.getItem('kobbi:local:v1'))return;
    localStorage.setItem('kobbi:dev:v1','1');
    localStorage.setItem('kobbi:dev-practice:v1','1');
    localStorage.setItem('kobbi:local:v1',JSON.stringify({
      family:{id:'test',baby_name:'Sample',baby_birth:'2026-01-31',invite_code:'SAMPLE'},
      members:[{id:'owner',family_id:'test',user_id:'local',name:'Tester',label:'Parent',role:'owner',status:'active',on_duty:true,camera:true}],
      events:[],meId:'owner'
    }));
  });
  const id=name=>page.getByTestId(name);
  const tap=async name=>{await id(name).click();console.log('Tapped',name)};
  try{
    await page.goto('http://127.0.0.1:8091');
    await tap('cot');
    await tap('wake-baby');
    await id('cot').waitFor();
    await tap('sc-diaper');
    await tap('diaper-dry');
    await tap('save-diaper');
    await id('save-diaper').waitFor({state:'hidden'});
    await tap('home-resources');
    await id('resource-search').fill('jaundice');
    await page.reload();
    await id('cot').waitFor();
    const logs=await page.evaluate(()=>JSON.parse(localStorage.getItem('kobbi:local:v1')).events);
    assert.equal(logs.filter(e=>e.type==='sleep'&&e.ended_at).length,1);
    assert.equal(logs.filter(e=>e.type==='diaper'&&e.subtype==='dry').length,1);
    for(const tab of ['log','quests','journey','village','me','home']){
      await tap('tab-'+tab);
      const labels={log:'History',quests:'Our little wins',journey:'Growth',village:'Parent Village',me:'Family & caregivers'};
      if(tab!=='home')await page.getByText(labels[tab],{exact:true}).first().waitFor();
      await page.locator('[data-testid="tab-'+tab+'"][aria-selected="true"]').waitFor();
    }
    await id('cot').waitFor();
    await tap("tab-me");
    await page.getByText("Help & About",{exact:true}).click();
    await id("about-build").click({delay:1550});
    await page.getByText("Enable 8 priorities",{exact:true}).click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem("kobbi:preview:v1")||"{}").avatar===true);
    assert.deepEqual(await page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem("kobbi:preview:v1"))).filter(([,v])=>v).map(([k])=>k).sort()),["align","avatar","benefits","duty","offline","simple","sleep","year"]);
    await page.reload();
    await id("simple-feed").waitFor();
    await page.getByText("Melayu",{exact:true}).click();
    await page.waitForFunction(()=>localStorage.getItem("kobbi:grandparents:language")==="2");
    await tap("duty-badge");
    await page.getByText("6 h",{exact:true}).click();
    await page.waitForFunction(()=>localStorage.getItem("kobbi:rotation:test")==="6");
    await page.getByText("Share weekly plan",{exact:true}).waitFor();
    await page.reload();
    await tap("baby-actions");
    await page.getByText("🍼 Log a feed",{exact:true}).waitFor();
    await page.reload();
    await tap("home-resources");
    await page.getByText("Benefits calculator",{exact:true}).click();
    await page.getByText("Check Baby Bonus rules",{exact:true}).waitFor();
    await page.reload();
    await tap("tab-me");
    await page.getByText("Help & About",{exact:true}).click();
    await id("about-build").click({delay:1550});
    await page.getByText("Hide all upgrades",{exact:true}).click();
    await page.waitForFunction(()=>Object.values(JSON.parse(localStorage.getItem("kobbi:preview:v1"))).every(v=>v===false));
    await page.reload();
    await id("cot").waitFor();
    assert.equal(await id("baby-actions").count(),0);
    assert.equal(await id("simple-feed").count(),0);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem("kobbi:local:v1")).events),logs);
    console.log('Family navigation and persistence passed');
  }finally{assert.deepEqual(errors,[]);await page.close()}
}

async function studioChecks(browser){
  for(const mode of ['family','year','scene']){
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
      await page.route('**/editor-test',route=>route.fulfill({contentType:'text/html',body:require('node:fs').readFileSync('studio/studio.html','utf8')}));
      await page.goto('http://127.0.0.1:8090/editor-test');
      const count=await page.evaluate(async mode=>{
        window.ReactNativeWebView={postMessage:raw=>{const m=JSON.parse(raw);if(m.image)window.result=m.image}};
        await window.kobbi({t:'init',mode:mode==='scene'?'scene':'poster',base:'/',familyMode:mode==='family',year:mode==='year',labs:{motion:true,align:true,offline:true},month:2,months:[],urls:[],name:'Family'});
        const c=document.createElement('canvas');c.width=400;c.height=600;
        const ctx=c.getContext('2d');ctx.fillStyle='#7777aa';ctx.fillRect(0,0,400,600);
        for(let i=0;i<(mode==='scene'?1:4);i++)await window.kobbi({t:'photo',i,data:c.toDataURL()});
        return window.kobbiTest().S.slots?.length??0;
      },mode);
      assert.equal(count,mode==='scene'?0:mode==='family'?4:12);
      if(mode==='scene'){
        await page.getByText('Centre face',{exact:true}).click();
        await page.getByText('Save offline cut-out pack',{exact:true}).click();
        await page.getByText(/Offline pack saved/).waitFor();
      }
      await page.getByText(mode==='scene'?'Export wallpaper GIF':'Share',{exact:true}).first().click();
      await page.waitForFunction(()=>!!window.result);
      const size=await page.evaluate(async()=>{
        const im=new Image();im.src=window.result;await im.decode();
        return [im.width,im.height];
      });
      assert.deepEqual(size,mode==='scene'?[270,480]:[3000,3750]);
      assert.deepEqual(errors,[]);
      console.log('Studio export passed',mode,size);
      if(mode==='scene'){
        await page.reload();


        await page.route('**/studio/mp/**',route=>route.abort());
        const outcome=await page.evaluate(async()=>{
          window.ReactNativeWebView={postMessage:()=>{}};
          await window.kobbi({t:'init',mode:'scene',base:'/',labs:{align:true,offline:true},month:1,months:[],name:'Demo'});
          const c=document.createElement('canvas');c.width=400;c.height=500;
          const g=c.getContext('2d');g.fillStyle='blue';g.fillRect(0,0,400,500);
          await window.kobbi({t:'photo',i:0,data:c.toDataURL()});
          await auto();
          return document.getElementById('msg').innerText;
        });
        console.log('Offline inference test',outcome);
        assert.match(outcome,/Couldn't find baby|Done/);
        await page.getByText('Erase',{exact:true}).waitFor();
        await page.getByText('Restore',{exact:true}).waitFor();
        assert.deepEqual(errors,[]);
      }
    }finally{await page.close()}
  }
}
