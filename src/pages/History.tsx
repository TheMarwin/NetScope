import { ChartColumn, History } from "lucide-react";
import { useEffect, useState } from "react";
import { csv } from "../logic";
import { call, inApp, save } from "../lib";
import { Btn, Chart, Field, L, Panel, Sheet, Table } from "../ui";

export default function HistoryPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [kind, setKind] = useState(""), [q, setQ] = useState(""), [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const load = async () => { setRows(await call("history_list", { limit: 5000 })); setPicked([]); };
  useEffect(() => { if (inApp) load().catch(() => {}); }, []);
  const shown = rows.filter((r) => (!kind || r.kind === kind) && (!q || r.data.toLowerCase().includes(q.toLowerCase())) && (!from || r.ts * 1000 >= new Date(`${from}T00:00`).getTime()) && (!to || r.ts * 1000 <= new Date(`${to}T23:59:59`).getTime()));
  // the first numeric measure a record carries, oldest first
  const series = kind ? [...shown].reverse().map((r) => { const d = JSON.parse(r.data); return d.delay ?? d.mbps ?? d.avg ?? null; }) : [];
  const unit = kind === "سرعت" ? "Mbps" : "ms";
  const out = picked.length ? shown.filter((r) => picked.includes(r.id)) : shown;
  return (
    <Sheet>
      <Panel title="تاریخچه" icon={<History size={16} />} actions={<>
        <Btn onClick={load}>تازه‌سازی</Btn>
        <Btn onClick={async () => alert(await save("netscope-history.csv", csv([["time", "kind", "data"], ...out.map((r) => [new Date(r.ts * 1000).toISOString(), r.kind, r.data])])))}>CSV</Btn>
        <Btn onClick={async () => alert(await save("netscope-history.json", JSON.stringify(out.map((r) => ({ time: new Date(r.ts * 1000).toISOString(), kind: r.kind, ...JSON.parse(r.data) })), null, 2)))}>JSON</Btn>
        <Btn kind="danger" disabled={!picked.length} onClick={async () => { await call("history_delete", { ids: picked }); await load(); }}>حذف انتخاب‌شده ({picked.length})</Btn></>}>
        <div className="row">
          <Field label="نوع"><select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">همه</option>{[...new Set(rows.map((r) => r.kind))].map((k) => <option key={k}>{k}</option>)}</select></Field>
          <Field label="جست‌وجو (اپراتور، IP، دامنه…)" grow><input value={q} onChange={(e) => setQ(e.target.value)} /></Field>
          <Field label="از تاریخ"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="تا تاریخ"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <button onClick={() => setPicked(picked.length ? [] : shown.map((r) => r.id))}>انتخاب همه / هیچ</button>
        </div>
        <Table head={["", "زمان", "نوع", "شبکه", "جزئیات"]} empty="رکوردی نیست." rows={shown.slice(0, 300).map((r) => { const d = JSON.parse(r.data); return [
          <input type="checkbox" checked={picked.includes(r.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))} />,
          new Date(r.ts * 1000).toLocaleString("fa-IR"), r.kind, <small>{d.net?.label || d.operator || d.net?.isp || "—"}</small>, <details><summary><small className="ltr">{r.data.slice(0, 80)}</small></summary><pre>{JSON.stringify(d, null, 2)}</pre></details>]; })} />
        <small className="muted"><L>{shown.length}</L> رکورد</small>
      </Panel>
      {series.some((v) => v != null) && <Panel title={`روند ${kind}`} icon={<ChartColumn size={16} />}><Chart series={[series]} unit={unit} slots={Math.max(20, series.length)} /></Panel>}
    </Sheet>
  );
}
