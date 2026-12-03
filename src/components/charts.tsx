"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const BRAND = "#a3243b";
const AXIS = { fontSize: 11, fill: "#78716c" };

function ChartTooltip({ active, payload, label, format }: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
  format: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="text-stone-500">{label}</p>
      <p className="num mt-0.5 font-semibold text-stone-900">{format(payload[0].value)}</p>
    </div>
  );
}

const azn = (v: number) => `${v.toLocaleString("en-US")} ₼`;

/** Daily revenue, one series: the card title names it, so there is no legend. */
export function RevenueChart({ data }: { data: { label: string; revenue: number }[] }) {
  return (
    <div className="h-64" role="img" aria-label="Revenue per day for the last 30 days">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={BRAND} stopOpacity={0.18} />
              <stop offset="100%" stopColor={BRAND} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#f0eeea" />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => `${Math.round(v / 100) / 10}k`} />
          <Tooltip
            cursor={{ stroke: "#a8a29e", strokeDasharray: "3 3" }}
            content={(props) => <ChartTooltip {...(props as object)} format={azn} />}
          />
          <Area isAnimationActive={false} type="monotone" dataKey="revenue" stroke={BRAND} strokeWidth={2} fill="url(#revenueFill)" activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Orders by hour of day: when the kitchen and floor need the most people. */
export function HoursChart({ data }: { data: { label: string; orders: number }[] }) {
  return (
    <div className="h-56" role="img" aria-label="Orders by hour of day for the last 30 days">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="#f0eeea" />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={36} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "#f5f5f4" }}
            content={(props) => <ChartTooltip {...(props as object)} format={(v) => `${v} orders`} />}
          />
          <Bar dataKey="orders" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
