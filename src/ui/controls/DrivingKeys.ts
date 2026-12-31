import {keys} from '../../simulation/driving/DriveControl';
import type {Inspector} from '../../scene/Inspector';

export function bindDrivingKeys(engine:Inspector){
 const pressed=new Set<string>();
 const clear=()=>{pressed.clear();engine.controlsChanged(0);};
 const pause=()=>{
   clear();
   if(engine.cruise.status==='running')engine.toggleCruise();
 };
 const hidden=()=>{if(document.hidden)pause();};
 const down=(e:KeyboardEvent)=>{
   const drive=engine.cruise;
   if(!drive.manual||e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return;
   if(e.target instanceof HTMLElement&&(e.target.matches('input,select,textarea')||e.target.isContentEditable))return;
   if(e.code==='Escape'&&drive.status==='running'){pause();return;}
   if(e.code==='KeyR'&&drive.status==='running'){
     e.preventDefault();
     if(!e.repeat){clear();engine.returnToRoad();}
     return;
   }
   const bit=keys[e.code];
   if(!bit || (drive.awaitingStart && e.code==='Space') || (!drive.awaitingStart&&drive.status!=='running'))return;
   e.preventDefault();
   if(!e.repeat){pressed.add(e.code);engine.controlsChanged(drive.player.mask|bit);}
 };
 const up=(e:KeyboardEvent)=>{
   const bit=keys[e.code];
   pressed.delete(e.code);
   for(const code of pressed)if(keys[code]===bit)return;
   if(bit && (engine.cruise.player.mask&bit))engine.controlsChanged(engine.cruise.player.mask&~bit);
 };
 window.addEventListener('keydown',down,true);
 window.addEventListener('keyup',up,true);
 window.addEventListener('blur',pause);
 document.addEventListener('visibilitychange',hidden);
 return ()=>{
   clear();
   window.removeEventListener('keydown',down,true);
   window.removeEventListener('keyup',up,true);
   window.removeEventListener('blur',pause);
   document.removeEventListener('visibilitychange',hidden);
 };
}
