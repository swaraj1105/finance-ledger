export const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP"] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

const currencyLocales: Record<string, string> = {
  AUD: "en-AU",
  CAD: "en-CA",
  EUR: "en-IE",
  GBP: "en-GB",
  INR: "en-IN",
  JPY: "ja-JP",
  USD: "en-US",
};

export function isSupportedCurrency(value: string): value is SupportedCurrency {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

export function currencyLocale(currency: string): string {
  return currencyLocales[currency.toUpperCase()] ?? "en-US";
}
