"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartTooltip } from "@/components/ui/ChartTooltip";
import { useDefaultCurrency } from "@/components/ui/Money";
import { currencyLocale } from "@/lib/finance/currency";

export interface PacingChartPoint {
  day: number;
  current: number;
  previous: number;
  baseline: number;
}

export interface CashFlowChartPoint {
  month: string;
  income: number;
  spending: number;
}

interface OverviewChartsProps {
  pacing: PacingChartPoint[];
  cashFlow: CashFlowChartPoint[];
}

export function OverviewCharts({ pacing, cashFlow }: OverviewChartsProps) {
  const [activeChart, setActiveChart] = useState<"pace" | "cash-flow">("pace");
  const currency = useDefaultCurrency();
  const axisValue = (value: number) =>
    new Intl.NumberFormat(currencyLocale(currency), {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 0,
    }).format(value);

  return (
    <section className="rounded-lg border border-hairline bg-surface">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-hairline px-4">
        <h2 className="text-sm font-semibold tracking-[-0.02em]">
          {activeChart === "pace" ? "Cumulative Spend Pace" : "6-Month Cash Flow"}
        </h2>
        <div className="flex rounded-md border border-hairline p-0.5">
          <button
            aria-pressed={activeChart === "pace"}
            className={`rounded px-2 py-1 text-xs ${
              activeChart === "pace"
                ? "bg-subtle text-primary"
                : "text-secondary"
            }`}
            onClick={() => setActiveChart("pace")}
            type="button"
          >
            Spend pace
          </button>
          <button
            aria-pressed={activeChart === "cash-flow"}
            className={`rounded px-2 py-1 text-xs ${
              activeChart === "cash-flow"
                ? "bg-subtle text-primary"
                : "text-secondary"
            }`}
            onClick={() => setActiveChart("cash-flow")}
            type="button"
          >
            Cash flow
          </button>
        </div>
      </div>
      <div className="h-[280px] px-3 py-4">
        {activeChart === "pace" ? (
          <ResponsiveContainer height="100%" width="100%">
            <LineChart data={pacing} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
              <CartesianGrid stroke="var(--border-hairline)" vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="day"
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickLine={false}
                tickFormatter={(value: number) => String(value)}
              />
              <YAxis
                axisLine={false}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickFormatter={axisValue}
                tickLine={false}
                width={58}
              />
              <Tooltip content={<ChartTooltip />} />
              <Line
                dataKey="current"
                dot={false}
                name="This month"
                stroke="var(--accent-primary)"
                strokeWidth={2}
                type="monotone"
              />
              <Line
                dataKey="baseline"
                dot={false}
                name="3-month average"
                stroke="var(--text-muted)"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                type="monotone"
              />
              <Line
                dataKey="previous"
                dot={false}
                name="Previous month"
                stroke="var(--positive)"
                strokeWidth={1.5}
                type="monotone"
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer height="100%" width="100%">
            <BarChart data={cashFlow} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
              <CartesianGrid stroke="var(--border-hairline)" vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="month"
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickLine={false}
              />
              <YAxis
                axisLine={false}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickFormatter={axisValue}
                tickLine={false}
                width={58}
              />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="income" fill="var(--positive)" name="Income" radius={[3, 3, 0, 0]} />
              <Bar dataKey="spending" fill="var(--accent-primary)" name="Spending" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="flex flex-wrap gap-4 border-t border-hairline px-4 py-2 text-xs text-secondary">
        {(activeChart === "pace"
          ? [
              ["var(--accent-primary)", "This month"],
              ["var(--text-muted)", "3-month average"],
              ["var(--positive)", "Previous month"],
            ]
          : [
              ["var(--positive)", "Income"],
              ["var(--accent-primary)", "Spending"],
            ]
        ).map(([color, label]) => (
          <span className="inline-flex items-center gap-1.5" key={label}>
            <span
              className="inline-block size-2 rounded-full"
              style={{ backgroundColor: color }}
            />
            {label}
          </span>
        ))}
      </div>
    </section>
  );
}
