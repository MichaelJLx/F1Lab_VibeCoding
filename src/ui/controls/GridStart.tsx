import {useLayoutEffect,useRef,useState} from 'react';
import type {Inspector} from '../../scene/Inspector';
import {StartClutch} from '../../simulation/driving/StartSequence';

type Props={engine:Inspector;onLaunch:(ms:number)=>void;onHold:(held:boolean)=>void;onFault:()=>void};
export function GridStart(props:Props){
 const {engine}=props;
 const [clutch]=useState(()=>new StartClutch());
 const [status,setStatus]=useState('按住空格 · 熄灯松开');
 const callbacks=useRef(props);
 callbacks.current=props;
 const input=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>{
   let active=true;
   const clear=()=>{
     clutch.cancel();
     engine.onStartFrame=undefined;
     engine.gantry.set(0,false);
   };
   const cancel=()=>{
     if(!clutch.sequence)return;
     clear();setStatus('已中断 · 按住重试');
     callbacks.current.onHold(false);callbacks.current.onFault();
   };
   const hold=(source:'keyboard'|number)=>{
     if(!active||!engine.cruise.awaitingStart||!clutch.hold(source,performance.now()))return;
     callbacks.current.onHold(true);
     setStatus('离合已踩下 · 等待熄灯');
     engine.onStartFrame=now=>{
       const sequence=clutch.sequence!;
       const wasLit=sequence.lightsOutAt===undefined;
       sequence.frame(now);
       engine.gantry.set(sequence.reds,sequence.blue);
       if(wasLit&&sequence.lightsOutAt!==undefined)setStatus('松开离合');
     };
   };
   const release=(source:'keyboard'|number,time:number)=>{
     const result=clutch.release(source,time);
     if(result===undefined)return;
     clear();callbacks.current.onHold(false);
     if(result==='early'){
       setStatus('抢跑 · 按住重试');callbacks.current.onFault();return;
     }
     active=false;engine.launch(result);callbacks.current.onLaunch(result);
   };
   const down=(e:KeyboardEvent)=>{
     if(e.code!=='Space'||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
     if(e.target instanceof HTMLElement&&(e.target.matches('input,select,textarea')||e.target.isContentEditable))return;
     e.preventDefault();
     if(!e.repeat)hold('keyboard');
   };
   const up=(e:KeyboardEvent)=>{
     if(e.code!=='Space'||!clutch.sequence)return;
     e.preventDefault();release('keyboard',e.timeStamp);
   };
   const button=input.current!;
   const press=(e:PointerEvent)=>{
     if(!e.isPrimary||e.button!==0||clutch.sequence)return;
     e.preventDefault();button.setPointerCapture(e.pointerId);hold(e.pointerId);
   };
   const lift=(e:PointerEvent)=>release(e.pointerId,e.timeStamp);
   button.addEventListener('pointerdown',press);
   button.addEventListener('pointerup',lift);
   button.addEventListener('lostpointercapture',cancel);
   button.addEventListener('pointercancel',cancel);
   window.addEventListener('keydown',down,true);
   window.addEventListener('keyup',up,true);
   window.addEventListener('blur',cancel);
   document.addEventListener('visibilitychange',cancel);
   return ()=>{
     active=false;clear();
     button.removeEventListener('pointerdown',press);
     button.removeEventListener('pointerup',lift);
     button.removeEventListener('lostpointercapture',cancel);
     button.removeEventListener('pointercancel',cancel);
     window.removeEventListener('keydown',down,true);
     window.removeEventListener('keyup',up,true);
     window.removeEventListener('blur',cancel);
     document.removeEventListener('visibilitychange',cancel);
   };
 },[engine,clutch]);
 return <button ref={input} className="start-action" aria-live="polite" aria-keyshortcuts="Space"
   aria-pressed={!!clutch.sequence} title="按住空格或此按钮，红灯全灭后松开。W 加速，S 制动，A / D 转向。">{status}</button>;
}
