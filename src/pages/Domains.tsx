import { FileSearch, ListTree, Network } from "lucide-react";
import { useState } from "react";
import { copy, beep, call, log, useStored } from "../lib";
import { Badge, Btn, L, Panel, Sheet, Table } from "../ui";

type Domain = { name: string; group: string; note: string; selected: boolean; subs: Record<string, number>; ips: string[]; changes: string[]; days: number | null; fails: number };

export default function Domains() {
  const [list, setList] = useStored<Domain[]>("domains.v2", []);
  const [add, setAdd] = useState("");
  const [records, setRecords] = useState<{ domain: string; rows: any[] }>();
  const [res, setRes] = useState<any[]>([]);
  const [notes, setNotes] = useState("");
  const patch = (name: string, p: Partial<Domain> | ((d: Domain) => Partial<Domain>)) => setList((o) => o.map((d) => (d.name === name ? { ...d, ...(typeof p === "function" ? p(d) : p) } : d)));
  const insert = () => {
    const names = add.split(/[\s,]+/).map((n) => n.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0]).filter(Boolean);
    setList((o) => [...o, ...[...new Set(names)].filter((n) => !o.some((d) => d.name === n)).map((name) => ({ name, group: "", note: "", selected: true, subs: {}, ips: [], changes: [], days: null, fails: 0 }))]);
    setAdd("");
  };
  const chosen = list.filter((d) => d.selected);

  const test = async (hosts: { domain: string; host: string }[]) => {
    for (let i = 0; i < hosts.length; i += 6) {
      const batch = await Promise.all(hosts.slice(i, i + 6).map(async ({ domain, host }) => {
        const [p, t] = await Promise.all([call("ping", { host, count: 2, v6: false }).catch(() => null), call("tcp_ping", { host, port: 443 }).catch(() => null)]);
        return { domain, host, ping: p?.avg, tcp: t };
      }));
      setRes((o) => [...o, ...batch]);
    }
  };
  const health = async () => {
    setRes([]);
    for (const d of chosen) {
      const r = await call("dns_test", { server: "https://cloudflare-dns.com/dns-query", domain: d.name, count: 1 });
      const tls = await call("tls_probe", { host: r.ips[0] ?? d.name, port: 443, sni: d.name }).catch(() => null);
      const changed = d.ips.length && r.ips.length && d.ips.join() !== r.ips.join();
      patch(d.name, (o) => ({ ips: r.ips.length ? r.ips : o.ips, days: tls?.days ?? null, fails: o.fails + (r.ok && tls ? 0 : 1),
        changes: changed ? [`${new Date().toLocaleString("fa-IR")}: ${d.ips.join(" ")} ← ${r.ips.join(" ")}`, ...o.changes].slice(0, 20) : o.changes }));
    }
    await test(chosen.map((d) => ({ domain: d.name, host: d.name })));
    beep(true); log("دامنه‌ها", { domains: chosen.map((d) => d.name) });
  };
  const discover = async () => {
    setRes([]); setNotes("");
    for (const d of chosen) {
      const r = await call("subdomains", { domain: d.name, proxy: "system" });
      if (r.note) setNotes((n) => `${n} ${d.name}: ${r.note}`);
      patch(d.name, (o) => ({ subs: { ...Object.fromEntries(r.list.map((s: string) => [s, Date.now()])), ...o.subs } }));
      await test(r.list.slice(0, 100).map((host: string) => ({ domain: d.name, host })));
    }
    beep(true);
  };

  return (
    <Sheet>
      <Panel title="دفترچه‌ی دامنه" icon={<ListTree size={16} />} actions={<><Btn kind="primary" disabled={!chosen.length} onClick={health}>تست سلامت انتخاب‌شده‌ها</Btn><Btn disabled={!chosen.length} onClick={discover}>یافتن ساب‌دامین (دامنه‌ی خودت)</Btn></>}>
        <div className="row"><input className="ltr grow" placeholder="example.com example.ir" value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && insert()} /><button onClick={insert}>افزودن</button></div>
        <Table empty="دامنه‌ای ذخیره نشده." head={["", "دامنه", "گروه / برچسب", "یادداشت", "IP", "گواهی", "خطاها", "ساب‌دامین", ""]} rows={[...list].sort((a, b) => a.group.localeCompare(b.group)).map((d) => [
          <input type="checkbox" checked={d.selected} onChange={(e) => patch(d.name, { selected: e.target.checked })} />, <L>{d.name}</L>,
          <input style={{ width: 110 }} value={d.group} onChange={(e) => patch(d.name, { group: e.target.value })} />, <input value={d.note} onChange={(e) => patch(d.name, { note: e.target.value })} />,
          <><small className="ltr">{d.ips.join(" ")}</small>{d.changes.length > 0 && <details><summary>تغییرات ({d.changes.length})</summary>{d.changes.map((c) => <div key={c}><small>{c}</small></div>)}</details>}</>,
          d.days == null ? "—" : <Badge tone={d.days < 14 ? "bad" : "good"}>{d.days} روز</Badge>, d.fails,
          <details><summary>{Object.keys(d.subs).length}</summary>{Object.entries(d.subs).map(([s, at]) => <div key={s}><L>{s}</L> <small className="muted">{new Date(at).toLocaleDateString("fa-IR")}</small></div>)}</details>,
          <span className="row"><Btn kind="ghost" onClick={async () => setRecords({ domain: d.name, rows: await call("dns_records", { server: "8.8.8.8", domain: d.name }) })}>رکوردها</Btn><button className="ghost danger" onClick={() => setList((o) => o.filter((x) => x.name !== d.name))}>حذف</button></span>])} />
        {notes && <small className="warn">{notes}</small>}
      </Panel>
      <Panel span={6} title={`رکوردهای DNS ${records?.domain ?? ""}`} icon={<FileSearch size={16} />}>
        <Table empty="دکمه‌ی «رکوردها» را بزن." head={["نوع", "TTL", "مقدار"]} rows={(records?.rows ?? []).map((r) => [r.type, r.ttl, <L>{r.value}</L>])} />
      </Panel>
      <Panel span={6} title={`دسترسی از شبکه‌ی فعلی (${res.length})`} icon={<Network size={16} />} actions={<button onClick={() => copy(res.map((r) => r.host).join("\n"))}>کپی</button>}>
        <Table head={["آدرس", "Ping", "TCP 443"]} rows={res.map((r) => [<L>{r.host}</L>, <Badge tone={r.ping != null ? "good" : "warn"}>{r.ping != null ? `${r.ping} ms` : "بی‌پاسخ"}</Badge>, <Badge tone={r.tcp != null ? "good" : "bad"}>{r.tcp != null ? `${Math.round(r.tcp)} ms` : "بسته"}</Badge>])} />
      </Panel>
    </Sheet>
  );
}
