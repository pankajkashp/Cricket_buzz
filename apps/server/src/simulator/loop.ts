import { EventEmitter } from 'node:events';
import type { BallDTO } from '../cricket/ballDto';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { recordDelivery, startNewGame } from './persist';

type Events = { ball: [BallDTO] };

/**
 * Drives one match: one delivery every `intervalMs`.
 * - Self-scheduling setTimeout: the next tick is planned only after this one finishes,
 *   and the delay is corrected for drift so ticks stay on the planned grid.
 * - Every action (tick, step, reset) runs through one queue, so two never overlap.
 * - The loop keeps no game state in memory: each tick loads the snapshot from the DB,
 *   which is why a restart simply carries on.
 */
export class SimulatorLoop extends EventEmitter<Events> {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private nextAt = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly matchId: string,
    private readonly intervalMs: number,
    // Injectable only so tests can wrap the real function (e.g. to count overlap).
    private readonly record: (matchId: string) => Promise<BallDTO> = recordDelivery,
  ) {
    super();
  }

  /** Starts ticking, unless an admin paused the match (the pause is stored, so it survives restarts). */
  async start(): Promise<void> {
    const match = await prisma.match.findUnique({ where: { id: this.matchId }, select: { status: true } });
    if (!match) throw new Error(`match ${this.matchId} not found: run the seed first`);
    if (match.status === 'PAUSED') {
      logger.info({ matchId: this.matchId }, 'simulator paused (stored); waiting for resume');
      return;
    }
    this.run();
  }

  /** Stops the timer and waits for a tick that is already running. */
  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.queue;
  }

  async pause(): Promise<void> {
    await this.stop();
    await prisma.match.update({ where: { id: this.matchId }, data: { status: 'PAUSED' } });
  }

  async resume(): Promise<void> {
    await prisma.match.update({ where: { id: this.matchId }, data: { status: 'LIVE' } });
    this.run();
  }

  /** Bowls exactly one delivery now (also works while paused). */
  step(): Promise<BallDTO> {
    return this.exclusive(() => this.bowl());
  }

  /** Ends the current game and starts a new one; seq keeps increasing. */
  reset(): Promise<void> {
    return this.exclusive(() => startNewGame(this.matchId));
  }

  private run() {
    if (this.running) return;
    this.running = true;
    this.nextAt = Date.now() + this.intervalMs;
    this.schedule();
  }

  private schedule() {
    if (!this.running) return;
    // Drift correction: aim at the planned time, not "interval after the last tick finished".
    const delay = Math.max(0, this.nextAt - Date.now());
    this.timer = setTimeout(() => void this.tick(), delay);
  }

  private async tick() {
    try {
      await this.exclusive(() => this.bowl());
    } catch (err) {
      // A failed tick stored nothing (its transaction rolled back). Log it and try again next tick.
      logger.error({ err, matchId: this.matchId }, 'simulator tick failed');
    }
    this.nextAt += this.intervalMs;
    // If we fell far behind (e.g. the DB was slow), don't fire a burst of catch-up balls.
    if (this.nextAt < Date.now()) this.nextAt = Date.now() + this.intervalMs;
    this.schedule();
  }

  private async bowl(): Promise<BallDTO> {
    const ball = await this.record(this.matchId);
    this.emit('ball', ball); // only after the commit: subscribers never see a ball that was rolled back
    return ball;
  }

  /** A one-lane queue: each action starts only after the previous one has finished. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.queue.then(fn);
    this.queue = result.catch(() => undefined);
    return result;
  }
}
