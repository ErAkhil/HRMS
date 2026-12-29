import { breakdownLines, regimeLabel } from "@/app/(app)/tax/_components/tax-breakdown";
import { deductions, earnings, employerLines, isStatutory, taxBreakdownOf, tdsSpreadLines, totalDeductions, type Line, type PayslipData } from "./payslip-lines";

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export function fmt(val: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
}

const row = (l: Line) => `<tr><td>${escapeHtml(l.label)}</td><td style="text-align:right">${fmt(l.amount)}</td></tr>`;
const total = (label: string, amount: number) => `<tr class="tr"><td>${label}</td><td style="text-align:right">${fmt(amount)}</td></tr>`;

function statutoryHtml(active: PayslipData) {
  if (!isStatutory(active)) return "";
  const employer = `<table style="margin-top:16px"><tr><th>Paid by the employer (not deducted)</th><th style="text-align:right">Amount</th></tr>
${employerLines(active).map(row).join("")}${total("Total cost to company", active.employerCost)}</table>`;
  const breakdown = taxBreakdownOf(active.taxDetail);
  if (!breakdown) return employer;
  const lines = breakdownLines(breakdown)
    .map((l) => (l.kind === "total" ? total(escapeHtml(l.label), l.amount) : row({ label: `${l.kind === "less" ? "Less: " : ""}${l.label}`, amount: l.amount })))
    .join("") + tdsSpreadLines(active.taxDetail, active.taxDeduction).map(row).join("");
  return `${employer}<table style="margin-top:16px"><tr><th>How tax was worked out (projected for the year)</th><th style="text-align:right">Amount</th></tr>${lines}</table>`;
}

export function buildPayslipHtml(active: PayslipData, period: string, orgName: string, employeeName: string) {
  const regime = active.taxRegime ? `<p>Tax regime: ${regimeLabel(active.taxRegime)}</p>` : "";
  return `<!DOCTYPE html><html><head><title>Payslip – ${escapeHtml(period)}</title>
<style>body{font-family:Arial,sans-serif;padding:32px;color:#111}h1{font-size:20px;margin:0}p{margin:4px 0;color:#555;font-size:13px}table{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}th{text-align:left;background:#f3f4f6;padding:8px 10px;font-size:11px;text-transform:uppercase;letter-spacing:.05em}td{padding:8px 10px;border-bottom:1px solid #e5e7eb}.tr{font-weight:700;background:#f9fafb}.net{background:#eff6ff;padding:16px;border-radius:8px;border:2px solid #4f46e5;margin-top:16px;display:flex;justify-content:space-between}.amt{font-size:24px;font-weight:700}@media print{body{padding:16px}}</style></head><body>
<h1>${escapeHtml(orgName)}</h1><p>Payslip · ${escapeHtml(employeeName)}</p><p>${escapeHtml(period)}</p><p>Status: ${escapeHtml(active.payrollRun.status)}</p>${regime}
<table><tr><th>Earnings</th><th style="text-align:right">Amount</th></tr>
${earnings(active).map(row).join("")}${total("Gross Earnings", active.grossPay)}</table>
<table style="margin-top:16px"><tr><th>Deductions</th><th style="text-align:right">Amount</th></tr>
${deductions(active).map(row).join("")}${total("Total Deductions", totalDeductions(active))}</table>
<div class="net"><div><p>Net Pay (Take Home)</p><div class="amt">${fmt(active.netPay)}</div></div><div style="text-align:right"><p>Pay Period</p><p>${escapeHtml(period)}</p></div></div>
${statutoryHtml(active)}
<script>window.onload=()=>{window.print()}</script></body></html>`;
}
