import { motion } from "framer-motion";
import { LoaderCircle } from "lucide-react";
import { ReactNode, useState } from "react";

export function Card({ title, icon, actions, children }: { title: string; icon?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <motion.section className="card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <header><h2>{icon}{title}</h2><div className="row">{actions}</div></header>
      {children}
    </motion.section>
  );
}
export function Btn({ children, onClick, kind, disabled }: { children: ReactNode; onClick: () => unknown; kind?: "primary" | "danger"; disabled?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  return (
    <span className="btnwrap">
      <motion.button whileTap={{ scale: 0.96 }} className={kind ?? ""} disabled={busy || disabled}
        onClick={async () => { setBusy(true); setError(""); try { await onClick(); } catch (e) { setError(String(e instanceof Error ? e.message : e)); } finally { setBusy(false); } }}>
        {busy && <LoaderCircle size={15} className="spin" />}{children}
      </motion.button>
      {error && <small className="bad">{error}</small>}
    </span>
  );
}
export const Badge = ({ tone, children }: { tone: "good" | "warn" | "bad" | "info"; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="field"><span>{label}</span>{children}</label>;
export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <p className="muted">هنوز نتیجه‌ای نیست؛ تست را اجرا کن.</p>;
  return (
    <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
  );
}
/** Line chart; null points are losses and drawn as red ticks. */
export function Chart({ data, unit }: { data: (number | null)[]; unit: string }) {
  const W = 600, H = 120, max = Math.max(100, ...data.map((d) => d ?? 0));
  const x = (i: number) => (i / Math.max(data.length - 1, 29)) * W;
  let path = "", pen = false;
  data.forEach((d, i) => { if (d == null) { pen = false; return; } path += `${pen ? "L" : "M"}${x(i)},${H - (d / max) * (H - 8)} `; pen = true; });
  return (
    <figure className="chart" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="grid" />)}
        {data.map((d, i) => d == null && <rect key={i} x={x(i) - 2} y="0" width="4" height={H} className="loss" />)}
        <path d={path} className="line" />
      </svg>
      <figcaption>0 – {Math.round(max)} {unit}</figcaption>
    </figure>
  );
}
