import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { hash } from '../common/utils/password-hash';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { validatePasswordStrength } from '../common/utils/password-validator';
import { CompanyProvisioner, isValidTimeZone } from '../organizations/company-provisioner.service';
import { AuthService } from './auth.service';
import { refuseOwnerEmail } from './owner-account';
import type { SignupStartDto } from './dto/signup.dto';

export const CODE_TTL_MS = 15 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const MAX_SENDS = 5;
export const RESEND_COOLDOWN_MS = 30 * 1000;
export const TRIAL_DAYS = 14;

/** The same answer whether or not the address can be used, so the form can't tell anyone which emails have accounts. */
export const CODE_SENT = {
  message: 'If this address can be used, we sent a 6-digit code to it.',
  resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
};
const EXPIRED = 'This code has expired or was already used. Request a new one.';
const TOO_MANY = 'Too many wrong codes. Request a new one.';
const TAKEN = 'An account already exists for this email. Sign in instead.';

interface SignupPayload {
  companyName: string;
  firstName: string;
  lastName: string;
  timezone: string | null;
  passwordHash: string;
}

function isPayload(value: Prisma.JsonValue): value is Prisma.JsonObject & SignupPayload {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return ['companyName', 'firstName', 'lastName', 'passwordHash'].every((k) => typeof v[k] === 'string');
}

const normalize = (email: string) => email.trim().toLowerCase();
const requestId = (token: string) => createHash('sha256').update(token).digest('hex');
const newCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0');

@Injectable()
export class SignupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly provisioner: CompanyProvisioner,
    private readonly auth: AuthService,
  ) {}

  async start(dto: SignupStartDto, ip: string | null) {
    const email = normalize(dto.email);
    refuseOwnerEmail(email);
    const strength = validatePasswordStrength(dto.password);
    if (!strength.isValid) throw new BadRequestException({ message: 'Password does not meet strength requirements', errors: strength.errors });
    const timezone = dto.timezone?.trim() || null;
    if (timezone && !isValidTimeZone(timezone)) throw new BadRequestException('Unknown time zone');

    await this.sweep();
    // Given for a taken address too, or its absence would tell which emails have accounts.
    const token = randomBytes(32).toString('base64url');
    // Hashed before the lookup so a taken address doesn't answer faster than a free one.
    const passwordHash = await hash(dto.password, 12);
    const taken = await this.isTaken(email);
    const code = newCode();
    const payload: SignupPayload = { companyName: dto.companyName.trim(), firstName: dto.firstName.trim(), lastName: dto.lastName.trim(), timezone, passwordHash };
    // Stored for a taken address too, with a code nobody is sent, so wrong codes are counted and answered the same.
    // Other requests for this address stay: deleting them would let a stranger cancel someone's sign-up.
    await this.prisma.signupRequest.create({
      data: {
        id: requestId(token), email, codeHash: this.hashCode(email, code), payload: { ...payload },
        expiresAt: new Date(Date.now() + CODE_TTL_MS), ip,
      },
    });
    await (taken ? this.sendExisting(email) : this.sendCode(email, code, payload));
    return { ...CODE_SENT, token };
  }

  async resend(rawEmail: string, token: string) {
    const email = normalize(rawEmail);
    await this.sweep();
    const request = await this.activeRequest(email, token);
    if (!request || request.sends >= MAX_SENDS || !isPayload(request.payload)) return CODE_SENT;
    // Each send restarts the expiry, so expiry minus the lifetime is when the last code went out.
    if (Date.now() < request.expiresAt.getTime() - CODE_TTL_MS + RESEND_COOLDOWN_MS) return CODE_SENT;

    const code = newCode();
    const updated = await this.prisma.signupRequest.updateMany({
      where: { id: request.id, sends: request.sends },
      data: { codeHash: this.hashCode(email, code), attempts: 0, sends: { increment: 1 }, expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });
    if (updated.count) await ((await this.isTaken(email)) ? this.sendExisting(email) : this.sendCode(email, code, request.payload));
    return CODE_SENT;
  }

  async verify(rawEmail: string, token: string, code: string) {
    const email = normalize(rawEmail);
    await this.sweep();
    const request = await this.activeRequest(email, token);
    if (!request || !isPayload(request.payload)) throw new BadRequestException(EXPIRED);
    const payload = request.payload;

    const counted = await this.prisma.signupRequest
      .update({
        where: { id: request.id, attempts: { lt: MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      })
      .catch((err: unknown) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') return null;
        throw err;
      });
    if (!counted) {
      await this.prisma.signupRequest.deleteMany({ where: { id: request.id } });
      throw new BadRequestException(TOO_MANY);
    }
    if (!this.sameCode(request.codeHash, this.hashCode(email, code.trim()))) {
      const left = MAX_ATTEMPTS - counted.attempts;
      if (left <= 0) {
        await this.prisma.signupRequest.deleteMany({ where: { id: request.id } });
        throw new BadRequestException(TOO_MANY);
      }
      throw new BadRequestException(`That code isn't right. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`);
    }

    let created: Awaited<ReturnType<CompanyProvisioner['provision']>>;
    try {
      created = await this.provisioner.provision(
        {
          name: payload.companyName,
          plan: 'PRO_MAX',
          trialDays: TRIAL_DAYS,
          timezone: payload.timezone ?? undefined,
          admin: { email, firstName: payload.firstName, lastName: payload.lastName, passwordHash: payload.passwordHash, mustChangePassword: false, title: 'Administrator' },
        },
        // Deleting the request inside the same transaction makes each code good for one company only.
        async (tx) => {
          const claimed = await tx.signupRequest.deleteMany({ where: { id: request.id } });
          if (!claimed.count) throw new BadRequestException(EXPIRED);
          await tx.signupRequest.deleteMany({ where: { email } });
        },
      );
    } catch (err) {
      if (err instanceof ConflictException) {
        await this.prisma.signupRequest.deleteMany({ where: { email } });
        throw new ConflictException(TAKEN);
      }
      throw err;
    }

    const { org, user, employee } = created;
    return {
      ...(await this.auth.issueTokens(user.id)),
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        orgId: org.id,
        orgName: org.name,
        plan: org.plan,
        employeeId: employee.id,
        name: `${employee.firstName} ${employee.lastName}`,
        avatarUrl: null,
        mustChangePassword: false,
      },
    };
  }

  private async isTaken(email: string) {
    return (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) !== null;
  }

  private activeRequest(email: string, token: string) {
    return this.prisma.signupRequest.findFirst({ where: { id: requestId(token), email, expiresAt: { gt: new Date() } } });
  }

  /** No scheduled job: expired requests are cleared whenever someone uses the form. */
  private sweep() {
    return this.prisma.signupRequest.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }

  /** Keyed with a server secret: a plain hash of a 6-digit code is reversed by trying all million. */
  private hashCode(email: string, code: string) {
    const secret = this.config.get<string>('SIGNUP_CODE_SECRET') ?? this.config.get<string>('JWT_ACCESS_SECRET') ?? '';
    return createHmac('sha256', secret).update(`${email}:${code}`).digest('hex');
  }

  private sameCode(storedHash: string, candidateHash: string) {
    const a = Buffer.from(storedHash, 'hex');
    const b = Buffer.from(candidateHash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private sendExisting(email: string) {
    return this.mail.send({
      orgId: null,
      to: email,
      event: 'signup.existing',
      content: {
        subject: 'You already have a Monja account',
        paragraphs: [
          'Someone, probably you, tried to create a new company on Monja HRMS with this email address. It already has an account, so no new company was created.',
          'Sign in with your existing password, or reset it from the sign-in page if you have forgotten it.',
        ],
        action: { label: 'Sign in', url: `${this.mail.appUrl}/login` },
        footnote: 'If this wasn’t you, you can ignore this email.',
      },
    });
  }

  private sendCode(email: string, code: string, payload: SignupPayload) {
    return this.mail.send({
      orgId: null,
      to: email,
      event: 'signup.code',
      content: {
        // The code is in the subject so it shows in the inbox preview.
        subject: `${code} is your Monja verification code`,
        paragraphs: [
          `Hi ${payload.firstName},`,
          `Enter this code to finish creating ${payload.companyName} on Monja HRMS:`,
          code,
          'The code expires in 15 minutes.',
        ],
        footnote: 'If you didn’t try to sign up, you can ignore this email. No account is created without the code.',
      },
    });
  }
}
