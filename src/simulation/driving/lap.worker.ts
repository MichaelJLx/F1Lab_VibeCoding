import { loadCircuit } from '../../tracks/CircuitLoader';
import type { PlanRequest } from './PlanSearch';
import { createSearch } from '../runtime/Planning';
import { CircuitTrack, type CollisionData } from '../../tracks/CircuitTrack';
import { RacingLine } from './RacingLine';

let road: CollisionData | undefined;
let planner: ReturnType<typeof createSearch> | undefined;
let line: RacingLine | undefined;
self.onmessage = async ({ data }: { data: { generation: number; request: PlanRequest; road?: CollisionData } }) => {
  if (data.road) {
    road = data.road;
    planner?.plan.state.track.installCollisionData(road);
    return;
  }
  if (!planner || planner.plan.state.track.id !== data.request.circuitId) {
    if (planner) {
      planner.plan.route.dispose();
      line?.dispose();
      planner.plan.state.track.dispose();
    }
    const id = data.request.circuitId;
    const track = new CircuitTrack(await loadCircuit(id), false);
    if (road) track.installCollisionData(road);
    line = new RacingLine(track, false);
    planner = createSearch(track, line);
  }
  const plan = planner.planLap(data.request);
  self.postMessage({ generation: data.generation, plan }, { transfer: plan.display ? [plan.display.buffer] : [] });
};
