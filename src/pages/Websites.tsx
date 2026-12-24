import { Globe, ListChecks } from "lucide-react";
import { useState } from "react";
import { lines } from "../logic";
import { beep, call, ipInfo, log, useStored } from "../lib";
import { Badge, Btn, L, Panel, Sheet, Table } from "../ui";

export function ProxyPick({ value, set }: { value: string; set: (v: string) => void }) {
  const preset = value === "system" || value === "direct";
  return (<>
    <select value={preset ? value : "custom"} onChange={(e) => set(e.target.value === "custom" ? "socks5h://127.0.0.1:2334" : e.target.value)}>
      <option value="system">مسیر سیستم (با VPN اگر وصل است)</option><option value="direct">مستقیم</option><option value="custom">پروکسی محلی</option></select>
    {!preset && <input className="ltr" value={value} onChange={(e) => set(e.target.value)} />}
  </>);
}
const defaults = "digikala.com\naparat.com\nirna.ir\ngoogle.com\ngemini.google.com\ngithub.com";

function category(r: any) {
  if (r.status != null) {
    if (r.verdict.includes("فیلتر")) return ["صفحه‌ی فیلترینگ", "bad"] as const;
    if (r.redirected && r.status < 400) return ["Redirect", "good"] as const;
    const map: Record<number, string> = { 403: "Forbidden", 404: "Not Found", 429: "Rate Limited" };
    return r.status < 400 ? (["Success", "good"] as const) : r.status >= 500 ? (["Server Error", "warn"] as const) : ([map[r.status] ?? `HTTP ${r.status}`, "warn"] as const);
  }
  const t = r.verdict.toLowerCase();
  return [t.includes("تایم") ? "Timeout" : t.includes("dns") ? "DNS Failure" : t.includes("tls") || t.includes("certificate") ? "TLS Failure" : t.includes("refused") ? "Connection Refused" : t.includes("rst") ? "Connection Reset" : "Unknown", "bad"] as const;
}

export default function Websites() {
  const [list, setList] = useStored("web.list", defaults);
  const [proxy, setProxy] = useState("system");
  const [info, setInfo] = useState<any>();
  const [res, setRes] = useState<any[]>([]);

  const one = async (entry: string) => {
    const url = entry.includes("://") ? entry : `https://${entry}`;
    const host = new URL(url).hostname;
    const [http, dns, tls] = await Promise.all([
      call("http_check", { url, proxy }),
      // the lower layers can only be measured outside a proxy
      proxy === "direct" ? call("dns_records", { server: "8.8.8.8", domain: host }).catch(() => []) : null,
      proxy === "direct" ? call("tls_probe", { host, port: 443, sni: host }).catch((e) => ({ error: String(e) })) : null,
    ]);
    const addresses = (t: string) => dns?.filter((d: any) => d.type === t).map((d: any) => d.value) ?? [];
    let v6: boolean | null = null;
    if (addresses("AAAA").length) v6 = await call("tcp_ping", { host: addresses("AAAA")[0], port: 443 }).then(() => true, () => false);
    return { ...http, host, redirected: new URL(http.final_url).href !== new URL(url).href, v4: addresses("A"), v6, tls };
  };
  const run = async () => {
    setRes([]);
    setInfo(await ipInfo(proxy).catch(() => null));
    const all = lines(list);
    let pass = 0;
    for (let i = 0; i < all.length; i += 4) {
      const batch = await Promise.all(all.slice(i, i + 4).map(one));
      pass += batch.filter((r) => r.status != null).length;
      setRes((o) => [...o, ...batch]);
    }
    beep(pass > 0); log("سایت‌ها", { pass, total: all.length, proxy });
  };

  return (
    <Sheet>
      <Panel span={8} title="دسترسی سایت‌ها" icon={<Globe size={16} />} actions={<><ProxyPick value={proxy} set={setProxy} /><Btn kind="primary" onClick={run}>تست همه</Btn></>}>
        {info && <p className="muted">خروجی این مسیر: <L>{info.ip}</L> ({info.country})</p>}
        <Table head={["سایت", "دسته", "کد", "زمان", "DNS / IPv6", "TLS"]} rows={res.map((r) => { const [c, t] = category(r); return [
          <L>{r.host}</L>, <Badge tone={t}>{c}</Badge>, r.status ?? "—", <L>{Math.round(r.time)} ms</L>,
          proxy === "direct" ? <small><L>{r.v4[0] ?? "—"}</L> · IPv6 {r.v6 == null ? "ندارد" : r.v6 ? "وصل" : "ناموفق"}</small> : "—",
          r.tls ? r.tls.error ? <small className="bad">{r.tls.error}</small> : <small className="ltr">{r.tls.version} · {r.tls.days}d</small> : "—"]; })} />
        <p className="muted">کد HTTP (حتی 403 یا 404) یعنی به مقصد رسیده‌ای. DNS، IPv6 و TLS فقط در مسیر «مستقیم» جدا سنجیده می‌شوند.</p>
      </Panel>
      <Panel span={4} title="فهرست سایت‌ها" icon={<ListChecks size={16} />}><textarea className="ltr" style={{ minHeight: 260 }} value={list} onChange={(e) => setList(e.target.value)} /></Panel>
    </Sheet>
  );
}
