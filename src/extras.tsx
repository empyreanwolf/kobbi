import React,{useState} from 'react';
import {View} from 'react-native';
import {useLabs} from './labs';
import {ageParts} from './calendar';
import {benefits} from './planning';
import {Btn,Card,Chip,Field,Row,Sheet,T,Toggle} from './ui';
import {GUIDES} from './guides';

const bonus='https://www.madeforfamilies.gov.sg/child-raising/financial-support/baby-bonus-scheme/';
const subsidy='https://www.madeforfamilies.gov.sg/child-raising/preschool/subsidies-for-preschool/';
const leave='https://www.mom.gov.sg/employment-practices/leave/';
const directories=['Infant care','Preschools','Nursing rooms','Enrichment centres','Children’s clinics'];
const money=(n:number)=>'S$'+n.toLocaleString('en-SG');
type Open=(url:string)=>void;

function Estimate({birth,open}:{birth:string;open:Open}){
 const [order,setOrder]=useState(1);
 const [deposit,setDeposit]=useState('0');
 const [income,setIncome]=useState('');
 const [working,setWorking]=useState(true);
 const [citizen,setCitizen]=useState(false);
 const [married,setMarried]=useState(false);
 const [employed,setEmployed]=useState(false);
 const [licensed,setLicensed]=useState(false);
 const valid=(s:string)=>/^\d{1,8}$/.test(s);
 const b=benefits(order,+deposit,+income,working);
 return <>
  <T bold>Singapore · Existing Baby Bonus scheme</T>
  <T sub>Illustration for eligible families with a Singapore citizen child born from 18 February 2025. A new SG Child Support Package is planned. Confirm eligibility, transition and actual awards with the agencies.</T>
  <T bold>Check a common scenario</T>
  <Toggle title="Child was a Singapore citizen at birth" value={citizen} onChange={setCitizen}/>
  <Toggle title="Parents legally married at birth" value={married} onChange={setMarried}/>
  <Toggle title="Father employed continuously by the same employer for three months before birth" value={employed} onChange={setEmployed}/>
  <T sub>For later citizenship or marriage, adoption, self-employment or other circumstances, use the official checks. An unchecked condition does not rule out support.</T>
  <T>Birth order</T>
  <Row>{[1,2,3,4,5].map(i=><Chip key={i} small label={i===5?'5+':String(i)} on={order===i} onPress={()=>setOrder(i)}/>)}</Row>
  <Field label="Total parent CDA deposits (whole S$)" value={deposit} onChangeText={setDeposit}/>
  {citizen&&birth>='2025-02-18'&&valid(deposit)?<Card>{married?<T bold>Cash gift over time · {money(b.gift)}</T>:<T sub>Check cash gift eligibility below.</T>}<T>First Step grant · {money(b.grant)}</T><T>Government matching · {money(b.match)}</T></Card>:<T sub>Confirm citizenship, birth date and whole-dollar deposits, or use the official check.</T>}
  <Btn label="Check Baby Bonus rules" kind="soft" onPress={()=>open(bonus)}/>
  <T bold>Licensed full-day care · monthly ceilings</T>
  <Toggle title="Enrolled in a licensed full-day centre" value={licensed} onChange={setLicensed}/>
  <Toggle title="Working mother" value={working} onChange={setWorking}/>
  <Field label="Gross household income per month (whole S$)" value={income} onChangeText={setIncome}/>
  {citizen&&licensed&&valid(income)&&<T>Infant care up to {money(b.infant)} · Childcare up to {money(b.child)}</T>}
  <T sub>Household-income route only. Fees, minimum co-payment, per-person tests and special approvals may change the amount. Inputs stay on this screen.</T>
  <Btn label="Check subsidies" kind="soft" onPress={()=>open(subsidy)}/>
  <T bold>Leave by birth date</T>
  <T>{citizen&&married&&employed&&birth>='2025-04-01'?'For this scenario, 4 weeks of paternity leave and '+(birth>='2026-04-01'?10:6)+' weeks shared between both parents.':'Check the official leave rules for your circumstances.'} Confirm employment criteria, due date and deadlines.</T>
  <Btn label="Paternity rules" kind="ghost" onPress={()=>open(leave+'paternity-leave')}/>
  <Btn label="Shared leave rules" kind="ghost" onPress={()=>open(leave+'shared-parental-leave')}/>
 </>
}
export function Extras({birth,open,clinics}:{birth:string;open:Open;clinics:()=>void}){
 const flags=useLabs();
 const [panel,setPanel]=useState('');
 const [area,setArea]=useState('');
 const age=ageParts(birth).months;
 const topics=age<2?['First days','Feeding','For mums','For dads & partners']:age<6?['Sleep & crying','Daily care','Feeding','Childcare & work']:['Childcare & work','Safety','Daily care','Singapore support'];
 const tools=[flags.directory&&'Find services',flags.library&&'For your baby',flags.emergency&&'Emergency help',flags.benefits&&'Benefits calculator'].filter((x):x is string=>!!x);
 if(!tools.length)return null;
 return <>
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{tools.map(x=><Btn key={x} small label={x} kind="soft" onPress={()=>setPanel(x)}/>)}</View>
 <Sheet title={panel} visible={tools.includes(panel)} onClose={()=>setPanel('')}>
 {panel==='Benefits calculator'&&<Estimate birth={birth} open={open}/>}
 {panel==='Find services'&&<>
 <Btn label="Search Kobbi clinic directory" onPress={()=>{setPanel('');clinics()}}/>
 <Btn label="LifeSG preschool vacancies" kind="soft" onPress={()=>open('https://www.life.gov.sg/services-tools/preschool-search')}/>
 <Field label="Singapore neighbourhood or MRT" value={area} onChangeText={setArea} placeholder="Tampines"/>
 <T sub>Open a map search with this area. Call to confirm services, vacancies and hours.</T>
 {directories.map(x=><Btn key={x} kind="ghost" label={x} onPress={()=>open('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(x+' '+area.trim()+' Singapore'))}/>)}
 </>}
 {panel==='For your baby'&&<>
 <T bold>{age} months · suggested reading</T>
 {topics.map(cat=><Card key={cat}><T bold>{cat}</T>{GUIDES.filter(g=>g.cat===cat).slice(0,3).map(g=><Btn kind="ghost" key={g.title} label={g.title} onPress={()=>open(g.url)}/>)}</Card>)}
 </>}
 {panel==='Emergency help'&&<>
 <T bold>Singapore · In a life-threatening emergency call 995 immediately.</T>
 <Btn label="Call 995" kind="danger" onPress={()=>open('tel:995')}/>
 <Btn label="SCDF emergency services" kind="soft" onPress={()=>open('https://www.scdf.gov.sg/home/about-scdf/emergency-medical-services')}/>
 <Btn label="Find emergency departments" kind="soft" onPress={()=>open('https://www.google.com/maps/search/?api=1&query=Singapore+children+emergency+department')}/>
 <T bold>First aid and preparation</T>
 {GUIDES.filter(g=>/first aid|choking|burns/i.test(g.title+' '+g.detail)).map(g=><Btn key={g.title} kind="ghost" label={g.title} onPress={()=>open(g.url)}/>)}
 </>}
 </Sheet></>
}
