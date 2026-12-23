import { Activity, Cable, MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { avg, call, lines, log, useApp, useStored } from "../lib";
import { Badge, Btn, Card, Chart, Field, Table } from "../ui";

export async function ipInfo(proxy: string) {
  const r = await call("http_get", { url: "https://ipwho.is/", proxy });
  const j = JSON.parse(r.body);
  return { ip: j.ip as string, country: j.country_code as string, isp: (j.connection?.isp || j.connection?.org || "?") as string };
}
const iranian = "https://www.digikala.com\nhttps://www.aparat.com\nhttps://www.irna.ir\nhttps://snapp.ir\nhttps://www.varzesh3.com";

export default function Dashboard() {
  const { beep } = useApp();
  const [host, setHost] = useStored("live.host", "1.1.1.1");
  const [running, setRunning] = useState(false);
  const [data, setData] = useState<(number | null)[]>([]);
  const [sites, setSites] = useStored("direct.sites", iranian);
  const [res, setRes] = useState<any[]>([]);
  const [verdict, setVerdict] = useState<{ tone: "good" | "warn" | "bad"; text: string }>();
  const [info, setInfo] = useState<any>();
  const down = useRef(false);

  useEffect(() => {
    if (!running) return;
    let alive = true;
    (async () => {
      while (alive) {
        const r = await call("ping", { host, count: 1, v6: false }).catch(() => null);
        if (!alive) return;
        setData((d) => [...d.slice(-59), r?.avg ?? null]);
        await new Promise((f) => setTimeout(f, 1000));
      }
    })();
    return () => { alive = false; };
  }, [running, host]);

  // alert on three lost pings in a row, and again on recovery
  useEffect(() => {
    const last = data.slice(-3);
    if (!down.current && last.length === 3 && last.every((x) => x == null)) { down.current = true; beep(false); }
    else if (down.current && data.at(-1) != null) { down.current = false; beep(true); }
  }, [data, beep]);

  const loss = data.length ? Math.round((data.filter((d) => d == null).length / data.length) * 100) : 0;
  const ok = data.filter((d): d is number => d != null);
  const jitter = avg(ok.slice(1).map((v, i) => Math.abs(v - ok[i])));

  const check = async () => {
    setVerdict(undefined); setRes([]);
    const out = await Promise.all(lines(sites).map(async (url) => ({ url, ...(await call("http_check", { url, proxy: "direct" })) })));
    setRes(out);
    const pass = out.filter((r) => r.ok).length;
    const world = await call("http_check", { url: "https://www.gstatic.com/generate_204", proxy: "direct" });
    const v = pass === 0 ? { tone: "bad" as const, text: "سایت‌های داخلی هم باز نمی‌شوند: مشکل از ریشه است (وای‌فای، مودم یا اپراتور)، نه VPN." }
      : !world.ok ? { tone: "warn" as const, text: "اینترنت داخلی وصل است ولی خارج در دسترس نیست." }
      : { tone: "good" as const, text: "اینترنت پایه سالم است؛ اگر VPN وصل نمی‌شود مشکل از کانفیگ یا مسیر سرور است." };
    setVerdict(v); beep(pass > 0); log("اتصال پایه", { pass, total: out.length, verdict: v.text });
  };

  return (<>
    <Card title="نمایش زنده Ping و Packet Loss" icon={<Activity size={17} />} actions={<>
      <input className="ltr" value={host} onChange={(e) => setHost(e.target.value)} />
      <Btn kind={running ? "danger" : "primary"} onClick={() => setRunning(!running)}>{running ? "توقف" : "شروع"}</Btn></>}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div className="radar" style={{ opacity: running ? 1 : 0.35 }} />
        <Field label="پینگ (ms)"><b className="big">{data.at(-1) ?? "—"}</b></Field>
        <Field label="Packet Loss"><b className={`big ${loss > 5 ? "bad" : "good"}`}>{loss}%</b></Field>
        <Field label="Jitter (ms)"><b className="big">{jitter ?? "—"}</b></Field>
      </div>
      <Chart data={data} unit="ms" />
    </Card>

    <Card title="وضعیت اتصال فعلی" icon={<MapPin size={17} />} actions={<Btn onClick={async () => setInfo(await ipInfo("system"))}>شناسایی</Btn>}>
      {info ? <>
        <div className="row"><Badge tone={info.country === "IR" ? "info" : "good"}>{info.country === "IR" ? "بدون VPN" : "VPN / IP خارجی"}</Badge><span className="ltr">{info.ip} · {info.country}</span></div>
        <p>{info.isp}</p></> : <p className="muted">IP، کشور و اپراتور فعلی را نشان می‌دهد.</p>}
    </Card>

    <Card title="مشکل از VPN است یا اینترنت؟" icon={<Cable size={17} />} actions={<Btn kind="primary" onClick={check}>تست اتصال پایه</Btn>}>
      <p className="muted">برای نتیجه‌ی دقیق VPN را خاموش کن (در حالت TUN ترافیک مستقیم هم از VPN رد می‌شود).</p>
      <textarea value={sites} onChange={(e) => setSites(e.target.value)} />
      {verdict && <p className={verdict.tone}>{verdict.text}</p>}
      <Table head={["سایت", "نتیجه", "زمان"]} rows={res.map((r) => [<span className="ltr">{r.url}</span>, <Badge tone={r.ok ? "good" : "bad"}>{r.status ?? r.verdict}</Badge>, `${Math.round(r.time)} ms`])} />
    </Card>
  </>);
}
