import type {Ev} from './types';
const hour=3600000;
function median(xs:number[]){
 const a=xs.slice().sort((x,y)=>x-y),i=a.length>>1;
 return a.length%2?a[i]:(a[i]+a[i-1])/2;
}
export function forecast(events:Ev[],now:number){
 const sleeps=events.filter(e=>e.type==='sleep').map(e=>({start:Date.parse(e.started_at),end:Date.parse(e.ended_at??'')})).filter(s=>s.start<=now&&s.start>=now-14*24*hour).sort((a,b)=>b.start-a.start);
 if(!sleeps.length||!sleeps[0].end||sleeps[0].end>now||sleeps[0].end<=sleeps[0].start)return null;
 const gaps:number[]=[],bed:number[]=[];
 sleeps.forEach(({start,end},i)=>{
  if(!(end>start&&end<=now))return;
  const gap=start-sleeps[i+1]?.end;
  if(gap>0&&gap<12*hour&&sleeps[i+1]?.end>sleeps[i+1]?.start)gaps.push(gap);
  const d=new Date(start);
  if((d.getHours()>=17||d.getHours()<3)&&end-start>=2*hour)
   bed.push((d.getHours()<3?24+d.getHours():d.getHours())*60+d.getMinutes());
 });
 if(gaps.length<3)return null;
 const next=sleeps[0].end+median(gaps);
 const spread=median(gaps.map(g=>Math.abs(g-(next-sleeps[0].end))));
 const margin=Math.max(15*60000,Math.min(hour,spread));
 return next+margin<now?null:{next,earliest:Math.max(now,next-margin),latest:next+margin,count:gaps.length,bed:bed.length>=3?Math.round(median(bed))%1440:null};
}
export function shifts(ids:string[],date:Date,hours:number){
 if(!ids.length||![6,8,12].includes(hours))return [];
 const day=Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000);
 return Array.from({length:24/hours},(_,i)=>({from:i*hours,to:(i+1)*hours,
  people:[0,1,2].map(n=>ids[(day+i+n)%ids.length])}));
}
export function benefits(order:number,deposit:number,income:number,working:boolean){
 const cap=[4000,7000,9000,9000,15000][order-1];
 const i=[3000,4500,6000,7500,9000,10500,12000,Infinity].findIndex(x=>income<=x);
 return {gift:order<=2?11000:13000,grant:order<=2?5000:10000,match:Math.min(deposit,cap),
 infant:working?[1310,1240,1100,980,840,700,640,600][i]:150,
 child:working?[767,740,640,560,490,430,380,300][i]:150};
}
