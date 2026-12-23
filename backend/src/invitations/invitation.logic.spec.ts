import { hashToken, invitationMail, invitationStatus, newToken, skipReason } from './invitation.logic';

const NOW = new Date('2026-12-23T10:00:00Z');
const later = new Date('2026-12-30T10:00:00Z');
const earlier = new Date('2026-12-22T10:00:00Z');

describe('invitation tokens', () => {
  it('are long, random and stored only as a hash', () => {
    const token = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newToken()).not.toBe(token);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).not.toContain(token);
    expect(hashToken(token)).toBe(hashToken(token));
  });
});

describe('invitationStatus', () => {
  it.each([
    [null, 'none'],
    [{ acceptedAt: earlier, revokedAt: null, expiresAt: earlier }, 'accepted'],
    [{ acceptedAt: null, revokedAt: earlier, expiresAt: later }, 'none'],
    [{ acceptedAt: null, revokedAt: null, expiresAt: earlier }, 'expired'],
    [{ acceptedAt: null, revokedAt: null, expiresAt: later }, 'pending'],
  ] as const)('%o is %s', (inv, status) => {
    expect(invitationStatus(inv, NOW)).toBe(status);
  });
});

describe('skipReason', () => {
  const base = { isActive: true, lastLoginAt: null, isOwner: false };
  it('lets in someone active who never signed in', () => expect(skipReason(base)).toBeNull());
  it('never invites the owner', () => expect(skipReason({ ...base, isOwner: true })).toBe('owner'));
  it('skips inactive people', () => expect(skipReason({ ...base, isActive: false })).toBe('inactive'));
  it('skips people who already signed in, whose password the link would replace', () => {
    expect(skipReason({ ...base, lastLoginAt: earlier })).toBe('signed_in');
  });
});

describe('invitationMail', () => {
  it('names the inviter and company, links the token and gives the expiry date', () => {
    const mail = invitationMail({ firstName: 'Asha', inviterName: 'Neha Kapoor', companyName: 'Acme', url: 'http://app/invite/abc', expiresAt: later, timeZone: 'Asia/Kolkata' });
    expect(mail.subject).toBe('Neha Kapoor invited you to join Acme on Monja');
    expect(mail.action).toEqual({ label: 'Accept invitation', url: 'http://app/invite/abc' });
    expect(mail.footnote).toContain('30 December 2026');
  });
});
