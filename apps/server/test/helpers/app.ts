import { createApp } from '../../src/app';
import { SimulatorLoop } from '../../src/simulator/loop';

/** The real app with a demo simulator that never ticks on its own (tests call step()). */
export function testApp() {
  const simulator = new SimulatorLoop('demo', 50);
  return { app: createApp({ simulator }), simulator };
}
