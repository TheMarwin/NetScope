import { Gauge, Globe, Radar } from "lucide-react";
import { useEffect, useState } from "react";
import { call, lines, log, on, useApp, useStored } from "../lib";
import { Badge, Btn, Card, Field, Table } from "../ui";
import { ipInfo } from "./Dashboard";

const servers: Record<string, (b: number) => string> = {
  "Cloudflare": (b) => `https://speed.cloudflare.com/__down?bytes=${b}`,
  "Hetzner (Falkenstein)": () => "https://fsn1-speed.hetzner.com/1GB.bin",
  "Hetzner (Helsinki)": () => "https://hel1-speed.hetzner.com/1GB.bin",
  "OVH": () => "https://proof.ovh.net/files/1Gb.dat",
};
const proxies = [["system", "مسیر فعلی (با VPN اگر وصل است)"], ["direct", "مستقیم"]];
const ProxyPick = ({ value, set }: { value: string; set: (v: string) => void }) => (<>
  <select value={proxies.some((p) => p[0] === value) ? value : "custom"} onChange={(e) => set(e.target.value === "custom" ? "socks5h://127.0.0.1:2334" : e.target.value)}>
    {proxies.map(([v, n]) => <option key={v} value={v}>{n}</option>)}<option value="custom">پروکسی محلی</option></select>
  {!proxies.some((p) => p[0] === value) && <input className="ltr" value={value} onChange={(e) => set(e.target.value)} />}
</>);

export function Speed() {
  const { beep } = useApp();
  const [server, setServer] = useStored("speed.server", "Cloudflare");
  const [mb, setMb] = useStored("speed.mb", 10);
  const [proxy, setProxy] = useState("system");
  const [live, setLive] = useState<number>();
  const [res, setRes] = useState<any[]>([]);
  useEffect(() => { const un = on<any>("speed", (p) => setLive(p.mbps)); return () => { un.then((f) => f()); }; }, []);
  const run = async (upload: boolean) => {
    const bytes = Math.round(mb * 1e6);
    setLive(0);
    const url = upload ? "https://speed.cloudflare.com/__up" : (servers[server] ?? servers.Cloudflare)(bytes);
    const r = await call("speed_test", { url, bytes, upload, proxy });
    setLive(r.mbps);
    const row = { dir: upload ? "آپلود" : "دانلود", server: upload ? "Cloudflare" : server, mbps: r.mbps.toFixed(2), mb: (r.bytes / 1e6).toFixed(1), secs: r.secs.toFixed(1) };
    setRes((o) => [row, ...o]); beep(true); log("سرعت", row);
  };
  return (<>
    <Card title="تست سرعت" icon={<Gauge size={17} />} actions={<><Btn kind="primary" onClick={() => run(false)}>دانلود</Btn><Btn onClick={() => run(true)}>آپلود</Btn></>}>
      <div className="row">
        <Field label="سرور"><select value={server} onChange={(e) => setServer(e.target.value)}>{Object.keys(servers).map((n) => <option key={n}>{n}</option>)}</select></Field>
        <Field label="حجم (MB)"><input type="number" min={1} max={500} value={mb} onChange={(e) => setMb(+e.target.value)} /></Field>
        <ProxyPick value={proxy} set={setProxy} />
      </div>
      <p><b className="big info">{live?.toFixed(1) ?? "—"}</b> Mbps</p>
      <Table head={["نوع", "سرور", "Mbps", "حجم", "ثانیه"]} rows={res.map((r) => [r.dir, r.server, <b>{r.mbps}</b>, `${r.mb} MB`, r.secs])} />
    </Card>
    <Card title="سایت‌های تست سرعت" icon={<Globe size={17} />}>
      <div className="row">{[["speedtest", "https://www.speedtest.net"], ["fast", "https://fast.com"], ["cloudflare", "https://speed.cloudflare.com"]].map(([n, u]) =>
        <Btn key={n} onClick={() => call("open_site", { label: n, url: u })}>{n}</Btn>)}</div>
      <p className="muted">در پنجره‌ی جدا داخل برنامه باز می‌شوند.</p>
    </Card>
  </>);
}

const worldSites = "https://gemini.google.com\nhttps://chatgpt.com\nhttps://claude.ai\nhttps://www.youtube.com\nhttps://www.instagram.com\nhttps://web.telegram.org\nhttps://x.com\nhttps://github.com\nhttps://hub.docker.com\nhttps://www.spotify.com";

export function Sites() {
  const { beep } = useApp();
  const [list, setList] = useStored("sites.list", worldSites);
  const [proxy, setProxy] = useState("system");
  const [info, setInfo] = useState<any>();
  const [res, setRes] = useState<any[]>([]);
  const run = async () => {
    setRes([]);
    setInfo(await ipInfo(proxy).catch(() => null));
    let pass = 0;
    await Promise.all(lines(list).map(async (url) => {
      const r = await call("http_check", { url, proxy });
      if (r.ok) pass++;
      setRes((o) => [...o, { url, ...r }]);
    }));
    beep(pass > 0); log("سایت‌ها", { pass, total: lines(list).length });
  };
  return (<>
    <Card title="دسترسی به سایت‌های خارجی" icon={<Globe size={17} />} actions={<><ProxyPick value={proxy} set={setProxy} /><Btn kind="primary" onClick={run}>تست همه</Btn></>}>
      {info && <p><Badge tone={info.country === "IR" ? "warn" : "good"}>{info.country === "IR" ? "VPN تشخیص داده نشد" : `VPN وصل است (${info.country})`}</Badge> <span className="ltr muted">{info.ip}</span></p>}
      <Table head={["سایت", "کد", "نتیجه", "زمان"]} rows={res.map((r) => [<span className="ltr">{r.url}</span>, r.status ?? "—", <span className={r.ok ? "good" : "bad"}>{r.verdict}</span>, `${Math.round(r.time)} ms`])} />
    </Card>
    <Card title="لیست سایت‌ها" icon={<Globe size={17} />}><textarea style={{ minHeight: 240 }} value={list} onChange={(e) => setList(e.target.value)} /></Card>
  </>);
}

export function RadarPage() {
  const [token, setToken] = useStored("radar.cf", "");
  const [outages, setOutages] = useState<any[]>([]);
  const load = async () => {
    const r = await call("http_get", { url: "https://api.cloudflare.com/client/v4/radar/annotations/outages?location=IR&dateRange=28d&format=json", proxy: "system", token });
    const j = JSON.parse(r.body);
    if (!j.success) throw new Error(j.errors?.[0]?.message ?? `HTTP ${r.status}`);
    setOutages(j.result.annotations);
  };
  return (<>
    <Card title="رادارهای وضعیت اینترنت" icon={<Radar size={17} />}>
      <div className="row">{[["chabokan", "چابکان", "https://radar.chabokan.net/"], ["arvan", "ابر آروان", "https://radar.arvancloud.ir/"], ["cloudflare", "Cloudflare Radar (ایران)", "https://radar.cloudflare.com/ir"]].map(([id, n, url]) =>
        <Btn key={id} onClick={() => call("open_site", { label: id, url })}>{n}</Btn>)}</div>
    </Card>
    <Card title="قطعی‌های ثبت‌شده‌ی ایران در ۲۸ روز اخیر" icon={<Radar size={17} />} actions={<Btn onClick={load}>دریافت</Btn>}>
      <Field label="توکن API کلادفلر (رایگان، دسترسی Radar Read)"><input className="ltr" type="password" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
      <Table head={["شروع", "پایان", "توضیح"]} rows={outages.map((o) => [o.startDate?.slice(0, 16), o.endDate?.slice(0, 16) ?? "ادامه دارد", o.description])} />
    </Card>
  </>);
}
