import { BookLock, KeyRound, Link2, ListTree, Server } from "lucide-react";
import { useState } from "react";
import { call, lines, log, useApp, useStored } from "../lib";
import { Badge, Btn, Card, Field, Table } from "../ui";

type Entry = { ip: string; v6: string; status: "clean" | "dirty"; note: string; iran: string; ping: string; at: string };

export function CleanIp() {
  const { beep } = useApp();
  const [ip, setIp] = useState(""), [v6, setV6] = useState(""), [user, setUser] = useState("root");
  const [ssh, setSsh] = useState<any>(), [local, setLocal] = useState<any>(), [local6, setLocal6] = useState<any>(), [nodes, setNodes] = useState<any[]>([]);
  const [book, setBook] = useStored<Entry[]>("ipbook", []);
  const [notice, setNotice] = useState("");

  const run = async () => {
    const a = ip.trim(), b = v6.trim();
    setSsh(undefined); setLocal(undefined); setLocal6(undefined); setNodes([]); setNotice("");
    const seen = book.find((e) => e.ip === a);
    if (seen) setNotice(`این IP قبلاً در ${seen.at} تست شده: ${seen.status === "clean" ? "تمیز" : "خراب"} ${seen.note}`);
    const fail = (e: unknown) => ({ error: String(e) });
    const [s, p, p6, c] = await Promise.all([
      call("ssh_test", { ip: a, user }).then((r) => (setSsh(r), r), (e) => (setSsh({ clean: false, verdict: String(e), log: "" }), null)),
      call("ping", { host: a, count: 4, v6: a.includes(":") }).catch(fail).then((r) => (setLocal(r), r)),
      b ? call("ping", { host: b, count: 4, v6: true }).catch(fail).then((r) => (setLocal6(r), r)) : null,
      call("checkhost", { host: a, proxy: "system" }).then((r) => (setNodes(r), r as any[]), (e) => (setNotice(`check-host: ${e}`), null)),
    ]);
    if (!s) return;
    const healthy = c ? c.filter((n) => n.total > 0 && n.ok === n.total).length : null;
    const entry: Entry = { ip: a, v6: b, status: s.clean ? "clean" : "dirty", note: seen?.note ?? "",
      iran: c ? `${healthy}/${c.length}` : "—", ping: `${p?.received ?? 0}/4${p6 ? ` · v6 ${p6.received ?? 0}/4` : ""}`, at: new Date().toLocaleString("fa-IR") };
    setBook((o) => [entry, ...o.filter((e) => e.ip !== a)]); beep(s.clean); log("IP", entry);
  };
  const pingLine = (name: string, r: any) => r && <p>{name}: {r.error ? <span className="bad">{r.error}</span> : <><Badge tone={r.received === r.sent ? "good" : r.received ? "warn" : "bad"}>{r.received}/{r.sent}</Badge> {r.avg != null && `${r.avg} ms`}</>}</p>;
  const edit = (i: number, p: Partial<Entry>) => setBook((o) => o.map((e, j) => (j === i ? { ...e, ...p } : e)));

  return (<>
    <Card title="تستر تمیز بودن IP" icon={<KeyRound size={17} />} actions={<Btn kind="primary" disabled={!ip.trim()} onClick={run}>تست کامل</Btn>}>
      <div className="row">
        <Field label="IP سرور"><input className="ltr" value={ip} onChange={(e) => setIp(e.target.value)} /></Field>
        <Field label="IPv6 (اختیاری)"><input className="ltr" value={v6} onChange={(e) => setV6(e.target.value)} /></Field>
        <Field label="کاربر"><input className="ltr" value={user} onChange={(e) => setUser(e.target.value)} /></Field>
      </div>
      {notice && <p className="warn">{notice}</p>}
      {ssh && <><p className={ssh.clean ? "good" : "bad"}><b>SSH: {ssh.verdict}</b></p>{ssh.key && <pre>{ssh.key}</pre>}<details><summary className="muted">لاگ کامل ssh</summary><pre>{ssh.log}</pre></details></>}
      {pingLine("Ping ویندوز", local)}{pingLine("Ping IPv6", local6)}
    </Card>
    <Card title="Ping از نودهای ایران (check-host)" icon={<Server size={17} />}>
      {nodes.length > 0 && <p><b>{nodes.filter((n) => n.total && n.ok === n.total).length}</b> از {nodes.length} نود کاملاً سالم</p>}
      <Table head={["شهر", "پاسخ", "میانگین"]} rows={nodes.map((n) => [n.city, n.pending ? "بی‌پاسخ" : <Badge tone={n.total && n.ok === n.total ? "good" : n.ok ? "warn" : "bad"}>{n.ok}/{n.total}</Badge>, n.avg != null ? `${n.avg} ms` : "—"])} />
    </Card>
    <Card title="دفترچه‌ی IP" icon={<BookLock size={17} />} actions={<button onClick={() => navigator.clipboard.writeText(book.filter((e) => e.status === "dirty").map((e) => e.ip).join("\n"))}>کپی لیست سیاه</button>}>
      <Table head={["IP", "وضعیت", "ایران", "Ping", "یادداشت", "زمان", ""]} rows={book.map((e, i) => [
        <span className="ltr">{e.ip}</span>,
        <button className={e.status === "clean" ? "good" : "bad"} onClick={() => edit(i, { status: e.status === "clean" ? "dirty" : "clean" })}>{e.status === "clean" ? "تمیز" : "سیاه"}</button>,
        e.iran, e.ping, <input value={e.note} onChange={(x) => edit(i, { note: x.target.value })} />, <small>{e.at}</small>,
        <button className="danger" onClick={() => setBook((o) => o.filter((_, j) => j !== i))}>حذف</button>])} />
    </Card>
  </>);
}

export function Domains() {
  const { beep } = useApp();
  const [list, setList] = useStored("domains", "");
  const [res, setRes] = useState<any[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const run = async () => {
    setRes([]); setNotes([]);
    for (const domain of lines(list)) {
      const sub = await call("subdomains", { domain, proxy: "system" });
      if (sub.note) setNotes((o) => [...o, `${domain}: ${sub.note}`]);
      const hosts: string[] = [domain, ...sub.list];
      for (let i = 0; i < hosts.length; i += 8) {
        const batch = await Promise.all(hosts.slice(i, i + 8).map(async (host) => {
          const [p, t] = await Promise.all([call("ping", { host, count: 2, v6: false }).catch(() => null), call("tcp_ping", { host, port: 443 }).catch(() => null)]);
          return { domain, host, ping: p?.avg, loss: p?.loss, tcp: t };
        }));
        setRes((o) => [...o, ...batch]);
      }
    }
    beep(true); log("دامنه‌ها", { domains: lines(list) });
  };
  return (<>
    <Card title="دامنه‌های من" icon={<ListTree size={17} />} actions={<Btn kind="primary" onClick={run}>یافتن ساب‌دامین و تست</Btn>}>
      <textarea placeholder={"example.com\nexample.ir"} value={list} onChange={(e) => setList(e.target.value)} />
      <p className="muted">ذخیره می‌شوند. با هر اینترنتی که وصلی (با یا بدون VPN) تست می‌شود. منبع: crt.sh و حدس نام‌های رایج.</p>
      {notes.map((n) => <small key={n} className="warn">{n}</small>)}
    </Card>
    <Card title={`نتایج (${res.length})`} icon={<Server size={17} />} actions={<button onClick={() => navigator.clipboard.writeText(res.map((r) => r.host).join("\n"))}>کپی ساب‌دامین‌ها</button>}>
      <Table head={["آدرس", "Ping", "TCP 443"]} rows={res.map((r) => [<span className="ltr">{r.host}</span>,
        <Badge tone={r.ping != null ? "good" : "bad"}>{r.ping != null ? `${r.ping} ms` : "بی‌پاسخ"}</Badge>,
        <Badge tone={r.tcp != null ? "good" : "bad"}>{r.tcp != null ? `${Math.round(r.tcp)} ms` : "بسته"}</Badge>])} />
    </Card>
  </>);
}

export function Panel() {
  const [host, setHost] = useStored("panel.host", ""), [ports, setPorts] = useStored("panel.ports", "22,80,443,2053,8443");
  const [sni, setSni] = useState(""), [sub, setSub] = useState("");
  const [open, setOpen] = useState<any[]>([]), [tls, setTls] = useState<any>(), [info, setInfo] = useState<any>();

  const scan = async () => setOpen(await Promise.all(ports.split(",").map(Number).filter((p) => p > 0 && p < 65536).map((port) =>
    call("tcp_ping", { host, port }).then((t) => ({ port, t }), () => ({ port, t: null })))));
  const subscription = async () => {
    const r = await call("http_get", { url: sub.trim(), proxy: "system" });
    let body: string = r.body;
    if (!body.includes("://")) { try { body = atob(body.trim()); } catch { /* plain */ } }
    const configs = lines(body).filter((l) => /^\w+:\/\//.test(l));
    const usage = Object.fromEntries((r.userinfo ?? "").split(";").map((x: string) => x.trim().split("=")));
    setInfo({ status: r.status, configs, usage });
  };
  const gb = (v?: string) => (v ? (Number(v) / 1073741824).toFixed(2) : "—");

  return (<>
    <Card title="پورت‌ها و گواهی سرور پنل" icon={<Server size={17} />} actions={<><Btn kind="primary" onClick={scan}>اسکن پورت</Btn>
      <Btn onClick={async () => { setTls(undefined); setTls(await call("tls_probe", { host, port: 443, sni: sni || host })); }}>بررسی TLS</Btn></>}>
      <div className="row"><Field label="دامنه یا IP"><input className="ltr" value={host} onChange={(e) => setHost(e.target.value.trim())} /></Field>
        <Field label="SNI (اختیاری)"><input className="ltr" value={sni} onChange={(e) => setSni(e.target.value.trim())} /></Field>
        <Field label="پورت‌ها"><input className="ltr" value={ports} onChange={(e) => setPorts(e.target.value)} /></Field></div>
      <div className="row">{open.map((o) => <Badge key={o.port} tone={o.t != null ? "good" : "bad"}>{o.port} {o.t != null ? "باز" : "بسته"}</Badge>)}</div>
      {tls && <p>{tls.version} · ALPN {tls.alpn ?? "—"} · {tls.time} ms · <span className={tls.days < 14 ? "bad" : "good"}>{tls.days} روز تا انقضا</span></p>}
      <p className="muted">برای انتخاب SNI ریالیتی: دامنه‌ی مقصد را بزن؛ TLSv1_3 و ALPN برابر h2 مناسب است.</p>
    </Card>
    <Card title="بررسی لینک اشتراک هیدیفای" icon={<Link2 size={17} />} actions={<Btn kind="primary" onClick={subscription}>دریافت</Btn>}>
      <input className="ltr" placeholder="https://..." value={sub} onChange={(e) => setSub(e.target.value)} />
      {info && <>
        <p>HTTP {info.status} · {info.configs.length} کانفیگ · مصرف {gb(String(Number(info.usage.upload ?? 0) + Number(info.usage.download ?? 0)))} از {gb(info.usage.total)} GB
          {info.usage.expire && ` · انقضا ${new Date(+info.usage.expire * 1000).toLocaleDateString("fa-IR")}`}</p>
        <Table head={["کانفیگ", ""]} rows={info.configs.map((c: string) => [<small className="ltr">{c.slice(0, 90)}</small>, <button onClick={() => navigator.clipboard.writeText(c)}>کپی</button>])} />
      </>}
    </Card>
  </>);
}
