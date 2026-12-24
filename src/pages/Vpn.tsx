import { ChartLine, Scissors, ShieldCheck, Stethoscope, Waves } from "lucide-react";
import { useRef, useState } from "react";
import { lines, stats } from "../logic";
import { Net, beep, call, ipInfo, log, read, useEvent, useSettings, useStored } from "../lib";
import { Badge, Btn, Chart, Facts, Field, L, Panel, Sheet, Stat, Table } from "../ui";

const MAX_COMBOS = 60;

export default function Vpn() {
  const { s } = useSettings();
  const [link, setLink] = useStored("vpn.link", "");
  const [node, setNode] = useState<any>();
  const [times, setTimes] = useState(3);
  const [runs, setRuns] = useStored<any[]>("vpn.runs.v2", []);
  const [secs, setSecs] = useState(60);
  const [points, setPoints] = useState<any[]>([]);
  const [steps, setSteps] = useState<[string, boolean, string][]>([]);
  const [verdict, setVerdict] = useState("");
  const [packets, setPackets] = useStored("frag.p", "tlshello\n1-3");
  const [sizes, setSizes] = useStored("frag.l", "10-20\n40-60\n100-200");
  const [delays, setDelays] = useStored("frag.d", "10-20\n30-50");
  const [frags, setFrags] = useState<any[]>([]);
  const [progress, setProgress] = useState("");
  const stop = useRef(false), watching = useRef(false), got = useRef<any[]>([]);
  useEvent<any>("stability", (p) => { if (!watching.current) return; got.current.push(p); setPoints([...got.current]); });

  const parse = async () => { const n = await call("parse_config", { link }); setNode(n); return n; };
  const test = (fragment: any = null) => call("xray_test", { link, xray: s.xray, times, fragment });

  const compare = async () => {
    const n = await parse();
    // direct lookup: we want the carrier, not the VPN exit
    const net = await ipInfo("direct").catch(() => ({}) as Net);
    const operator = read("net.label", "") || net.isp || "نامشخص";
    const ping = await call("ping", { host: n.host, count: times, v6: n.host.includes(":") }).catch(() => null);
    const r = await test();
    const row = { operator, ip: net.ip, server: `${n.host}:${n.port}`, ping: ping?.avg ?? null, loss: ping ? Math.round(ping.loss) : null, delay: r.avg, jitter: r.jitter, engine: r.engine, ok: r.ok, total: r.total, error: r.error, at: Date.now() };
    setRuns((o) => [row, ...o.filter((x) => !(x.operator === operator && x.server === row.server))]);
    beep(r.ok > 0); log("تست VPN", row);
  };
  const ranked = [...runs].sort((a, b) => b.ok / b.total - a.ok / a.total || (a.delay ?? 1e9) - (b.delay ?? 1e9));

  const diagnoseConfig = async () => {
    setSteps([]); setVerdict("");
    const n = await parse();
    const add = (name: string, ok: boolean, d: string) => setSteps((o) => [...o, [name, ok, d]]);
    const isIp = /^[\d.]+$/.test(n.host) || n.host.includes(":");
    let ip: string = n.host, poisoned = false;
    if (!isIp) {
      const [plain, doh] = await Promise.all(["8.8.8.8", "https://cloudflare-dns.com/dns-query"].map((server) => call("dns_test", { server, domain: n.host, count: 2 })));
      poisoned = plain.poisoned || (!plain.ok && doh.ok > 0);
      add("DNS دامنه", !poisoned && (plain.ok > 0 || doh.ok > 0), `UDP: ${plain.ips.join(" ") || plain.error} | DoH: ${doh.ips.join(" ") || doh.error}`);
      ip = doh.ips[0] ?? plain.ips[0] ?? n.host;
    }
    const tcp = await call("tcp_ping", { host: ip, port: n.port }).then((t) => ({ ok: true, d: `${t} ms` }), (e) => ({ ok: false, d: String(e) }));
    add(`TCP ${ip}:${n.port}`, tcp.ok, tcp.d);
    // a certificate error still proves the handshake travelled both ways
    const hello = (sni: string) => call("tls_probe", { host: ip, port: n.port, sni }).then((r) => ({ ok: true, d: `${r.version} · ${r.time} ms` }), (e) => ({ ok: /certificate/i.test(String(e)), d: String(e) }));
    let real = { ok: true, d: "" }, other = { ok: false, d: "" };
    if (tcp.ok && n.security !== "none") {
      real = await hello(n.sni); add(`TLS با SNI ${n.sni}`, real.ok, real.d);
      other = await hello("www.speedtest.net"); add("TLS با SNI شاهد", other.ok, other.d);
    }
    const x = tcp.ok ? await call("xray_test", { link, xray: s.xray, times: 3, fragment: null }) : null;
    if (x) add("درخواست واقعی از داخل کانفیگ", x.ok > 0, x.ok ? `${x.avg} ms (${x.ok}/${x.total})` : x.error);
    const v = x && x.ok === x.total ? "کانفیگ الان سالم است. برای افت بعد از چند ثانیه تست پایداری را بگیر."
      : poisoned ? "احتمال دستکاری DNS دامنه (اطمینان متوسط)."
      : !tcp.ok ? "TCP وصل نمی‌شود: IP/پورت مسدود یا سرور خاموش (اطمینان متوسط)."
      : !real.ok && other.ok ? "با SNI شاهد پاسخ می‌دهد ولی با SNI خودت نه: احتمال محدودیت روی دامنه (اطمینان متوسط؛ تنظیم سرور هم می‌تواند علت باشد)."
      : !real.ok ? "TLS با هر دو SNI شکست خورد: مشکل روی IP/پورت یا خود سرور (اطمینان کم)."
      : "مسیر و TLS سالم‌اند ولی کانفیگ عبور نمی‌کند: UUID، path، تنظیم پنل/CDN یا اختلال روی پروتکل را بررسی کن (اطمینان کم).";
    setVerdict(v); beep(!!x?.ok); log("عیب‌یابی VPN", { server: `${n.host}:${n.port}`, ok: x?.ok ?? 0, verdict: v });
  };

  const stability = async () => {
    setPoints([]); got.current = []; watching.current = true;
    try { await call("stability", { link, xray: s.xray, secs }); beep(true); }
    finally { watching.current = false; log("پایداری", { samples: got.current.length, lost: got.current.filter((x) => x.ping == null).length, secs }); }
  };
  // timeline events derived from the samples
  const events: [number, string][] = [];
  let up: boolean | undefined, streak = 0, longest = 0, reconnects = 0;
  for (const p of points) {
    const ok = p.ping != null;
    if (ok !== up) { events.push([p.at, ok ? (up === undefined ? "اولین درخواست موفق" : "بازیابی") : "شکست"]); if (ok && up === false) reconnects++; up = ok; }
    streak = ok ? streak + 1 : 0; longest = Math.max(longest, streak);
  }
  const st = stats(points.map((p) => p.ping));
  const speeds = points.filter((p) => p.kbps != null).map((p) => p.kbps);

  const search = async () => {
    stop.current = false; setFrags([]);
    const combos: any[] = [null];
    for (const p of lines(packets)) for (const l of lines(sizes)) for (const d of lines(delays)) combos.push({ packets: p, length: l, interval: d });
    if (combos.length > MAX_COMBOS) throw new Error(`حداکثر ${MAX_COMBOS} ترکیب در هر اجرا (الان ${combos.length})`);
    for (let i = 0; i < combos.length && !stop.current; i++) {
      setProgress(`${i + 1}/${combos.length}`);
      const r = await test(combos[i]);
      setFrags((o) => [...o, { f: combos[i], ...r }].sort((a, b) => b.ok - a.ok || (a.avg ?? 1e9) - (b.avg ?? 1e9)));
    }
    setProgress(""); beep(true);
  };

  return (
    <Sheet>
      <Panel title="کانفیگ" icon={<ShieldCheck size={16} />} actions={<><Field label="دفعات"><input type="number" min={1} max={20} value={times} onChange={(e) => setTimes(+e.target.value)} /></Field><Btn onClick={parse}>بررسی ساختار</Btn><Btn kind="primary" onClick={compare}>تست روی اینترنت فعلی</Btn></>}>
        <textarea className="ltr" placeholder="vless:// · vmess:// · trojan:// · ss:// · Xray JSON" value={link} onChange={(e) => { setLink(e.target.value.trim()); setNode(undefined); }} />
        {node && <Facts items={[["پروتکل", node.protocol], ["سرور", <L>{node.host}:{node.port}</L>], ["ترنسپورت", node.network], ["امنیت", node.security], ["SNI", <L>{node.sni}</L>], ["نام", node.name]]} />}
        <p className="muted">برای مقایسه‌ی اپراتورها: VPN سیستم خاموش، تست، تعویض اینترنت، تست دوباره. برچسب اپراتور را در داشبورد تنظیم کن.</p>
      </Panel>
      <Panel title="مقایسه‌ی اپراتورها" icon={<Waves size={16} />} actions={<button className="danger" onClick={() => setRuns([])}>پاک کردن</button>}>
        {ranked.length > 1 && <p><span className="good">بهترین: {ranked[0].operator}</span> · <span className="bad">بیشترین اختلال: {ranked.at(-1).operator}</span></p>}
        <Table head={["اپراتور", "سرور", "Ping", "تأخیر واقعی", "Jitter", "راه‌اندازی", "موفقیت", "زمان"]} rows={ranked.map((r) => [r.operator, <L>{r.server}</L>,
          r.ping != null ? <L>{r.ping} ms · {r.loss}%</L> : "بی‌پاسخ", r.delay != null ? <L>{r.delay} ms</L> : <small className="bad">{r.error}</small>, <L>{r.jitter ?? "—"}</L>, <L>{Math.round(r.engine)} ms</L>,
          <Badge tone={r.ok === r.total ? "good" : r.ok ? "warn" : "bad"}>{r.ok}/{r.total}</Badge>, new Date(r.at).toLocaleString("fa-IR")])} />
      </Panel>
      <Panel title="خط زمانی پایداری" icon={<ChartLine size={16} />} actions={<><input type="number" value={secs} min={10} max={600} onChange={(e) => setSecs(+e.target.value)} /><Btn kind="primary" onClick={stability}>اجرا (ثانیه)</Btn></>}>
        <div className="stats"><Stat label="دسترس‌پذیری" value={points.length ? `${100 - st.loss}%` : null} /><Stat label="میانگین" value={st.avg} unit="ms" /><Stat label="Jitter" value={st.jitter} unit="ms" /><Stat label="بازیابی" value={points.length ? reconnects : null} /><Stat label="بلندترین دوره‌ی پایدار" value={points.length ? longest * 2 : null} unit="ثانیه" /></div>
        <Chart series={[points.map((p) => p.ping)]} unit="ms" />
        {speeds.length > 0 && <p className="muted">سرعت نمونه‌ها (kbps): <L>{speeds.join(" · ")}</L></p>}
        <Table empty="رویدادی ثبت نشده." head={["ثانیه", "رویداد"]} rows={events.map(([at, e]) => [at, e])} />
      </Panel>
      <Panel span={6} title="دامنه، IP یا چیز دیگر؟" icon={<Stethoscope size={16} />} actions={<Btn kind="primary" onClick={diagnoseConfig}>تشخیص</Btn>}>
        {verdict && <p className="info">{verdict}</p>}
        <Table head={["مرحله", "", "جزئیات"]} rows={steps.map(([n, ok, d]) => [n, <Badge tone={ok ? "good" : "bad"}>{ok ? "موفق" : "ناموفق"}</Badge>, <small className="ltr">{d}</small>])} />
      </Panel>
      <Panel span={6} title="آزمایش فرگمنت (سرور خودت)" icon={<Scissors size={16} />} actions={<><Btn kind="primary" onClick={search}>شروع {progress}</Btn><button className="danger" onClick={() => (stop.current = true)}>توقف</button></>}>
        <div className="row">{([["packets", packets, setPackets], ["length", sizes, setSizes], ["delay ms", delays, setDelays]] as const).map(([n, v, f]) => <Field key={n} label={n} grow><textarea className="ltr" value={v} onChange={(e) => f(e.target.value)} /></Field>)}</div>
        <Table head={["تنظیم", "تأخیر", "موفقیت"]} rows={frags.map((r) => [<L>{r.f ? `${r.f.packets} · ${r.f.length} · ${r.f.interval}` : "بدون فرگمنت"}</L>, <L>{r.avg ?? "—"}</L>, <Badge tone={r.ok === r.total ? "good" : r.ok ? "warn" : "bad"}>{r.ok}/{r.total}</Badge>])} />
      </Panel>
    </Sheet>
  );
}
