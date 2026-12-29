import { DEFAULT_SETTINGS, type StatutorySettings } from './statutory/contributions.logic';

export const DEFAULT_REGIME_CUTOFF = '04-30';

export type PayrollSettingsRow = StatutorySettings & { regimeCutoff: string };

/** A company's settings, or the defaults when it has never saved any. */
export function settingsFrom(row: PayrollSettingsRow | null): PayrollSettingsRow {
  if (!row) return { ...DEFAULT_SETTINGS, regimeCutoff: DEFAULT_REGIME_CUTOFF };
  const { pfFullBasic, pfWageCeiling, esiEnabled, esiWageCeiling, basicPercent, hraPercent, regimeCutoff } = row;
  return { pfFullBasic, pfWageCeiling, esiEnabled, esiWageCeiling, basicPercent, hraPercent, regimeCutoff };
}

/** MM-DD must exist in every year; 02-29 does not. */
export function isRealCutoff(mmdd: string): boolean {
  const [month, day] = mmdd.split('-').map(Number);
  const date = new Date(Date.UTC(2027, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
