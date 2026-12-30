import type {Weather} from '../simulation/vehicle/Conditions';
import {CircuitTrack} from '../tracks/CircuitTrack';
import type {CircuitData} from '../tracks/CircuitData';
import {Cruise} from '../simulation/driving/Cruise';
import {RacingLine} from '../simulation/driving/RacingLine';
/** Owns one circuit's resources; the scene only attaches/detaches its groups. */
export class CircuitSession{
 readonly track:CircuitTrack;readonly line:RacingLine;readonly cruise:Cruise;
 private disposed=false;
 constructor(data:CircuitData,previous?:CircuitSession,signage=true,weather?:Weather){
   this.track=new CircuitTrack(data,signage);
   this.line=new RacingLine(this.track);
   if(previous)this.line.setVisible(previous.line.mesh.visible);
   const old=previous?.cruise;
   this.cruise=new Cruise(this.track,this.line,{
     condition:old?.condition,weather:weather??old?.weather,tyreCompound:old?.tyreCompound,
     energyEnabled:old?.energyEnabled,wearEnabled:old?.wearEnabled
   });
   if(old){
     this.cruise.contactCenters=old.contactCenters;this.cruise.lapCount=old.lapCount;
     this.cruise.limitKmh=old.limitKmh;this.cruise.pace=old.pace;
   }
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.cruise.dispose();this.line.dispose();this.track.dispose();}
}
