import { answerProblem, clipToSession, isDeducted, remainder, settingsProblem, totals } from './idle.logic';

const t = (hhmm: string) => new Date(`2026-12-17T${hhmm}:00.000Z`);
const span = (a: string, b: string) => ({ start: t(a), end: t(b) });

describe('idle logic', () => {
  it('clips to the session and stops at a running break', () => {
    expect(clipToSession(span('08:00', '10:00'), { checkIn: t('09:00'), checkOut: null, breakStartedAt: null }, t('12:00'))).toEqual(span('09:00', '10:00'));
    expect(clipToSession(span('09:30', '11:00'), { checkIn: t('09:00'), checkOut: null, breakStartedAt: t('10:15') }, t('12:00'))).toEqual(span('09:30', '10:15'));
    expect(clipToSession(span('13:00', '14:00'), { checkIn: t('09:00'), checkOut: t('12:00'), breakStartedAt: null }, t('15:00'))).toBeNull();
  });

  it('removes answered time and keeps the longest piece', () => {
    expect(remainder(span('09:00', '11:00'), [span('09:30', '09:40')])).toEqual(span('09:40', '11:00'));
    expect(remainder(span('09:00', '10:00'), [span('08:00', '12:00')])).toBeNull();
    expect(remainder(span('09:00', '10:00'), [])).toEqual(span('09:00', '10:00'));
  });

  it('deducts break, away and other only', () => {
    expect(['BREAK', 'AWAY', 'OTHER'].every((c) => isDeducted(c as 'BREAK'))).toBe(true);
    expect(isDeducted('MEETING')).toBe(false);
    expect(isDeducted('SKIPPED')).toBe(false);
    expect(totals([{ minutes: 10, category: 'AWAY' }, { minutes: 5, category: 'SKIPPED' }, { minutes: 20, category: 'CALL' }]))
      .toEqual({ deductedMinutes: 10, workMinutes: 20, skippedMinutes: 5 });
  });

  it('validates settings and answers', () => {
    expect(settingsProblem(0, 30)).toBeNull();
    expect(settingsProblem(3, 30)).toMatch(/5 to 240/);
    expect(settingsProblem(20, 30)).toMatch(/twice/);
    expect(settingsProblem(10, 500)).toMatch(/10 to 480/);
    const now = t('12:00');
    expect(answerProblem(span('10:00', '10:30'), now)).toBeNull();
    expect(answerProblem(span('10:30', '10:00'), now)).toMatch(/before/);
    expect(answerProblem(span('11:00', '12:30'), now)).toMatch(/yet/);
    expect(answerProblem({ start: new Date('2026-12-15T10:00:00Z'), end: t('10:00') }, now)).toMatch(/too long/);
    expect(answerProblem({ start: t('10:00'), end: new Date('2026-12-17T10:00:30Z') }, now)).toMatch(/at least a minute/);
  });
});
