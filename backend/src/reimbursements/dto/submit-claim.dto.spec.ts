import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SubmitClaimDto } from './submit-claim.dto';
import { UpdateClaimDto } from './update-claim.dto';

const accepted = async (amount: number) =>
  (await validate(plainToInstance(SubmitClaimDto, { category: 'TRAVEL', date: '2026-12-01', description: 'Taxi home', amount }))).length === 0;

describe('SubmitClaimDto', () => {
  it('takes amounts the column can hold', async () => {
    for (const amount of [0.01, 12.5, 99_999_999.99]) expect(await accepted(amount)).toBe(true);
    for (const amount of [0, 0.001, -5, 10.005, 100_000_000]) expect(await accepted(amount)).toBe(false);
  });
});

describe('claim descriptions', () => {
  const ok = async (dto: object) => (await validate(dto)).length === 0;
  it('are capped at 1000 characters when submitting and editing', async () => {
    const base = { category: 'TRAVEL', date: '2026-12-01', amount: 10 };
    expect(await ok(plainToInstance(SubmitClaimDto, { ...base, description: 'x'.repeat(1000) }))).toBe(true);
    expect(await ok(plainToInstance(SubmitClaimDto, { ...base, description: 'x'.repeat(1001) }))).toBe(false);
    expect(await ok(plainToInstance(UpdateClaimDto, { description: 'x'.repeat(1001) }))).toBe(false);
  });
});
