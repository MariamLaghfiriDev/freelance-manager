const lines = [
  { task: "Discovery call & brief", project: "Atlas Café website", qty: "2 h", amount: 90 },
  { task: "Homepage design", project: "Atlas Café website", qty: "6 h", amount: 270 },
  { task: "Menu page build", project: "Atlas Café website", qty: "8 h", amount: 360 },
  { task: "Domain & hosting", project: "Expense, re-billed", qty: "1", amount: 35 },
];
const total = lines.reduce((s, l) => s + l.amount, 0);
const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2 });

/**
 * The hero: an invoice assembling itself from tracked work.
 * Pure CSS animation (see globals.css), disabled for reduced motion.
 */
export function InvoiceHero() {
  return (
    <figure
      className="relative mx-auto w-full max-w-[460px] rotate-[1.2deg] rounded-[3px] bg-paper p-7 shadow-[0_1px_0_var(--color-rule),0_24px_48px_-24px_rgba(27,37,80,0.35)] sm:p-9"
      aria-label={`Example invoice INV-2026-014 for Atlas Café, total ${fmt(total)} dollars, paid`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-2xl font-bold">Invoice</p>
          <p className="num text-sm text-ink-soft">INV-2026-014</p>
        </div>
        <div className="text-right text-sm text-ink-soft">
          <p className="font-medium text-ink">Atlas Café</p>
          <p>Due 15 Dec 2026</p>
        </div>
      </div>

      <table className="mt-7 w-full text-left text-sm">
        <thead>
          <tr className="border-b-2 border-ink text-ink-soft">
            <th className="pb-2 font-medium">Work</th>
            <th className="pb-2 text-right font-medium">Qty</th>
            <th className="pb-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr
              key={l.task}
              className="invoice-line border-b border-rule"
              style={{ "--i": i } as React.CSSProperties}
            >
              <td className="py-2.5 pr-2">
                <span className="block font-medium">{l.task}</span>
                <span className="block text-xs text-ink-soft">{l.project}</span>
              </td>
              <td className="num py-2.5 text-right text-ink-soft">{l.qty}</td>
              <td className="num py-2.5 text-right">{fmt(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 flex items-baseline justify-between">
        <span className="text-sm text-ink-soft">Total</span>
        <span className="relative font-display text-3xl font-bold num">
          <span
            className="invoice-total-mark absolute inset-x-[-4px] bottom-1 h-3 bg-mark/80"
            aria-hidden="true"
          />
          <span className="relative">${fmt(total)}</span>
        </span>
      </div>

      <div
        className="invoice-stamp pointer-events-none absolute bottom-7 left-[30%] rounded-md bg-paper/70 border-[3px] border-paid px-3 py-1 font-display text-2xl font-extrabold tracking-wide text-paid"
        aria-hidden="true"
      >
        Paid
      </div>
    </figure>
  );
}
