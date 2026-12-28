const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');
const {join}=require('node:path');
function source(file){return readFileSync(join(__dirname,'../src/',file),'utf8')}
function compile(src,keys,imports={}){
 const js=stripTypeScriptTypes(src.replace(/^import .*$/gm,'').replace(/^export /gm,''));
 return new Function(...Object.keys(imports),js+'\nreturn {'+keys+'}').apply(null,Object.values(imports));
}
const calendar=compile(source('calendar.ts'),'ageParts,calendarDays,sleepTotal,sleptOn,diaperHas');
const reminders=compile(source('reminders.ts'),'ageDays,predict,nextFeedAt,nextDiaperAt,activeSleep',calendar);
const records=compile(source('records.ts'),'babyAge,dayTotals,remaining',calendar);
const {summary}=compile(source('export.ts').split('export function doctorHtml')[0],'summary',{...calendar,...reminders});
const hr=3600000;
const now=Date.now();
function sleep(start,end){return {type:'sleep',started_at:new Date(start).toISOString(),ended_at:end?new Date(end).toISOString():null}}
test('calendar age clamps birthdays to the last day of short months',()=>{
 assert.equal(records.babyAge('2024-01-31',new Date(2024,1,29)),'1 month, 0 days');
 assert.equal(records.babyAge('2025-01-31',new Date(2025,2,1)),'1 month, 1 day');
 assert.equal(records.babyAge('2024-02-29',new Date(2025,1,28)),'12 months, 0 days');
});
test('sleep crossing midnight covers intermediate days and excludes exact midnight ends',()=>{
 const d=new Date(2025,4,12),end=new Date(2025,4,13);
 const log=sleep(+d-hr,+end);
 assert.equal(calendar.sleptOn(log,d),true);
 assert.equal(calendar.sleptOn(log,end),false);
 assert.equal(calendar.sleptOn(sleep(+d-hr),d),true);
});
test('daylight saving days use the real local midnight boundaries',()=>{
 const tz=process.env.TZ;
 try{
  process.env.TZ='America/New_York';
  for(const [m,d,h] of [[2,9,23],[10,2,25]]){
   const day=new Date(2025,m,d),next=new Date(2025,m,d+1);
   assert.equal(records.dayTotals([sleep(+day-hr,+next+hr)],day).sleepMs,h*hr);
   assert.equal(calendar.calendarDays(day,next),1);
  }
 }finally{if(tz)process.env.TZ=tz;else delete process.env.TZ}
});
test('overlaps, reversed times and in-progress sleep within a rolling day',()=>{
 const events=[sleep(now-25*hr,now-21*hr),sleep(now-22*hr,now-20*hr),sleep(now-hr),sleep(now-hr,now-3*hr)];
 assert.equal(calendar.sleepTotal(events,now-24*hr,now,now),5*hr);
 assert.equal(summary(events,1).sleepHPerDay,'5.0');
});
test('dry checks do not count as wet or dirty, mixed diapers count once in each',()=>{
 const logs=['dry','wet','both','dirty','wet'].map(subtype=>({type:'diaper',subtype,started_at:new Date(now-1000).toISOString()}));
 const s=summary(logs,1);
 assert.equal(s.wetPerDay,'3.0');assert.equal(s.dirtyPerDay,'2.0');
});
test('early feed cancels the manual reminder and disabled reminders stay off',()=>{
 const f={baby_birth:'2024-01-01',baby_name:'A',prefs:{feed:{at:new Date(now+hr).toISOString(),setAt:new Date(now-hr).toISOString()},diaper:{off:true}}};
 const feed={type:'feed',started_at:new Date(now-10).toISOString()};
 assert.equal(reminders.nextFeedAt(f,[],false).manual,true);
 assert.equal(reminders.nextFeedAt(f,[feed],false).manual,false);
 assert.equal(reminders.nextDiaperAt(f,[]).at,null);
});
test('stash cannot become negative',()=>assert.equal(records.remaining({ml:40,data:{used:[{ml:50}]}}),0));

const {GUIDES,findGuides}=compile(source('guides.ts'),'GUIDES,findGuides');
const {clinics}=compile(source('paedsEngage.ts'),'clinics');
test('all resource keys and links, category and saved filters',()=>{
 assert.equal(new Set(GUIDES.map(g=>g.title)).size,GUIDES.length);
 for(const g of GUIDES){
  assert.equal(new URL(g.url).protocol,'https:');
  assert.deepEqual(findGuides('',g.cat,true,[g.title]),[g]);
 }
 console.log('Guides',GUIDES.length);
});
test('clinic directory has names, phone numbers and Singapore coordinates',()=>{
 for(const c of clinics){
  assert.ok(c.name && c.phone && c.lat>1 && c.lat<2 && c.lon>103 && c.lon<105,c.name);
 }
 console.log('Clinics',clinics.length);
});
test('daily quests remain unique and brick totals obey daily cap',()=>{
 const {todaysQuests,brickLedger}=compile(source('game.ts'),'todaysQuests,brickLedger');
 for(let i=0;i<366;i++){
  const tasks=todaysQuests(new Date(2024,0,i+1));
  assert.equal(new Set(tasks.map(t=>t.key)).size,3);
 }
 const e={type:'quest',member_id:'m',started_at:new Date().toISOString()};
 assert.equal(brickLedger(['water','break','plan','thank'].map(subtype=>({...e,subtype}))).earned,6);
});
test('cot starts one timer, failed wake does not announce success, view-only taps do nothing',async()=>{
 const home=source('home.tsx');
 const {logNurseryTap}=compile(home.slice(home.indexOf('async function logNurseryTap'),home.indexOf('function Nursery(')),'logNurseryTap',{...reminders,...records,fmtClock:()=>''});
 const pending={current:false}, messages=[];
 const k={events:[],canLog:true,say:t=>messages.push(t),async addEvent(row){k.events.push(row);return row},async updateEvent(){return false}};
 await Promise.all([1,2].map(()=>logNurseryTap(k,'cot',pending,new Date(now-1000))));
 assert.equal(k.events.length,1);
 await logNurseryTap(k,'baby',pending);
 assert.ok(messages.every(m=>!m.startsWith('Woke up')));
 assert.equal(pending.current,false);
 k.events=[];k.canLog=false;
 await logNurseryTap(k,'cot',pending);
 assert.equal(k.events.length,0);
});
test('personal records ignore late fetches after account switch and roll back rejected changes',async()=>{
 let uid='A',resolve;
 const errors=[];
 const sb={from(){return this},select(){return this},eq(){return this},order(){return this},update(){return this},delete(){return this},
  limit(){return uid==='A'?new Promise(r=>{resolve=r}):Promise.resolve({data:[{id:'b',data:{note:'B'}}]})},
  single(){return Promise.resolve({error:'rejected'})}};
 const {usePersonal}=compile(source('personal.ts'),'usePersonal',{sb,useKobbi:()=>({user:{id:uid},fail:x=>errors.push(x)}),useEffect:f=>f(),useState:()=>[0,()=>{}]});
 usePersonal('mood');
 uid='B';
 await usePersonal('mood').reload();
 resolve({data:[{id:'a',data:{note:'A'}}]});
 await new Promise(r=>setImmediate(r));
 const b=usePersonal('mood');
 assert.deepEqual(b.rows.map(x=>x.id),['b']);
 assert.equal(await b.upsert({note:'changed'},null,'b'),null);
 assert.equal(usePersonal('mood').rows[0].data.note,'B');
 assert.equal(await b.remove('b'),false);
 assert.equal(usePersonal('mood').rows.length,1);
 assert.equal(errors.length,2);
});

test('day totals reflect changes to overnight sleep and keep record lists independent',()=>{
 const start=new Date(2025,10,1,23),next=new Date(2025,10,2);
 const history=[sleep(+start,+next+hr)];
 assert.equal(records.dayTotals(history,next).sleepMs,hr);
 records.dayTotals(history,start).records.pop();
 assert.equal(records.dayTotals(history,start).records.length,1);
 const edited=[sleep(+start,+next)];
 assert.equal(records.dayTotals(edited,next).sleepMs,0);
 assert.equal(records.dayTotals(history,next).records.length,0);
});

const plan=compile(source('planning.ts'),'forecast,shifts,benefits');
test('forecast waits for three gaps and pauses during an active sleep',()=>{
 const rests=[1,4,7,10].map(h=>sleep(now-h*hr,now-(h-1)*hr));
 assert.equal(plan.forecast(rests.slice(0,3),now),null);
 assert.equal(plan.forecast(rests,now).next,now+2*hr);
 assert.equal(plan.forecast([sleep(now),...rests],now),null);
});
test('benefits apply birth order, matching limits and income boundaries',()=>{
 assert.deepEqual(plan.benefits(1,9000,3000,true),{gift:11000,grant:5000,match:4000,infant:1310,child:767});
 assert.equal(plan.benefits(5,15001,3001,true).infant,1240);
 assert.equal(plan.benefits(5,15001,3001,true).match,15000);
 assert.equal(plan.benefits(3,0,0,false).child,150);
});
test('rota covers 24 hours, rotates tomorrow and handles no caregivers',()=>{
 const a=plan.shifts(['A','B'],new Date(2026,11,28),8);
 assert.equal(a.length,3);
 assert.equal(a.at(-1).to,24);
 assert.notEqual(a[0].people[0],plan.shifts(['A','B'],new Date(2026,11,29),8)[0].people[0]);
 assert.deepEqual(plan.shifts([],new Date(),6),[]);
});
test('bedtime averages around midnight and ignores inverted sleep intervals',()=>{
 const midnight=new Date(2026,11,25).getTime();
 const rests=[0,1,2,3].map(i=>sleep(midnight-i*24*hr+(i%2?1:-1)*hr,midnight-i*24*hr+16*hr));
 const result=plan.forecast(rests,midnight+16*hr);
 assert.equal(result.bed,0);
 assert.ok(result.earliest<result.next&&result.latest>result.next);
 assert.equal(plan.forecast([sleep(midnight+17*hr,midnight+16*hr),...rests],midnight+18*hr),null);
});
