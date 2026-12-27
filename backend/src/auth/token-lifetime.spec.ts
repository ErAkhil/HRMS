import { lifetimeSeconds } from './token-lifetime';

describe('lifetimeSeconds', () => {
  it.each([
    ['15m', 900],
    ['1h', 3_600],
    ['7d', 604_800],
    ['900', 900],
    ['30s', 30],
  ])('reads %s as %i seconds', (setting, seconds) => expect(lifetimeSeconds(setting, 1)).toBe(seconds));

  it.each([undefined, '', 'soon', '0', '2 weeks'])('falls back for %p', (setting) => expect(lifetimeSeconds(setting, 900)).toBe(900));
});
