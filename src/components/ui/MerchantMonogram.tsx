interface MerchantMonogramProps {
  name: string;
  className?: string;
}

export function MerchantMonogram({
  name,
  className = "",
}: MerchantMonogramProps) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const monogram =
    words.length > 1
      ? `${words[0][0]}${words[1][0]}`
      : (words[0] ?? "??").slice(0, 2);

  return (
    <span
      aria-hidden="true"
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-hairline bg-subtle text-xs font-medium uppercase text-secondary ${className}`}
    >
      {monogram}
    </span>
  );
}
