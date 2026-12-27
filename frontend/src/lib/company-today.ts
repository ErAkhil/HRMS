import { getOrgSettings } from "@/lib/actions/org-settings";
import { orElse } from "@/lib/or-else";

export type ZonedDay = {
  /** YYYY-MM-DD */
  iso: string;
  year: number;
  /** 1 to 12 */
  month: number;
  day: number;
};

/** The calendar day at `now` in a time zone, not on the web server's clock. An unknown zone counts as UTC. */
export function dayInZone(timeZone: string, now = new Date()): ZonedDay {
  let iso: string;
  try {
    iso = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    iso = now.toISOString().slice(0, 10);
  }
  const [year, month, day] = iso.split("-").map(Number);
  return { iso, year, month, day };
}

/** Today in the company's time zone, as the backend applies its rules. Falls back to UTC if the settings don't load. */
export async function companyToday(now = new Date()): Promise<ZonedDay> {
  const org = await getOrgSettings().catch(orElse(null));
  return dayInZone(org?.timezone ?? "UTC", now);
}
