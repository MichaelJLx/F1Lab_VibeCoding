import { loadCircuit } from '../../tracks/CircuitLoader';
import type { PlanRequest } from './PlanSearch';
import { createSearch } from '../runtime/Planning';
import { CircuitTrack, type CollisionData } from '../../tracks/CircuitTrack';
import { RacingLine } from './RacingLine';

let road: CollisionData | undefined;
let planner: ReturnType<typeof createSearch> | undefined;
let line: RacingLine | undefined;
let revision = 0;
self.onmessage = async ({ data }: { data: { generation: number; request: PlanRequest; road?: CollisionData } }) => {
  if (data.road) {
    road = data.road;
    planner?.plan.state.track.installCollisionData(road);
    return;
  }
  const job=++revision;
  if (!planner || planner.plan.state.track.id !== data.request.circuitId) {
    if (planner) {
      planner.plan.route.dispose();
      line?.dispose();
      planner.plan.state.track.dispose();
    }
    const id = data.request.circuitId;
    const circuit=await loadCircuit(id);
    if (revision!==job) return;
    const track = new CircuitTrack(circuit, false);
    if (road) track.installCollisionData(road);
    line = new RacingLine(track, false);
    planner = createSearch(track, line);
  }
  // Only yield between independent trials. A replacement request takes
  // ownership of the planner and the superseded iteration cannot resume.
  const work=planner.search(data.request);
  let deadline=performance.now()+24;
  let next=work.next();
  while (!next.done) {
    if (performance.now()>=deadline) {
      await new Promise(resolve=>setTimeout(resolve, 4));
      if (job!==revision) return;
      deadline=performance.now()+24;
    }
    next=work.next();
  }
  const plan=next.value;
  const transfer: Transferable[]=[plan.points.buffer];
  if (plan.display) transfer.push(plan.display.buffer);
  if (plan.loadTable) transfer.push(plan.loadTable.buffer);
  self.postMessage({ generation: data.generation, plan }, { transfer });
};
