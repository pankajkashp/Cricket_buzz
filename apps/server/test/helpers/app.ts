import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { AiUnavailableError, type LlmProvider } from '../../src/ai/provider';
import { createApp } from '../../src/app';
import { MemorySlidingWindow } from '../../src/lib/slidingWindow';
import { ASK_LIMIT, ASK_WINDOW_MS } from '../../src/modules/ask/service';
import { CHAT_LIMIT, CHAT_WINDOW_MS } from '../../src/modules/chat/service';
import { LocalBus, type Bus } from '../../src/realtime/bus';
import { Hub } from '../../src/realtime/hub';
import { attachWebSocket } from '../../src/realtime/upgrade';
import { connectAfterBall } from '../../src/simulator/afterBall';
import { SimulatorLoop } from '../../src/simulator/loop';

/** Stands in for the AI service in tests, which never call the internet. Tests may replace `complete`. */
export const fakeAi: LlmProvider = {
  complete: () => Promise.reject(new AiUnavailableError('no AI in tests')),
};

/** The real app with a demo simulator that never ticks on its own (tests call step()). */
export function testApp(bus: Bus = new LocalBus(), heartbeatMs?: number) {
  const simulator = new SimulatorLoop('demo', 50);
  const hub = new Hub(bus, heartbeatMs);
  const llm: LlmProvider = { complete: (request) => fakeAi.complete(request) };
  connectAfterBall(simulator, bus, llm, () => hub.clientCount > 0);
  simulator.on('behind', () => void hub.catchUp('demo'));
  const app = createApp({
    simulator,
    hub,
    bus,
    llm,
    chatLimiter: new MemorySlidingWindow(CHAT_LIMIT, CHAT_WINDOW_MS),
    askLimiter: new MemorySlidingWindow(ASK_LIMIT, ASK_WINDOW_MS),
  });
  return { app, simulator, hub, bus };
}

/** The same app listening on a random port, for real WebSocket clients. */
export async function startServer(bus?: Bus, heartbeatMs?: number, maxPerIp?: number) {
  const deps = testApp(bus, heartbeatMs);
  const server = http.createServer(deps.app);
  attachWebSocket(server, deps.hub, maxPerIp);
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
