# Indian statutory payroll: plan and decisions

Status: decisions made 25 Dec 2026; steps 1–5 built 29 Dec 2026 (see README, How payroll works). Still open: the chartered accountant review (decision 6), and filing files (PF ECR, ESI, Form 24Q).

## Why

Buyers in India choose an HR product mainly on payroll compliance. Keka, greytHR, Zoho People and Darwinbox all calculate PF, ESI, professional tax and income tax (TDS), take employees' tax-saving declarations, and produce Form 16. Monja today deducts a flat 10% "tax" and 12% PF of basic (`backend/src/payroll/payroll.logic.ts`). That is fine for a demo, but no Indian company could run payroll on it.

## What would change

| Area | Today | Planned |
|---|---|---|
| Salary structure | Basic, HRA 40% of basic, allowances 10% of basic | Per company structure; basic at least 50% of pay, as the labour codes require |
| PF | 12% of basic, employee only | Employee 12%, employer 12% (3.67% EPF + 8.33% EPS), on basic up to the ₹15,000 wage ceiling unless the company chooses the full basic |
| ESI | None | Employee 0.75%, employer 3.25%, for people earning up to ₹21,000 a month |
| Professional tax | None | Set per office location. Chandigarh first, expected to be "no professional tax"; state slabs (with the higher February deduction where a state has one) added when needed |
| Income tax (TDS) | Flat 10% | Yearly tax under the new or old regime, spread over the remaining months; standard deduction, rebate and 4% cess |
| Declarations | None | Employees declare rent, 80C, 80D and other savings (old regime) and upload proof; HR approves |
| Reports | Payslips | Payslip with employer costs, PF/ESI challan figures, Form 16 Part B, a yearly tax statement |

Every figure above must be checked against the rules for FY 2026-27 before building. Rates, slabs and ceilings change in each Budget and with the labour codes.

## Decisions (owner, 25 Dec 2026)

| # | Question | Decision |
|---|---|---|
| 1 | States for professional tax | **Chandigarh** first. As far as we know Chandigarh, like Delhi, charges no professional tax, so the first version needs a per-location "no professional tax" setting rather than slab tables. Confirm with a chartered accountant; add state slabs later when a customer needs them. |
| 2 | PF wage | **12% on basic up to the ₹15,000 ceiling by default**, with a company setting to use the full basic instead. |
| 3 | Tax regime | **Both regimes, new by default.** Employees may switch once a year before a cut-off. Old-regime employees declare rent, 80C, 80D and other savings and upload proof (using the documents feature); HR approves. |
| 4 | Past months | **Count earlier pay in the projection.** Salary and tax already paid this financial year come from past payslips, or HR enters them for months run elsewhere, so yearly tax is spread over the remaining months. |
| 5 | Rounding | Each deduction rounded to the nearest rupee (common practice). |
| 6 | Who checks it | Still open: a chartered accountant should review the rules and sample payslips before launch. |

## Suggested order

1. Rules engine with tests from worked examples (`payroll/statutory/*.logic.ts`): PF with the ₹15,000 ceiling, ESI, professional tax by location (none for Chandigarh), TDS for both regimes with earlier months counted.
2. Company payroll settings (state per office location, PF wage choice) and employee tax regime.
3. Payslip and run changes: employer costs, new deduction lines, the payroll export.
4. Declarations with proof upload (reuses the new documents feature) and HR approval.
5. Form 16 Part B and yearly statements.

Steps 1–3 are about two weeks of work with tests; 4–5 about another two.
