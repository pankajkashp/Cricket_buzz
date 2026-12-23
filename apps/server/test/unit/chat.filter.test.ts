import { describe, expect, it } from 'vitest';
import { findAbuse, normalise } from '../../src/modules/chat/filter';

describe('normalise', () => {
  it.each([
    ['F.U.C.K', 'fuck'],
    ['f u c k you', 'fuck you'],
    ['b1tch', 'bitch'],
    ['$hit', 'shit'],
    ['f\u200Bu\u200Bck', 'fuck'],
    ['ｆｕｃｋ', 'fuck'],
    ['154-3 after 16.4', '154 3 after 16 4'],
    ['मयंक शानदार', 'मयंक शानदार'],
  ])('%s → %s', (input, output) => {
    expect(normalise(input)).toBe(output);
  });
});

describe('blocked by the word filter', () => {
  it.each([
    ['English', 'what a fucking joke', 'abuse'],
    ['capital letters', 'You BASTARD', 'abuse'],
    ['star', 'f*ck off', 'abuse'],
    ['short forms together', 'bc kya khel rahe ho mc log', 'abuse'],
    ['stretched', 'fuuuuuck you', 'abuse'],
    ['stretched double letter', 'you asssssshole', 'abuse'],
    ['spaced', 'f u c k', 'abuse'],
    ['leetspeak', 'b1tch', 'abuse'],
    ['leetspeak Hinglish', 'ch0tiya nahi, chut1ya', 'abuse'],
    ['Hinglish', 'madarchod umpire', 'abuse'],
    ['Hinglish short form', 'bkl hai tu', 'abuse'],
    ['Hindi', 'तू चूतिया है', 'abuse'],
    ['Hindi with a dotted letter', 'भोसड़ी के', 'abuse'],
    ['directed insult', 'you are such an idiot', 'abuse'],
    ['family insult', 'teri maa ki', 'abuse'],
    ['slur', 'shut up nigger', 'hate'],
    ['threat', 'I will kill you', 'threat'],
    ['threat, short form', "I'll kill you", 'threat'],
    ['self harm', 'go kill yourself', 'threat'],
    ['Hinglish threat', 'tujhe jaan se maar dunga', 'threat'],
    ['sexual', 'send nudes', 'sexual'],
    ['phone number', 'call me 98765 43210', 'personal_info'],
    ['email', 'mail me at a.b@example.com', 'personal_info'],
    ['repeated words', 'buy buy buy buy buy', 'spam'],
    ['many links', 'http://a.b http://a.c http://a.d http://a.e', 'spam'],
  ])('%s: %s', (_name, text, category) => {
    expect(findAbuse(text)).toBe(category);
  });
});

describe('innocent messages pass', () => {
  it.each([
    'They will kill the chase from here',
    'hit wicket! unbelievable',
    'bowled him, middle stump',
    'What a shot, what a class player',
    'chakka maar dunga main bhi',
    'Kohli chakka maar denge ab',
    'Greetings from Scunthorpe',
    'Randiv and Gandhi both watching',
    'Dravid was a wall, assassin of bowlers',
    'you missed a stupid shot there',
    'we will beat you in the final',
    'we will kill them in the final',
    '154-3 after 16.4 overs, need 27 off 20',
    '1 4 6 0 2 1 4 6 1 1 what an over',
    'last 5 overs: 10 12 8 15 9 = 54 runs',
    'SIXXXXXX',
    'six six six',
    'Sirf 2 ball mein 12 chahiye',
    'क्या शॉट है, शानदार छक्का',
    'मार दिया छक्का',
    'see https://example.com',
    'I am so gutted, class batting though',
  ])('%s', (text) => {
    expect(findAbuse(text)).toBeNull();
  });
});
