import { Waypoints, Network } from "lucide-react";
import { useState } from "react";
import { call, lines, log, useApp, useStored } from "../lib";
import { Badge, Btn, Card, Field, Table } from "../ui";

const presets = `Cloudflare | 1.1.1.1
Google | 8.8.8.8
Quad9 | 9.9.9.9
OpenDNS | 208.67.222.222
AdGuard | 94.140.14.14
شکن | 178.22.122.100
الکترو | 78.157.42.100
رادار گیم | 10.202.10.10
403 | 10.202.10.202
بگذر | 185.55.226.26
Cloudflare DoH | https://cloudflare-dns.com/dns-query
Google DoH | https://dns.google/dns-query`;

export default function Dns() {
  const { beep } = useApp();
  const [list, setList] = useStored("dns.list", presets);
  const [domain, setDomain] = useStored("dns.domain", "www.youtube.com");
  const [count, setCount] = useState(3);
  const [res, setRes] = useState<any[]>([]);
  const [adapters, setAdapters] = useState<any[]>([]);
  const [index, setIndex] = useState<number>();
  const load = async () => { const a = await call<any[]>("adapters"); setAdapters(a); setIndex((i) => i ?? a[0]?.index); };

  const run = async () => {
    setRes([]);
    await Promise.all(lines(list).map(async (l) => {
      const [name, server] = l.includes("|") ? l.split("|").map((x) => x.trim()) : [l, l];
      const r = await call("dns_test", { server, domain, count });
      setRes((o) => [...o, { name, ...r }].sort((a, b) => Number(a.poisoned) - Number(b.poisoned) || b.ok - a.ok || (a.avg ?? 1e9) - (b.avg ?? 1e9)));
    }));
    beep(true); log("DNS", { domain });
  };
  const apply = async (server: string) => {
    if (index == null) throw new Error("اول کارت شبکه را از پایین انتخاب کن");
    await call("dns_set", { index, servers: [server] }); await load(); beep(true);
  };

  return (<>
    <Card title="مقایسه‌ی DNSها" icon={<Waypoints size={17} />} actions={<Btn kind="primary" onClick={run}>شروع تست</Btn>}>
      <div className="row"><Field label="دامنه‌ی تست"><input className="ltr" value={domain} onChange={(e) => setDomain(e.target.value)} /></Field>
        <Field label="تعداد"><input type="number" min={1} max={20} value={count} onChange={(e) => setCount(+e.target.value)} /></Field></div>
      <Table head={["DNS", "تأخیر", "موفق", "وضعیت", ""]} rows={res.map((r) => [
        <><b>{r.name}</b><br /><small className="muted ltr">{r.server}</small></>,
        r.avg != null ? `${r.avg} ms` : "—", `${r.ok}/${r.total}`,
        r.poisoned ? <Badge tone="bad">پاسخ مسموم {r.ips.join(" ")}</Badge> : r.ok ? <Badge tone={r.ok === r.total ? "good" : "warn"}>{r.ips[0]}</Badge> : <Badge tone="bad">{r.error}</Badge>,
        !r.server.startsWith("https") && <Btn onClick={() => apply(r.server)}>اعمال</Btn>,
      ])} />
    </Card>
    <Card title="DNS سیستم" icon={<Network size={17} />} actions={<Btn onClick={load}>خواندن کارت‌ها</Btn>}>
      <div className="row">
        <select value={index} onChange={(e) => setIndex(+e.target.value)}>{adapters.map((a) => <option key={a.index} value={a.index}>{a.name}</option>)}</select>
        <Btn kind="danger" disabled={index == null} onClick={async () => { await call("dns_reset", { index }); await load(); beep(true); }}>پاک کردن DNS (بازگشت به خودکار)</Btn>
      </div>
      <p className="muted ltr">{adapters.find((a) => a.index === index)?.dns.join(", ")}</p>
      <p className="muted">تغییر DNS پنجره‌ی تأیید Administrator ویندوز را باز می‌کند.</p>
    </Card>
    <Card title="لیست سرورها (نام | آدرس)" icon={<Waypoints size={17} />}>
      <textarea style={{ minHeight: 250 }} value={list} onChange={(e) => setList(e.target.value)} />
    </Card>
  </>);
}
