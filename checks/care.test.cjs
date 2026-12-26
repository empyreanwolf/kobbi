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
