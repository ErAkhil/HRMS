import { isRealCutoff, settingsFrom } from './payroll-settings.logic';

describe('payroll settings', () => {
  it('gives the defaults when a company has saved none', () => {
    expect(settingsFrom(null)).toEqual({
      pfFullBasic: false, pfWageCeiling: 15_000, esiEnabled: true, esiWageCeiling: 21_000, basicPercent: null, hraPercent: 40, regimeCutoff: '04-30',
    });
  });

  it('keeps only the settings fields of a stored row', () => {
    const row = { orgId: 'o1', updatedAt: new Date(), pfFullBasic: true, pfWageCeiling: 25_000, esiEnabled: false, esiWageCeiling: 21_000, basicPercent: 50, hraPercent: 50, regimeCutoff: '05-31' };
    expect(settingsFrom(row)).toEqual({ pfFullBasic: true, pfWageCeiling: 25_000, esiEnabled: false, esiWageCeiling: 21_000, basicPercent: 50, hraPercent: 50, regimeCutoff: '05-31' });
  });

  it('accepts only days that exist every year', () => {
    expect(isRealCutoff('04-30')).toBe(true);
    expect(isRealCutoff('02-28')).toBe(true);
    expect(isRealCutoff('02-29')).toBe(false);
    expect(isRealCutoff('04-31')).toBe(false);
  });
});
