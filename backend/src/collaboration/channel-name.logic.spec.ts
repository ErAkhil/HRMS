import { channelSlug, publicNameFor } from './channel-name.logic';

describe('channel names', () => {
  it('stores the trimmed, lowercase, dashed form', () => {
    expect(channelSlug('  Secret   Plans ')).toBe('secret-plans');
    expect(channelSlug('   ')).toBe('');
  });

  it('claims the name only for a public channel', () => {
    expect(publicNameFor('plans', false)).toBe('plans');
    expect(publicNameFor('plans', true)).toBeNull();
  });
});
