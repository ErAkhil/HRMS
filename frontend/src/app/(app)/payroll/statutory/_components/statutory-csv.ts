import type { RunStatutory } from "@/lib/actions/payroll-statutory";

const HEADERS = [
  "Employee code", "Name", "PAN", "UAN", "ESI number", "Gross", "PF wage", "PF employee", "PF employer (EPF)",
  "EPS", "ESI employee", "ESI employer", "Professional tax", "TDS",
];

/** Quotes every cell, and stops a cell from starting a spreadsheet formula. */
function cell(value: string | number | null): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text) && typeof value === "string") text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function statutoryCsv(figures: RunStatutory): string {
  const lines = figures.rows.map((r) => [
    r.employeeCode, r.name, r.pan, r.uan, r.esiNumber, r.gross, r.pfWage, r.pfEmployee, r.pfEmployer,
    r.eps, r.esiEmployee, r.esiEmployer, r.professionalTax, r.tds,
  ].map(cell).join(","));
  // A BOM so Excel reads the names as UTF-8.
  return `\uFEFF${[HEADERS.map(cell).join(","), ...lines].join("\r\n")}\r\n`;
}

export function downloadCsv(fileName: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
