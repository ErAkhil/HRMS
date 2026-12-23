import { allowedMoves, canMove, commentRefusal, resolvedAtAfter } from './helpdesk.logic';

const raiser = { isHr: false, isRaiser: true };
const hr = { isHr: true, isRaiser: false };
const stranger = { isHr: false, isRaiser: false };

describe('ticket status moves', () => {
  it('lets the raiser close a live ticket or reopen a resolved one, nothing else', () => {
    expect(allowedMoves('OPEN', raiser)).toEqual(['CLOSED']);
    expect(allowedMoves('WAITING', raiser)).toEqual(['CLOSED']);
    expect(allowedMoves('RESOLVED', raiser)).toEqual(['OPEN', 'CLOSED']);
    expect(allowedMoves('CLOSED', raiser)).toEqual([]);
    expect(canMove('OPEN', 'RESOLVED', raiser)).toBe(false);
    expect(canMove('OPEN', 'IN_PROGRESS', raiser)).toBe(false);
  });

  it('lets HR work a ticket through every stage and reopen a closed one', () => {
    expect(canMove('OPEN', 'IN_PROGRESS', hr)).toBe(true);
    expect(canMove('IN_PROGRESS', 'WAITING', hr)).toBe(true);
    expect(canMove('WAITING', 'RESOLVED', hr)).toBe(true);
    expect(canMove('RESOLVED', 'CLOSED', hr)).toBe(true);
    expect(canMove('CLOSED', 'OPEN', hr)).toBe(true);
    expect(canMove('RESOLVED', 'IN_PROGRESS', hr)).toBe(false);
    expect(canMove('OPEN', 'OPEN', hr)).toBe(false);
  });

  it('gives HR who raised the ticket both sets of moves', () => {
    expect(allowedMoves('RESOLVED', { isHr: true, isRaiser: true }).sort()).toEqual(['CLOSED', 'OPEN']);
  });

  it('gives nobody else any move', () => {
    expect(allowedMoves('OPEN', stranger)).toEqual([]);
  });
});

describe('resolvedAtAfter', () => {
  const now = new Date('2026-12-23T10:00:00Z');
  const earlier = new Date('2026-12-20T10:00:00Z');

  it('stamps on RESOLVED, keeps on CLOSED, clears on reopening', () => {
    expect(resolvedAtAfter('RESOLVED', null, now)).toBe(now);
    expect(resolvedAtAfter('CLOSED', earlier, now)).toBe(earlier);
    expect(resolvedAtAfter('OPEN', earlier, now)).toBeNull();
    expect(resolvedAtAfter('IN_PROGRESS', earlier, now)).toBeNull();
  });
});

describe('commentRefusal', () => {
  it('keeps internal notes for HR', () => {
    expect(commentRefusal('OPEN', raiser, true)).toMatch(/Only HR/);
    expect(commentRefusal('OPEN', hr, true)).toBeNull();
  });

  it('stops the raiser commenting on a closed ticket, not HR', () => {
    expect(commentRefusal('CLOSED', raiser, false)).toMatch(/closed/);
    expect(commentRefusal('CLOSED', hr, false)).toBeNull();
    expect(commentRefusal('RESOLVED', raiser, false)).toBeNull();
  });
});
