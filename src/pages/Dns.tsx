import { ChartSpline, Network, Waypoints } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { lines, stats } from "../logic";
import { beep, call, log, sleep, useStored } from "../lib";
import { Badge, Btn, Chart, Field, L, Panel, Sheet, Table, palette } from "../ui";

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
Cloudflare IPv6 | 2606:4700:4700::1111
Cloudflare DoH | https://cloudflare-dns.com/dns-query
Google DoH | https://dns.google/dns-query
Cloudflare DoT | tls://1.1.1.1
Google DoT | tls://dns.google`;
export const parseServers = (list: string) => lines(list).map((l) => { const [name, server] = l.split("|").map((x) => x.trim()); return { name, server: server || name }; });
const MAX_LIVE = 8;
// rough per-query bytes: UDP is one datagram each way, DoH reuses its session, DoT handshakes every time
const cost = (s: string) => (s.startsWith("tls://") ? 5000 : s.startsWith("https://") ? 700 : 200);

function Live({ servers, domain }: { servers: { name: string; server: string }[]; domain: string }) {
  const [picked, setPicked] = useStored<string[]>("dns.live", ["1.1.1.1", "8.8.8.8", "178.22.122.100"]);
  const [every, setEvery] = useStored("dns.every", 2);
  const [running, setRunning] = useState(false);
  const [data, setData] = useState<Record<string, (number | null)[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState(document.hidden);
  const chosen = servers.filter((s) => picked.includes(s.server)).slice(0, MAX_LIVE);
  const key = chosen.map((c) => c.server).join();
  const query = useRef(domain); query.current = domain;

  useEffect(() => { const f = () => setHidden(document.hidden); document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  useEffect(() => {
    if (!running || hidden) return;
    let alive = true;
    // one loop per server: a query is never started before the previous one finished, and starts are spread across the interval
    chosen.forEach(async ({ server }, i) => {
      await sleep((every * 1000 * i) / chosen.length);
      while (alive) {
        const start = Date.now();
        let value: number | null = null, error = "";
        try { value = Math.round(await call<number>("dns_probe", { server, domain: query.current })); } catch (e) { error = String(e instanceof Error ? e.message : e); }
        if (!alive) return;
        setData((d) => ({ ...d, [server]: [...(d[server] ?? []).slice(-59), value] }));
        setErrors((o) => ({ ...o, [server]: error }));
        await sleep(Math.max(200, every * 1000 - (Date.now() - start)));
      }
    });
    return () => { alive = false; };
  }, [running, hidden, key, every]);

  const perMinute = Math.round((chosen.length * 60) / every);
  const kb = Math.round((chosen.reduce((a, c) => a + cost(c.server), 0) * (60 / every)) / 1024);
  const toggle = (server: string) => setPicked((p) => (p.includes(server) ? p.filter((x) => x !== server) : p.length >= MAX_LIVE ? p : [...p, server]));

  return (<>
    <Panel span={8} title="تست زنده‌ی چندگانه" icon={<ChartSpline size={16} />} actions={<>
      <select value={every} onChange={(e) => setEvery(+e.target.value)}>{[1, 2, 5, 10].map((n) => <option key={n} value={n}>هر {n} ثانیه</option>)}</select>
      <Btn kind={running ? "danger" : "primary"} disabled={!chosen.length} onClick={() => { if (!running) { setData({}); setErrors({}); } setRunning(!running); }}>{running ? "توقف" : "شروع زنده"}</Btn></>}>
      <Chart series={chosen.map((c) => data[c.server] ?? [])} unit="ms" height={200} />
      <Table head={["DNS", "الان", "میانگین", "کمینه/بیشینه", "Jitter", "Loss"]} empty="از فهرست کنار، DNS انتخاب کن." rows={chosen.map((c, i) => {
        const d = data[c.server] ?? [], s = stats(d), last = d.at(-1);
        return [<><i className="swatch" style={{ background: palette[i] }} />{c.name}{errors[c.server] && <small className="bad"> — {errors[c.server]}</small>}</>,
          <L>{last ?? (d.length ? "✕" : "—")}</L>, <b><L>{s.avg ?? "—"}</L></b>, <L>{s.min ?? "—"} / {s.max ?? "—"}</L>, <L>{s.jitter ?? "—"}</L>, <span className={s.loss > 5 ? "bad" : "good"}><L>{s.loss}%</L></span>];
      })} />
      <p className="muted">مصرف تقریبی: {perMinute} درخواست و حدود {kb} کیلوبایت در دقیقه. وقتی پنجره کمینه یا پنهان شود متوقف می‌شود.{hidden && running ? " (الان متوقف)" : ""}</p>
    </Panel>
    <Panel span={4} title={`انتخاب (${chosen.length}/${MAX_LIVE})`} icon={<Waypoints size={16} />}>
      <div className="scroll" style={{ maxHeight: 340, display: "flex", flexDirection: "column" }}>{servers.map((s) => <label key={s.server} className="check"><input type="checkbox" checked={picked.includes(s.server)} disabled={!picked.includes(s.server) && chosen.length >= MAX_LIVE} onChange={() => toggle(s.server)} /> {s.name} <small className="muted ltr">{s.server}</small></label>)}</div>
    </Panel>
  </>);
}

export default function Dns() {
  const [list, setList] = useStored("dns.list", presets);
  const [domains, setDomains] = useStored("dns.domains", "www.google.com\nwww.youtube.com\nwww.digikala.com");
  const [count, setCount] = useState(2);
  const [res, setRes] = useState<any[]>([]);
  const [adapters, setAdapters] = useState<any[]>([]);
  const [index, setIndex] = useState<number>();
  const [custom, setCustom] = useState(["", ""]);
  const [backup, setBackup] = useStored<Record<string, string[]>>("dns.backup", {});
  const servers = parseServers(list);
  const targets = lines(domains);
  const load = async () => { const a = await call<any[]>("adapters"); setAdapters(a); setIndex((i) => i ?? a[0]?.index); };
  const current = adapters.find((a) => a.index === index);

  const compare = async () => {
    setRes([]);
    // four servers at a time keeps the burst small
    for (let i = 0; i < servers.length; i += 4) {
      const batch = await Promise.all(servers.slice(i, i + 4).map(async (s) => {
        const per = [];
        for (const domain of targets) per.push(await call("dns_test", { server: s.server, domain, count }));
        const ok = per.reduce((a, p) => a + p.ok, 0), total = per.reduce((a, p) => a + p.total, 0);
        const times = per.filter((p) => p.avg != null).map((p) => p.avg as number);
        return { ...s, ok, total, avg: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null, per, poisoned: per.some((p) => p.poisoned), error: per.find((p) => p.error)?.error };
      }));
      setRes((o) => [...o, ...batch].sort((a, b) => Number(a.poisoned) - Number(b.poisoned) || b.ok / b.total - a.ok / a.total || (a.avg ?? 1e9) - (b.avg ?? 1e9)));
    }
    beep(true); log("DNS", { domains: targets });
  };

  const apply = async (ips: string[]) => {
    if (!current) throw new Error("اول کارت شبکه را از بخش «DNS سیستم» بخوان");
    // keep the very first original: an empty list means automatic (DHCP)
    if (!(current.name in backup)) setBackup((b) => ({ ...b, [current.name]: current.static }));
    await call("dns_set", { index, servers: ips }); await load(); log("تغییر DNS", { adapter: current.name, servers: ips }); beep(true);
  };
  const restore = async () => {
    const original = backup[current!.name];
    if (original.length) await call("dns_set", { index, servers: original }); else await call("dns_reset", { index });
    setBackup((b) => { const { [current!.name]: _, ...rest } = b; return rest; });
    await load(); beep(true);
  };
  // answers that differ between resolvers: normal for CDNs, suspicious otherwise
  const differing = targets.filter((_, i) => new Set(res.filter((r) => r.per[i]?.ips.length).map((r) => r.per[i].ips.join())).size > 1);

  return (
    <Sheet>
      <Live servers={servers} domain={targets[0] ?? "www.google.com"} />
      <Panel span={8} title="مقایسه‌ی کامل" icon={<Waypoints size={16} />} actions={<><Field label="تکرار"><input type="number" min={1} max={20} value={count} onChange={(e) => setCount(+e.target.value)} /></Field><Btn kind="primary" onClick={compare}>تست همه</Btn></>}>
        <Table head={["DNS", "تأخیر پاسخ", "موفقیت", "نشانه‌ها", ""]} rows={res.map((r) => [
          <>{r.name}<br /><small className="muted ltr">{r.server}</small></>, <L>{r.avg != null ? `${r.avg} ms` : "—"}</L>,
          <Badge tone={r.ok === r.total ? "good" : r.ok ? "warn" : "bad"}>{r.ok}/{r.total}</Badge>,
          r.poisoned ? <Badge tone="bad">پاسخ 10.10.3x (فیلترینگ)</Badge> : <small className="muted">{r.error ?? "—"}</small>,
          /^[\d.a-f:]+$/i.test(r.server) && <Btn onClick={() => apply([r.server])}>اعمال</Btn>,
        ])} />
        {differing.length > 0 && <p className="warn">پاسخ resolverها برای {differing.join("، ")} متفاوت است. برای CDN طبیعی است و به‌تنهایی نشانه‌ی دستکاری نیست.</p>}
        <p className="muted">این تأخیر فقط زمان پاسخ DNS است، نه سرعت باز شدن سایت.</p>
      </Panel>
      <Panel span={4} title="DNS سیستم" icon={<Network size={16} />} actions={<Btn onClick={load}>خواندن</Btn>}>
        <select value={index} onChange={(e) => setIndex(+e.target.value)}>{adapters.map((a) => <option key={a.index} value={a.index}>{a.name}</option>)}</select>
        {current && <p className="muted">فعلی: <L>{current.dns.join(", ")}</L> {current.static.length ? "(دستی)" : "(خودکار)"}</p>}
        <div className="row"><Field label="اصلی" grow><input className="ltr" value={custom[0]} onChange={(e) => setCustom([e.target.value.trim(), custom[1]])} /></Field>
          <Field label="ثانویه" grow><input className="ltr" value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value.trim()])} /></Field></div>
        <div className="row"><Btn disabled={!custom[0]} onClick={() => apply(custom.filter(Boolean))}>اعمال دستی (IPv4 یا IPv6)</Btn>
          <Btn disabled={!current || !(current.name in backup)} onClick={restore}>بازگردانی تنظیم اولیه</Btn>
          <Btn kind="danger" disabled={index == null} onClick={async () => { await call("dns_reset", { index }); await load(); }}>خودکار (DHCP)</Btn></div>
        <p className="muted">ویندوز برای تغییر، تأیید Administrator می‌خواهد.</p>
      </Panel>
      <Panel span={6} title="دامنه‌های تست (اولی برای تست زنده)"><textarea className="ltr" value={domains} onChange={(e) => setDomains(e.target.value)} /></Panel>
      <Panel span={6} title="سرورها (نام | IP، https://… یا tls://…)"><textarea dir="ltr" style={{ minHeight: 160 }} value={list} onChange={(e) => setList(e.target.value)} /></Panel>
    </Sheet>
  );
}
