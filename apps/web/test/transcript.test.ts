import { describe, expect, it } from 'vitest';
import { joinPieces } from '../src/lib/transcript';

describe('joinPieces', () => {
  it('adds pieces that follow each other', () => {
    expect(joinPieces(['who is', ' the top scorer'])).toBe('who is the top scorer');
  });
  it('does not double the words when a phone sends the whole sentence again', () => {
    expect(joinPieces(['who', 'who is', 'Who is the top scorer', 'who is the top scorer'])).toBe('who is the top scorer');
    expect(joinPieces(['रन', 'रन रेट', 'रन रेट क्या है'])).toBe('रन रेट क्या है');
  });
  it('compares whole words: "the" does not begin "there"', () => {
    expect(joinPieces(['the', 'there'])).toBe('the there');
  });
  it('ignores silence', () => {
    expect(joinPieces(['', ' '])).toBe('');
  });
});
