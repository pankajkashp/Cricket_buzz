import { Prisma } from '@prisma/client';
import { toBallDTO, type BallDTO } from '../cricket/ballDto';
import { createGame, nextDelivery, playerOf } from '../cricket/engine';
import { seedFrom } from '../cricket/rng';
import type { GameState, TeamRef } from '../cricket/types';
import { lockMatch } from '../lib/matchLock';
import { prisma } from '../lib/prisma';

type Tx = Prisma.TransactionClient;

/** The 6 pairings of our 4 teams; game N plays pairing (N-1) % 6 so the demo keeps varying. */
const PAIRINGS: [number, number][] = [
  [0, 1],
  [2, 3],
  [0, 2],
  [1, 3],
  [0, 3],
  [1, 2],
];

async function loadTeams(tx: Tx): Promise<TeamRef[]> {
  const teams = await tx.team.findMany({ orderBy: { id: 'asc' }, include: { players: true } });
  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    shortName: t.shortName,
    players: t.players.map((p) => ({ id: p.id, name: p.name, battingOrder: p.battingOrder, bowlingRating: p.bowlingRating })),
  }));
}

/**
 * Creates game N+1 for the match and makes it the current game.
 * The seed comes from "matchId:number", so the same game number always plays out the same way.
 */
async function createNextGame(tx: Tx, matchId: string) {
  const last = await tx.game.findFirst({ where: { matchId }, orderBy: { number: 'desc' }, select: { number: true } });
  const number = (last?.number ?? 0) + 1;
  const teams = await loadTeams(tx);
  const pair = PAIRINGS[(number - 1) % PAIRINGS.length]!;
  const a = teams[pair[0]];
  const b = teams[pair[1]];
  if (!a || !b) throw new Error('the demo needs 4 seeded teams');

  const state = createGame([a, b], seedFrom(`${matchId}:${number}`));
  const first = state.innings[0]!;
  const game = await tx.game.create({
    data: {
      matchId,
      number,
      teamAId: a.id,
      teamBId: b.id,
      battingFirstId: state.battingFirstId,
      state: state as unknown as Prisma.InputJsonValue,
      innings: {
        create: { number: 1, battingTeamId: first.battingTeamId, bowlingTeamId: first.bowlingTeamId, status: 'LIVE' },
      },
    },
  });
  await tx.match.update({ where: { id: matchId }, data: { currentGameId: game.id } });
  return { id: game.id, state };
}

/** Takes the match lock, so two callers (even on two instances) can never interleave. */
async function lockCurrentGameId(tx: Tx, matchId: string) {
  await lockMatch(tx, matchId, 'exclusive');
  const match = await tx.match.findUnique({ where: { id: matchId }, select: { currentGameId: true } });
  if (!match) throw new Error(`match ${matchId} not found`);
  return match.currentGameId;
}

async function loadOrCreateGame(tx: Tx, matchId: string) {
  const currentGameId = await lockCurrentGameId(tx, matchId);
  const game = currentGameId ? await tx.game.findUnique({ where: { id: currentGameId } }) : null;
  if (!game || game.status === 'COMPLETED') return createNextGame(tx, matchId);
  return { id: game.id, state: game.state as unknown as GameState };
}

/** Keeps the Innings rows in step with the engine state (innings 2 is created when innings 1 ends). */
async function syncInnings(tx: Tx, gameId: string, state: GameState) {
  for (const inn of state.innings) {
    const data = {
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      target: inn.target,
      status: inn.complete ? ('COMPLETED' as const) : ('LIVE' as const),
    };
    await tx.innings.upsert({
      where: { gameId_number: { gameId, number: inn.number } },
      create: { gameId, number: inn.number, battingTeamId: inn.battingTeamId, bowlingTeamId: inn.bowlingTeamId, ...data },
      update: data,
    });
  }
}

/**
 * Bowls and stores one delivery of the match, all in ONE transaction:
 * lock match → load (or create) game → engine → seq + 1 → insert ball → save innings + snapshot → queue AI job.
 * If anything fails, nothing is stored: no seq gap, no ball without a snapshot.
 * Returns the ball DTO, ready to broadcast after the commit.
 */
export function recordDelivery(matchId: string): Promise<BallDTO> {
  return prisma.$transaction((tx) => bowl(tx, matchId));
}

/**
 * The same, unless the last ball is younger than `minGapMs`: then it stores nothing and returns null.
 * During a deploy the old and the new process both run a loop for a few seconds. The check happens under the
 * match lock, so whoever comes second sees the first one's ball and leaves it at that.
 */
export function recordIfDue(matchId: string, minGapMs: number): Promise<BallDTO | null> {
  return prisma.$transaction(async (tx) => {
    await lockMatch(tx, matchId, 'exclusive');
    const last = await lastBallAt(matchId, tx);
    return last !== null && Date.now() - last < minGapMs ? null : bowl(tx, matchId);
  });
}

/** When the newest ball was stored (ms), or null before the first one. */
export async function lastBallAt(matchId: string, db: Tx = prisma): Promise<number | null> {
  const last = await db.ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' }, select: { createdAt: true } });
  return last && last.createdAt.getTime();
}

async function bowl(tx: Tx, matchId: string): Promise<BallDTO> {
  const game = await loadOrCreateGame(tx, matchId);
  const { state, delivery: d } = nextDelivery(game.state);

  const { lastSeq: seq } = await tx.match.update({
    where: { id: matchId },
    data: { lastSeq: { increment: 1 } }, // UPDATE ... SET "lastSeq" = "lastSeq" + 1 RETURNING
    select: { lastSeq: true },
  });

  await syncInnings(tx, game.id, state);
  const inningsRow = await tx.innings.findUniqueOrThrow({
    where: { gameId_number: { gameId: game.id, number: d.innings } },
    select: { id: true },
  });

  const ball = await tx.ball.create({
    data: {
      matchId,
      seq,
      gameId: game.id,
      inningsId: inningsRow.id,
      innings: d.innings,
      over: d.over,
      ballInOver: d.ballInOver,
      isLegal: d.isLegal,
      strikerId: d.strikerId,
      nonStrikerId: d.nonStrikerId,
      bowlerId: d.bowlerId,
      batRuns: d.batRuns,
      extraType: d.extra?.type ?? null,
      extraRuns: d.extra?.runs ?? 0,
      totalRuns: d.totalRuns,
      isWicket: d.wicket !== null,
      wicketType: d.wicket?.type ?? null,
      dismissedId: d.wicket?.playerOutId ?? null,
      freeHit: d.freeHit,
      scoreRuns: d.score.runs,
      scoreWickets: d.score.wickets,
      scoreLegalBalls: d.score.legalBalls,
      overEnd: d.events.overEnd,
      inningsEnd: d.events.inningsEnd,
      gameEnd: d.events.gameEnd,
    },
  });

  await tx.game.update({
    where: { id: game.id },
    data: {
      state: state as unknown as Prisma.InputJsonValue,
      ...(d.events.gameEnd ? { status: 'COMPLETED', result: state.result, endedAt: new Date() } : {}),
    },
    select: { id: true }, // don't send the big snapshot back: the free database has a traffic limit
  });
  await tx.aiJob.create({ data: { kind: 'COMMENTARY', refId: String(ball.id) } });

  return toBallDTO({ ...ball, target: d.target, result: d.result }, (id) => playerOf(state, id).name);
}

/** Admin "reset": ends the current game and starts a fresh one. seq is untouched, so it keeps increasing. */
export async function startNewGame(matchId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const currentGameId = await lockCurrentGameId(tx, matchId);
    if (currentGameId) {
      await tx.game.updateMany({
        where: { id: currentGameId, status: 'LIVE' },
        data: { status: 'COMPLETED', result: 'Game reset by admin', endedAt: new Date() },
      });
    }
    await createNextGame(tx, matchId);
  });
}
