import { toKey, type DayKey } from '../../leave/leave-dates';
import { monthStart } from './filing-common.logic';

type Money = number | { toString(): string };

export type ChallanRow = {
  id: string; month: number; year: number; bsrCode: string; depositDate: Date; challanSerial: string;
  tax: Money; interest: Money; fee: Money;
};

export type TdsChallan = {
  id: string; month: number; year: number; bsrCode: string; depositDate: DayKey; challanSerial: string;
  tax: number; interest: number; fee: number;
};

export function toChallan(row: ChallanRow): TdsChallan {
  return {
    id: row.id, month: row.month, year: row.year, bsrCode: row.bsrCode, depositDate: toKey(row.depositDate),
    challanSerial: row.challanSerial, tax: Number(row.tax), interest: Number(row.interest), fee: Number(row.fee),
  };
}

/** TDS on a month's salary is deposited after it is deducted, so not before that month starts, and never in the future. */
export function depositDateProblem(depositDate: DayKey, year: number, month: number, today: DayKey): string | null {
  if (depositDate < monthStart(year, month)) return `The deposit date cannot be before ${monthStart(year, month)}, the start of the salary month`;
  if (depositDate > today) return 'The deposit date cannot be in the future';
  return null;
}
