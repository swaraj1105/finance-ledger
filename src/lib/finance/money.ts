import { currencyLocale } from "./currency";

const MAX_FRACTION_DIGITS = 9;

function getScale(fractionDigits: number): bigint {
  if (
    !Number.isInteger(fractionDigits) ||
    fractionDigits < 0 ||
    fractionDigits > MAX_FRACTION_DIGITS
  ) {
    throw new RangeError(
      `fractionDigits must be an integer from 0 to ${MAX_FRACTION_DIGITS}`,
    );
  }
  return 10n ** BigInt(fractionDigits);
}

export function parseDecimalToMinor(
  decimal: string,
  fractionDigits = 2,
): bigint {
  const scale = getScale(fractionDigits);
  const normalized = decimal.trim();
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) {
    throw new TypeError(`Invalid decimal amount: ${decimal}`);
  }

  const [, sign, wholePart, fractionalPart = ""] = match;
  if (fractionalPart.length > fractionDigits) {
    throw new RangeError(
      `Amount has more than ${fractionDigits} fractional digits`,
    );
  }
  const fractionalMinor = BigInt(
    fractionalPart.padEnd(fractionDigits, "0") || "0",
  );
  const amount = BigInt(wholePart) * scale + fractionalMinor;
  return sign === "-" ? -amount : amount;
}

export function formatMinor(
  amountMinor: bigint,
  currency = "INR",
  locale = currencyLocale(currency),
  fractionDigits = 2,
): string {
  getScale(fractionDigits);
  const isNegative = amountMinor < 0n;
  const absoluteAmount = isNegative ? -amountMinor : amountMinor;
  const scale = 10n ** BigInt(fractionDigits);
  const wholePart = absoluteAmount / scale;
  const fractionalPart = absoluteAmount % scale;
  const signedWholePart = isNegative ? -wholePart : wholePart;
  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  const sample = isNegative && wholePart === 0n ? -1n : signedWholePart;
  const zero = new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 0,
  }).format(0n);
  const localizedFraction =
    fractionDigits === 0
      ? ""
      : new Intl.NumberFormat(locale, {
          useGrouping: false,
          minimumIntegerDigits: fractionDigits,
          maximumFractionDigits: 0,
        }).format(fractionalPart);

  let integerReplaced = false;
  let fractionReplaced = false;
  const parts = currencyFormatter.formatToParts(sample).map((part) => {
    if (part.type === "integer" && !integerReplaced) {
      integerReplaced = true;
      return { ...part, value: wholePart === 0n ? zero : part.value };
    }
    if (part.type === "fraction" && !fractionReplaced) {
      fractionReplaced = true;
      return { ...part, value: localizedFraction };
    }
    return part;
  });

  return parts.map((part) => part.value).join("");
}

export function formatCompactCurrency(
  amount: number,
  currency = "INR",
): string {
  return new Intl.NumberFormat(currencyLocale(currency), {
    style: "currency",
    currency,
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatMinorDecimal(
  amountMinor: bigint,
  fractionDigits = 2,
): string {
  const scale = getScale(fractionDigits);
  const isNegative = amountMinor < 0n;
  const absoluteAmount = isNegative ? -amountMinor : amountMinor;
  const wholePart = absoluteAmount / scale;
  const fractionalPart = absoluteAmount % scale;
  const fraction = fractionDigits === 0
    ? ""
    : `.${fractionalPart.toString().padStart(fractionDigits, "0")}`;
  return `${isNegative ? "-" : ""}${wholePart.toString()}${fraction}`;
}

export function bigintJsonReplacer(
  _key: string,
  value: unknown,
): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

export function stringifyBigInts(value: unknown): string {
  const serialized = JSON.stringify(value, bigintJsonReplacer);
  if (serialized === undefined) {
    throw new TypeError("Value cannot be represented as JSON");
  }
  return serialized;
}
