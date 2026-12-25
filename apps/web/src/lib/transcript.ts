/**
 * Joins the pieces of speech that the browser has heard into one sentence.
 *
 * On a computer the pieces follow each other: "who is" + "the top scorer". Some Android phones send the whole sentence
 * again with every piece: "who" + "who is" + "who is the top scorer". So a piece that begins with everything heard so far
 * replaces it, and only a really new piece is added.
 */
export function joinPieces(pieces: string[]): string {
  let sentence = '';
  for (const piece of pieces.map((p) => p.trim())) {
    if (!piece) continue;
    const repeats = `${piece} `.toLowerCase().startsWith(`${sentence} `.toLowerCase());
    sentence = !sentence || repeats ? piece : `${sentence} ${piece}`;
  }
  return sentence;
}
