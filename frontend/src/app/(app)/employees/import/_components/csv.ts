import type { ImportField, ImportRowInput } from "@/lib/actions/employees";

export const MAX_ROWS = 2000;
export const MAX_BYTES = 5 * 1024 * 1024;

const COLUMNS: { field: ImportField; header: string; aliases: string[] }[] = [
  { field: "firstName", header: "firstName", aliases: ["firstname", "first", "givenname"] },
  { field: "lastName", header: "lastName", aliases: ["lastname", "last", "surname", "familyname"] },
  { field: "email", header: "email", aliases: ["email", "workemail", "emailaddress"] },
  { field: "role", header: "role", aliases: ["role", "systemrole"] },
  { field: "title", header: "title", aliases: ["title", "jobtitle", "designation"] },
  { field: "department", header: "department", aliases: ["department", "dept"] },
  { field: "managerEmail", header: "managerEmail", aliases: ["manageremail", "manager", "reportsto"] },
  { field: "joinDate", header: "joinDate", aliases: ["joindate", "startdate", "dateofjoining", "joiningdate"] },
  { field: "annualSalary", header: "annualSalary", aliases: ["annualsalary", "salary", "annualgross"] },
  { field: "phone", header: "phone", aliases: ["phone", "mobile", "phonenumber"] },
];

export const TEMPLATE = [
  COLUMNS.map((c) => c.header).join(","),
  "Priya,Sharma,priya.sharma@yourcompany.com,MANAGER,Engineering Manager,Engineering,,2026-01-05,2400000,+91 98765 43210",
  "Rahul,Verma,rahul.verma@yourcompany.com,EMPLOYEE,Software Engineer,Engineering,priya.sharma@yourcompany.com,2026-01-12,1200000,",
].join("\r\n") + "\r\n";

/**
 * Splits CSV text into rows of cells: commas between cells, double quotes around cells that hold commas, quotes or
 * line breaks (a quote inside is written twice), and any of CRLF, LF or CR between rows.
 */
export function parseCsv(input: string): string[][] {
  const text = input.startsWith("\uFEFF") ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

const normalize = (header: string) => header.toLowerCase().replace(/[^a-z]/g, "");

export type ReadResult =
  | { ok: true; rows: ImportRowInput[]; ignored: string[] }
  | { ok: false; error: string };

/** Turns CSV text into import rows by header name, so columns may come in any order. */
export function readEmployeeCsv(text: string): ReadResult {
  const [header, ...body] = parseCsv(text);
  if (!header) return { ok: false, error: "The file is empty." };
  const fields = header.map((h) => COLUMNS.find((c) => c.aliases.includes(normalize(h)))?.field ?? null);
  const missing = (["firstName", "email"] as const).filter((f) => !fields.includes(f));
  if (missing.length) return { ok: false, error: `The first line must name the columns, including ${missing.join(" and ")}. Download the template to see the layout.` };

  const rows = body
    .filter((cells) => cells.some((c) => c.trim() !== ""))
    .map((cells) => {
      const row: ImportRowInput = {};
      fields.forEach((field, i) => { if (field && cells[i]?.trim()) row[field] = cells[i].trim(); });
      return row;
    });
  if (rows.length === 0) return { ok: false, error: "The file has a header but no people." };
  if (rows.length > MAX_ROWS) return { ok: false, error: `The file has ${rows.length.toLocaleString()} people; the most in one import is ${MAX_ROWS.toLocaleString()}.` };
  return { ok: true, rows, ignored: header.filter((_, i) => fields[i] === null && header[i].trim() !== "") };
}
