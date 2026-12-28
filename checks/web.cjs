// Local Expo web build only. Run from the CI browser step.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
async function smoke() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    if (process.argv.includes('--family')) { await familyChecks(browser); return; }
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
    await page.getByText("Preview all tools",{exact:true}).click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem("kobbi:preview:v1")||"{}").avatar===true);
    await page.reload();
    await tap("baby-actions");
    await page.getByText("🍼 Log a feed",{exact:true}).waitFor();
    await page.reload();
    await tap("home-resources");
    await page.getByText("Benefits calculator",{exact:true}).click();
    await page.getByText("Check Baby Bonus rules",{exact:true}).waitFor();
    console.log('Family navigation and persistence passed');
  }finally{assert.deepEqual(errors,[]);await page.close()}
}
