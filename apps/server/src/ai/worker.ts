import type { BallDTO } from '../cricket/ballDto';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { loadBallsByIds } from '../modules/matches/balls';
import type { Bus } from '../realtime/bus';
import { templateLine, writeCommentary } from './commentary';
import { AiUnavailableError, type LlmProvider } from './provider';

const TICK_MS = 1000;
const AI_BATCH = 6;
const TEMPLATE_BATCH = 100;
const STALE_SECONDS = 60; // older balls get the template: late commentary helps nobody
const LEASE_SECONDS = 30; // a job RUNNING for longer belongs to a crashed worker
const AI_PAUSE_MS = 60_000;

/**
 * Takes up to `limit` waiting jobs, newest first, and marks them RUNNING in the same statement.
 * SKIP LOCKED: a row that another worker is taking right now is skipped instead of waited for,
 * so two workers never get the same job.
 */
export async function claimJobs(limit: number, minAgeSeconds = 0): Promise<number[]> {
  const jobs = await prisma.$queryRaw<{ refId: string }[]>`
    WITH next AS (
      SELECT id FROM "AiJob"
      WHERE kind = 'COMMENTARY'
        AND (status = 'PENDING'
             OR (status = 'RUNNING' AND "updatedAt" < now() AT TIME ZONE 'UTC' - make_interval(secs => ${LEASE_SECONDS}::int)))
        AND "createdAt" <= now() AT TIME ZONE 'UTC' - make_interval(secs => ${minAgeSeconds}::int)
      ORDER BY id DESC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "AiJob" SET status = 'RUNNING', attempts = attempts + 1, "updatedAt" = now() AT TIME ZONE 'UTC'
    FROM next WHERE "AiJob".id = next.id
    RETURNING "refId"`;
  return jobs.map((job) => Number(job.refId));
}

type Deps = { bus: Bus; llm: LlmProvider; hasFans: () => boolean; batchMs: number };

/**
 * Writes one commentary line per ball, in the background. The ball itself was sent long before.
 * AI lines are made only while a fan is connected, for a few balls per request, because the free quota is
 * about 100 requests a day. In every other case the ball gets its template line at once.
 */
export class CommentaryWorker {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> = Promise.resolve();
  private stopped = false;
  private lastAiAt = 0;
  private aiPausedUntil = 0;

  constructor(private readonly deps: Deps) {}

  start(): void {
    this.timer = setTimeout(() => {
      this.running = this.tick()
        .catch((err) => logger.error({ err }, 'commentary worker failed; the jobs are retried'))
        .finally(() => {
          if (!this.stopped) this.start();
        });
    }, TICK_MS);
  }

  /** Waits for a running tick, so no job is left half done. */
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.running;
  }

  async tick(): Promise<void> {
    const useAi = this.deps.hasFans() && Date.now() >= this.aiPausedUntil;
    await this.finish(await claimJobs(TEMPLATE_BATCH, useAi ? STALE_SECONDS : 0));
    if (!useAi || Date.now() - this.lastAiAt < this.deps.batchMs) return;

    const jobs = await claimJobs(AI_BATCH);
    if (jobs.length === 0) return;
    this.lastAiAt = Date.now();
    await this.finish(jobs, (balls) => this.askAi(balls));
  }

  private async askAi(balls: BallDTO[]): Promise<Map<number, string>> {
    try {
      return await writeCommentary(this.deps.llm, balls);
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      logger.warn({ reason: err.message }, 'commentary_fallback');
      this.aiPausedUntil = Date.now() + AI_PAUSE_MS;
      return new Map();
    }
  }

  /** Stores one line per ball (AI if there is a good one, else the template), then sends them out. */
  private async finish(ballIds: number[], write?: (balls: BallDTO[]) => Promise<Map<number, string>>): Promise<void> {
    if (ballIds.length === 0) return;
    const rows = await loadBallsByIds(ballIds);
    const aiLines = write ? await write(rows.map((r) => r.ball)) : new Map<number, string>();
    const lines = rows.map(({ id, ball }) => {
      const ai = aiLines.get(ball.seq);
      return {
        ballId: id,
        matchId: ball.matchId,
        seq: ball.seq,
        text: ai ?? templateLine(ball),
        source: ai ? ('AI' as const) : ('FALLBACK' as const),
      };
    });

    // The unique key (ballId, lang) makes this safe to repeat: a ball never gets two lines.
    await prisma.$transaction([
      prisma.commentary.createMany({ data: lines, skipDuplicates: true }),
      prisma.aiJob.updateMany({ where: { kind: 'COMMENTARY', refId: { in: ballIds.map(String) } }, data: { status: 'DONE' } }),
    ]);
    for (const { matchId, seq, text, source } of lines) {
      this.deps.bus.publish(`match:${matchId}`, { type: 'commentary', matchId, seq, text, source });
    }
  }
}
