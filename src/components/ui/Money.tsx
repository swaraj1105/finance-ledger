import { formatMinor } from "@/lib/finance/money";

interface MoneyProps {
  amountMinor: bigint;
  currency?: string;
  locale?: string;
  fractionDigits?: number;
  className?: string;
}

export function Money({
  amountMinor,
  currency = "USD",
  locale = "en-US",
  fractionDigits = 2,
  className = "",
}: MoneyProps) {
  return (
    <span className={`tabular-nums lining-nums ${className}`}>
      {formatMinor(amountMinor, currency, locale, fractionDigits)}
    </span>
  );
}
