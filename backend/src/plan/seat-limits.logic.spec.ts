import { canAddSeats, seatGrace, seatLimit, seatLimitMessage, seatState } from './seat-limits.logic';

describe('seat limits', () => {
  it('match the pricing page', () => {
    expect([seatLimit('BASIC'), seatLimit('PRO'), seatLimit('PRO_PLUS'), seatLimit('PRO_MAX')]).toEqual([10, 100, 500, null]);
  });

  it('give a grace of 10%, and at least 2 seats', () => {
    expect([seatGrace(10), seatGrace(100), seatGrace(500), seatGrace(null)]).toEqual([2, 10, 50, 0]);
  });

  it('warn from 80% of the limit', () => {
    expect(seatState(7, 'BASIC').warn).toBe(false);
    expect(seatState(8, 'BASIC')).toMatchObject({ warn: true, overLimit: false, blocked: false, remainingBeforeBlock: 4 });
  });

  it('still allow adding at the limit, inside the grace', () => {
    expect(seatState(10, 'BASIC')).toMatchObject({ overLimit: true, blocked: false, remainingBeforeBlock: 2 });
    expect(canAddSeats(10, 2, 'BASIC')).toBe(true);
    expect(canAddSeats(10, 3, 'BASIC')).toBe(false);
  });

  it('block at limit plus grace, and say so after a downgrade far past it', () => {
    expect(seatState(12, 'BASIC')).toMatchObject({ blocked: true, remainingBeforeBlock: 0 });
    expect(seatState(80, 'BASIC')).toMatchObject({ used: 80, blocked: true, remainingBeforeBlock: 0 });
    expect(canAddSeats(80, 1, 'BASIC')).toBe(false);
  });

  it('never limit Pro Max', () => {
    expect(seatState(5000, 'PRO_MAX')).toEqual({ plan: 'PRO_MAX', limit: null, used: 5000, grace: 0, warn: false, overLimit: false, blocked: false, remainingBeforeBlock: null });
    expect(canAddSeats(5000, 500, 'PRO_MAX')).toBe(true);
  });

  it('explain the refusal and how to fix it', () => {
    const msg = seatLimitMessage(11, 3, 'BASIC');
    expect(msg).toContain('Basic plan includes 10 employees');
    expect(msg).toContain('you can add 1 person more');
    expect(msg).toContain('Upgrade');
    expect(seatLimitMessage(12, 1, 'BASIC')).toContain('can’t add anyone else');
  });
});
