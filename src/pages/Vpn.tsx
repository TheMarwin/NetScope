import { Scissors, ShieldCheck, Stethoscope, Waves } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { avg, call, lines, log, on, useApp, useStored } from "../lib";
import { Badge, Btn, Card, Chart, Field, Table } from "../ui";
import { ipInfo } from "./Dashboard";

function Config({ value, set }: { value: string; set: (v: string) => void }) {
  return <textarea placeholder="vless:// | vmess:// | trojan://" value={value} onChange={(e) => set(e.target.value.trim())} />;
}

export function Compare() {
  const { s, beep } = useApp();
  const [link, setLink] = useStored("vpn.link", "");
  const [times, setTimes] = useState(3);
  const [label, setLabel] = useState("");
  const [runs, setRuns] = useStored<any[]>("vpn.runs", []);

  const test = async () => {
    const node = await call("parse_config", { link });
    // direct lookup so the operator is detected, not the VPN exit
    const info = await ipInfo("direct").catch(() => null);
    const operator = label.trim() || info?.isp || "نامشخص";
    const ping = await call("ping", { host: node.host, count: times, v6: node.host.includes(":") }).catch(() => null);
    const r = await call("xray_test", { link, xray: s.xray, times, fragment: null });
    const row = { operator, server: `${node.host}:${node.port}`, name: node.name, ping: ping?.avg ?? null, loss: ping?.loss ?? null, delay: r.avg, ok: r.ok, total: r.total, error: r.error, at: Date.now() };
    setRuns((o) => [row, ...o.filter((x) => !(x.operator === operator && x.server === row.server))]);
    beep(r.ok > 0); log("تست کانفیگ", row);
  };
  const score = (r: any) => (r.total - r.ok) * 100000 + (r.delay ?? 99999);
  const ranked = [...runs].sort((a, b) => score(a) - score(b));

  return (<>
    <Card title="تست کانفیگ روی هر اینترنت" icon={<ShieldCheck size={17} />} actions={<><Btn kind="primary" onClick={test}>تست روی اینترنت فعلی</Btn><Btn kind="danger" onClick={() => setRuns([])}>پاک کردن مقایسه</Btn></>}>
      <Config value={link} set={setLink} />
      <div className="row"><Field label="دفعات تست"><input type="number" min={1} max={20} value={times} onChange={(e) => setTimes(+e.target.value)} /></Field>
        <Field label="نام اپراتور (خالی = خودکار)"><input value={label} placeholder="همراه اول، ایرانسل، ..." onChange={(e) => setLabel(e.target.value)} /></Field></div>
      <p className="muted">VPN سیستم را خاموش کن، تست بگیر، اینترنت را عوض کن و دوباره بزن.</p>
    </Card>
    <Card title="مقایسه‌ی اپراتورها" icon={<Waves size={17} />}>
      {ranked.length > 1 && <p><span className="good">بهترین: {ranked[0].operator}</span> · <span className="bad">بیشترین اختلال: {ranked.at(-1).operator}</span></p>}
      <Table head={["اپراتور", "سرور", "پینگ", "تأخیر واقعی", "موفق"]} rows={ranked.map((r) => [
        r.operator, <span className="ltr">{r.server}</span>, r.ping != null ? `${r.ping} ms (${Math.round(r.loss)}% loss)` : "بدون پاسخ",
        r.delay != null ? `${r.delay} ms` : <small className="bad">{r.error}</small>, <Badge tone={r.ok === r.total ? "good" : r.ok ? "warn" : "bad"}>{r.ok}/{r.total}</Badge>])} />
    </Card>
  </>);
}

export function Fragment() {
  const { s, beep } = useApp();
  const [link, setLink] = useStored("vpn.link", "");
  const [packets, setPackets] = useStored("frag.p", "tlshello\n1-3\n1-1");
  const [sizes, setSizes] = useStored("frag.l", "1-3\n10-20\n40-60\n100-200\n300-500");
  const [delays, setDelays] = useStored("frag.d", "1-2\n10-20\n30-50");
  const [times, setTimes] = useState(3);
  const [res, setRes] = useState<any[]>([]);
  const [progress, setProgress] = useState("");
  const stop = useRef(false);

  const run = async () => {
    stop.current = false; setRes([]);
    const combos: (any | null)[] = [null];
    for (const p of lines(packets)) for (const l of lines(sizes)) for (const d of lines(delays)) combos.push({ packets: p, length: l, interval: d });
    for (let i = 0; i < combos.length && !stop.current; i++) {
      setProgress(`${i + 1} / ${combos.length}`);
      const r = await call("xray_test", { link, xray: s.xray, times, fragment: combos[i] });
      setRes((o) => [...o, { f: combos[i], ...r }].sort((a, b) => b.ok - a.ok || (a.avg ?? 1e9) - (b.avg ?? 1e9)));
    }
    setProgress(""); beep(true); log("فرگمنت", { combos: combos.length });
  };

  return (<>
    <Card title="جست‌وجوی بهترین فرگمنت" icon={<Scissors size={17} />} actions={<><Btn kind="primary" onClick={run}>شروع</Btn><button className="danger" onClick={() => (stop.current = true)}>توقف</button></>}>
      <Config value={link} set={setLink} />
      <div className="row">
        {([["packets", packets, setPackets], ["length (بایت)", sizes, setSizes], ["delay (ms)", delays, setDelays]] as const).map(([n, v, f]) =>
          <div className="grow" key={n}><Field label={n}><textarea value={v} onChange={(e) => f(e.target.value)} /></Field></div>)}
      </div>
      <Field label="دفعات هر ترکیب"><input type="number" min={1} max={10} value={times} onChange={(e) => setTimes(+e.target.value)} /></Field>
      <p className="muted">ردیف «بدون فرگمنت» مبنای مقایسه است. {progress && <b className="info">در حال تست {progress}</b>}</p>
    </Card>
    <Card title="نتایج (بهترین بالا)" icon={<Waves size={17} />}>
      <Table head={["packets", "length", "delay", "تأخیر", "موفق", ""]} rows={res.map((r) => [
        r.f?.packets ?? "بدون فرگمنت", r.f?.length ?? "—", r.f?.interval ?? "—", r.avg != null ? `${r.avg} ms` : "—",
        <Badge tone={r.ok === r.total ? "good" : r.ok ? "warn" : "bad"}>{r.ok}/{r.total}</Badge>,
        r.f && <button onClick={() => navigator.clipboard.writeText(`${r.f.packets},${r.f.length},${r.f.interval}`)}>کپی</button>])} />
    </Card>
  </>);
}

export function Disrupt() {
  const { s, beep } = useApp();
  const [link, setLink] = useStored("vpn.link", "");
  const [secs, setSecs] = useState(60);
  const [points, setPoints] = useState<any[]>([]);
  const [steps, setSteps] = useState<{ name: string; ok: boolean; detail: string }[]>([]);
  const [verdict, setVerdict] = useState("");
  const active = useRef(false);
  useEffect(() => { const un = on<any>("stability", (p) => active.current && setPoints((o) => [...o, p])); return () => { un.then((f) => f()); }; }, []);

  const diagnose = async () => {
    setSteps([]); setVerdict("");
    const n = await call("parse_config", { link });
    const add = (name: string, ok: boolean, detail: string) => setSteps((o) => [...o, { name, ok, detail }]);
    const isIp = /^[\d.]+$/.test(n.host) || n.host.includes(":");
    let ip: string = n.host, poisoned = false;
    if (!isIp) {
      const [plain, doh] = await Promise.all(["8.8.8.8", "https://cloudflare-dns.com/dns-query"].map((server) => call("dns_test", { server, domain: n.host, count: 2 })));
      poisoned = plain.poisoned || (!plain.ok && doh.ok > 0);
      add("DNS دامنه", !poisoned && (plain.ok > 0 || doh.ok > 0), `UDP: ${plain.ips.join(" ") || plain.error} | DoH: ${doh.ips.join(" ") || doh.error}`);
      ip = doh.ips[0] ?? plain.ips[0] ?? n.host;
    }
    const tcp = await call("tcp_ping", { host: ip, port: n.port }).then((t) => ({ ok: true, d: `${t} ms` }), (e) => ({ ok: false, d: String(e) }));
    add(`TCP به ${ip}:${n.port}`, tcp.ok, tcp.d);
    // a certificate error still proves the handshake travelled both ways
    const hello = (sni: string) => call("tls_probe", { host: ip, port: n.port, sni }).then((r) => ({ ok: true, d: `${r.version} · ${r.time} ms` }), (e) => ({ ok: /certificate/i.test(String(e)), d: String(e) }));
    let real = { ok: true, d: "" }, other = { ok: false, d: "" };
    if (tcp.ok && n.security !== "none") {
      real = await hello(n.sni); add(`TLS با SNI ${n.sni}`, real.ok, real.d);
      other = await hello("www.speedtest.net"); add("TLS با SNI بی‌خطر (شاهد)", other.ok, other.d);
    }
    const x = tcp.ok ? await call("xray_test", { link, xray: s.xray, times: 3, fragment: null }) : null;
    if (x) add("عبور واقعی از کانفیگ", x.ok > 0, x.ok ? `${x.avg} ms (${x.ok}/${x.total})` : x.error);
    const v = x?.ok === x?.total && x ? "کانفیگ الان سالم است. برای افت بعد از چند ثانیه، تست پایداری را بگیر."
      : poisoned ? "احتمالاً DNS دامنه دستکاری شده؛ IP را مستقیم بگذار یا DoH استفاده کن."
      : !tcp.ok ? "TCP وصل نمی‌شود: IP یا پورت مسدود است (یا سرور خاموش است)."
      : !real.ok && other.ok ? "با SNI دیگر رد می‌شود ولی با SNI خودت نه: به احتمال زیاد دامنه/ساب‌دامین فیلتر شده."
      : !real.ok ? "دست‌دهی TLS با هر دو SNI شکست خورد: مشکل روی IP/پورت یا خود سرور است."
      : "مسیر و TLS سالم‌اند ولی کانفیگ رد نمی‌شود: UUID، path، تنظیم پنل/CDN یا اختلال روی پروتکل را چک کن.";
    setVerdict(v); beep(!!x?.ok); log("عیب‌یابی", { server: `${n.host}:${n.port}`, verdict: v });
  };
  const stability = async () => {
    setPoints([]); active.current = true;
    try { await call("stability", { link, xray: s.xray, secs }); beep(true); } finally { active.current = false; }
  };
  const pings = points.map((p) => p.ping as number | null);
  const firstFail = points.find((p) => p.ping == null);
  const speeds = points.filter((p) => p.kbps != null).map((p) => p.kbps as number);

  return (<>
    <Card title="دامنه فیلتر است، IP یا چیز دیگر؟" icon={<Stethoscope size={17} />} actions={<Btn kind="primary" onClick={diagnose}>تشخیص</Btn>}>
      <Config value={link} set={setLink} />
      <p className="muted">VPN سیستم خاموش باشد تا مسیر واقعی سنجیده شود.</p>
      {verdict && <p className="info"><b>{verdict}</b></p>}
      <Table head={["مرحله", "", "جزئیات"]} rows={steps.map((x) => [x.name, <Badge tone={x.ok ? "good" : "bad"}>{x.ok ? "OK" : "خطا"}</Badge>, <small className="ltr">{x.detail}</small>])} />
    </Card>
    <Card title="پایداری بعد از اتصال" icon={<Waves size={17} />} actions={<><input type="number" value={secs} min={10} max={600} onChange={(e) => setSecs(+e.target.value)} /><Btn kind="primary" onClick={stability}>اجرای تست (ثانیه)</Btn></>}>
      <Chart data={pings} unit="ms" />
      <div className="row">
        <Field label="میانگین"><b>{avg(pings.filter((p): p is number => p != null)) ?? "—"} ms</b></Field>
        <Field label="از دست رفته"><b>{pings.filter((p) => p == null).length} / {pings.length}</b></Field>
        <Field label="اولین قطعی"><b>{firstFail ? `ثانیه ${firstFail.at}` : "—"}</b></Field>
        <Field label="سرعت نمونه (kbps)"><b className="ltr">{speeds.join(" · ") || "—"}</b></Field>
      </div>
      {firstFail?.error && <small className="bad">{firstFail.error}</small>}
    </Card>
  </>);
}
