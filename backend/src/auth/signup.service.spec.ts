import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { MailService } from '../mail/mail.service';
import type { CompanyProvisioner } from '../organizations/company-provisioner.service';
import type { AuthService } from './auth.service';
import { CODE_SENT, CODE_TTL_MS, MAX_ATTEMPTS, SignupService } from './signup.service';

jest.mock('../common/utils/password-hash', () => ({ hash: jest.fn().mockResolvedValue('bcrypt-hash') }));

type Row = { id: string; email: string; codeHash: string; payload: unknown; attempts: number; sends: number; expiresAt: Date };

const START = { companyName: 'Acme', firstName: 'Asha', lastName: 'Rao', email: 'Asha@Acme.com', password: 'Str0ng!Passw0rd' };
const ANSWER = { ...CODE_SENT, token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as unknown };
const requestIdOf = (token: string) => createHash('sha256').update(token).digest('hex');
const other = (code: string) => (code === '123456' ? '654321' : '123456');

function setup({ taken = false } = {}) {
  let rows: Row[] = [];
  const find = (id?: string) => rows.find((r) => r.id === id);
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(taken ? { id: 'u0' } : null) },
    signupRequest: {
      deleteMany: jest.fn(({ where }: { where: { id?: string; email?: string; expiresAt?: unknown } }) => {
        const kept = rows.filter((r) => where.expiresAt || (r.id !== where.id && r.email !== where.email));
        const count = rows.length - kept.length;
        rows = kept;
        return Promise.resolve({ count });
      }),
      create: jest.fn(({ data }: { data: Omit<Row, 'attempts' | 'sends'> }) => {
        const row = { attempts: 0, sends: 1, ...data };
        rows.push(row);
        return Promise.resolve(row);
      }),
      findFirst: jest.fn(({ where }: { where: { id: string; email: string } }) => {
        const row = find(where.id);
        return Promise.resolve(row && row.email === where.email && row.expiresAt > new Date() ? { ...row } : null);
      }),
      updateMany: jest.fn(({ where, data }: { where: { id: string; sends: number }; data: { codeHash: string; expiresAt: Date } }) => {
        const row = find(where.id);
        if (row?.sends !== where.sends) return Promise.resolve({ count: 0 });
        Object.assign(row, { codeHash: data.codeHash, attempts: 0, sends: row.sends + 1, expiresAt: data.expiresAt });
        return Promise.resolve({ count: 1 });
      }),
      update: jest.fn(({ where }: { where: { id: string; attempts: { lt: number } } }) => {
        const row = find(where.id);
        if (!row || row.attempts >= where.attempts.lt) {
          return Promise.reject(new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: 'test' }));
        }
        row.attempts += 1;
        return Promise.resolve({ attempts: row.attempts });
      }),
    },
  };
  const mail = { send: jest.fn().mockResolvedValue(null), appUrl: 'http://app' };
  const config = { get: jest.fn((key: string) => (key === 'JWT_ACCESS_SECRET' ? 'secret' : undefined)) };
  const provisioner = {
    provision: jest.fn(async (_input: unknown, claim?: (tx: unknown) => Promise<void>) => {
      if (claim) await claim({ signupRequest: prisma.signupRequest });
      return {
        org: { id: 'o1', name: 'Acme', plan: 'PRO_MAX' },
        user: { id: 'u1', email: 'asha@acme.com', role: 'HR_ADMIN' },
        employee: { id: 'e1', firstName: 'Asha', lastName: 'Rao' },
      };
    }),
  };
  const auth = { issueTokens: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r' }) };
  const service = new SignupService(
    prisma as unknown as PrismaService,
    mail as unknown as MailService,
    config as unknown as ConfigService,
    provisioner as unknown as CompanyProvisioner,
    auth as unknown as AuthService,
  );
  const sentCode = () => (mail.send.mock.calls as [{ content: { subject: string } }][]).at(-1)![0].content.subject.slice(0, 6);
  return { service, prisma, mail, provisioner, sentCode, row: (token?: string) => (token ? find(requestIdOf(token)) : rows[0]) };
}

describe('SignupService.start', () => {
  it('stores a hashed code and the hashed password, and emails the code', async () => {
    const { service, mail, sentCode, row } = setup();
    await expect(service.start(START, '1.2.3.4')).resolves.toEqual(ANSWER);
    const code = sentCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ orgId: null, to: 'asha@acme.com', event: 'signup.code' }));
    const stored = row()!;
    expect(stored.email).toBe('asha@acme.com');
    expect(stored.codeHash).not.toContain(code);
    expect(JSON.stringify(stored.payload)).not.toContain(START.password);
    expect(stored.payload).toMatchObject({ companyName: 'Acme', passwordHash: 'bcrypt-hash' });
    expect(stored.expiresAt.getTime() - Date.now()).toBeGreaterThan(CODE_TTL_MS - 5000);
  });

  it('answers the same for an address that already has an account, and emails no code', async () => {
    const { service, mail } = setup({ taken: true });
    await expect(service.start(START, null)).resolves.toEqual(ANSWER);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ event: 'signup.existing' }));
  });

  it('refuses the owner’s address, weak passwords and unknown time zones', async () => {
    const { service, prisma } = setup();
    await expect(service.start({ ...START, email: 'Admin@Monja.com' }, null)).rejects.toThrow('reserved for the platform owner');
    await expect(service.start({ ...START, password: 'password123' }, null)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.start({ ...START, timezone: 'Mars/Base' }, null)).rejects.toThrow('Unknown time zone');
    expect(prisma.signupRequest.create).not.toHaveBeenCalled();
  });

  it('clears expired requests', async () => {
    const { service, prisma } = setup();
    await service.start(START, null);
    expect(prisma.signupRequest.deleteMany).toHaveBeenCalledWith({ where: { expiresAt: { lt: expect.any(Date) as unknown } } });
  });
});

describe('SignupService.verify', () => {
  it('creates a PRO_MAX trial company with the right code and returns a session', async () => {
    const { service, provisioner, sentCode, row } = setup();
    const { token } = await service.start(START, null);
    const result = await service.verify('ASHA@acme.com', token, sentCode());
    expect(provisioner.provision).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Acme', plan: 'PRO_MAX', trialDays: 14,
        admin: expect.objectContaining({ email: 'asha@acme.com', passwordHash: 'bcrypt-hash', mustChangePassword: false }) as unknown,
      }),
      expect.any(Function),
    );
    expect(result).toMatchObject({ accessToken: 'a', user: { orgId: 'o1', plan: 'PRO_MAX', employeeId: 'e1', mustChangePassword: false } });
    expect(row()).toBeUndefined();
  });

  it('refuses a wrong code and counts it', async () => {
    const { service, provisioner, sentCode, row } = setup();
    const { token } = await service.start(START, null);
    await expect(service.verify(START.email, token, other(sentCode()))).rejects.toThrow(`${MAX_ATTEMPTS - 1} attempts left`);
    expect(row()!.attempts).toBe(1);
    expect(provisioner.provision).not.toHaveBeenCalled();
  });

  it('counts attempts left from its own increment, so wrong codes sent together each see a different count', async () => {
    const { service, sentCode } = setup();
    const { token } = await service.start(START, null);
    const wrong = other(sentCode());
    const results = await Promise.allSettled([service.verify(START.email, token, wrong), service.verify(START.email, token, wrong)]);
    const messages = results.map((r) => (r.status === 'rejected' ? (r.reason as Error).message : '')).sort((a, b) => a.localeCompare(b));
    expect(messages).toEqual([`That code isn't right. ${MAX_ATTEMPTS - 2} attempts left.`, `That code isn't right. ${MAX_ATTEMPTS - 1} attempts left.`]);
  });

  it('drops the request after the last allowed wrong code, so even the right one then fails', async () => {
    const { service, sentCode } = setup();
    const { token } = await service.start(START, null);
    const code = sentCode();
    for (let i = 1; i < MAX_ATTEMPTS; i++) await expect(service.verify(START.email, token, other(code))).rejects.toThrow('left');
    await expect(service.verify(START.email, token, other(code))).rejects.toThrow('Too many wrong codes');
    await expect(service.verify(START.email, token, code)).rejects.toThrow('expired');
  });

  it('refuses an expired code', async () => {
    const { service, sentCode, row, provisioner } = setup();
    const { token } = await service.start(START, null);
    row()!.expiresAt = new Date(Date.now() - 1000);
    await expect(service.verify(START.email, token, sentCode())).rejects.toThrow('expired');
    expect(provisioner.provision).not.toHaveBeenCalled();
  });

  it('refuses a code that was already used', async () => {
    const { service, sentCode } = setup();
    const { token } = await service.start(START, null);
    const code = sentCode();
    await service.verify(START.email, token, code);
    await expect(service.verify(START.email, token, code)).rejects.toThrow('expired or was already used');
  });

  it('refuses when a parallel verification already claimed the request', async () => {
    const { service, sentCode, prisma } = setup();
    const { token } = await service.start(START, null);
    const code = sentCode();
    prisma.signupRequest.deleteMany.mockImplementationOnce(() => Promise.resolve({ count: 0 })).mockImplementationOnce(() => Promise.resolve({ count: 0 }));
    await expect(service.verify(START.email, token, code)).rejects.toThrow('already used');
  });

  it('refuses when the address got an account after the code was sent', async () => {
    const { service, sentCode, provisioner, row } = setup();
    const { token } = await service.start(START, null);
    provisioner.provision.mockRejectedValueOnce(new ConflictException('An account already exists for this email'));
    await expect(service.verify(START.email, token, sentCode())).rejects.toThrow('Sign in instead');
    expect(row()).toBeUndefined();
  });
});

describe('SignupService.resend', () => {
  it('waits for the cool-down, then sends a new code that replaces the old one', async () => {
    const { service, mail, sentCode, row } = setup();
    const { token } = await service.start(START, null);
    const first = sentCode();
    await expect(service.resend(START.email, token)).resolves.toEqual(CODE_SENT);
    expect(mail.send).toHaveBeenCalledTimes(1);

    Object.assign(row()!, { expiresAt: new Date(Date.now() + CODE_TTL_MS - 60_000), attempts: 3 });
    await service.resend(START.email, token);
    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(row()).toMatchObject({ sends: 2, attempts: 0 });
    const second = sentCode();
    if (second !== first) await expect(service.verify(START.email, token, first)).rejects.toThrow('left');
    await expect(service.verify(START.email, token, second)).resolves.toMatchObject({ accessToken: 'a' });
  });

  it('answers the same when there is nothing to resend', async () => {
    const { service, mail } = setup();
    await expect(service.resend('nobody@acme.com', 'x'.repeat(43))).resolves.toEqual(CODE_SENT);
    expect(mail.send).not.toHaveBeenCalled();
  });
});

describe('an address that already has an account', () => {
  it('gets the same answers to wrong codes as a free one, up to the last', async () => {
    const answers = async (taken: boolean) => {
      const { service, provisioner, row } = setup({ taken });
      const { token } = await service.start(START, null);
      // A code can't be guessed by luck here.
      row(token)!.codeHash = '00'.repeat(32);
      const messages: string[] = [];
      for (let i = 0; i <= MAX_ATTEMPTS; i++) {
        await service.verify(START.email, token, '123456').catch((err: Error) => messages.push(err.message));
      }
      expect(provisioner.provision).not.toHaveBeenCalled();
      return messages;
    };
    const free = await answers(false);
    expect(free).toHaveLength(MAX_ATTEMPTS + 1);
    expect(await answers(true)).toEqual(free);
  });

  it('is never emailed a code by a resend either', async () => {
    const { service, mail, row } = setup({ taken: true });
    const { token } = await service.start(START, null);
    row(token)!.expiresAt = new Date(Date.now() + CODE_TTL_MS - 60_000);
    await expect(service.resend(START.email, token)).resolves.toEqual(CODE_SENT);
    expect((mail.send.mock.calls as [{ event: string }][]).map(([m]) => m.event)).toEqual(['signup.existing', 'signup.existing']);
  });
});

describe('two sign-ups for the same address', () => {
  it('a stranger starting one neither cancels nor replaces the first', async () => {
    const { service, provisioner, sentCode } = setup();
    const mine = await service.start(START, null);
    const code = sentCode();
    const theirs = await service.start({ ...START, companyName: 'Stranger', password: 'An0ther!Passw0rd' }, null);
    expect(theirs.token).not.toBe(mine.token);
    await service.verify(START.email, mine.token, code);
    expect(provisioner.provision).toHaveBeenCalledWith(expect.objectContaining({ name: 'Acme' }), expect.any(Function));
  });

  it('a code only works with the token of its own request, and a wrong token uses up no attempts', async () => {
    const { service, provisioner, sentCode, row } = setup();
    const { token } = await service.start(START, null);
    const code = sentCode();
    for (let i = 0; i <= MAX_ATTEMPTS; i++) await expect(service.verify(START.email, 'x'.repeat(43), code)).rejects.toThrow('expired');
    expect(provisioner.provision).not.toHaveBeenCalled();
    expect(row(token)!.attempts).toBe(0);
  });

  it('only the holder of the token can have the code sent again', async () => {
    const { service, mail, row } = setup();
    const { token } = await service.start(START, null);
    row(token)!.expiresAt = new Date(Date.now() + CODE_TTL_MS - 60_000);
    await expect(service.resend(START.email, 'x'.repeat(43))).resolves.toEqual(CODE_SENT);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(row(token)!.sends).toBe(1);
  });

  it('finishing one clears the others, whose address is now taken', async () => {
    const { service, sentCode, row } = setup();
    const first = await service.start(START, null);
    const second = await service.start(START, null);
    await service.verify(START.email, second.token, sentCode());
    expect(row(first.token)).toBeUndefined();
  });
});
