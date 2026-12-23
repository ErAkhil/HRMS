import * as bcrypt from 'bcryptjs';
import { compare, hash } from './password-hash';

describe('password hashing on threads', () => {
  it('makes hashes bcrypt accepts, and accepts the ones already stored', async () => {
    const made = await hash('Pässword#1', 4);
    expect(bcrypt.compareSync('Pässword#1', made)).toBe(true);
    const stored = bcrypt.hashSync('password123', 4);
    expect(await compare('password123', stored)).toBe(true);
    expect(await compare('password124', stored)).toBe(false);
  });

  it('gives each caller their own answer when many ask at once', async () => {
    const stored = bcrypt.hashSync('right', 4);
    const answers = await Promise.all(Array.from({ length: 40 }, (_, i) => compare(i % 3 ? 'wrong' : 'right', stored)));
    expect(answers).toEqual(Array.from({ length: 40 }, (_, i) => i % 3 === 0));
  });

  it('leaves the main thread free meanwhile', async () => {
    let ticks = 0;
    const timer = setInterval(() => { ticks++; }, 5);
    await hash('password123', 11);
    clearInterval(timer);
    expect(ticks).toBeGreaterThan(5);
  });

  it('reports a failure to the caller and keeps working', async () => {
    await expect(compare('x', undefined as unknown as string)).rejects.toThrow();
    expect(await compare('x', bcrypt.hashSync('x', 4))).toBe(true);
  });
});
