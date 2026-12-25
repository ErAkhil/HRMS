import { accessDecision, eligibleDeciders, type AccessInput } from './approval-access.logic';

const base: AccessInput = {
  userId: 'hr', isAdmin: true, requesterUserId: 'w', requesterActive: true, current: null, chained: false,
  legacy: ['boss', 'hr'], admins: ['hr'], priorDeciders: [], complete: true,
};

describe('accessDecision', () => {
  it('refuses everyone for an inactive requester', () => {
    expect(accessDecision({ ...base, requesterActive: false })).toEqual({ canDecide: false, reason: 'inactive' });
  });

  it('allows self-approval only to a lone admin, and only with the full list of admins', () => {
    const own = { ...base, userId: 'w', requesterUserId: 'w', legacy: [], admins: ['w'] };
    expect(accessDecision(own).canDecide).toBe(true);
    expect(accessDecision({ ...own, complete: false })).toEqual({ canDecide: false, reason: 'own' });
    expect(accessDecision({ ...own, admins: ['w', 'hr'], legacy: ['hr'] })).toEqual({ canDecide: false, reason: 'own' });
  });

  it('keeps a named level for the named person while they can approve', () => {
    const named = { ...base, chained: true, current: { kind: 'USER' as const, base: ['dir'], all: ['dir', 'stand'] } };
    expect(accessDecision(named)).toEqual({ canDecide: false, reason: 'named' });
    expect(accessDecision({ ...named, userId: 'stand', isAdmin: false }).canDecide).toBe(true);
    expect(accessDecision({ ...named, current: { kind: 'USER', base: [], all: [] } }).canDecide).toBe(true);
  });

  it('lets HR decide manager and role levels', () => {
    expect(eligibleDeciders({ ...base, chained: true, current: { kind: 'MANAGER', base: ['boss'], all: ['boss'] } })).toEqual(['boss', 'hr']);
  });

  it('refuses a second level to an earlier decider unless nobody else can decide it', () => {
    const second = { ...base, chained: true, priorDeciders: ['hr'], current: { kind: 'ROLE' as const, base: ['hr', 'hr2'], all: ['hr', 'hr2'] }, admins: ['hr', 'hr2'] };
    expect(accessDecision(second)).toEqual({ canDecide: false, reason: 'decided-earlier' });
    expect(accessDecision({ ...second, current: { kind: 'ROLE', base: ['hr'], all: ['hr'] }, admins: ['hr'] }).canDecide).toBe(true);
  });
});
