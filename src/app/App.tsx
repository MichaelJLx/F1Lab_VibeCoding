import {Conditions} from '../ui/controls/Conditions';
import {recommendedTyre,type Condition} from '../simulation/vehicle/Conditions';
import {GridStart} from '../ui/controls/GridStart';
import {type TyreCompound,tyreCompounds,nextCompound} from '../simulation/vehicle/TyreCompound';
import {type PressureUnit,nextPressureUnit} from '../ui/controls/VehicleStatus';
import {Brand} from '../ui/navigation/Brand';
import {useEffect,useRef,useState} from 'react';
import {Inspector,names,defaultView,type View} from '../scene/Inspector';
import {Toggle,Segments,PlaybackIcon} from '../ui/controls/Controls';
import circuits from '../tracks/generated/circuit-summaries.json';
import {loadCircuit} from '../tracks/CircuitLoader';
import type {CircuitData} from '../tracks/CircuitData';
import {CornerReview} from '../ui/timing/CornerReview';
import {CircuitBroadcast} from '../ui/hud/CircuitBroadcast';
import {LiveErsGauge,LiveVehicleStatus,LiveTiming,LivePartReadout,LiveHistory} from '../ui/hud/LiveTelemetry';
import {TelemetryStore,controlKey} from '../ui/telemetry/TelemetryStore';
import {LapCount} from '../ui/timing/LapCount';
import {TrackPicker,CircuitFlag} from '../ui/navigation/TrackPicker';
import {bindDrivingKeys} from '../ui/controls/DrivingKeys';
import type {CruiseSnapshot} from '../simulation/driving/Cruise';
export function App(){const circuitData=useRef<CircuitData|null>(null),selection=useRef(0);const [telemetry]=useState(()=>new TelemetryStore());const [circuitId,setCircuitId]=useState<string|null>(null);const host=useRef<HTMLDivElement>(null),engine=useRef<Inspector|null>(null);const [laps,setLaps]=useState(1),[ready,setReady]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<string|null>(null),[view,setView]=useState<View>(defaultView),[steer,setSteer]=useState(0),[trackPicker,setTrackPicker]=useState(false),[lineVisible,setLineVisible]=useState(true),[pace,setPace]=useState<"attack"|"steady">("attack"),[cruise,setCruise]=useState<CruiseSnapshot>({status:'idle',speed:0,progress:0,elapsed:0,distance:0});
useEffect(()=>{if(!host.current||!circuitData.current||!circuitId)return;let e:Inspector;try{e=new Inspector(circuitData.current,host.current,()=>setReady(true),setSelected,setError,snapshot=>{telemetry.publish(snapshot);setCruise(old=>controlKey(old)===controlKey(snapshot)?old:snapshot);});engine.current=e;}catch{setError('暂时无法显示赛道，请刷新页面或更换浏览器后重试。');}return()=>{e?.dispose();engine.current=null;};},[circuitId!==null]);
const [starting,setStarting]=useState(false);
const [holding,setHolding]=useState(false);
const [attempt,setAttempt]=useState(0);
const [reaction,setReaction]=useState<number>();
const [review,setReview]=useState(false),[historyOpen,setHistoryOpen]=useState(false);
useEffect(()=>{if(!historyOpen)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setHistoryOpen(false);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[historyOpen]);
const [pressureUnit,setPressureUnit]=useState<PressureUnit>('PSI'),[compound,setCompound]=useState<TyreCompound>('soft');
const [condition,setCondition]=useState<Condition>('dry');
function changeCondition(id:Condition){
 const e=engine.current;
 if(!e||id===condition)return;
 const next=recommendedTyre(id,compound);
 e.setCondition(id,next);setCondition(id);setCompound(next);
}
const [energyUse,setEnergyUse]=useState(false),[tyreWear,setTyreWear]=useState(false);
const [collapsed,setCollapsed]=useState(false);
const [pressure,setPressure]=useState(false);
const [flowVisible,setFlowVisible]=useState(false);
const [aeroVisible,setAeroVisible]=useState(false);

useEffect(()=>{
 const e=engine.current;
 if(!e)return;
 e.cruise.energyEnabled=energyUse;e.cruise.wearEnabled=tyreWear;
 e.onCruise(e.cruise.snapshot());
},[energyUse,tyreWear,circuitId]);

useEffect(()=>{
 const car=engine.current?.cruise;
 if(car){car.pace=pace==='steady'?.94:1;car.lapCount=laps;}
},[pace,laps,circuitId]);
const circuit=circuits.find(c=>c.id===circuitId)!;
const track=engine.current?.track,turnNames=track?.profile.turnNames??[];
useEffect(()=>{engine.current?.line.setVisible(lineVisible);},[lineVisible,ready,circuitId]);
async function chooseCircuit(id:string){
 const request=++selection.current;
 try{const data=await loadCircuit(id);if(request!==selection.current)return;circuitData.current=data;
 setReview(false);
 const e=engine.current;
 if(id!==circuitId){
   setStarting(false);setHolding(false);setReaction(undefined);e?.switchCircuit(data);
   setFlowVisible(false);setAeroVisible(false);e?.setAirflow(false);setCircuitId(id);setLaps(n=>Math.min(n,data.raceLaps));
 }
 if(id===circuitId)e?.resetCamera();
 setView(defaultView);setSteer(0);setError('');setTrackPicker(false);
 }catch{setError('赛道暂时无法加载，请重试。');}
}

const phaseLabel=cruise.phase==='in'?'进站圈':'出站圈';
const gridAvailable=ready&&(cruise.status==='idle'||cruise.status==='complete');
const manual=starting||reaction!==undefined;
useEffect(()=>{
 const e=engine.current;
 if(!manual||!e)return;
 if(historyOpen||trackPicker||review){
   if(e.cruise.status==='running')e.toggleCruise();
   return;
 }
 return bindDrivingKeys(e);
},[manual,historyOpen,trackPicker,review,circuitId]);
const stage=starting?(holding?'等待起步':'准备发车'):cruise.recovering?'冲出赛道 · 正在复位':cruise.invalidLap?'无效圈':cruise.status==='complete'?'已结束':cruise.status==='idle'?'待发车':cruise.phase==='timed'?'飞驰圈 '+cruise.lap+'/'+laps:phaseLabel;
const statusLabel=cruise.status==='paused'?'暂停 · '+stage:stage;
function prepareStart(fromGrid:boolean){
 const e=engine.current;
 if(!e||!ready)return;
 e.cruise.lapCount=laps;
 e.select(null);e.resetGrid(fromGrid);
 if(view==='helmet'||view==='onboard')e.view(view);else setView(defaultView);
 setReview(false);setReaction(undefined);setStarting(fromGrid);setHolding(false);
 setSteer(0);setAttempt(n=>n+1);
 if(fromGrid)setCollapsed(false);
}
function resetCar(){prepareStart(manual);}
function runCruise(){
 if(starting)return;
 if(manual&&cruise.status==='complete'){prepareStart(true);return;}
 setReview(false);
 if(engine.current){engine.current.cruise.lapCount=laps;engine.current.toggleCruise();}
}
function camera(v:View){setView(v);engine.current?.view(v);}
if(!circuitId||!circuit)return <main className="circuit-start"><TrackPicker active={null} onChoose={chooseCircuit} error={error}/></main>;
return <main className={`telemetry-hud console-layout${collapsed?' console-collapsed':''}`}><header className="app-header">
<div className="header-navigation"><div className="brand-track"><Brand/><button className="track-pill" disabled={!ready} aria-haspopup="dialog" aria-expanded={trackPicker} onClick={()=>{if(starting)prepareStart(false);setTrackPicker(true);}}><CircuitFlag id={circuitId}/>{circuit.shortName}<span aria-hidden="true">⬇</span></button></div>
<div className="header-circuit" role="group" aria-label="赛道信息">
<b className="circuit-spec-name" title={circuit.shortName}>{circuit.shortName}</b>
<span className="circuit-spec-divider" aria-hidden="true"/>
<span className="circuit-spec-value"><strong>{(circuit.length/1000).toFixed(3)}</strong><small>KM</small></span>
<span className="circuit-spec-divider" aria-hidden="true"/>
<span className="circuit-spec-value"><strong>{circuit.turns}</strong><small>TURNS</small></span>
</div><Conditions value={condition} store={telemetry} disabled={!ready||holding||review} change={changeCondition}/></div>
<div className="header-actions"><Segments label="视角" value={view} disabled={!ready} change={camera} options={[["helmet","头盔"],["onboard","车载"],["hero","车尾"],["trackside","转播"]]}/>
{<><div className="session-length" title={`最多 ${circuit.raceLaps} 圈`}><LapCount value={laps} maximum={circuit.raceLaps} locked={holding||cruise.status==='running'||cruise.status==='paused'} onChange={setLaps}/><small>/{circuit.raceLaps}</small></div><div className="playback-controls">
<button className="run-button icon-button" disabled={!ready||starting} aria-label={cruise.status==='running'?'暂停':cruise.status==='paused'?'继续':'发车'} title={starting?'按住空格，熄灯后松开':cruise.status==='running'?'暂停':cruise.status==='paused'?'继续':'发车'} onClick={runCruise}><PlaybackIcon kind={cruise.status==='running'?'pause':'play'}/></button><button className="icon-button" disabled={!ready||(!starting&&cruise.status==='idle')} aria-label="重置赛车" title="重置赛车" onClick={resetCar}><PlaybackIcon kind="reset"/></button></div></>}
</div></header>
<section className={view==='helmet'?'stage helmet-stage cockpit-stage':view==='onboard'?'stage cockpit-stage':'stage'}><div className="canvas" ref={host}/>
{reaction!==undefined&&<output className="reaction-result">起步反应 <b>{reaction}</b> ms</output>}
{view==='onboard'&&<div className="stage-note"><small>拖动环视</small></div>}
{review&&engine.current&&<CornerReview engine={engine.current} close={()=>setReview(false)}/>}
{track&&<CircuitBroadcast store={telemetry} track={track} circuitId={circuitId} inspecting={!!selected} aeroVisible={aeroVisible} flowVisible={flowVisible} pressure={pressure}/>}
{cruise.recovering&&<div className="recovery-notice" role="status">冲出赛道 · 正在复位</div>}
{!ready&&!error&&<div className="loading"><i/>赛车准备中…</div>}{error&&<div role="alert" className="loading">{error}</div>}
{selected&&<aside className="part-card"><button className="close" aria-label="关闭部件详情" onClick={()=>engine.current?.select(null)}>×</button><h2>{names[selected]}</h2><LivePartReadout store={telemetry} selected={selected}/>{/^(FL|FR|RL|RR)$/.test(selected)&&<><label className="slider">前轮转向 <b>{steer}°</b><input aria-label="前轮转向角度" disabled={cruise.status==='running'||cruise.status==='paused'} type="range" min="-25" max="25" value={steer} onChange={ev=>{setSteer(+ev.target.value);if(engine.current)engine.current.steering=+ev.target.value*Math.PI/180;}}/></label></>}</aside>}

</section>
<button className="console-collapse" aria-label={collapsed?'展开底栏':'收起底栏'} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)} title={collapsed?'展开底栏':'收起底栏'}>{collapsed?'⌃':'⌄'}</button>
<div className="control-console" hidden={collapsed}>
<section className="console-zone tyre-zone" aria-label="轮胎管理">
 <h2>轮胎管理<div className="tyre-actions"><button disabled={!ready} onClick={()=>setPressureUnit(nextPressureUnit(pressureUnit))} aria-label="切换胎压单位">{pressureUnit}</button><button disabled={!ready} onClick={()=>{const next=nextCompound(compound);engine.current?.setTyreCompound(next);setCompound(next);}} aria-label="切换轮胎配方"><i style={{background:tyreCompounds[compound].color}}/>{tyreCompounds[compound].label}</button><button disabled={!ready} onClick={()=>engine.current?.replaceTyres()}>换新胎</button></div></h2>
 <LiveVehicleStatus store={telemetry} wearEnabled={tyreWear} unit={pressureUnit}/>
</section>
<section className="console-zone energy-zone" aria-label="驾驶策略">
 <h2>驾驶策略<Segments label="推进方式" value={pace} options={[["attack","极限"],["steady","稳健"]]} change={setPace} disabled={!ready||manual}/></h2>
 <div className="energy-switches">
  <Toggle on={energyUse} change={()=>setEnergyUse(v=>!v)} disabled={!ready}>ERS 消耗</Toggle>
  <Toggle on={tyreWear} change={()=>setTyreWear(v=>!v)} disabled={!ready}>轮胎磨损</Toggle>
 </div>
 <LiveErsGauge store={telemetry} enabled={energyUse}/>
</section>
<section className="console-zone drive-zone" aria-label="空力与行车线">
 <h2>空力与行车线<span>{cruise.aeroZone?'直道模式':'基础模式'}</span></h2>
 <div className="console-grid">
  <Toggle on={flowVisible} disabled={!ready} change={()=>{engine.current?.setAirflow(!flowVisible);setFlowVisible(!flowVisible);}}>空气流场</Toggle>
  <Toggle on={pressure} disabled={!ready} change={()=>{engine.current?.setPressure(!pressure);setPressure(!pressure);}}>压力系数</Toggle>
  <Toggle on={aeroVisible} change={()=>setAeroVisible(v=>!v)}>空力读数</Toggle>
  <Toggle on={lineVisible} disabled={!ready} change={()=>setLineVisible(v=>!v)}>行车线</Toggle>
 </div>
</section>
<section className="console-zone platform-zone" aria-label="平台模式">
 <h2>平台模式<span>{reaction!==undefined?`反应 ${reaction} ms`:manual?'手动发车':'自动发车'}</span></h2>
 <Segments label="平台模式" value={manual?'manual':'simulation'} disabled={!gridAvailable||holding}
  options={[["simulation","模拟"],["manual","手动"]]} change={v=>{
    if((v==='manual')!==manual||cruise.status==='complete')prepareStart(v==='manual');
  }}/>
 {starting&&engine.current?<GridStart key={attempt} engine={engine.current} onHold={setHolding} onFault={()=>setCollapsed(false)}
  onLaunch={ms=>{setStarting(false);setReaction(Math.round(ms));}}/>:
 manual?<div className="manual-keys" title="停车后按住 S 倒车，W 切回前进。按 R 回到赛道会使本圈无效。">
  <span>W 油门 · S 刹车 / 倒车 · A D 转向</span>
  <span>空格 离合 · R 复位 · Esc 暂停</span>
 </div>:<div className="driver-state">系统驾驶 · {pace==='steady'?'稳健巡航':cruise.learnedLaps?'已学习 '+cruise.learnedLaps+' 圈':'逐圈学习'}</div>}
</section>
<section className="console-zone timing-zone" aria-label="圈速遥测"><h2>圈速遥测 <span>{!ready?'加载中':statusLabel}</span></h2>
<LiveTiming store={telemetry} stage={stage}/>
<div className="timing-actions"><button disabled={starting} aria-haspopup="dialog" onClick={()=>setHistoryOpen(true)}>圈速榜 ↗</button>{(engine.current?.cruise.reviews.length??0)>0&&<button onClick={()=>{if(cruise.status==='running')engine.current?.toggleCruise();setReview(true);}}>行车回放</button>}{cruise.report&&<small title={`${turnNames[cruise.report.i]??'T'+(cruise.report.i+1)} · 出弯 ${cruise.report.exitDelta?.toFixed(0)??'—'} km/h`}>T{cruise.report.i+1} {cruise.report.delta===undefined?'—':(cruise.report.delta>=0?'+':'')+cruise.report.delta.toFixed(2)+' s'}</small>}</div></section>
</div>
{historyOpen&&<div className="history-scrim" onClick={()=>setHistoryOpen(false)}><section className="history-dialog" role="dialog" aria-modal="true" aria-label="圈速榜" onClick={e=>e.stopPropagation()}><button className="close" aria-label="关闭圈速榜" autoFocus onClick={()=>setHistoryOpen(false)}>×</button><LiveHistory store={telemetry} names={turnNames}/></section></div>}
{trackPicker&&<TrackPicker active={circuitId} error={error} onChoose={chooseCircuit} onClose={()=>setTrackPicker(false)}/>}</main>}
