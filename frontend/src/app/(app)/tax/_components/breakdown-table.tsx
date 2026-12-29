import { rupees, type TaxBreakdown } from "@/lib/actions/tax-types";
import { breakdownLines } from "./tax-breakdown";

/** Gross salary down to the year's tax, one line per step. */
export function BreakdownTable({ breakdown }: Readonly<{ breakdown: TaxBreakdown }>) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {breakdownLines(breakdown).map((line, i) => (
          <tr key={`${line.label}-${i}`} className={line.kind === "total" ? "thead-row" : "tr-body"}>
            <td className={`px-3 py-1.5 ${line.kind === "total" ? "font-semibold text-dark dark:text-white" : "text-dark-5 dark:text-dark-6"}`}>
              {line.kind === "less" ? "Less: " : line.kind === "add" ? "Add: " : ""}
              {line.label}
            </td>
            <td className={`px-3 py-1.5 text-right ${line.kind === "total" ? "font-semibold text-dark dark:text-white" : "text-dark dark:text-white"}`}>
              {line.kind === "less" ? "−" : ""}
              {rupees(line.amount)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
