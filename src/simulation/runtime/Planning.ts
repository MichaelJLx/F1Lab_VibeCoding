import type { CircuitTrack } from '../../tracks/CircuitTrack';
import { DriverPlan } from '../driving/DriverPlan';
import { PlanSearch } from '../driving/PlanSearch';
import { SimulationState } from './SimulationState';
import { SimulationKernel } from './SimulationKernel';
import type { RacingLine } from '../driving/RacingLine';

// The planner gets its own mutable session, sharing only the static circuit.
// Each comparison runs the same kernel as a live car, without a renderer.
export function createSearch(track: CircuitTrack, line: Pick<RacingLine, 'prepare'>) {
  const plan = new DriverPlan(new SimulationState(track));
  return new PlanSearch(
    plan,
    () => new SimulationKernel(new SimulationState(track)),
    (sample) => line.prepare(sample)
  );
}
