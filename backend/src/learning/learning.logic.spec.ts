import { progressChange } from './learning.logic';

const now = new Date('2026-12-25T10:00:00Z');
const june = new Date('2026-06-01T10:00:00Z');

describe('progressChange', () => {
  it('records completion once, at 100', () => {
    expect(progressChange({ progress: 40, completedAt: null }, 100, now)).toEqual({ data: { progress: 100, completedAt: now } });
    expect(progressChange({ progress: 40, completedAt: null }, 60, now)).toEqual({ data: { progress: 60 } });
  });

  it('keeps the original completion date when 100 is saved again', () => {
    expect(progressChange({ progress: 100, completedAt: june }, 100, now)).toEqual({ unchanged: true });
  });

  it('refuses to lower progress after completion', () => {
    expect(progressChange({ progress: 100, completedAt: june }, 10, now)).toHaveProperty('error');
  });
});
