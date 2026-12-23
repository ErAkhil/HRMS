import { trackCaller } from './caller-tracker';

const ip = '10.0.0.1';

describe('trackCaller', () => {
  it('counts sign-ins per account, whatever the case or spacing', () => {
    const a = trackCaller({ ip, body: { email: 'A@x.test ' } });
    expect(a).toBe(trackCaller({ ip: '10.0.0.2', body: { email: 'a@x.test' } }));
    expect(a).not.toBe(trackCaller({ ip, body: { email: 'b@x.test' } }));
  });

  it('counts signed-in requests per session, ignoring the body', () => {
    const one = trackCaller({ ip, headers: { authorization: 'Bearer 1' }, body: { email: 'a@x.test' } });
    expect(one).toBe(trackCaller({ ip, headers: { authorization: 'Bearer 1' }, body: { email: 'b@x.test' } }));
    expect(one).not.toBe(trackCaller({ ip, headers: { authorization: 'Bearer 2' } }));
  });

  it('never exposes tokens or emails in the key', () => {
    expect(trackCaller({ ip, body: { refreshToken: 'secret-token' } })).not.toContain('secret-token');
  });

  it.each([undefined, null, 'text', {}, { email: 5 }, { email: '' }])('falls back to the address for body %p', (body) => {
    expect(trackCaller({ ip, body })).toBe('ip:10.0.0.1');
  });
});
