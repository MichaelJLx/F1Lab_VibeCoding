export type CornerGroup={turn:number;last:number;start:number;end:number};
export type Window=[number,number];
export interface TracksideProfile{
 /** Cumulative offsets in metres from the centreline. Equal ends omit a band. Asphalt fills the remainder. */
 sections:[station:number,barrier:number,apronEnd:number,grassEnd:number,gravelEnd:number,outerGrassEnd:number,sandEnd:number,
   /** Optional gravel strip inside the apron, upstream of a separate escape bed. */
   stripStart?:number,stripEnd?:number][];
 /** Surveyed wall runs in the same X/Z frame as nodes, across tight bends. */
 alignments?:[station:number,x:number,z:number][][];
 barriers:[station:number,kind:'concrete'|'rail'|'tyres'][];
}
export interface Trackside {
   left:TracksideProfile;right:TracksideProfile;
   ground:'park'|'desert'|'street'|'coast'|'dunes';
   /** Side faces the working lane. pitSide locates the whole paddock relative to the main straight. */
   garage:{
     start:number;end:number;side:number;pitSide?:number;depth?:number;
     gap?:[end:number,restart:number,doorsBeforeGap:number];
     pinch?:[start:number,end:number,halfWidth:number];
     /** In travel order. Blank panels separate blocks of doors. */
     labels:string[];
   };
   kerbColors:number[];
   /** Detailed second paddock, divider island and painted escape lanes. */
   splitPaddock?:boolean;
   /** 65 x 65 heights relative to the grid, at 64 m spacing. */
   relief?:{centre:[number,number];heights:number[]};
   buildings?:[x:number,z:number,base:number,width:number,depth:number,height:number,yaw:number][];
   tunnel?:Window;
   pitTunnel?:Window;
   /** Entire independent access grade, including both portals. */
   pitRamp?:Window;
   stands:{start:number;end:number;offset:number;side:number;rows:number;covered:boolean}[];
}
export interface CircuitData{
 trackside:Trackside;
 mapScale?:number;
 schemaVersion:1;display:{region:string;name:string};raceLaps:number;sources:string[];id:string;name:string;shortName:string;geometryLength:number;officialLength:number;kerbStripeLength:number;
 /** Metric source coordinates: Y is elevation; S is distance along the closed loop. */
 nodes:{s:number;x:number;y:number;z:number;widthLeft:number;widthRight:number;bankAngle?:number}[];
 grid:{s:number;lateral:number;rows:number;stagger:number;boxWidth:number};
 kerbs:{start:number;end:number;stations:number[];side:number;width:number;widthProfile?:[station:number,width:number][];innerHeight:number;outerHeight:number;taper:{minimum:number;distance:number}|null}[];
 pit:{entry:number;exit:number;limitEntry:number;limitExit:number;speedLimit:number;halfWidth:number;exitBlendStart:number;exitEnd:number;
 /** One sample per pit station. Physical spacing varies along the access roads. */
 points:number[][];surfacePoints:number[][];box:{station:number;length:number;offset:number};surfaceStart:number;
 approach:{kind:'junction'|'blend';distance?:number;blendIn?:Window;blendOut?:Window};
 edge:{orientation:'fixed'|'toward-track';start?:Window;end?:Window;narrowing?:number}};
 driving:{turns:number[];turnNames:string[];splits:number[];groups:CornerGroup[];zones:{start:number;end:number}[];cameraStations:number[];brakeApproaches:number[];reviewSections:{name:string;start:number;end:number}[];speedCaps:{start:number;end:number;multiplier:number;offset:number}[];lookTransitions:{start:Window;end:Window}[];memoryKey:string};
 /** Optional measured/reference line corrections; the same fields work on any circuit. */
 reference?:{raceOffsets:number[];lineOffsets:number[];fastOffsets:number[];speed:{s:number;speed:number}[];fairingRange:Window;shiftRange:Window;hairpin:{start:number;end:number;apex:number;turn:number;side:number};pairedTurns:Window;smoothing:{section:number;reserve:number;transit:number;transitFade:number;linked:number;pair:number}[]};
}
