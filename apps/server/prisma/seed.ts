/**
 * Idempotent seed: safe to run on every deploy.
 * - upserts teams and players
 * - creates the demo match only if missing (never resets lastSeq or deletes data)
 * - upserts the admin user from ADMIN_EMAIL / ADMIN_PASSWORD (skipped with a warning if unset)
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/modules/auth/password';
import { DEMO_MATCH, TEAMS } from './seed-data';

const prisma = new PrismaClient();

async function main() {
  for (const team of TEAMS) {
    await prisma.team.upsert({
      where: { id: team.id },
      create: { id: team.id, name: team.name, shortName: team.shortName, colour: team.colour },
      update: { name: team.name, shortName: team.shortName, colour: team.colour },
    });
    for (const [index, p] of team.players.entries()) {
      const id = `${team.id}-${String(index + 1).padStart(2, '0')}`;
      const data = { teamId: team.id, name: p.name, role: p.role, battingOrder: index + 1, bowlingRating: p.bowlingRating };
      await prisma.player.upsert({ where: { id }, create: { id, ...data }, update: data });
    }
  }

  await prisma.match.upsert({
    where: { id: DEMO_MATCH.id },
    create: { id: DEMO_MATCH.id, title: DEMO_MATCH.title, status: 'LIVE', lastSeq: 0 },
    update: { title: DEMO_MATCH.title }, // never touch lastSeq here
  });

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn('[seed] ADMIN_EMAIL / ADMIN_PASSWORD not set: skipping admin user');
  } else if (password.length < 12) {
    throw new Error('[seed] ADMIN_PASSWORD must be at least 12 characters');
  } else {
    const passwordHash = await hashPassword(password);
    await prisma.user.upsert({
      where: { email },
      create: { email, name: 'Admin', passwordHash, role: 'ADMIN' },
      update: { passwordHash, role: 'ADMIN' },
    });
  }

  const [teams, players] = await Promise.all([prisma.team.count(), prisma.player.count()]);
  console.log(`[seed] ok: ${teams} teams, ${players} players, match "${DEMO_MATCH.id}" ready`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
