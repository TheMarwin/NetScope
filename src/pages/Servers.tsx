import { BookLock, KeyRound, MapPinned, ScanSearch } from "lucide-react";
import { useState } from "react";
import { csv } from "../logic";
import { beep, call, copy, log, save, useStored } from "../lib";
import { Badge, Btn, Facts, Field, L, Panel, Sheet, Table } from "../ui";

export const categories = { healthy: ["سالم", "good"], degraded: ["ضعیف", "warn"], blocked: ["مسدود", "bad"], unreachable: ["دسترس‌ناپذیر", "bad"], unknown: ["نامشخص", "info"] } as const;
type Cat = keyof typeof categories;
type Entry = { ip: string; v6: string; status: Cat; label: string; provider: string; asn: string; country: string; note: string; iran: string; ping: string; tries: { at: number; ssh: boolean; iran: string }[] };

/** Evidence → category. The healthy threshold is the user's rule. */
export function classify(sshOk: boolean, sshKnownClosed: boolean, iranOk: number | null, iranTotal: number, pingOk: number, threshold: number): Cat {
  const share = iranOk == null || !iranTotal ? null : (iranOk / iranTotal) * 100;
  if (sshOk && (share == null ? pingOk > 0 : share >= threshold)) return "healthy";
  if (sshOk || (share != null && share >= threshold)) return "degraded";
  if (sshKnownClosed) return "unknown";
  if (share === 0 && pingOk === 0) return "unreachable";
  return share != null && share < threshold ? "blocked" : "unknown";
}

export default function Servers() {
  const [ip, setIp] = useState(""), [v6, setV6] = useState(""), [user, setUser] = useState("root"), [port, setPort] = useState(22);
  const [threshold, setThreshold] = useStored("ip.threshold", 70);
  const [ssh, setSsh] = useState<any>(), [local, setLocal] = useState<[string, any][]>([]), [nodes, setNodes] = useState<any[]>([]);
  const [book, setBook] = useStored<Entry[]>("ipbook.v2", []);
  const [note, setNote] = useState("");

  const run = async () => {
    const a = ip.trim(), b = v6.trim();
    setSsh(undefined); setLocal([]); setNodes([]);
    const seen = book.find((e) => e.ip === a);
    setNote(seen ? `قبلاً تست شده: ${categories[seen.status][0]} ${seen.note}` : "");
    const ping = (name: string, host: string, isV6: boolean) => call("ping", { host, count: 4, v6: isV6 }).catch((e) => ({ error: String(e), received: 0, sent: 4 })).then((r) => { setLocal((o) => [...o, [name, r]]); return r; });
    const [s, p, , c, info] = await Promise.all([
      call("ssh_test", { ip: a, user, port }).catch((e) => ({ clean: false, verdict: String(e), log: "", failed: true })).then((r) => { setSsh(r); return r; }),
      ping("ICMP", a, a.includes(":")),
      b ? ping("ICMP IPv6", b, true) : null,
      call("checkhost", { host: a, proxy: "system" }).then((r) => { setNodes(r); return r as any[]; }, (e) => { setNote(`check-host در دسترس نبود: ${e}`); return null; }),
      call("http_get", { url: `https://ipwho.is/${encodeURIComponent(a)}`, proxy: "system" }).then((r) => JSON.parse(r.body), () => null),
    ]);
    if (s.failed) return;
    const answered = c?.filter((n) => !n.pending) ?? [];
    const ok = c && answered.length ? answered.filter((n) => n.total && n.ok === n.total).length : null;
    const status = classify(s.clean, s.verdict.includes("بسته"), ok, answered.length, p.received, threshold);
    const iran = ok == null ? "—" : `${ok}/${answered.length}`;
    const entry: Entry = { ip: a, v6: b, status, label: seen?.label ?? "", note: seen?.note ?? "", provider: info?.connection?.org ?? seen?.provider ?? "", asn: info?.connection?.asn ? `AS${info.connection.asn}` : "", country: info?.country_code ?? "",
      iran, ping: `${p.received}/4`, tries: [{ at: Date.now(), ssh: s.clean, iran }, ...(seen?.tries ?? [])].slice(0, 20) };
    setBook((o) => [entry, ...o.filter((e) => e.ip !== a)]); beep(s.clean); log("IP", { ip: a, status, ssh: s.clean, iran });
  };
  const edit = (i: number, p: Partial<Entry>) => setBook((o) => o.map((e, j) => (j === i ? { ...e, ...p } : e)));

  return (
    <Sheet>
      <Panel span={7} title="تست سرور" icon={<KeyRound size={16} />} actions={<Btn kind="primary" disabled={!ip.trim()} onClick={run}>تست کامل</Btn>}>
        <div className="row">
          <Field label="IP یا هاست" grow><input className="ltr" value={ip} onChange={(e) => setIp(e.target.value)} /></Field>
          <Field label="IPv6 (اختیاری)" grow><input className="ltr" value={v6} onChange={(e) => setV6(e.target.value)} /></Field>
          <Field label="کاربر"><input className="ltr" style={{ width: 90 }} value={user} onChange={(e) => setUser(e.target.value)} /></Field>
          <Field label="پورت SSH"><input type="number" value={port} onChange={(e) => setPort(+e.target.value)} /></Field>
        </div>
        {note && <p className="warn">{note}</p>}
        {ssh && <>
          <p className={ssh.clean ? "good" : "bad"}><b>SSH: {ssh.verdict}</b></p>
          <Facts items={[["پروتکل سرور", ssh.banner && <L>{ssh.banner}</L>], ["اثر انگشت کلید", ssh.key && <L>{ssh.key}</L>], ["روش‌های ورود", ssh.auth ? <L>{ssh.auth}</L> : "تا قبل از ورود بررسی می‌شود"]]} />
          <details><summary>لاگ کامل</summary><pre>{ssh.log}</pre></details>
        </>}
        {local.map(([n, r]) => <p key={n}>{n}: {r.error ? <span className="bad">{r.error}</span> : <><Badge tone={r.received === r.sent ? "good" : r.received ? "warn" : "bad"}>{r.received}/{r.sent}</Badge> <L>{r.avg != null ? `${r.avg} ms · loss ${Math.round(r.loss)}%` : ""}</L></>}</p>)}
        <p className="muted">نتیجه‌ی ICMP جدا از SSH است. رسیدن به کلید سرور یعنی مسیر تا SSH باز است، نه تضمین کامل دسترسی. ورود انجام نمی‌شود و رمزی ذخیره نمی‌شود.</p>
      </Panel>
      <Panel span={5} title="نودهای ایران (check-host)" icon={<MapPinned size={16} />}>
        <Table head={["شهر", "پاسخ", "تأخیر"]} rows={nodes.map((n) => [n.city, n.pending ? "بی‌نتیجه" : <Badge tone={n.total && n.ok === n.total ? "good" : n.ok ? "warn" : "bad"}>{n.ok}/{n.total}</Badge>, <L>{n.avg != null ? `${n.avg} ms` : "—"}</L>])} />
      </Panel>
      <Panel title="دفترچه‌ی IP" icon={<BookLock size={16} />} actions={<>
        <label className="check">سالم از <input type="number" min={1} max={100} value={threshold} onChange={(e) => setThreshold(+e.target.value)} />٪ نود</label>
        <button onClick={() => copy(book.filter((e) => e.status === "blocked" || e.status === "unreachable").map((e) => e.ip).join("\n"))}>کپی لیست سیاه</button>
        <Btn onClick={async () => alert(await save("netscope-ips.csv", csv([["ip", "status", "label", "provider", "asn", "country", "iran", "note"], ...book.map((e) => [e.ip, e.status, e.label, e.provider, e.asn, e.country, e.iran, e.note])])))}>خروجی CSV</Btn></>}>
        <Table head={["IP", "وضعیت", "برچسب", "ارائه‌دهنده", "ایران", "Ping", "یادداشت", "سابقه", ""]} rows={book.map((e, i) => [
          <><L>{e.ip}</L>{e.v6 && <><br /><small className="ltr muted">{e.v6}</small></>}</>,
          <select value={e.status} className={categories[e.status][1]} onChange={(x) => edit(i, { status: x.target.value as Cat })}>{Object.entries(categories).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>,
          <input style={{ width: 110 }} value={e.label} onChange={(x) => edit(i, { label: x.target.value })} />,
          <small>{e.provider} <L>{e.asn}</L> {e.country}</small>, <L>{e.iran}</L>, <L>{e.ping}</L>,
          <input value={e.note} onChange={(x) => edit(i, { note: x.target.value })} />,
          <details><summary>{e.tries.length}</summary>{e.tries.map((t) => <div key={t.at}><small>{new Date(t.at).toLocaleString("fa-IR")} · SSH {t.ssh ? "✓" : "✕"} · <L>{t.iran}</L></small></div>)}</details>,
          <button className="danger ghost" onClick={() => setBook((o) => o.filter((_, j) => j !== i))}>حذف</button>])} />
      </Panel>
      <PortScan />
    </Sheet>
  );
}

function PortScan() {
  const [host, setHost] = useStored("panel.host", ""), [ports, setPorts] = useStored("panel.ports", "22,80,443,2053,8443");
  const [sni, setSni] = useState(""), [open, setOpen] = useState<any[]>([]), [tls, setTls] = useState<any>();
  const scan = async () => setOpen(await Promise.all(ports.split(",").map(Number).filter((p) => p > 0 && p < 65536).slice(0, 30).map((port) => call("tcp_ping", { host, port }).then((t) => ({ port, t }), () => ({ port, t: null })))));
  return (
    <Panel title="پورت‌ها و گواهی سرور خودت" icon={<ScanSearch size={16} />} actions={<><Btn onClick={scan}>بررسی پورت‌ها</Btn><Btn onClick={async () => { setTls(undefined); setTls(await call("tls_probe", { host, port: 443, sni: sni || host })); }}>بررسی TLS</Btn></>}>
      <div className="row"><Field label="دامنه یا IP" grow><input className="ltr" value={host} onChange={(e) => setHost(e.target.value.trim())} /></Field>
        <Field label="SNI (اختیاری)" grow><input className="ltr" value={sni} onChange={(e) => setSni(e.target.value.trim())} /></Field>
        <Field label="پورت‌ها (حداکثر ۳۰)" grow><input className="ltr" value={ports} onChange={(e) => setPorts(e.target.value)} /></Field></div>
      <div className="row">{open.map((o) => <Badge key={o.port} tone={o.t != null ? "good" : "bad"}>{o.port} {o.t != null ? "باز" : "بسته"}</Badge>)}</div>
      {tls && <p><L>{tls.version} · ALPN {tls.alpn ?? "—"} · {tls.time} ms</L> · <span className={tls.days < 14 ? "bad" : "good"}>{tls.days} روز تا انقضا</span></p>}
    </Panel>
  );
}
