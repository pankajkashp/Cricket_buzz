import WebSocket from 'ws';

export type Msg = { type: string; seq?: number; [key: string]: unknown };

/** A tiny WebSocket client that remembers every message and can wait for a condition. */
export class TestClient {
  readonly messages: Msg[] = [];
  readonly ws: WebSocket;
  closeCode: number | null = null;

  constructor(url: string, options?: WebSocket.ClientOptions) {
    this.ws = new WebSocket(url, options);
    this.ws.on('message', (raw) => this.messages.push(JSON.parse(raw.toString()) as Msg));
    this.ws.on('close', (code) => (this.closeCode = code));
    this.ws.on('error', () => undefined);
  }

  /** The seqs of all balls received, in arrival order. */
  get seqs(): number[] {
    return this.messages.filter((m) => m.type === 'ball').map((m) => m.seq!);
  }

  has(type: string): boolean {
    return this.messages.some((m) => m.type === type);
  }

  async close(): Promise<void> {
    this.ws.close();
    await until(() => this.closeCode !== null);
  }
}

export async function until(condition: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('timed out waiting for a condition');
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** Resolves with the HTTP status a rejected upgrade gets, or 101 when it is accepted. */
export function upgradeStatus(url: string, options?: WebSocket.ClientOptions): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options);
    ws.on('open', () => {
      ws.close();
      resolve(101);
    });
    ws.on('unexpected-response', (_req, res) => {
      res.resume();
      resolve(res.statusCode!);
    });
    ws.on('error', reject);
  });
}

/** [from, from + 1, ..., to] */
export function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
