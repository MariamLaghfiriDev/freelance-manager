import { formatMoney } from "@/lib/format";
import { DEFAULT_CURRENCY } from "@/lib/currency";

const lines = [
  { task: "Discovery call & brief", note: "Atlas Café website · 2 h", amount: 90 },
  { task: "Homepage design", note: "Atlas Café website · 6 h", amount: 270 },
  { task: "Menu page build", note: "Atlas Café website · 8 h", amount: 360 },
  { task: "Domain & hosting", note: "Expense, re-billed", amount: 35 },
];
const total = lines.reduce((s, l) => s + l.amount, 0);
const amount = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2 });

/**
 * The hero: an invoice assembling itself from tracked work.
 * Pure CSS animation (see globals.css), disabled for reduced motion.
 */
export function InvoiceHero() {
  return (
    <figure
      className="relative mx-auto w-full max-w-[470px] rotate-[1.2deg] rounded-[4px] bg-paper px-7 pt-7 pb-[84px] shadow-[0_1px_0_var(--color-rule),0_30px_60px_-30px_rgba(27,37,80,0.45)] sm:p-9"
      aria-label={`Example invoice INV-2026-014 for Atlas Café, total ${formatMoney(total, DEFAULT_CURRENCY)}, paid`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-[26px] font-bold leading-tight">Invoice</p>
          <p className="num text-sm text-ink-soft">INV-2026-014</p>
        </div>
        <div className="text-right text-sm text-ink-soft">
          <p className="font-semibold text-ink">Atlas Café</p>
          <p>Due 15 Dec 2026</p>
        </div>
      </div>

      <ul className="mt-7 border-t-2 border-ink text-sm">
        {lines.map((l, i) => (
          <li
            key={l.task}
            className="invoice-line flex items-center justify-between gap-3 border-b border-rule py-2.5"
            style={{ "--i": i } as React.CSSProperties}
          >
            <span>
              <span className="block font-semibold">{l.task}</span>
              <span className="block text-xs text-ink-soft">{l.note}</span>
            </span>
            <span className="num shrink-0">{amount(l.amount)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex items-baseline justify-between gap-3">
        <span className="text-sm text-ink-soft">Total</span>
        <span className="num relative font-display text-[32px] font-extrabold">
          <span
            className="invoice-total-mark absolute inset-x-[-4px] bottom-1 h-3 bg-mark/85"
            aria-hidden="true"
          />
          <span className="relative">{formatMoney(total, DEFAULT_CURRENCY)}</span>
        </span>
      </div>

      <div
        className="invoice-stamp pointer-events-none absolute bottom-6 left-[10%] rounded-[7px] border-[3px] border-paid bg-paper/75 px-3 py-0.5 font-display text-2xl font-extrabold text-paid sm:left-[18%]"
        aria-hidden="true"
      >
        Paid
      </div>
    </figure>
  );
}
