export type PayrollIds = { pan: string; uan: string; esiNumber: string; officeLocationId: string };

interface Props {
  ids: PayrollIds;
  offices: { id: string; name: string }[];
  onChange: (ids: PayrollIds) => void;
  inputCls: string;
}

const LABEL = "mb-1.5 block text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6";

/** PAN, UAN, ESI number and office in the profile edit; the office decides professional tax. */
export function PayrollIdFields({ ids, offices, onChange, inputCls }: Readonly<Props>) {
  const set = (k: keyof PayrollIds, v: string) => onChange({ ...ids, [k]: v });
  return (
    <fieldset className="space-y-3 rounded-xl border border-gray-3 p-4 dark:border-dark-3">
      <legend className="px-1 text-sm font-semibold text-dark dark:text-white">Payroll and tax</legend>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="edit-pan" className={LABEL}>PAN</label>
          <input id="edit-pan" maxLength={10} value={ids.pan} onChange={(e) => set("pan", e.target.value.toUpperCase())} className={inputCls} />
        </div>
        <div>
          <label htmlFor="edit-uan" className={LABEL}>UAN (PF)</label>
          <input id="edit-uan" inputMode="numeric" maxLength={12} value={ids.uan} onChange={(e) => set("uan", e.target.value.replace(/\D/g, ""))} className={inputCls} />
        </div>
        <div>
          <label htmlFor="edit-esi" className={LABEL}>ESI number</label>
          <input id="edit-esi" inputMode="numeric" maxLength={10} value={ids.esiNumber} onChange={(e) => set("esiNumber", e.target.value.replace(/\D/g, ""))} className={inputCls} />
        </div>
        <div>
          <label htmlFor="edit-office" className={LABEL}>Office location</label>
          <select id="edit-office" value={ids.officeLocationId} onChange={(e) => set("officeLocationId", e.target.value)} className={inputCls}>
            <option value="">No office</option>
            {offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs text-dark-5 dark:text-dark-6">
        The office sets professional tax. PAN goes on Form 16; UAN and ESI number on the PF and ESI figures.
      </p>
    </fieldset>
  );
}
