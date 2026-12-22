import { Prisma, type Prediction } from '@prisma/client';
import { predictionWindow, whyNotPredictable, type NotPredictable } from '../../cricket/predictionWindow';
import type { GameState } from '../../cricket/types';
import { badRequest, conflict, notFound, type AppError } from '../../lib/errors';
import { lockMatch } from '../../lib/matchLock';
import { prisma } from '../../lib/prisma';
import type { PredictionInput } from './schemas';
import { FROM_DB, TO_DB } from './scoring';

export function toPredictionDTO(p: Prediction) {
  const { id, gameId, innings, over, status, actualRuns, points } = p;
  return { id, gameId, innings, over, bucket: FROM_DB[p.bucket], status, actualRuns, points };
}

function refusal(reason: NotPredictable): AppError {
  switch (reason) {
    case 'INVALID_OVER':
      return badRequest('Only the next over can be predicted', reason);
    case 'PREDICTION_LOCKED':
      return conflict('This over has already started', reason);
    case 'GAME_NOT_LIVE':
      return conflict('This game is over, the next one starts in a moment', reason);
  }
}

/**
 * Stores one prediction. Two races are closed here:
 * - "the over starts while I predict": the match lock. The simulator holds it while storing a ball, so a ball
 *   is stored either before our check (→ 409) or after our insert, never in between.
 * - "double tap": the unique key (user, game, innings, over) lets only one insert win.
 */
export async function createPrediction(userId: string, matchId: string, input: PredictionInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      await lockMatch(tx, matchId, 'shared');
      const match = await tx.match.findUnique({ where: { id: matchId }, select: { currentGame: true } });
      const game = match?.currentGame;
      if (!game) throw notFound(`Match ${matchId} not found or not started`);
      const state = game.state as unknown as GameState;
      // An admin reset ends the game row without touching the snapshot, so check both.
      const reason =
        game.status === 'LIVE' ? whyNotPredictable(state, input.innings, input.over) : ('GAME_NOT_LIVE' as const);
      if (reason) throw refusal(reason);

      const prediction = await tx.prediction.create({
        data: { userId, matchId, gameId: game.id, innings: input.innings, over: input.over, bucket: TO_DB[input.bucket] },
      });
      return toPredictionDTO(prediction);
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('You have already predicted this over', 'ALREADY_PREDICTED');
    }
    throw err;
  }
}

async function currentGame(matchId: string) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { currentGame: true } });
  if (!match) throw notFound(`Match ${matchId} not found`);
  return match.currentGame;
}

const MAX_HISTORY = 200;

/** The caller's predictions, newest first. */
export async function myPredictions(userId: string, matchId: string, scope: 'game' | 'all') {
  const game = await currentGame(matchId);
  if (!game) return [];
  const rows = await prisma.prediction.findMany({
    where: { userId, matchId, ...(scope === 'game' && { gameId: game.id }) },
    orderBy: [{ game: { number: 'desc' } }, { innings: 'desc' }, { over: 'desc' }],
    take: MAX_HISTORY,
    include: { game: { select: { number: true } } },
  });
  return rows.map((p) => ({ ...toPredictionDTO(p), gameNumber: p.game.number }));
}

/** The next over to predict; it locks when its first delivery ("over.1") is bowled. */
export async function getWindow(matchId: string) {
  const game = await currentGame(matchId);
  const open = game?.status === 'LIVE' ? predictionWindow(game.state as unknown as GameState) : null;
  return open && { ...open, locksAt: `${open.over}.1` };
}
