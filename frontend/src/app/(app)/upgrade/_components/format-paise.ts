/** Paise as rupees, e.g. 249900 -> "₹2,499". Plain module so server and client components can both use it. */
export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
