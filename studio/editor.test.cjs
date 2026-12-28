// node --test studio/editor.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(require('node:path').join(__dirname,'studio.html'),'utf8');
function section(start,end){
  const from=html.indexOf(start),to=html.indexOf(end,from);
  assert.ok(from>=0 && to>from, 'Missing editor section '+start);
  return html.slice(from,to);
}

test('first sticker edit enables Undo and snapshots the unmodified layer',()=>{
  const bar={children:[{disabled:true}]}, state={decals:[]}, hist=[];
  const snap=new Function('$','S','hist',`
    const busy=false,clone=structuredClone,imgs=[],raws=[],img=null,mask=null,post=()=>{};
    ${section('function snap(){','function undo(){')}
    return snap;
  `)(()=>bar,state,hist);
  snap();
  state.decals.push({id:2});
  assert.equal(bar.children[0].disabled,false);
  assert.deepEqual(hist[0].s.decals,[]);
});

test('a missing pack blocks only its designs and a user photo replaces sample art',()=>{
  const missing=new Function('mode','assets','photos','full',
    section('function missing(){','async function fetchArt(')+'\nreturn missing()');
  const assets={portraits:true,baby:true,dolls:true};
  for(const [mode,key] of [[1,'rug'],[2,'peek'],[24,'frames'],[44,'heritage'],[48,'festivals'],[64,'story'],[263,'story']]){
    assert.deepEqual(missing(mode,assets,[],()=>false),[key]);
    assert.deepEqual(missing(mode,{...assets,[key]:true},[],()=>false),[]);
  }
  assert.deepEqual(missing(0,assets,[],()=>false),[]);
  assert.deepEqual(missing(4,{},[true],()=>false),[]);
});

test('concurrent saves wait for sticker artwork once and allow retry after failure',async()=>{
  const events=[];
  let fail=true;
  const decorations={close(){},ready:()=>false,async restore(){
    events.push('restore');
    if(fail)throw Error('missing artwork');
  }};
  const send=new Function('decorations','post',`
    let busy=false,sel=-1;
    const setBusy=b=>busy=b, say=()=>{},poster=()=>false,paint=()=>{},clone=structuredClone,S={},
      mk=()=>({width:1,height:1,toDataURL:()=>'x'.repeat(3000)}),setTimeout=f=>f();
    ${section('async function send(t,month)','/* ---------- messages from the app')}
    return send;
  `)(decorations,m=>events.push(m.t));
  await send('save');
  fail=false;
  await Promise.all([send('save'),send('save')]);
  assert.deepEqual(events,['restore','restore','save']);
});

test('animated wallpaper writes looping GIF89a with multiple frames',()=>{
 const writer=new Function(section('function gifWriter','async function wallpaper')+';return gifWriter')();
 const g=writer(270,2);
 for(let i=0;i<2;i++)g.frame(new Uint8Array(270*2*4).fill(i*255));
 const buf=Buffer.from(g.finish());
 assert.equal(buf.toString('ascii',0,6),'GIF89a');
 assert.equal(buf.readUInt16LE(6),270);
 assert.ok(buf.includes('NETSCAPE2.0'));
 assert.equal(buf.at(-1),59);
});

test('portrait roll corrects modest tilt and leaves uncertain input untouched',()=>{
 const estimate=new Function(section('function eyeRoll','function fitPose')+';return eyeRoll')();
 const data=new Uint8ClampedArray(64*64*4).fill(215);
 assert.equal(estimate(data),0);
 const mark=(x,y)=>data.fill(30,4*(y*64+x),4*(y*64+x+5));
 mark(15,24);
 assert.equal(estimate(data),0);
 mark(39,27);
 assert.ok(Math.abs(estimate(data)+Math.atan(3/24))<0.001);
});
