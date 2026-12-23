import { extractIp } from './extract-ip';

const from = (headers: Record<string, string>) => extractIp({ ip: '10.0.0.1', headers });

describe('extractIp', () => {
  const before = process.env.INTERNAL_API_KEY;
  beforeEach(() => { process.env.INTERNAL_API_KEY = 'shared-key'; });
  afterEach(() => { if (before === undefined) delete process.env.INTERNAL_API_KEY; else process.env.INTERNAL_API_KEY = before; });

  it('uses the address passed on by our own web server', () => {
    expect(from({ 'x-internal-key': 'shared-key', 'x-client-ip': '203.0.113.7' })).toBe('203.0.113.7');
  });

  it.each([
    [{ 'x-client-ip': '203.0.113.7' }],
    [{ 'x-internal-key': 'guess', 'x-client-ip': '203.0.113.7' }],
    [{ 'x-internal-key': 'shared-key', 'x-client-ip': 'not an address' }],
    [{ 'x-forwarded-for': '203.0.113.7' }],
  ])('ignores an address nobody vouches for: %j', (headers) => {
    expect(from(headers)).toBe('10.0.0.1');
  });

  it('trusts no passed-on address when no key is configured', () => {
    delete process.env.INTERNAL_API_KEY;
    expect(from({ 'x-internal-key': '', 'x-client-ip': '203.0.113.7' })).toBe('10.0.0.1');
  });
});
