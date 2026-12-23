/**
 * Words and patterns that are always blocked, before any AI is asked. Everything here is matched against
 * NORMALISED text (see filter.ts): lower case, no accents, leetspeak undone, "f u c k" joined.
 * Doubtful words are left out on purpose and decided by the AI: "chakka" is a six, "kill the chase" is a plan.
 */
export type Category = 'abuse' | 'hate' | 'threat' | 'sexual' | 'spam' | 'personal_info';

/** Matched against whole words only, so "Gandhi", "Randiv" and "Scunthorpe" are safe. */
export const WORDS: Partial<Record<Category, string[]>> = {
  abuse: [
    // English
    'fck', 'fuk', 'fuking', 'fcking', 'stfu', 'bitch', 'bitches', 'bastard', 'bastards', 'asshole', 'assholes', 'arsehole',
    'cunt', 'cunts', 'dickhead', 'wanker', 'whore', 'slut', 'prick',
    // Hinglish
    'bsdk', 'bkl', 'mkc', 'tmkc', 'chut', 'choot', 'chutia', 'chutya', 'gand', 'gaand', 'gandu', 'gaandu', 'lund', 'lauda',
    'laude', 'lavda', 'lavde', 'lawda', 'lawde', 'loda', 'lode', 'randi', 'harami', 'haramkhor', 'haramzada', 'haramzade',
    'kamina', 'kamine', 'kutte', 'kuttiya', 'jhant', 'jhaant', 'jhaat', 'tatti',
    // Hindi
    'चूत', 'गांड', 'गाँड', 'गांडू', 'लंड', 'लौड़ा', 'लौड़े', 'रंडी', 'हरामी', 'हरामखोर', 'हरामजादा', 'हरामजादे', 'कमीना', 'कमीने', 'कुत्ते', 'कुतिया',
  ],
  hate: ['nigger', 'niggers', 'nigga', 'faggot', 'faggots', 'paki', 'pakis', 'kike', 'tranny', 'retard', 'retarded', 'chamar', 'bhangi', 'katua', 'katue'],
  sexual: ['boobs', 'tits', 'pussy', 'blowjob', 'nudes', 'porn'],
  threat: ['kys'],
};

/** Matched anywhere inside a word: no innocent word contains these. */
export const STEMS: string[] = [
  'fuck', 'madarchod', 'maderchod', 'madarchood', 'behenchod', 'bhenchod', 'benchod', 'banchod', 'bahenchod', 'behnchod',
  'bhosd', 'bhosad', 'chutiy', 'chootiy', 'मादरचोद', 'बहनचोद', 'भेनचोद', 'बेहनचोद', 'भोसड', 'चुतिय', 'चूतिय',
];

/** Phrases that need more than one word. */
export const PATTERNS: [Category, RegExp][] = [
  // "you are such an idiot" yes, "you missed a stupid shot" no
  ['abuse', /\b(you|u|ur|youre)( (are|r|re|is|a|an|such|all|absolute|complete|total|bloody|real))* (idiots?|morons?|stupid|losers?|trash|garbage|dumb|scum|pathetic)\b/],
  ['abuse', /\b(teri|tere|tumhari) (maa|ma|behen|bahan|behan)\b/],
  // One of them alone can be an abbreviation ("bc" = because), both together never are.
  ['abuse', /\bbc\b.*\bmc\b|\bmc\b.*\bbc\b/],
  // "I'll" arrives here as "ill". Only "you": "we will kill them in the final" is banter.
  ['threat', /\b((i|we) (will|shall|am going to|are going to|gonna)|ill|im gonna|im going to) (kill|murder|rape|stab|shoot) (you|u|your)\b/],
  ['threat', /\bkill (yourself|urself|your self)\b/],
  ['threat', /\bgo die\b/],
  ['threat', /\b(tujhe|tuje|tujhko|tumhe|tereko|tere ko)( \S+){0,3} (maar|mar) (dunga|dungi|dalunga|daalunga|denge|dalenge)\b/],
  ['threat', /\bjaan se (maar|mar)\b/],
  ['threat', /(तुझे|तुम्हें|तुझको)( \S+){0,3} मार (दूंगा|दूँगा|डालूंगा|डालूँगा|देंगे)/],
  ['sexual', /\b(send|show)( me)?( your)? (nudes?|naked|body)\b/],
];
