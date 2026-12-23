import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SubmitClaimDto } from './submit-claim.dto';

const accepted = async (amount: number) =>
  (await validate(plainToInstance(SubmitClaimDto, { category: 'TRAVEL', date: '2026-12-01', description: 'Taxi home', amount }))).length === 0;

describe('SubmitClaimDto', () => {
  it('takes amounts the column can hold', async () => {
    for (const amount of [0.01, 12.5, 99_999_999.99]) expect(await accepted(amount)).toBe(true);
    for (const amount of [0, 0.001, -5, 10.005, 100_000_000]) expect(await accepted(amount)).toBe(false);
  });
});
