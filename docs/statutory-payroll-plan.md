# Indian statutory payroll: plan and decisions

Status: not started. Nothing here changes pay until the owner agrees to the decisions below.

## Why

Buyers in India choose an HR product mainly on payroll compliance. Keka, greytHR, Zoho People and Darwinbox all calculate PF, ESI, professional tax and income tax (TDS), take employees' tax-saving declarations, and produce Form 16. Monja today deducts a flat 10% "tax" and 12% PF of basic (`backend/src/payroll/payroll.logic.ts`). That is fine for a demo, but no Indian company could run payroll on it.

## What would change

| Area | Today | Planned |
|---|---|---|
| Salary structure | Basic, HRA 40% of basic, allowances 10% of basic | Per company structure; basic at least 50% of pay, as the labour codes require |
| PF | 12% of basic, employee only | Employee 12%, employer 12% (3.67% EPF + 8.33% EPS), on basic up to the ₹15,000 wage ceiling unless the company chooses the full basic |
| ESI | None | Employee 0.75%, employer 3.25%, for people earning up to ₹21,000 a month |
| Professional tax | None | Monthly slab by the employee's work state (for example Karnataka, Maharashtra), with the higher February deduction where a state has one |
| Income tax (TDS) | Flat 10% | Yearly tax under the new or old regime, spread over the remaining months; standard deduction, rebate and 4% cess |
| Declarations | None | Employees declare rent, 80C, 80D and other savings (old regime) and upload proof; HR approves |
| Reports | Payslips | Payslip with employer costs, PF/ESI challan figures, Form 16 Part B, a yearly tax statement |

Every figure above must be checked against the rules for FY 2026-27 before building. Rates, slabs and ceilings change in each Budget and with the labour codes.

## Decisions for the owner

1. **States.** Which states do your customers' employees work in? Professional tax differs by state. Suggest starting with Karnataka, Maharashtra, Tamil Nadu, Telangana, West Bengal and Delhi (no PT).
2. **PF wage.** Cap PF at the ₹15,000 ceiling by default, with a company setting to use the full basic?
3. **Regime.** Default each employee to the new regime, letting them switch once a year before a cut-off?
4. **Declarations.** Build tax-saving declarations and proof upload in the first version, or new-regime-only first (no declarations needed)?
5. **Past months.** Start fresh from the next run, or recalculate this financial year's earlier months for the tax projection?
6. **Rounding.** Round each deduction to the nearest rupee (common practice)?
7. **Who checks it.** A chartered accountant should review the rules and a sample of payslips before launch. Who will do that?

## Suggested order

1. Rules engine with tests from worked examples (`payroll/statutory/*.logic.ts`): PF, ESI, PT by state, TDS for both regimes.
2. Company payroll settings (state per office location, PF wage choice) and employee tax regime.
3. Payslip and run changes: employer costs, new deduction lines, the payroll export.
4. Declarations with proof upload (reuses the new documents feature) and HR approval.
5. Form 16 Part B and yearly statements.

Steps 1–3 are about two weeks of work with tests; 4–5 about another two.
