import { JwtService } from '@nestjs/jwt';
import { trackCaller } from './caller-tracker';

const ip = '10.0.0.1';
const SECRET = 'test-access-secret';
const jwt = new JwtService();
const token = (sub: string, secret = SECRET, expiresIn: number = 60) => `Bearer ${jwt.sign({ sub }, { secret, expiresIn })}`;

describe('trackCaller', () => {
  const previous = process.env.JWT_ACCESS_SECRET;
  beforeAll(() => { process.env.JWT_ACCESS_SECRET = SECRET; });
  afterAll(() => { process.env.JWT_ACCESS_SECRET = previous; });

  it('counts sign-ins per account, whatever the case or spacing', () => {
    const a = trackCaller({ ip, body: { email: 'A@x.test ' } });
    expect(a).toBe(trackCaller({ ip: '10.0.0.2', body: { email: 'a@x.test' } }));
    expect(a).not.toBe(trackCaller({ ip, body: { email: 'b@x.test' } }));
  });

  it('counts signed-in requests per session, ignoring the body', () => {
    const t1 = token('u1');
    const one = trackCaller({ ip, headers: { authorization: t1 }, body: { email: 'a@x.test' } });
    expect(one).toMatch(/^session:/);
    expect(one).toBe(trackCaller({ ip, headers: { authorization: t1 }, body: { email: 'b@x.test' } }));
    expect(one).not.toBe(trackCaller({ ip, headers: { authorization: token('u2') } }));
  });

  it('ignores made-up, foreign or expired tokens, so a sign-in still counts against the account', () => {
    const byEmail = trackCaller({ ip, body: { email: 'a@x.test' } });
    for (const authorization of ['Bearer x1', 'Bearer x2', token('u1', 'other-secret'), token('u1', SECRET, -10), 'Basic abc']) {
      expect(trackCaller({ ip, headers: { authorization }, body: { email: 'a@x.test' } })).toBe(byEmail);
    }
    expect(trackCaller({ ip, headers: { authorization: 'Bearer x3' } })).toBe('ip:10.0.0.1');
  });

  it('counts a password attempt against its account even with a genuine token', () => {
    const byEmail = trackCaller({ ip, body: { email: 'victim@x.test', password: 'guess' } });
    expect(trackCaller({ ip, headers: { authorization: token('u1') }, body: { email: 'Victim@x.test', password: 'g2' } })).toBe(byEmail);
    expect(trackCaller({ ip, headers: { authorization: token('u9') }, body: { email: 'victim@x.test', password: 'g3' } })).toBe(byEmail);
  });

  it('never exposes tokens or emails in the key', () => {
    expect(trackCaller({ ip, body: { refreshToken: 'secret-token' } })).not.toContain('secret-token');
  });

  it.each([undefined, null, 'text', {}, { email: 5 }, { email: '' }])('falls back to the address for body %p', (body) => {
    expect(trackCaller({ ip, body })).toBe('ip:10.0.0.1');
  });
});
