import { BellRing, ScrollText } from "lucide-react";
import { useEffect, useState } from "react";
import { call, inApp, useEvent, useStored } from "../lib";
import { Badge, Btn, Field, L, Panel, Sheet, Table } from "../ui";

type Monitor = { id: string; name: string; kind: string; target: string; interval: number; fails: number; enabled: boolean };
const kinds: Record<string, string> = { ping: "Ping", tcp: "TCP (host:port)", http: "HTTP (آدرس)", dns: "DNS (سرور)" };

export default function Monitoring() {
  const [monitors, setMonitors] = useStored<Monitor[]>("monitors", []);
  const [paused, setPaused] = useStored("monitoring.paused", false);
  const [background, setBackground] = useStored("background", false);
  const [notify, setNotify] = useStored("notify", true);
  const [form, setForm] = useState({ name: "", kind: "ping", target: "", interval: 60, fails: 3 });
  const [status, setStatus] = useState<Record<string, { ok: boolean; detail: string; at: number }>>({});
  const [events, setEvents] = useState<any[]>([]);
  const load = () => { if (inApp) call("events_list", { limit: 100 }).then(setEvents).catch(() => {}); };
  useEffect(load, []);
  useEvent<any>("monitor", (e) => { setStatus((s) => ({ ...s, [e.id]: { ok: e.ok, detail: e.detail, at: Date.now() } })); if (e.changed != null) load(); });
  const add = () => {
    if (!form.target.trim()) return;
    const raw = form.target.trim();
    const target = form.kind === "http" && !raw.includes("://") ? `https://${raw}` : raw;
    setMonitors((o) => [...o, { ...form, target, name: form.name.trim() || form.target.trim(), interval: Math.max(15, form.interval), id: crypto.randomUUID(), enabled: true }]);
    setForm({ ...form, name: "", target: "" });
  };
  const patch = (id: string, p: Partial<Monitor>) => setMonitors((o) => o.map((m) => (m.id === id ? { ...m, ...p } : m)));
  return (
    <Sheet>
      <Panel title="مانیتورها" icon={<BellRing size={16} />} actions={<Btn kind={paused ? "primary" : undefined} onClick={() => setPaused(!paused)}>{paused ? "ادامه‌ی پایش" : "توقف همه"}</Btn>}>
        <div className="row">
          <Field label="نوع"><select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{Object.entries(kinds).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
          <Field label="مقصد" grow><input className="ltr" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} /></Field>
          <Field label="نام"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="هر چند ثانیه (حداقل ۱۵)"><input type="number" min={15} value={form.interval} onChange={(e) => setForm({ ...form, interval: +e.target.value })} /></Field>
          <Field label="هشدار بعد از شکست"><input type="number" min={1} value={form.fails} onChange={(e) => setForm({ ...form, fails: +e.target.value })} /></Field>
          <button className="primary" onClick={add}>افزودن</button>
        </div>
        <div className="row mid">
          <label className="check"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> اعلان ویندوز</label>
          <label className="check"><input type="checkbox" checked={background} onChange={(e) => setBackground(e.target.checked)} /> با بستن پنجره، در Tray بمان</label>
        </div>
        <Table empty="مانیتوری تعریف نشده." head={["فعال", "نام", "نوع", "مقصد", "بازه", "آخرین وضعیت", ""]} rows={monitors.map((m) => { const s = status[m.id]; return [
          <input type="checkbox" checked={m.enabled} onChange={(e) => patch(m.id, { enabled: e.target.checked })} />, m.name, kinds[m.kind], <L>{m.target}</L>, <L>{m.interval}s</L>,
          !m.enabled || paused ? <Badge tone="info">متوقف</Badge> : s ? <><Badge tone={s.ok ? "good" : "bad"}>{s.ok ? "وصل" : "ناموفق"}</Badge> <small className="ltr">{s.detail}</small></> : <small className="muted">در انتظار</small>,
          <button className="ghost danger" onClick={() => setMonitors((o) => o.filter((x) => x.id !== m.id))}>حذف</button>]; })} />
      </Panel>
      <Panel title="رویدادهای قطع و وصل" icon={<ScrollText size={16} />} actions={<button onClick={load}>تازه‌سازی</button>}>
        <Table empty="رویدادی ثبت نشده." head={["زمان", "مانیتور", "رویداد", "جزئیات"]} rows={events.map((e) => [new Date(e.ts * 1000).toLocaleString("fa-IR"), e.monitor, <Badge tone={e.up ? "good" : "bad"}>{e.up ? "وصل شد" : "قطع شد"}</Badge>, <small className="ltr">{e.detail}</small>])} />
      </Panel>
    </Sheet>
  );
}
