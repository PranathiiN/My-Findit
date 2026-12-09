import { Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";

/** Categorical slots in fixed order (validated: brand blue + reference palette). Never cycled. */
export const SERIES = ["#1769D2", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#6250d6"];
const INK_MUTED = "#52667A";
const GRID = "#E6ECF2";

type TrendSeries = { key: string; label: string };

function Legend({ items }: { items: { label: string; color: string; value?: number }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} aria-hidden />
          <span>{i.label}</span>
          {i.value !== undefined && <strong className="text-ink">{i.value}</strong>}
        </li>
      ))}
    </ul>
  );
}

const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

/** Change over time – thin 2px lines, crosshair tooltip, legend, and a screen-reader table. */
export function TrendChart({ data, series, height = 220 }: { data: Record<string, number | string>[]; series: TrendSeries[]; height?: number }) {
  return (
    <figure>
      <div className="mb-2"><Legend items={series.map((s, i) => ({ label: s.label, color: SERIES[i] }))} /></div>
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 11, fill: INK_MUTED }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: INK_MUTED }} axisLine={false} tickLine={false} />
            <Tooltip labelFormatter={(d) => shortDay(String(d))} contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} cursor={{ stroke: "#9FB3C8", strokeWidth: 1 }} />
            {series.map((s, i) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={SERIES[i]} strokeWidth={2} dot={{ r: 3, strokeWidth: 2, fill: "#fff" }} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Daily counts</caption>
        <thead><tr><th>Day</th>{series.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead>
        <tbody>{data.map((r) => <tr key={String(r.day)}><td>{String(r.day)}</td>{series.map((s) => <td key={s.key}>{r[s.key]}</td>)}</tr>)}</tbody>
      </table>
    </figure>
  );
}

/** Parts of a whole – donut with total in the centre; the legend carries every label and value. */
export function StatusDonut({ data }: { data: { key: string; label: string; value: number }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const shown = data.filter((d) => d.value > 0);
  return (
    <figure className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative h-44 w-44 shrink-0" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={shown.length ? shown : [{ key: "none", label: "No reports", value: 1 }]} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="100%" paddingAngle={shown.length > 1 ? 2 : 0} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
              {(shown.length ? shown : [{ key: "none" }]).map((d) => <Cell key={d.key} fill={d.key === "none" ? GRID : SERIES[data.findIndex((x) => x.key === d.key)]} />)}
            </Pie>
            {shown.length > 0 && <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} />}
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold text-ink">{total}</span>
          <span className="text-xs text-ink-muted">reports</span>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {data.map((d, i) => (
          <li key={d.key} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: SERIES[i] }} aria-hidden />
            <span className="flex-1 text-ink-muted">{d.label}</span>
            <strong className="text-ink">{d.value}</strong>
          </li>
        ))}
      </ul>
    </figure>
  );
}
