import React,{useState,useSyncExternalStore} from 'react';
import {Pressable} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Card,T,Toggle,Sheet,Btn} from './ui';

const names={
 offline:'Studio · Offline background removal',align:'Studio · Face alignment',year:'Studio · Smart yearbook',
 family:'Studio · Family portraits',motion:'Studio · Animated wallpapers',
 market:'Village · Give, swap and sell',directory:'Resources · Singapore directory',library:'Resources · Age suggestions',
 emergency:'Resources · Emergency help',benefits:'Resources · Benefits estimator',
 avatar:'Nursery · Baby actions',sleep:'Nursery · Sleep forecast',duty:'Care team · Shift planner',simple:'Home · Grandparents mode'
};
type Key=keyof typeof names;
const keys=Object.keys(names) as Key[];
function defaults(on:boolean){return Object.fromEntries(keys.map(k=>[k,on])) as Record<Key,boolean>}
const initial=defaults(false);
let flags=initial;
const storage='kobbi:preview:v1';
const listeners=new Set<()=>void>();
function notify(){listeners.forEach(fn=>fn())}
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}}
let failed=false;
let writes=Promise.resolve();
function save(next:typeof initial){
 flags=next;notify();
 writes=writes.then(()=>AsyncStorage.setItem(storage,JSON.stringify(next))).then(()=>{failed=false;notify()}).catch(()=>{failed=true;notify()});
}
void AsyncStorage.getItem(storage).then(raw=>{
 if(!raw||flags!==initial)return;
 const saved=JSON.parse(raw);
 flags={...initial};
 for(const k of keys)flags[k]=saved?.[k]===true;
 notify();
}).catch(()=>{failed=true;notify()});
export function useLabs(){return useSyncExternalStore(subscribe,()=>flags,()=>initial)}
export function BuildCard({build}:{build:string}){
 const [open,set]=useState(false);
 const f=useLabs(),error=useSyncExternalStore(subscribe,()=>failed,()=>false);
 return <>
 <Pressable testID="about-build" accessibilityRole="button" accessibilityHint="Hold for preview settings" onLongPress={()=>set(true)} delayLongPress={1200}>
 <Card><T bold>About Kobbi</T><T sub>Mobile app · {build}</T></Card></Pressable>
 <Sheet title="Developer settings" visible={open} onClose={()=>set(false)}>
 <T sub>Preview tools on this device. Hiding them keeps your records and published posts. Account permissions stay the same.</T>
 {error&&<T>Settings storage unavailable. Changes may be temporary.</T>}
 <Btn label="Enable 8 priorities" onPress={()=>save({...f,avatar:true,sleep:true,offline:true,align:true,year:true,benefits:true,simple:true,duty:true})}/>
 <Btn kind="soft" label="Preview all tools" onPress={()=>save(defaults(true))}/>
 <Btn kind="soft" label="Hide all upgrades" onPress={()=>save(defaults(false))}/>
 {keys.map(k=><Toggle key={k} title={names[k]} value={f[k]} onChange={value=>save({...f,[k]:value})}/>)}
 </Sheet></>
}
