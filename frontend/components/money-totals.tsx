import { formatMoney } from "@/lib/format";
import { preferredFirst, type MoneyTotal } from "@/lib/currency";

/**
 * A total that may span currencies (roadmap 5.4): one line per currency,
 * never added together. The account's own currency comes first. With
 * nothing to show it reads 0.00 in that currency.
 */
export function MoneyTotals({
  totals,
  preferred,
}: {
  totals: MoneyTotal[];
  preferred: string;
}) {
  const list = preferredFirst(totals, preferred);
  if (list.length === 0) return <>{formatMoney(0, preferred)}</>;
  return (
    <>
      {list.map((t) => (
        <span key={t.currency} className="block">
          {formatMoney(t.amount, t.currency)}
        </span>
      ))}
    </>
  );
}
