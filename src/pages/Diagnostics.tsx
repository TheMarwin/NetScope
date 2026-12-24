import { Cable, Route, Stethoscope } from "lucide-react";
import { useState } from "react";
import { Evidence, Probes, Status, Verdict, diagnose, lines, report } from "../logic";
import { Net, beep, call, copy, ipInfo, isTunnel, log, read, save, useStored } from "../lib";
import { Badge, Btn, L, Panel, Sheet, Table } from "../ui";

const iranian = "https://www.digikala.com\nhttps://www.aparat.com\nhttps://www.irna.ir\nhttps://snapp.ir";
const msg = (e: unknown) => String(e instanceof Error ? e.message : e);
const tone = { ok: "good", fail: "bad", unknown: "warn" } as const;

export default function Diagnostics() {
  const [target, setTarget] = useStored("diag.target", "www.google.com");
  const [sites, setSites] = useStored("direct.sites", iranian);
  const [ev, setEv] = useState<Evidence[]>([]);
  const [verdict, setVerdict] = useState<Verdict>();
  const [extra, setExtra] = useState("");
  const [context, setContext] = useState("");

  const run = async () => {
    setEv([]); setVerdict(undefined);
    const found: Evidence[] = [];
    const p: Probes = { adapter: "unknown", gateway: "unknown", dnsSystem: "unknown", dnsDoh: "unknown", tcp: "unknown", tls: "unknown", http: "unknown", domestic: "unknown", world: "unknown" };
    const add = (key: keyof Probes, status: Status, layer: string, tested: string, expected: string, actual: string, raw = actual) => {
      p[key] = status; found.push({ layer, tested, expected, actual, raw, status }); setEv([...found]);
    };
    const host = target.replace(/^https?:\/\//, "").split("/")[0];

    const adapters = await call<any[]>("adapters").catch((e) => msg(e));
    if (Array.isArray(adapters)) {
      const a = adapters.find((x) => !isTunnel(x) && x.gateway?.length);
      add("adapter", adapters.length ? "ok" : "fail", "کارت شبکه", "کارت‌های فعال ویندوز", "حداقل یک کارت فعال", adapters.map((x) => x.name).join("، ") || "هیچ", JSON.stringify(adapters));
      const gw = a?.gateway?.find((g: string) => g !== "0.0.0.0");
      if (gw) { const r = await call("ping", { host: gw, count: 3, v6: false }); add("gateway", r.received ? "ok" : "fail", "گیت‌وی", `ping ${gw}`, "پاسخ (بعضی مودم‌ها ping نمی‌دهند)", `${r.received}/${r.sent}`, r.raw); }
    } else add("adapter", "unknown", "کارت شبکه", "کارت‌های فعال", "فهرست کارت‌ها", adapters);

    const dns = async (key: "dnsSystem" | "dnsDoh", server: string, name: string) => {
      const r = await call("dns_test", { server, domain: host, count: 2 });
      add(key, r.ok && !r.poisoned ? "ok" : "fail", name, `resolve ${host} با ${server}`, "رکورد A غیر از 10.10.3x", r.ips.join(" ") || r.error, JSON.stringify(r));
      return r.ips as string[];
    };
    const sys = (Array.isArray(adapters) && adapters.find((x) => !isTunnel(x) && x.dns?.length)?.dns.find((d: string) => d.includes("."))) || "8.8.8.8";
    const plain = await dns("dnsSystem", sys, "DNS سیستم");
    const doh = await dns("dnsDoh", "https://cloudflare-dns.com/dns-query", "DNS over HTTPS");
    const ip = doh[0] ?? plain[0] ?? host;

    try { const t = await call("tcp_ping", { host: ip, port: 443 }); add("tcp", "ok", "TCP", `connect ${ip}:443`, "اتصال برقرار شود", `${t} ms`); }
    catch (e) { add("tcp", "fail", "TCP", `connect ${ip}:443`, "اتصال برقرار شود", msg(e)); }
    if (p.tcp === "ok") {
      try { const t = await call("tls_probe", { host: ip, port: 443, sni: host }); add("tls", "ok", "TLS", `handshake با SNI ${host}`, "گواهی معتبر", `${t.version} · ${t.time} ms · ${t.days} روز اعتبار`, JSON.stringify(t)); }
      catch (e) { add("tls", "fail", "TLS", `handshake با SNI ${host}`, "گواهی معتبر", msg(e)); }
    }
    const http = await call("http_check", { url: `https://${host}`, proxy: "direct" });
    add("http", http.status != null && http.status < 500 && !http.verdict.includes("فیلتر") ? "ok" : "fail", "HTTP", `GET https://${host}`, "پاسخ HTTP از مقصد", `${http.status ?? ""} ${http.verdict}`, JSON.stringify(http));

    const domestic = await Promise.all(lines(sites).map((url) => call("http_check", { url, proxy: "direct" })));
    add("domestic", domestic.some((r) => r.ok) ? "ok" : "fail", "شاهد داخلی", "سایت‌های ایرانی", "حداقل یکی باز شود", `${domestic.filter((r) => r.ok).length}/${domestic.length}`, domestic.map((r) => `${r.final_url} ${r.status ?? r.verdict}`).join("\n"));
    const world = await call("http_check", { url: "https://www.gstatic.com/generate_204", proxy: "direct" });
    add("world", world.ok ? "ok" : "fail", "شاهد خارجی", "gstatic generate_204", "کد 204", `${world.status ?? ""} ${world.verdict}`, JSON.stringify(world));

    const v = diagnose(p, found);
    const net = await ipInfo("direct").catch(() => ({}) as Net);
    setContext(`${read("net.label", "")} ${net.isp ?? "نامشخص"} AS${net.asn ?? "?"} IP ${net.ip ?? "?"}`.trim());
    setVerdict(v); beep(p.http === "ok"); log("تشخیص", { target: host, ok: p.http === "ok" ? 1 : 0, verdict: v.summary, confidence: v.confidence, probes: p });
  };

  const text = () => report(target, ev, verdict!, context);
  return (
    <Sheet>
      <Panel title="مشکل از کدام لایه است؟" icon={<Stethoscope size={16} />} actions={<><input className="ltr" style={{ width: 240 }} value={target} onChange={(e) => setTarget(e.target.value.trim())} /><Btn kind="primary" onClick={run}>اجرای تشخیص</Btn></>}>
        <p className="muted">برای سنجش خود اینترنت VPN را خاموش کن؛ در حالت TUN ترافیک «مستقیم» هم از تونل رد می‌شود.</p>
        {verdict && <>
          <p><b>{verdict.summary}</b> <Badge tone={verdict.confidence === "بالا" ? "good" : verdict.confidence === "متوسط" ? "warn" : "bad"}>اطمینان {verdict.confidence}</Badge></p>
          <p className="muted">این یک فرضیه بر پایه‌ی شواهد زیر است. گام بعد: {verdict.next}</p>
          <div className="row"><Btn onClick={() => copy(text())}>کپی گزارش</Btn><Btn onClick={async () => alert(await save("netscope-diagnosis.txt", text()))}>ذخیره‌ی گزارش</Btn></div>
        </>}
        <Table head={["لایه", "نتیجه", "چه تست شد", "انتظار", "واقعیت / خام"]} rows={ev.map((e) => [e.layer, <Badge tone={tone[e.status]}>{e.status === "ok" ? "موفق" : e.status === "fail" ? "ناموفق" : "نامشخص"}</Badge>, e.tested, e.expected,
          <details><summary>{e.actual}</summary><pre>{e.raw}</pre></details>])} />
      </Panel>
      <Panel span={5} title="سایت‌های شاهد داخلی" icon={<Cable size={16} />}><textarea className="ltr" value={sites} onChange={(e) => setSites(e.target.value)} /></Panel>
      <Panel span={7} title="مسیر و MTU" icon={<Route size={16} />} actions={<>
        <Btn onClick={async () => setExtra(await call("trace", { host: target }))}>ردیابی مسیر</Btn>
        <Btn onClick={async () => { const m = await call("mtu", { host: target }); setExtra(m ? `Path MTU ≈ ${m} bytes` : "پاسخی نیامد؛ مقصد یا مسیر ICMP را بسته است."); }}>MTU</Btn></>}>
        {extra ? <pre>{extra}</pre> : <p className="muted">مقصد همان آدرس بالاست. <L>tracert</L> تا یک دقیقه طول می‌کشد.</p>}
      </Panel>
    </Sheet>
  );
}
