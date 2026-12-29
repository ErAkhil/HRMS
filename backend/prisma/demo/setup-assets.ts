import type { AssetCategory, AssetStatus } from "@prisma/client";
import { addDays, at, demoId, rng, toDate, type Ctx } from "./context";
import { hasPlan, prefixOf, type Person, type SetupOrg } from "./setup-shared";

type Model = { name: string; cost: [number, number] };
const MODELS: Record<"LAPTOP" | "MONITOR" | "PHONE" | "ID_CARD" | "FURNITURE" | "ACCESSORY", Model[]> = {
  LAPTOP: [
    { name: "Dell Latitude 5440", cost: [72_000, 88_000] }, { name: "Lenovo ThinkPad T14 Gen 4", cost: [95_000, 118_000] },
    { name: "Apple MacBook Pro 14 (M3)", cost: [169_000, 199_000] }, { name: "HP EliteBook 840 G10", cost: [98_000, 112_000] },
  ],
  MONITOR: [{ name: "Dell P2422H 24-inch Monitor", cost: [14_000, 17_500] }, { name: "LG 27UL500 27-inch 4K Monitor", cost: [24_000, 28_000] }],
  PHONE: [{ name: "Samsung Galaxy S23", cost: [62_000, 74_000] }, { name: "Apple iPhone 15", cost: [69_000, 79_000] }],
  ID_CARD: [{ name: "RFID access card", cost: [150, 250] }],
  FURNITURE: [{ name: "Featherlite ergonomic chair", cost: [11_000, 14_000] }],
  ACCESSORY: [{ name: "Logitech MX Keys and MX Master 3S set", cost: [17_000, 19_500] }, { name: "Jabra Evolve2 40 headset", cost: [9_000, 11_000] }],
};
const CODES: Record<keyof typeof MODELS, string> = { LAPTOP: "LT", MONITOR: "MN", PHONE: "PH", ID_CARD: "ID", FURNITURE: "FR", ACCESSORY: "AC" };

type AssetRow = {
  id: string; orgId: string; tag: string; name: string; category: AssetCategory; serialNumber: string; status: AssetStatus;
  purchaseDate: Date; cost: number; notes: string | null; assignedToId: string | null; assignedAt: Date | null;
};
type HistoryRow = { id: string; assetId: string; employeeId: string; assignedAt: Date; returnedAt: Date | null; condition: string | null; notes: string | null };

export async function addAssets(ctx: Ctx, s: SetupOrg) {
  if (!hasPlan(s.org, "PRO_PLUS")) return { assets: 0, history: 0 };
  const r = rng(`assets-${s.org.slug}`);
  const prefix = prefixOf(s.org.slug);
  const counters = new Map<string, number>();
  const assets: AssetRow[] = [];
  const history: HistoryRow[] = [];

  const make = (category: keyof typeof MODELS, status: AssetStatus, bought: string, notes: string | null = null) => {
    const n = (counters.get(category) ?? 0) + 1;
    counters.set(category, n);
    const model = r.pick(MODELS[category]);
    const tag = `${prefix}-${CODES[category]}-${String(n).padStart(3, "0")}`;
    const row: AssetRow = {
      id: demoId("asset", s.org.slug, tag), orgId: s.org.id, tag, name: model.name, category, status, notes,
      serialNumber: `${CODES[category]}${r.int(100_000, 999_999)}${String.fromCharCode(65 + r.int(0, 25))}`,
      purchaseDate: toDate(bought), cost: Math.round((model.cost[0] + r.next() * (model.cost[1] - model.cost[0])) / 100) * 100,
      assignedToId: null, assignedAt: null,
    };
    assets.push(row);
    return row;
  };
  const handTo = (a: AssetRow, p: Person, day: string) => {
    const when = at(day > ctx.today ? ctx.today : day, "11:00");
    Object.assign(a, { status: "ASSIGNED", assignedToId: p.id, assignedAt: when });
    history.push({ id: demoId("assetlog", a.id, p.id), assetId: a.id, employeeId: p.id, assignedAt: when, returnedAt: null, condition: null, notes: null });
  };
  const returned = (a: AssetRow, p: Person, from: string, to: string, condition: string) =>
    history.push({ id: demoId("assetlog", a.id, p.id), assetId: a.id, employeeId: p.id, assignedAt: at(from, "11:00"), returnedAt: at(to, "17:00"), condition, notes: null });

  for (const p of s.active) {
    const bought = p.startKey > "2023-01-01" ? addDays(p.startKey, -r.int(3, 20)) : addDays("2023-01-02", r.int(0, 300));
    handTo(make("LAPTOP", "AVAILABLE", bought), p, p.startKey > bought ? p.startKey : bought);
    if (r.chance(0.45)) handTo(make("MONITOR", "AVAILABLE", bought), p, p.startKey > bought ? p.startKey : bought);
    if (p.role === "MANAGER" || p.departmentName === "Sales") handTo(make("PHONE", "AVAILABLE", addDays(bought, 2)), p, p.startKey > bought ? p.startKey : bought);
    if (r.chance(0.5)) handTo(make("ID_CARD", "AVAILABLE", p.startKey), p, p.startKey);
    if (r.chance(0.15)) handTo(make("ACCESSORY", "AVAILABLE", addDays("2026-03-02", r.int(0, 150))), p, addDays("2026-03-02", r.int(150, 200)));
  }
  const leavers = s.people.filter((p) => !p.isActive && p.endDate && p.endDate < ctx.today);
  leavers.forEach((p, i) => {
    const end = p.endDate as string;
    const laptop = make("LAPTOP", "AVAILABLE", addDays(p.startKey, -7));
    if (i === 0 && hasPlan(s.org, "PRO_MAX")) handTo(laptop, p, p.startKey);
    else {
      returned(laptop, p, p.startKey, end, r.pick(["Good", "Good, minor scratches on lid", "Battery drains fast"]));
      if (i === 1) Object.assign(laptop, { status: "IN_REPAIR", notes: "Battery check after return" });
    }
  });
  make("LAPTOP", "AVAILABLE", "2026-11-18", "Spare for new joiners");
  make("LAPTOP", "AVAILABLE", "2026-11-18", "Spare for new joiners");
  make("LAPTOP", "IN_REPAIR", "2023-05-10", "Keyboard replacement with the vendor");
  make("LAPTOP", "RETIRED", "2021-08-16", "End of life; data wiped");
  make("PHONE", "LOST", "2024-02-12", "Reported lost during client travel");
  make("MONITOR", "AVAILABLE", "2025-07-01");
  make("FURNITURE", "AVAILABLE", "2025-01-20");
  const reused = assets.find((x) => x.category === "LAPTOP" && x.assignedAt && x.assignedAt >= toDate("2026-01-01"));
  const previous = leavers[leavers.length - 1];
  if (reused?.assignedAt && previous) {
    const handedOver = reused.assignedAt.toISOString().slice(0, 10);
    const from = previous.startKey > addDays(handedOver, -300) ? previous.startKey : addDays(handedOver, -300);
    if (from < addDays(handedOver, -14)) returned(reused, previous, from, addDays(handedOver, -14), "Good; swapped for a newer model");
  }

  const a = await ctx.db.asset.createMany({ data: assets, skipDuplicates: true });
  const existing = new Set((await ctx.db.asset.findMany({ where: { id: { in: assets.map((x) => x.id) } }, select: { id: true } })).map((x) => x.id));
  const h = await ctx.db.assetAssignment.createMany({ data: history.filter((x) => existing.has(x.assetId)), skipDuplicates: true });
  return { assets: a.count, history: h.count };
}
