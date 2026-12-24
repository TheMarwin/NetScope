import { Gauge, Globe } from "lucide-react";
import { useState } from "react";
import { stats } from "../logic";
import { beep, call, log, sleep, useEvent, useStored } from "../lib";
import { Btn, Field, L, Panel, Sheet, Stat, Table } from "../ui";
import { ProxyPick } from "./Websites";

const servers: Record<string, (b: number) => string> = {
  "Cloudflare": (b) => `https://speed.cloudflare.com/__down?bytes=${b}`,
  "Hetzner Falkenstein": () => "https://fsn1-speed.hetzner.com/1GB.bin",
  "Hetzner Helsinki": () => "https://hel1-speed.hetzner.com/1GB.bin",
  "OVH": () => "https://proof.ovh.net/files/1Gb.dat",
  "آدرس دلخواه": () => "",
};

export default function Speed() {
  const [server, setServer] = useStored("speed.server", "Cloudflare");
  const [url, setUrl] = useStored("speed.url", "");
  const [upUrl, setUpUrl] = useStored("speed.up", "https://speed.cloudflare.com/__up");
  const [mb, setMb] = useStored("speed.mb", 10);
  const [proxy, setProxy] = useState("system");
  const [live, setLive] = useState<number>();
  const [res, setRes] = useStored<any[]>("speed.res", []);
  useEvent<any>("speed", (p) => setLive(p.mbps));

  const run = async (upload: boolean) => {
    const bytes = Math.round(mb * 1e6);
    const target = upload ? upUrl : server === "آدرس دلخواه" ? url : (servers[server] ?? servers.Cloudflare)(bytes);
    if (!target) throw new Error("آدرس تست را وارد کن");
    const latency = () => call<number>("tcp_ping", { host: "1.1.1.1", port: 443 }).catch(() => null);
    const idle: (number | null)[] = [];
    for (let i = 0; i < 5; i++) idle.push(await latency());
    // latency while the link is busy exposes bufferbloat
    const loaded: (number | null)[] = [];
    let busy = true;
    const sampler = (async () => { while (busy) { loaded.push(await latency()); await sleep(500); } })();
    setLive(0);
    const r = await call("speed_test", { url: target, bytes, upload, proxy }).finally(() => (busy = false));
    await sampler;
    setLive(r.mbps);
    const row = { dir: upload ? "آپلود" : "دانلود", server: upload ? new URL(target).host : server, path: proxy === "direct" ? "مستقیم" : proxy === "system" ? "مسیر سیستم" : "پروکسی", mbps: +r.mbps.toFixed(2), mb: +(r.bytes / 1e6).toFixed(1), secs: +r.secs.toFixed(1), idle: stats(idle).avg, loaded: stats(loaded).avg, jitter: stats(loaded).jitter, at: Date.now() };
    setRes((o) => [row, ...o].slice(0, 50)); beep(true); log("سرعت", row);
  };

  return (
    <Sheet>
      <Panel title="تست سرعت" icon={<Gauge size={16} />} actions={<><Btn kind="primary" onClick={() => run(false)}>دانلود</Btn><Btn onClick={() => run(true)}>آپلود</Btn></>}>
        <div className="row">
          <Field label="سرور"><select value={server} onChange={(e) => setServer(e.target.value)}>{Object.keys(servers).map((n) => <option key={n}>{n}</option>)}</select></Field>
          <Field label="حجم (MB)"><input type="number" min={1} max={500} value={mb} onChange={(e) => setMb(+e.target.value)} /></Field>
          <Field label="مسیر"><span className="row"><ProxyPick value={proxy} set={setProxy} /></span></Field>
          {server === "آدرس دلخواه" && <Field label="آدرس دانلود" grow><input className="ltr" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>}
          <Field label="آدرس آپلود (فقط جایی که مجازی)" grow><input className="ltr" value={upUrl} onChange={(e) => setUpUrl(e.target.value)} /></Field>
        </div>
        <div className="stats"><Stat label="سرعت" value={live?.toFixed(1)} unit="Mbps" tone="info" /><Stat label="تأخیر بیکار" value={res[0]?.idle} unit="ms" /><Stat label="تأخیر زیر بار" value={res[0]?.loaded} unit="ms" /><Stat label="Jitter زیر بار" value={res[0]?.jitter} unit="ms" /></div>
      </Panel>
      <Panel span={8} title="نتایج" actions={<button onClick={() => setRes([])}>پاک کردن</button>}>
        <Table head={["نوع", "سرور", "مسیر", "Mbps", "حجم", "مدت", "تأخیر", "زمان"]} rows={res.map((r) => [r.dir, r.server, r.path, <b><L>{r.mbps}</L></b>, <L>{r.mb} MB</L>, <L>{r.secs}s</L>, <L>{r.idle ?? "—"} → {r.loaded ?? "—"}</L>, new Date(r.at).toLocaleString("fa-IR")])} />
        <p className="muted">نتایج سرورهای مختلف روش یکسانی ندارند؛ هر سرور را با خودش مقایسه کن.</p>
      </Panel>
      <Panel span={4} title="سایت‌های تست سرعت" icon={<Globe size={16} />}>
        <div className="row">{[["speedtest.net", "https://www.speedtest.net"], ["fast.com", "https://fast.com"], ["Cloudflare", "https://speed.cloudflare.com"]].map(([n, u]) => <Btn key={n} onClick={() => call("open_site", { label: n, url: u })}>{n}</Btn>)}</div>
        <p className="muted">در پنجره‌ی جدا باز می‌شوند و نتیجه‌شان ثبت نمی‌شود.</p>
      </Panel>
    </Sheet>
  );
}
