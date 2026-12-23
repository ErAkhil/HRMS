import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  areaLabel, cleanOptional, duplicateSince, firstName, isHoneypotFilled, maskEmail, maskName, normalizeEmail,
} from './careers.logic';
import { CreateIntroductionDto } from './dto/careers.dto';
import { applicantGreeting, teamNotification } from './careers-mail';

const valid = {
  name: '  Asha Rao ',
  email: 'Asha@Example.com',
  area: 'ENGINEERING',
  intro: 'I build reliable backend systems and would love to help Monja grow its platform team.',
  consent: true,
};

function errors(body: Record<string, unknown>) {
  return validateSync(plainToInstance(CreateIntroductionDto, body)).map((e) => e.property);
}

describe('careers logic', () => {
  it('normalizes emails and optional text', () => {
    expect(normalizeEmail('  Asha@Example.COM ')).toBe('asha@example.com');
    expect(cleanOptional('  ')).toBeNull();
    expect(cleanOptional(undefined)).toBeNull();
    expect(cleanOptional(' Pune ')).toBe('Pune');
  });

  it('treats any honeypot text as a bot', () => {
    expect(isHoneypotFilled(undefined)).toBe(false);
    expect(isHoneypotFilled('   ')).toBe(false);
    expect(isHoneypotFilled('https://spam.example')).toBe(true);
  });

  it('looks back 30 days for duplicates', () => {
    const now = new Date('2026-12-23T10:00:00Z');
    expect(duplicateSince(now).toISOString()).toBe('2026-11-23T10:00:00.000Z');
  });

  it('greets by first name and labels areas', () => {
    expect(firstName('  Asha  Rao')).toBe('Asha');
    expect(firstName('   ')).toBe('there');
    expect(areaLabel('CUSTOMER_SUCCESS')).toBe('Customer success');
    expect(areaLabel('UNKNOWN')).toBe('UNKNOWN');
  });
});

describe('masking for the audit log', () => {
  it('keeps only first letters and the email domain', () => {
    expect(maskEmail('john.doe@example.com')).toBe('j***@example.com');
    expect(maskEmail('broken')).toBe('***');
    expect(maskName(' Asha  Rao ')).toBe('A*** R***');
    expect(maskName('  ')).toBe('***');
  });
});

describe('CreateIntroductionDto', () => {
  it('accepts a complete introduction and trims it', () => {
    const dto = plainToInstance(CreateIntroductionDto, { ...valid, linkedinUrl: ' https://linkedin.com/in/asha ', phone: '' });
    expect(validateSync(dto)).toEqual([]);
    expect(dto.name).toBe('Asha Rao');
    expect(dto.linkedinUrl).toBe('https://linkedin.com/in/asha');
    expect(dto.phone).toBeUndefined();
  });

  it('requires consent to be true', () => {
    expect(errors({ ...valid, consent: false })).toContain('consent');
    expect(errors({ ...valid, consent: undefined })).toContain('consent');
  });

  it('enforces the introduction length', () => {
    expect(errors({ ...valid, intro: 'Too short' })).toContain('intro');
    expect(errors({ ...valid, intro: 'x'.repeat(2001) })).toContain('intro');
    expect(errors({ ...valid, intro: ` ${'x'.repeat(49)} ` })).toContain('intro');
  });

  it('rejects unknown areas, non-http URLs and bad experience', () => {
    expect(errors({ ...valid, area: 'ASTRONAUT' })).toContain('area');
    expect(errors({ ...valid, portfolioUrl: 'javascript:alert(1)' })).toContain('portfolioUrl');
    expect(errors({ ...valid, linkedinUrl: 'linkedin.com/in/asha' })).toContain('linkedinUrl');
    expect(errors({ ...valid, experienceYears: -1 })).toContain('experienceYears');
    expect(errors({ ...valid, experienceYears: 61 })).toContain('experienceYears');
    expect(errors({ ...valid, email: 'nope' })).toContain('email');
  });
});

describe('careers mail', () => {
  const data = {
    id: 'i1', name: 'Asha Rao', email: 'asha@example.com', phone: null, area: 'ENGINEERING', roleTitle: 'Backend engineer',
    experienceYears: 4, location: 'Pune', linkedinUrl: null, portfolioUrl: null, intro: 'Hello there',
  };

  it('thanks the applicant by first name without promising a job', () => {
    const mail = applicantGreeting(data, 'https://monja.app');
    expect(mail.subject).toContain('Asha');
    const text = mail.paragraphs.join(' ');
    expect(text).toContain('Backend engineer (Engineering)');
    expect(text).toContain('step by step');
    expect(text).not.toMatch(/guarantee|within \d/i);
    expect(mail.action?.url).toBe('https://monja.app/about');
  });

  it('gives the team every detail and a portal link', () => {
    const mail = teamNotification(data, 'https://monja.app');
    expect(mail.paragraphs).toEqual(expect.arrayContaining(['Email: asha@example.com', 'Phone: —', 'Years of experience: 4', 'Hello there']));
    expect(mail.action?.url).toBe('https://monja.app/admin/talent?id=i1');
  });
});
