import type { PrismaService } from '../prisma/prisma.service';
import { companyToday, monthStartOf, nextMonthStartOf } from './company-today';

describe('companyToday', () => {
  it('is the company\'s calendar day, not the server\'s', async () => {
    const prisma = { organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) } } as unknown as PrismaService;
    // 19:00 UTC on 31 Dec is already 1 Jan in India.
    await expect(companyToday(prisma, 'o1', new Date('2026-12-31T19:00:00Z'))).resolves.toEqual({ today: '2027-01-01', timezone: 'Asia/Kolkata' });
  });

  it('finds the month around a day', () => {
    expect(monthStartOf('2027-01-31')).toBe('2027-01-01');
    expect(nextMonthStartOf('2027-01-31')).toBe('2027-02-01');
    expect(nextMonthStartOf('2026-12-01')).toBe('2027-01-01');
  });
});
