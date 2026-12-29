import type { DeclarationStatus, TaxSection } from "@prisma/client";
import type { rng } from "./context";

type Rng = ReturnType<typeof rng>;

/** Made-up TANs in the real shape (4 letters, 5 digits, 1 letter); the first three letters are the TDS circle's city. */
export const TANS: Record<string, string> = {
  monja: "DELM04417E", infosys: "BLRI01209F", unikove: "DELU06623L", netsmartz: "PTLN03381D", ibm: "BLRI04403L",
  "vayu-logistics": "RTKV07315K", "kalpa-health": "PNEK09054P",
};

/**
 * Professional tax by the state in the office address. Only Karnataka and Maharashtra are charged in the demo; states
 * such as Punjab, West Bengal and Tamil Nadu (half-yearly) levy it too, but the demo leaves them at 0 for HR to set.
 * CA to confirm the amounts.
 */
export const STATES: { name: string; match: string; ptMonthly: number; ptFebruary: number | null }[] = [
  { name: "Karnataka", match: "Karnataka", ptMonthly: 200, ptFebruary: null },
  { name: "Maharashtra", match: "Maharashtra", ptMonthly: 200, ptFebruary: 300 },
  { name: "Uttar Pradesh", match: "Uttar Pradesh", ptMonthly: 0, ptFebruary: null },
  { name: "Haryana", match: "Haryana", ptMonthly: 0, ptFebruary: null },
  { name: "Punjab", match: "Punjab", ptMonthly: 0, ptFebruary: null },
  { name: "Chandigarh", match: "Chandigarh", ptMonthly: 0, ptFebruary: null },
  { name: "Delhi", match: "Delhi", ptMonthly: 0, ptFebruary: null },
  { name: "Rajasthan", match: "Rajasthan", ptMonthly: 0, ptFebruary: null },
  { name: "Tamil Nadu", match: "Tamil Nadu", ptMonthly: 0, ptFebruary: null },
  { name: "West Bengal", match: "West Bengal", ptMonthly: 0, ptFebruary: null },
];

/**
 * Which office people are paid from, by office name. Most companies sit in states without professional tax; Infosys
 * staff are in Karnataka, Kalpa in Maharashtra, and Vayu's logistics team works from its Maharashtra warehouse.
 */
export const HOME_OFFICE: Record<string, (p: { departmentName: string | null }, r: Rng) => string> = {
  monja: () => "Headquarters",
  infosys: (_, r) => (r.chance(0.25) ? "Mysuru Development Centre" : "Electronic City Campus"),
  unikove: () => "Head Office",
  netsmartz: (_, r) => (r.chance(0.4) ? "Chandigarh IT Park" : "Mohali Office"),
  ibm: () => "Gurugram Cyber City",
  "vayu-logistics": (p) => (p.departmentName === "Logistics" ? "Bhiwandi Warehouse" : "Head Office"),
  "kalpa-health": () => "Pune Office",
};

/** Company payroll settings that differ from the defaults; every other paying company gets a default row. */
export const SETTINGS: Record<string, { pfFullBasic?: boolean; basicPercent?: number }> = {
  ibm: { pfFullBasic: true },
  // Logistics pays basic at half of gross, which brings the warehouse and fleet staff under the ESI ceiling.
  "vayu-logistics": { basicPercent: 50 },
};

/** The five named demo accounts and the regime each picked. */
export const NAMED_REGIMES: Record<string, "OLD" | "NEW"> = {
  "akhil@monja.com": "OLD", "jyotika@infosys.com": "OLD", "neha.kapoor@unikove.com": "OLD",
  "arvind.pillai@infosys.com": "OLD", "divya.srinivasan@infosys.com": "NEW",
};

type SectionSpec = { section: TaxSection; chance: number; amounts: number[]; descriptions: string[]; proof: string };

export const SECTIONS: SectionSpec[] = [
  {
    section: "SEC_80C", chance: 0.85, amounts: [60_000, 90_000, 120_000, 150_000, 150_000, 180_000], proof: "80C investment proof",
    descriptions: ["PPF and ELSS mutual funds", "LIC premium and children's tuition fees", "ELSS mutual funds", "PPF contribution", "Sukanya Samriddhi and LIC premium"],
  },
  { section: "RENT_HRA", chance: 0.55, amounts: [], proof: "Rent receipts and agreement", descriptions: ["Rent for a 2BHK flat", "Rent for a shared flat", "Rent for a 1BHK flat"] },
  {
    section: "SEC_80D", chance: 0.5, amounts: [18_000, 25_000, 32_000, 50_000, 75_000], proof: "Health insurance premium receipt",
    descriptions: ["Health insurance for self and family", "Health insurance for parents (senior citizens)", "Family floater premium"],
  },
  { section: "HOME_LOAN_24B", chance: 0.2, amounts: [120_000, 165_000, 200_000, 240_000], proof: "Home loan interest certificate", descriptions: ["Interest on home loan, SBI", "Interest on home loan, HDFC Bank", "Interest on home loan, ICICI Bank"] },
  { section: "NPS_80CCD1B", chance: 0.25, amounts: [24_000, 36_000, 50_000], proof: "NPS contribution statement", descriptions: ["NPS Tier I voluntary contribution"] },
  { section: "EDUCATION_LOAN_80E", chance: 0.1, amounts: [42_000, 68_000, 95_000], proof: "Education loan interest certificate", descriptions: ["Interest on education loan (MBA)", "Interest on education loan (M.Tech)"] },
  { section: "DONATION_80G", chance: 0.15, amounts: [5_000, 10_000, 21_000], proof: "Donation receipt", descriptions: ["Donation to PM CARES Fund", "Donation to Akshaya Patra Foundation", "Donation to CRY"] },
  { section: "OTHER", chance: 0.05, amounts: [8_000, 10_000], proof: "Bank interest certificate", descriptions: ["Interest on savings account (80TTA)"] },
];

export const REJECT_NOTES = [
  "Proof not attached. Please upload the receipt and declare again.",
  "The proof is in someone else's name.",
  "The receipts do not add up to the amount declared.",
  "The receipt is dated outside this financial year.",
];

export const PARTIAL_NOTE = "Approved as per the proof submitted.";

export type DeclStatus = DeclarationStatus;

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const letter = (r: Rng) => UPPER[r.int(0, UPPER.length - 1)];

/** A made-up PAN in the real shape: 3 letters, P for a person, the surname's initial, 4 digits, 1 letter. */
export function fakePan(r: Rng, surname: string) {
  const initial = /^[A-Za-z]/.test(surname) ? surname[0].toUpperCase() : "X";
  return `${letter(r)}${letter(r)}${letter(r)}P${initial}${r.int(1000, 9999)}${letter(r)}`;
}

/** 12 digits, starting with 10 like real UANs. */
export const fakeUan = (r: Rng) => `10${String(r.int(0, 9_999_999_999)).padStart(10, "0")}`;

/** ESI insurance numbers are 10 digits. */
export const fakeEsi = (r: Rng) => `${r.int(11, 69)}${String(r.int(0, 99_999_999)).padStart(8, "0")}`;
