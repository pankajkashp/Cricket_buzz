import { describe, expect, it } from 'vitest';
import { problemWith, templateLine, writeCommentary } from '../../src/ai/commentary';
import { toBallDTO, type BallDTO, type BallRecord } from '../../src/cricket/ballDto';

const NAMES: Record<string, string> = { s: 'Neel Desai', n: 'Kabir Naik', b: 'Arjun Rao' };

/** A ball bowled by Rao to Desai at 54/2 after 6.3 overs, with the given changes. */
function ball(changes: Partial<BallRecord> = {}): BallDTO {
  return toBallDTO(
    {
      matchId: 'demo', seq: 7, gameId: 'g', innings: 1, over: 6, ballInOver: 3, isLegal: true, strikerId: 's', nonStrikerId: 'n', bowlerId: 'b',
      batRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0, isWicket: false, wicketType: null, dismissedId: null, freeHit: false,
      scoreRuns: 54, scoreWickets: 2, scoreLegalBalls: 39, overEnd: false, inningsEnd: false, gameEnd: false, createdAt: new Date(0),
      target: null, result: null, ...changes,
    },
    (id) => NAMES[id]!,
  );
}
const four = ball({ batRuns: 4, totalRuns: 4 });
const dot = ball();
const caught = ball({ isWicket: true, wicketType: 'CAUGHT', dismissedId: 's' });

describe('templateLine', () => {
  it.each([
    ['dot', dot, 'Arjun Rao to Neel Desai, no run. 54/2 after 6.3.'],
    ['single', ball({ batRuns: 1, totalRuns: 1 }), 'Arjun Rao to Neel Desai, 1 run. 54/2 after 6.3.'],
    ['three', ball({ batRuns: 3, totalRuns: 3 }), 'Arjun Rao to Neel Desai, 3 runs. 54/2 after 6.3.'],
    ['four', four, 'Arjun Rao to Neel Desai, FOUR. 54/2 after 6.3.'],
    ['six', ball({ batRuns: 6, totalRuns: 6 }), 'Arjun Rao to Neel Desai, SIX. 54/2 after 6.3.'],
    ['wide', ball({ extraType: 'WIDE', extraRuns: 1, totalRuns: 1, isLegal: false }), 'Arjun Rao to Neel Desai, wide. 54/2 after 6.3.'],
    ['no-ball', ball({ extraType: 'NO_BALL', extraRuns: 1, totalRuns: 1, isLegal: false }), 'Arjun Rao to Neel Desai, no-ball. 54/2 after 6.3.'],
    ['no-ball hit for six', ball({ extraType: 'NO_BALL', extraRuns: 1, batRuns: 6, totalRuns: 7 }), 'Arjun Rao to Neel Desai, no-ball and SIX. 54/2 after 6.3.'],
    ['bye', ball({ extraType: 'BYE', extraRuns: 1, totalRuns: 1 }), 'Arjun Rao to Neel Desai, 1 bye. 54/2 after 6.3.'],
    ['leg byes', ball({ extraType: 'LEG_BYE', extraRuns: 2, totalRuns: 2 }), 'Arjun Rao to Neel Desai, 2 leg byes. 54/2 after 6.3.'],
    ['caught', caught, 'Arjun Rao to Neel Desai, WICKET! Neel Desai is caught. 54/2 after 6.3.'],
    ['run out, one run', ball({ isWicket: true, wicketType: 'RUN_OUT', dismissedId: 'n', batRuns: 1, totalRuns: 1 }), 'Arjun Rao to Neel Desai, WICKET! Kabir Naik is run out (1 run). 54/2 after 6.3.'],
    ['innings end', ball({ inningsEnd: true }), 'Arjun Rao to Neel Desai, no run. 54/2 after 6.3. End of the innings.'],
    ['game end', ball({ inningsEnd: true, gameEnd: true, result: 'Falcons won by 3 runs' }), 'Arjun Rao to Neel Desai, no run. 54/2 after 6.3. Falcons won by 3 runs.'],
  ])('%s', (_name, b, line) => {
    expect(templateLine(b)).toBe(line);
  });
});

describe('problemWith', () => {
  it.each([
    ['four', four, 'Desai takes a boundary off Rao, and 54/2 is the score now.'],
    ['four, capital word', four, "FOUR! Neel Desai hammers Rao's delivery."],
    ['number as a word', ball({ batRuns: 2, totalRuns: 2 }), 'Desai takes two runs off Rao.'],
    ['dot', dot, 'Rao keeps Desai quiet, no run.'],
    ['"a no-ball" is correct English', ball({ extraType: 'NO_BALL', extraRuns: 1, isLegal: false, totalRuns: 1 }), 'Rao bowls a no-ball to Desai.'],
    ['wicket', caught, 'Desai falls to Rao, caught!'],
  ])('accepts a true line: %s', (_name, b, text) => {
    expect(problemWith(text, b)).toBeNull();
  });

  it.each([
    ['invented number', four, 'Desai moves to 48 with a boundary off Rao.'],
    ['invented number as a word', four, 'A third boundary for Desai off Rao.'],
    ['Hindi digits', four, 'Desai hits a boundary, ४८ now.'],
    ['fielding position', four, 'Desai sends Rao through midwicket to the boundary.'],
    ['kind of shot', four, 'Desai drives Rao to the boundary.'],
    ['unknown name', four, 'Desai beats Sharma to the boundary off Rao.'],
    ['nobody we know', dot, 'Kohli blocks it, no run.'],
    ['statistics', four, 'Desai has a career best with this boundary off Rao.'],
    ['seen with the real AI: how he played it', dot, 'Desai plays and misses, no run off Rao.'],
    ['seen with the real AI: a false claim', dot, 'Desai stays off the mark with no run from Rao.'],
    ['seen with the real AI: an opinion on his innings', four, 'FOUR! Desai extends his powerful cameo off Rao.'],
    ['seen with the real AI: bad grammar', dot, 'Rao bowls a no run to Desai.'],
    ['swapped', four, 'Rao hits a FOUR off Desai!'],
    ['wrong kind of wicket', caught, 'Desai is bowled by Rao!'],
    ['six on a four', four, 'Desai hits Rao for a six.'],
    ['boundary on a dot', dot, 'Desai finds the boundary off Rao.'],
    ['wicket on a dot', dot, 'Rao has Desai caught.'],
    ['dot on a four', four, 'A dot ball from Rao to Desai.'],
    ['wicket not mentioned', caught, 'Rao keeps Desai quiet.'],
    ['markup', dot, 'Rao to Desai <b>no run</b>'],
    ['too long', dot, `Rao to Desai ${'and on '.repeat(15)}`],
  ])('rejects: %s', (_name, b, text) => {
    expect(problemWith(text, b)).not.toBeNull();
  });
});

it('writeCommentary keeps the good lines, drops bad ones and unknown ids', async () => {
  const second = { ...dot, seq: 8 };
  const lines = [
    { id: 0, text: 'Desai takes a boundary off Rao.' },
    { id: 1, text: 'Desai hits Rao for a six.' },
    { id: 9, text: 'Rao to Desai, no run.' },
  ];
  const result = await writeCommentary({ complete: async () => JSON.stringify({ lines }) }, [four, second]);
  expect([...result]).toEqual([[7, 'Desai takes a boundary off Rao.']]);
});
