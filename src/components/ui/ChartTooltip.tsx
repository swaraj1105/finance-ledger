interface ChartTooltipProps {
  active?: boolean;
  currency?: string;
  label?: string | number;
  payload?: ReadonlyArray<{
    name?: string | number;
    value?: number | string;
    color?: string;
  }>;
}

export function ChartTooltip({
  active,
  currency: explicitCurrency,
  label,
  payload = [],
}: ChartTooltipProps) {
  const defaultCurrency = useDefaultCurrency();
  const currency = explicitCurrency ?? defaultCurrency;
  if (!active || payload.length === 0) return null;

  return (
    <div className="rounded-md border border-hairline bg-surface px-3 py-2 text-xs">
      <p className="mb-1 text-muted">{label}</p>
      {payload.map((item, index) => (
        <p key={`${item.name ?? "value"}-${index}`} className="text-primary">
          <span
            className="mr-2 inline-block size-2 rounded-full"
            style={{ backgroundColor: item.color ?? "var(--accent-primary)" }}
          />
          {item.name}:{" "}
          <span className="tabular-nums lining-nums">
            {typeof item.value === "number" && Number.isFinite(item.value)
              ? formatMinor(BigInt(Math.round(item.value * 100)), currency)
              : item.value}
          </span>
        </p>
      ))}
    </div>
  );
}
import { formatMinor } from "@/lib/finance/money";
import { useDefaultCurrency } from "@/components/ui/Money";

