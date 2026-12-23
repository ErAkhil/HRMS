import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import type { MailService } from '../mail/mail.service';
import type { CompanyProvisioner } from '../organizations/company-provisioner.service';
import type { AuthService } from './auth.service';
import { SignupService } from './signup.service';
import { refuseOwnerEmail } from './owner-account';

describe('refuseOwnerEmail', () => {
  it.each(['akhil@monja.com', ' Akhil@Monja.com ', 'admin@monja.com', 'admin@unikove.com', ' Admin@Monja.com '])('refuses %s', (email) => {
    expect(() => refuseOwnerEmail(email)).toThrow(BadRequestException);
  });

  it('lets every other address through', () => {
    expect(() => refuseOwnerEmail('admin@apex.com')).not.toThrow();
  });
});

describe('public sign-up', () => {
  it('cannot take the owner’s address', async () => {
    const prisma = { user: { findUnique: jest.fn() }, signupRequest: { create: jest.fn() } };
    const service = new SignupService(prisma as unknown as PrismaService, {} as MailService, {} as ConfigService, {} as CompanyProvisioner, {} as AuthService);
    const data = { companyName: 'X', email: 'ADMIN@monja.com', password: 'Str0ng!Passw0rd', firstName: 'A', lastName: 'B' };
    await expect(service.start(data, null)).rejects.toThrow('reserved for the platform owner');
    expect(prisma.signupRequest.create).not.toHaveBeenCalled();
  });
});
