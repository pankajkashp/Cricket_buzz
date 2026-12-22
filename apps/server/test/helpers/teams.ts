import { TEAMS } from '../../prisma/seed-data';
import type { TeamRef } from '../../src/cricket/types';

/** The seed teams as engine TeamRefs, with the same ids the seed script writes. */
export function teamRefs(): TeamRef[] {
  return TEAMS.map((t) => ({
    id: t.id,
    name: t.name,
    shortName: t.shortName,
    players: t.players.map((p, i) => ({
      id: `${t.id}-${String(i + 1).padStart(2, '0')}`,
      name: p.name,
      battingOrder: i + 1,
      bowlingRating: p.bowlingRating,
    })),
  }));
}

export function twoTeams(): [TeamRef, TeamRef] {
  const [a, b] = teamRefs();
  return [a!, b!];
}
