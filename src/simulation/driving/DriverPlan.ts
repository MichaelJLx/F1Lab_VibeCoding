import type { SimulationState } from '../runtime/SimulationState';
import { Trajectory } from './Trajectory';
import { DriverLearning } from './DriverLearning';
import { SpeedPlan } from './SpeedPlan';
export type TrialResult = {
  pickup: number;
  apexGain: number;
  entry: number;
  apex: number;
  exitOffset: number;
  cut: number;
  late: number;
  time: number;
  exit: number;
  brake: number;
  kerb: boolean;
  valid: boolean;
};

export class DriverPlan {
  readonly route: Trajectory;
  readonly profile: SpeedPlan;
  readonly learning: DriverLearning;
  comparisons: TrialResult[][] = [];
  constructor(readonly state: SimulationState) {
    this.route = new Trajectory(state.track, state.race);
    this.learning = new DriverLearning(state, this.route);
    this.profile = new SpeedPlan(state, this.route, this.learning);
  }
  reset(grid: boolean) {
    this.route.clearChoices();
    this.learning.reset(grid);
    this.comparisons = [];
    if (grid && this.route.kerbDriver) this.route.applyAnchors(this.learning.memory.groups);
    this.route.setPath(this.route.weights);
  }
}
