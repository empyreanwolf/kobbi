// Local Expo web build only. Run from the CI browser step.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
async function smoke() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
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
