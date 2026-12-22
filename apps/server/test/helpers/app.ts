import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../src/app';
import { LocalBus, type Bus } from '../../src/realtime/bus';
import { Hub } from '../../src/realtime/hub';
import { attachWebSocket } from '../../src/realtime/upgrade';
import { connectAfterBall } from '../../src/simulator/afterBall';
import { SimulatorLoop } from '../../src/simulator/loop';

/** The real app with a demo simulator that never ticks on its own (tests call step()). */
export function testApp(bus: Bus = new LocalBus(), heartbeatMs?: number) {
  const simulator = new SimulatorLoop('demo', 50);
  const hub = new Hub(bus, heartbeatMs);
  connectAfterBall(simulator, bus);
  return { app: createApp({ simulator, hub }), simulator, hub, bus };
}

/** The same app listening on a random port, for real WebSocket clients. */
export async function startServer(bus?: Bus, heartbeatMs?: number) {
  const deps = testApp(bus, heartbeatMs);
  const server = http.createServer(deps.app);
  attachWebSocket(server, deps.hub);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    ...deps,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    async close() {
      deps.hub.close();
      await deps.bus.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
