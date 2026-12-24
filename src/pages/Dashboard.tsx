import { Activity, AlertTriangle, Fingerprint, HeartPulse, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { go } from "../App";
import { health, stats } from "../logic";
import { Net, beep, call, inApp, ipInfo, isTunnel, sleep, useNow, useSettings, useStored } from "../lib";
import { Btn, Chart, Facts, L, Panel, Sheet, Stat, Table } from "../ui";

export default function Dashboard() {
  const { s: settings, set } = useSettings();
  const [net, setNet] = useStored<Net>("net", {});
  const [label, setLabel] = useStored("net.label", "");
  const [adapters, setAdapters] = useState<any[]>([]);
  const [tz, setTz] = useState("");
  const [interval, setIntervalS] = useState(1);
  const [running, setRunning] = useState(false);
  const [samples, setSamples] = useState<(number | null)[]>([]);
  const [dns, setDns] = useState<{ ok: number; total: number } | null>(null);
  const [since, setSince] = useState<number | null>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const down = useRef(false);
  const now = useNow();
  const target = settings.pingTarget;

  const identify = async () => {
    const [v4, a, z] = await Promise.all([ipInfo("system"), call<any[]>("adapters").catch(() => []), call<string>("tz_get").catch(() => "")]);
    const ip6 = await call("http_get", { url: "https://api6.ipify.org", proxy: "system" }).then((r) => r.body as string, () => undefined);
    setNet({ ...v4, ip6 }); setAdapters(a); setTz(z);
  };
  const loadAlerts = async () => {
    const [ev, hist] = await Promise.all([call<any[]>("events_list", { limit: 8 }), call<any[]>("history_list", { limit: 100 })]);
    const failed = hist.filter((h) => /"(ok|pass)":0|"status":"dirty"/.test(h.data)).slice(0, 5).map((h) => ({ ts: h.ts, name: h.kind, up: false, detail: "تست ناموفق" }));
    setAlerts([...ev.map((e) => ({ ...e, name: e.monitor })), ...failed].sort((a, b) => b.ts - a.ts).slice(0, 8));
  };
  useEffect(() => { if (inApp) { identify().catch(() => {}); loadAlerts().catch(() => {}); } }, []);

  useEffect(() => {
    if (!running) return;
    let alive = true;
    (async () => {
      for (let i = 0; alive; i++) {
        const start = Date.now();
        const r = await call("ping", { host: target, count: 1, v6: target.includes(":") }).catch(() => null);
        if (!alive) return;
        setSamples((d) => [...d.slice(-119), r?.avg ?? null]);
        // one DNS probe every 10 samples feeds the health score
        if (i % 10 === 0) {
          const ok = await call("dns_probe", { server: "8.8.8.8", domain: "www.google.com" }).then(() => 1, () => 0);
          setDns((d) => ({ ok: (d?.ok ?? 0) + ok, total: (d?.total ?? 0) + 1 }));
        }
        await sleep(Math.max(0, interval * 1000 - (Date.now() - start)));
      }
    })();
    return () => { alive = false; };
  }, [running, target, interval]);

  useEffect(() => {
    const lost = samples.length >= 3 && samples.slice(-3).every((x) => x == null);
    if (!down.current && lost) { down.current = true; setSince(null); beep(false); }
    else if (samples.length && samples.at(-1) != null) {
      if (down.current) { down.current = false; beep(true); }
      setSince((t) => t ?? Date.now());
    }
  }, [samples]);

  const st = stats(samples);
  const score = health(samples, dns);
  const physical = adapters.find((a) => !isTunnel(a) && a.gateway?.length) ?? adapters[0];
  const tunnel = adapters.find(isTunnel);
  const uptime = since ? new Date(now - since).toISOString().slice(11, 19) : "—";

  return (
    <Sheet>
      <Panel span={12} title="هویت شبکه" icon={<Fingerprint size={16} />} actions={<>
        <input placeholder="برچسب: همراه اول، ایرانسل، خانه…" value={label} onChange={(e) => setLabel(e.target.value)} list="labels" />
        <datalist id="labels">{["همراه اول", "ایرانسل", "رایتل", "اینترنت خانه", "اینترنت محل کار"].map((x) => <option key={x} value={x} />)}</datalist>
        <Btn onClick={identify}>شناسایی</Btn></>}>
        <Facts items={[
          ["IPv4 عمومی", <L>{net.ip}</L>], ["IPv6 عمومی", net.ip6 ? <L>{net.ip6}</L> : "در دسترس نیست"], ["اپراتور / ISP", net.isp], ["ASN", net.asn && <L>AS{net.asn}</L>],
          ["موقعیت تقریبی IP (نه لزوماً مکان تو)", net.country && `${net.city ?? ""} ${net.country}`], ["کارت شبکه", physical?.name], ["نوع اتصال", physical && `${physical.type} · ${physical.speed}`],
          ["گیت‌وی", <L>{physical?.gateway?.join(", ")}</L>], ["DNS فعال", <L>{physical?.dns?.join(", ")}</L>],
          ["وضعیت VPN (برآورد)", tunnel ? `تونل فعال: ${tunnel.name}` : net.country && net.country !== "IR" ? "IP خروجی خارج از ایران" : "تونلی دیده نشد"], ["منطقه زمانی", <L>{tz}</L>],
        ]} />
      </Panel>

      <Panel span={8} title="تأخیر زنده" icon={<Activity size={16} />} actions={<>
        <input className="ltr" style={{ width: 180 }} value={target} onChange={(e) => set({ pingTarget: e.target.value.trim() })} />
        <select value={interval} onChange={(e) => setIntervalS(+e.target.value)}>{[1, 2, 5, 10].map((n) => <option key={n} value={n}>هر {n} ثانیه</option>)}</select>
        <Btn kind={running ? "danger" : "primary"} onClick={() => { if (!running) { setSamples([]); setDns(null); setSince(null); down.current = false; } setRunning(!running); }}>{running ? "توقف" : "شروع"}</Btn></>}>
        <div className="stats">
          <Stat label="الان" value={samples.at(-1)} unit="ms" tone="info" /><Stat label="میانگین" value={st.avg} unit="ms" /><Stat label="کمینه" value={st.min} unit="ms" /><Stat label="بیشینه" value={st.max} unit="ms" />
          <Stat label="Jitter" value={st.jitter} unit="ms" /><Stat label="Packet Loss" value={`${st.loss}%`} tone={st.loss > 5 ? "bad" : "good"} /><Stat label="پایداری" value={uptime} />
        </div>
        <Chart series={[samples]} unit="ms" slots={120} height={170} />
      </Panel>

      <Panel span={4} title="سلامت اتصال" icon={<HeartPulse size={16} />}>
        {score ? <>
          <div className="stats"><Stat label="امتیاز از ۱۰۰" value={score.score} tone={score.score >= 80 ? "good" : score.score >= 50 ? "warn" : "bad"} /></div>
          <Table head={["معیار", "مبنا", "جریمه"]} rows={score.parts.map((p) => [p.name, p.basis, <L>-{p.penalty}</L>])} />
        </> : <p className="muted">برای امتیازدهی حداقل ۲۰ نمونه لازم است ({samples.length}/20). پینگ زنده را شروع کن.</p>}
        <p className="muted">امتیاز فقط وضعیت همین مقصد و DNS نمونه را نشان می‌دهد، نه کل اینترنت.</p>
      </Panel>

      <Panel span={4} title="اقدام سریع" icon={<Zap size={16} />}>
        <div className="row">{[["diag", "تست اتصال اینترنت"], ["dns", "تست DNS"], ["vpn", "تست VPN"], ["web", "تست سایت‌ها"], ["speed", "تست سرعت"], ["diag", "عیب‌یابی مشکل"]].map(([id, n]) => <button key={n} onClick={() => go(id)}>{n}</button>)}</div>
      </Panel>
      <Panel span={8} title="هشدارها و خطاهای اخیر" icon={<AlertTriangle size={16} />} actions={<Btn kind="ghost" onClick={loadAlerts}>تازه‌سازی</Btn>}>
        <Table empty="قطعی یا تست ناموفقی ثبت نشده." head={["زمان", "مورد", "وضعیت"]} rows={alerts.map((a) => [new Date(a.ts * 1000).toLocaleString("fa-IR"), a.name, <span className={a.up ? "good" : "bad"}>{a.up ? "وصل شد" : a.detail}</span>])} />
      </Panel>
    </Sheet>
  );
}
