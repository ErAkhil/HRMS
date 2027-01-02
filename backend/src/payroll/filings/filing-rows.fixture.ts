import type { FilingRow } from './filing-common.logic';

/** A run row for the filing specs: no PF, ESI, PT or TDS unless given. */
export const filingRow = (over: Partial<FilingRow> = {}): FilingRow => ({
  employeeId: 'e1', name: 'Ravi Kumar', employeeCode: 'E001', uan: '100000000001', esiNumber: '2200000001', pan: 'ABCDE1234F',
  gross: 0, pfWage: 0, pfEmployee: 0, pfEmployer: 0, eps: 0, esiEmployee: 0, esiEmployer: 0, professionalTax: 0, tds: 0,
  location: null, endDate: null, days: { calendar: 31, employed: 31, paid: 31, ncp: 0 }, ...over,
});
