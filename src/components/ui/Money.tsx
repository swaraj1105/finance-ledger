"use client";

import { formatMinor } from "@/lib/finance/money";
import { createContext, useContext, type ReactNode } from "react";

const DefaultCurrencyContext = createContext("INR");
const CurrencyChangeContext = createContext<((currency: string) => void) | null>(
  null,
);

export function DefaultCurrencyProvider({
  currency,
  onCurrencyChange,
  children,
}: {
  currency: string;
  onCurrencyChange: (currency: string) => void;
  children: ReactNode;
}) {
  return (
    <CurrencyChangeContext.Provider value={onCurrencyChange}>
      <DefaultCurrencyContext.Provider value={currency}>
        {children}
      </DefaultCurrencyContext.Provider>
    </CurrencyChangeContext.Provider>
  );
}

export function useDefaultCurrency(): string {
  return useContext(DefaultCurrencyContext);
}

export function useSetDefaultCurrency(): (currency: string) => void {
  const setCurrency = useContext(CurrencyChangeContext);
  if (!setCurrency) {
    throw new Error("useSetDefaultCurrency must be used inside AppShell.");
  }
  return setCurrency;
}

interface MoneyProps {
  amountMinor: bigint;
  currency?: string;
  locale?: string;
  fractionDigits?: number;
  className?: string;
}

export function Money({
  amountMinor,
  currency,
  locale,
  fractionDigits = 2,
  className = "",
}: MoneyProps) {
  const defaultCurrency = useDefaultCurrency();
  return (
    <span className={`tabular-nums lining-nums ${className}`}>
      {formatMinor(
        amountMinor,
        currency ?? defaultCurrency,
        locale,
        fractionDigits,
      )}
    </span>
  );
}
