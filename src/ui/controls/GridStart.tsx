import {useLayoutEffect,useRef,useState} from 'react';
import type {Inspector} from '../../scene/Inspector';
import {StartSequence} from '../../simulation/driving/StartSequence';

export function GridStart({engine,onLaunch,onFault}:{
 engine:Inspector;onLaunch:(ms:number)=>void;onFault:()=>void;
}){
 const [fault,setFault]=useState('');
 const press=useRef<(time:number)=>void>(()=>{});
 const callbacks=useRef({onLaunch,onFault});
 callbacks.current={onLaunch,onFault};
 useLayoutEffect(()=>{
   if(fault)return;
   let sequence:StartSequence|undefined;
   let active=true;
   // Only the physical gantry signals lights out. React handles inputs and results.
   const update=(now:number)=>{
     sequence??=new StartSequence(now);
     sequence.frame(now);
     engine.gantry.set(sequence.reds,sequence.blue);
   };
   const stop=()=>{
     active=false;
     engine.onStartFrame=undefined;
     engine.gantry.set(0,false);
   };
   const interrupt=()=>{
     if(!active)return;
     stop();setFault('发车中断');callbacks.current.onFault();
   };
   const attempt=(time:number)=>{
     if(!active)return;
     const ms=sequence?.reaction(time);
     stop();
     if(ms===undefined){setFault('抢跑');callbacks.current.onFault();return;}
     engine.launch(ms);
     callbacks.current.onLaunch(ms);
   };
   const keydown=(e:KeyboardEvent)=>{
     if(!active || e.code!=='Space' || e.isComposing || e.altKey || e.ctrlKey || e.metaKey)return;
     if(e.target instanceof HTMLElement && (e.target.matches('input,select,textarea')||e.target.isContentEditable))return;
     e.preventDefault();
     if(!e.repeat)attempt(e.timeStamp);
   };
   press.current=attempt;
   engine.onStartFrame=update;
   window.addEventListener('keydown',keydown,true);
   window.addEventListener('blur',interrupt);
   document.addEventListener('visibilitychange',interrupt);
   return ()=>{
     stop();
     window.removeEventListener('keydown',keydown,true);
     window.removeEventListener('blur',interrupt);
     document.removeEventListener('visibilitychange',interrupt);
   };
 },[engine,fault]);
 if(fault)return <button className="start-action retry" onClick={()=>setFault('')} aria-live="assertive">{fault} · 重试</button>;
 return <button className="start-action" aria-keyshortcuts="Space" title="红灯全灭后起步"
   onPointerDown={e=>{
     if(e.isPrimary && e.button===0){e.preventDefault();press.current(e.timeStamp);}
   }} onClick={e=>{if(e.detail===0)press.current(e.timeStamp);}}>起步</button>;
}
