import { randomInt } from 'node:crypto';

// Ambiguous glyphs (0/O, 1/l/I) are excluded because these passwords are read off a screen and retyped.
const CHAR_SETS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%&*?'];

export function generateTempPassword(length = 14): string {
  const all = CHAR_SETS.join('');
  const chars = CHAR_SETS.map((set) => set[randomInt(set.length)]);
  while (chars.length < length) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
