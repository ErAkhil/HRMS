import type { DocumentCategory, LetterKind } from "@prisma/client";
import { sanitizeFileName } from "../../src/documents/documents.logic";
import { fillLetter, letterValues, STARTER_TEMPLATES, unknownPlaceholders } from "../../src/documents/letters.logic";
import { addDays, at, demoId, rng, toDate, type Ctx } from "./context";
import { pdfBytes } from "./setup-pdf";
import { hasPlan, type Person, type SetupOrg } from "./setup-shared";

const MORE_TEMPLATES: { name: string; kind: LetterKind; body: string }[] = [
  {
    name: "Offer letter", kind: "OFFER",
    body: `Dear {{employee.firstName}},

We are pleased to offer you the position of {{employee.title}} in the {{employee.department}} team at {{company.name}}, starting on {{employee.startDate}}.

Your annual gross salary will be {{employee.annualSalary}}. You will report to {{manager.name}}.

Please sign and return a copy of this letter to confirm your acceptance.

Warm regards,
{{issuer.name}}
For {{company.name}}`,
  },
  {
    name: "Appointment letter", kind: "APPOINTMENT",
    body: `Dear {{employee.name}},

Further to your acceptance of our offer, we confirm your appointment as {{employee.title}} with {{company.name}} with effect from {{employee.startDate}}. Your employee code is {{employee.code}}.

You will be on probation for six months, during which either side may end the employment with 15 days' notice.

We look forward to a long association.

{{issuer.name}}
For {{company.name}}`,
  },
  {
    name: "Address proof letter", kind: "CUSTOM",
    body: `TO WHOM IT MAY CONCERN

This is to confirm that {{employee.name}} (Employee code: {{employee.code}}) is working with {{company.name}} as {{employee.title}} since {{employee.startDate}}.

This letter is issued on {{today}} at the request of the employee for opening a bank account.

{{issuer.name}}
For {{company.name}}`,
  },
];

export async function addLetters(ctx: Ctx, s: SetupOrg) {
  if (!hasPlan(s.org, "PRO")) return { templates: 0, letters: 0 };
  const r = rng(`letters-${s.org.slug}`);
  const templates = [...STARTER_TEMPLATES, ...MORE_TEMPLATES].filter((t) => !unknownPlaceholders(t.body).length).map((t, i) => ({ ...t, id: demoId("lt", s.org.slug, i) }));
  const t = await ctx.db.letterTemplate.createMany({
    data: templates.map((x, i) => ({ ...x, orgId: s.org.id, createdAt: at(addDays("2026-09-10", i), "11:30") })),
    skipDuplicates: true,
  });
  const byKind = (kind: LetterKind) => templates.find((x) => x.kind === kind);
  const issue = (p: Person, kind: LetterKind, day: string) => {
    const tpl = byKind(kind);
    if (!tpl) return [];
    const body = fillLetter(tpl.body, letterValues({
      employee: {
        firstName: p.firstName, lastName: p.lastName, employeeCode: p.code, title: p.title, startDate: p.startDate,
        endDate: p.endDate ? toDate(p.endDate) : null, salary: p.salary, department: p.departmentName ? { name: p.departmentName } : null, manager: p.manager,
      },
      companyName: s.org.name, issuerName: s.hrName, today: toDate(day),
    }));
    return [{ id: demoId("letter", p.id, kind), orgId: s.org.id, employeeId: p.id, templateId: tpl.id, kind, title: tpl.name, body, issuedBy: s.hrUserId, issuedAt: at(day, "15:30") }];
  };
  const leavers = s.people.filter((p) => !p.isActive && p.endDate && p.endDate < ctx.today);
  const joiners = s.active.filter((p) => p.startKey >= addDays(ctx.today, -75));
  const settled = s.active.filter((p) => p.startKey < "2026-01-01" && p.role === "EMPLOYEE");
  const data = [
    ...leavers.flatMap((p) => [...issue(p, "RELIEVING", p.endDate as string), ...issue(p, "EXPERIENCE", p.endDate as string)]),
    ...joiners.flatMap((p) => [...issue(p, "OFFER", addDays(p.startKey, -21)), ...issue(p, "APPOINTMENT", p.startKey)]),
    ...r.some(settled, 3).flatMap((p) => issue(p, "SALARY_CERTIFICATE", addDays(ctx.today, -r.int(1, 50)))),
    ...r.some(settled, 1).flatMap((p) => issue(p, "CUSTOM", addDays(ctx.today, -r.int(1, 20)))),
  ];
  // Everyone signs in to find at least their appointment letter; same ids as above, so nobody gets one twice.
  const everyone = rng(`letters-all-${s.org.slug}`);
  data.push(...s.active.flatMap((p) => [
    ...issue(p, "APPOINTMENT", p.startKey),
    ...(p.startKey < "2026-01-01" ? issue(p, "SALARY_CERTIFICATE", addDays(ctx.today, -everyone.int(5, 80))) : []),
  ]));
  const l = await ctx.db.issuedLetter.createMany({ data, skipDuplicates: true });
  return { templates: t.count, letters: l.count };
}

const COMPANY_DOCS = [
  { key: "handbook", name: "Employee Handbook 2026", lines: ["Working hours, conduct, leave and benefits.", "Read with the leave and travel policies."] },
  { key: "leave", name: "Leave Policy", lines: ["Annual 24 days, sick 12 days, casual 6 days a year.", "Apply in Monja; your manager approves."] },
  { key: "posh", name: "Prevention of Sexual Harassment (POSH) Policy", lines: ["Internal Committee contacts and how to raise a complaint.", "Every complaint is handled in confidence."] },
  { key: "travel", name: "Travel and Expense Policy", lines: ["Book travel 7 days ahead where possible.", "Submit claims with receipts within 30 days."] },
];

const PERSONAL_DOCS: { key: string; category: DocumentCategory; name: string; chance: number }[] = [
  { key: "aadhaar", category: "ID_PROOF", name: "Aadhaar card", chance: 0.8 },
  { key: "pan", category: "ID_PROOF", name: "PAN card", chance: 0.6 },
  { key: "degree", category: "EDUCATION", name: "Degree certificate", chance: 0.5 },
  { key: "cheque", category: "BANK", name: "Cancelled cheque", chance: 0.45 },
  { key: "rent", category: "ADDRESS_PROOF", name: "Rent agreement", chance: 0.25 },
  { key: "relieving", category: "EXPERIENCE", name: "Previous employer relieving letter", chance: 0.3 },
];

export async function addDocuments(ctx: Ctx, s: SetupOrg) {
  if (!hasPlan(s.org, "PRO")) return 0;
  const r = rng(`docs-${s.org.slug}`);
  const file = (title: string, lines: string[]) => {
    const bytes = new Uint8Array(pdfBytes(title, lines));
    return { mimeType: "application/pdf", size: bytes.length, data: bytes, fileName: sanitizeFileName(title, "application/pdf") };
  };
  const company = COMPANY_DOCS.map((d, i) => ({
    id: demoId("doc", s.org.slug, d.key), orgId: s.org.id, employeeId: null, category: "POLICY" as const, name: d.name,
    ...file(`${s.org.name} - ${d.name}`, d.lines), uploadedBy: s.hrUserId, verifiedAt: null, verifiedBy: null, createdAt: at(addDays("2026-09-05", i * 3), "12:00"),
  }));
  const personal = s.active.flatMap((p) => PERSONAL_DOCS.filter((d) => r.chance(d.chance)).map((d) => {
    const recent = p.startKey >= addDays(ctx.today, -75);
    const uploaded = recent ? addDays(p.startKey, r.int(0, 5)) : addDays("2026-09-01", r.int(0, 110));
    const verified = !recent && r.chance(0.75) ? addDays(uploaded, r.int(1, 6)) : null;
    const day = uploaded > ctx.today ? ctx.today : uploaded;
    return {
      id: demoId("doc", p.id, d.key), orgId: s.org.id, employeeId: p.id, category: d.category, name: d.name,
      ...file(`${d.name} - ${p.name}`, [`Employee: ${p.name} (${p.code})`, `Uploaded for ${s.org.name} HR records.`]),
      uploadedBy: r.chance(0.8) ? p.userId : s.hrUserId, createdAt: at(day, "11:00"),
      verifiedAt: verified && verified <= ctx.today ? at(verified, "16:00") : null, verifiedBy: verified && verified <= ctx.today ? s.hrUserId : null,
    };
  }));
  const { count } = await ctx.db.employeeDocument.createMany({ data: [...company, ...personal], skipDuplicates: true });
  return count;
}
