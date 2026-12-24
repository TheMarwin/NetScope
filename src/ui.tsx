import { LoaderCircle } from "lucide-react";
import { ReactNode, useState } from "react";

/** A page is one shared surface; panels are regions of it separated by hairlines. */
export const Sheet = ({ children }: { children: ReactNode }) => <div className="sheet">{children}</div>;
export function Panel({ title, icon, actions, span = 12, children }: { title?: string; icon?: ReactNode; actions?: ReactNode; span?: 3 | 4 | 5 | 6 | 7 | 8 | 12; children: ReactNode }) {
  return (
    <section className={`panel s${span}`}>
      {(title || actions) && <header><h2>{icon}{title}</h2><div className="row">{actions}</div></header>}
      {children}
    </section>
  );
}
export function Btn({ children, onClick, kind, disabled, title }: { children: ReactNode; onClick: () => unknown; kind?: "primary" | "danger" | "ghost"; disabled?: boolean; title?: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  return (
    <span className="btnwrap">
      <button title={title} className={kind ?? ""} disabled={busy || disabled}
        onClick={async () => { setBusy(true); setError(""); try { await onClick(); } catch (e) { setError(String(e instanceof Error ? e.message : e)); } finally { setBusy(false); } }}>
        {busy && <LoaderCircle size={14} className="spin" />}{children}
      </button>
      {error && <small className="bad">{error}</small>}
    </span>
  );
}
export type Tone = "good" | "warn" | "bad" | "info";
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
export const L = ({ children }: { children: ReactNode }) => <span className="ltr">{children}</span>;
export const Field = ({ label, children, grow }: { label: string; children: ReactNode; grow?: boolean }) => <label className={`field ${grow ? "grow" : ""}`}><span>{label}</span>{children}</label>;
export const Stat = ({ label, value, unit, tone }: { label: string; value: ReactNode; unit?: string; tone?: Tone }) => (
  <div className="stat"><span>{label}</span><b className={tone}><L>{value ?? "—"}</L></b>{unit && <small>{unit}</small>}</div>
);
export const Facts = ({ items }: { items: [string, ReactNode][] }) => <dl className="facts">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || "—"}</dd></div>)}</dl>;
export function Table({ head, rows, empty = "هنوز نتیجه‌ای نیست؛ تست را اجرا کن." }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <div className="scroll"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
  );
}
export const palette = ["var(--accent)", "var(--good)", "var(--warn)", "var(--bad)", "#a78bfa", "#f472b6", "#94a3b8", "#fb923c"];
/** Multi-series line chart. Null is a lost sample: the line breaks and a tick is drawn. */
export function Chart({ series, unit, height = 140, slots = 60 }: { series: (number | null)[][]; unit: string; height?: number; slots?: number }) {
  const W = 600, H = height;
  const max = Math.max(50, ...series.flat().map((d) => d ?? 0));
  const n = Math.max(slots, ...series.map((s) => s.length));
  const x = (i: number) => (i / (n - 1)) * W, y = (v: number) => H - 4 - (v / max) * (H - 10);
  return (
    <figure className="chart" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ height: H }} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="grid" />)}
        {series.map((data, k) => {
          let d = "", pen = false;
          data.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
          return <g key={k} style={{ color: palette[k % palette.length] }}>
            {data.map((v, i) => v == null && <rect key={i} x={x(i) - 2} y={H - 6 - k * 5} width="4" height="4" fill="currentColor" />)}
            <path d={d} className="line" />
          </g>;
        })}
      </svg>
      <figcaption>0 – {Math.round(max)} {unit}</figcaption>
    </figure>
  );
}
