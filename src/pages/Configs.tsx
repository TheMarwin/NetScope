import { FlaskConical, Import, Lock, Table2 } from "lucide-react";
import { useRef, useState } from "react";
import { csv, fingerprint, rename, route, splitConfigs } from "../logic";
import { beep, call, copy, log, save, sleep, useSettings, useStored } from "../lib";
import { Badge, Btn, Field, L, Panel, Sheet, Table } from "../ui";

type Item = { id: string; original: string; link: string; name: string; group: string; on: boolean; r?: { ok: boolean; delay?: number; engine?: number; mbps?: number; ip?: string; route?: string; error?: string } };
type Info = { protocol: string; host: string; port: number; network: string; security: string };
const methods = [["none", "ساده (بدون استتار)"], ["letters", "Letters"], ["mini", "Mini"], ["compact", "Words"], ["sentence", "Sentences"], ["stealth", "Hidden"], ["zwc", "Invisible"], ["compressed", "Compressed"]];

export default function Configs() {
  const { s } = useSettings();
  const [items, setItems] = useStored<Item[]>("configs", []);
  const [meta, setMeta] = useState<Record<string, Info | null>>({});
  const [input, setInput] = useState(""), [url, setUrl] = useState(""), [usage, setUsage] = useState("");
  const [search, setSearch] = useState(""), [filter, setFilter] = useState("all"), [prefix, setPrefix] = useState("سیمرغ"), [start, setStart] = useState(1), [group, setGroup] = useState("");
  const [workers, setWorkers] = useState(2), [mb, setMb] = useState(1), [dest, setDest] = useState("");
  const [progress, setProgress] = useState<[number, number]>();
  const [share, setShare] = useState({ lock: "none", method: "letters", lang: "fa", password: "", hwid: "" });
  const [out, setOut] = useState(""), [message, setMessage] = useState("");
  const state = useRef({ cancel: false, pause: false });

  const add = (text: string) => {
    const found = splitConfigs(text);
    const have = new Set(items.map((i) => fingerprint(i.link)));
    const fresh = found.filter((l) => { const f = fingerprint(l); if (have.has(f)) return false; have.add(f); return true; });
    setItems((o) => [...o, ...fresh.map((link) => ({ id: crypto.randomUUID(), original: link, link, name: nameOf(link), group: "", on: true }))]);
    setMessage(`${fresh.length} اضافه شد، ${found.length - fresh.length} تکراری${found.length ? "" : " — کانفیگ معتبری پیدا نشد"}`);
    setInput("");
  };
  const subscribe = async () => {
    const r = await call("http_get", { url: url.trim(), proxy: "system" });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    add(r.body);
    const u = Object.fromEntries((r.userinfo ?? "").split(";").map((x: string) => x.trim().split("=")));
    const gb = (v: number) => (v / 1073741824).toFixed(2);
    setUsage(u.total ? `مصرف ${gb(Number(u.upload ?? 0) + Number(u.download ?? 0))} از ${gb(Number(u.total))} GB${u.expire ? ` · انقضا ${new Date(+u.expire * 1000).toLocaleDateString("fa-IR")}` : ""}` : "");
  };
  const patch = (id: string, p: Partial<Item>) => setItems((o) => o.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const shown = items.filter((i) => (!search || `${i.name} ${i.group} ${i.link}`.toLowerCase().includes(search.toLowerCase())) && (filter === "all" || (filter === "ok" ? i.r?.ok : filter === "fail" ? i.r && !i.r.ok : !i.r)));
  const chosen = shown.filter((i) => i.on);

  const bulkRename = () => {
    let n = start;
    const names = new Map(chosen.map((i) => [i.id, `${prefix} ${n++}`]));
    setItems((o) => o.map((i) => { const name = names.get(i.id); if (!name) return i; try { return { ...i, name, link: rename(i.link, name) }; } catch { return i; } }));
  };

  const run = async () => {
    state.current = { cancel: false, pause: false };
    const queue = [...chosen];
    const total = queue.length;
    let done = 0;
    setProgress([0, total]);
    await Promise.all(Array.from({ length: Math.min(4, Math.max(1, workers)) }, async () => {
      while (queue.length && !state.current.cancel) {
        if (state.current.pause) { await sleep(300); continue; }
        const item = queue.shift()!;
        let r: Item["r"];
        try {
          const n: Info = await call("parse_config", { link: item.link });
          setMeta((m) => ({ ...m, [item.id]: n }));
          const ip: string | undefined = /^[\d.]+$/.test(n.host) ? n.host : await call("dns_test", { server: "https://cloudflare-dns.com/dns-query", domain: n.host, count: 1 }).then((d) => d.ips[0], () => undefined);
          const x = await call("xray_test", { link: item.link, xray: s.xray, times: 2, fragment: null, bytes: Math.round(mb * 1e6), url: dest || null });
          r = { ok: x.ok > 0 && (mb === 0 || x.mbps != null), delay: x.avg, engine: Math.round(x.engine), mbps: x.mbps, ip, route: route(ip, n.security), error: x.error };
        } catch (e) { r = { ok: false, error: String(e instanceof Error ? e.message : e) }; }
        patch(item.id, { r });
        setProgress([++done, total]);
        await sleep(200);
      }
    }));
    setProgress(undefined); beep(true); log("تست گروهی", { total: done });
  };

  const text = (list: Item[]) => list.map((i) => i.link).join("\n");
  const json = (list: Item[]) => JSON.stringify(list.map(({ name, group, link, r }) => ({ name, group, link, result: r })), null, 2);
  const exportAll = async (name: string, content: string) => setMessage(`ذخیره شد: ${await save(name, content)}`);
  const importJson = () => { const data = JSON.parse(input); add(data.map((d: any) => d.link).join("\n")); };
  const encode = async () => {
    const source = chosen.length === 1 ? chosen[0].link : text(chosen);
    setOut(await call("share", { cli: s.hiddify, text: source, options: share }));
  };

  return (
    <Sheet>
      <Panel span={8} title="ورود کانفیگ" icon={<Import size={16} />}>
        <textarea className="ltr" placeholder="چند لینک، متن Base64، یا یک Xray JSON" value={input} onChange={(e) => setInput(e.target.value)} />
        <div className="row"><button className="primary" onClick={() => add(input)}>افزودن</button><Btn onClick={importJson}>ورود از JSON خروجی</Btn>
          <input className="ltr grow" placeholder="https://… لینک اشتراک" value={url} onChange={(e) => setUrl(e.target.value)} /><Btn disabled={!url} onClick={subscribe}>دریافت</Btn></div>
        <small className="muted">{message} {usage}</small>
      </Panel>
      <Panel span={4} title="تست گروهی" icon={<FlaskConical size={16} />}>
        <div className="row"><Field label="هم‌زمانی (۱–۴)"><input type="number" min={1} max={4} value={workers} onChange={(e) => setWorkers(+e.target.value)} /></Field>
          <Field label="حجم تست MB (۰ = بدون)"><input type="number" min={0} max={20} value={mb} onChange={(e) => setMb(+e.target.value)} /></Field></div>
        <Field label="مقصد سرعت (خالی = Cloudflare)"><input className="ltr" value={dest} onChange={(e) => setDest(e.target.value)} /></Field>
        <div className="row"><Btn kind="primary" disabled={!chosen.length || !!progress} onClick={run}>تست {chosen.length} مورد</Btn>
          {progress && <><button onClick={() => (state.current.pause = !state.current.pause)}>مکث / ادامه</button><button className="danger" onClick={() => (state.current.cancel = true)}>لغو</button></>}</div>
        {progress && <><progress value={progress[0]} max={progress[1]} /><small className="muted">{progress[0]} از {progress[1]}</small></>}
        <small className="muted">سالم = درخواست واقعی + دانلود کامل؛ باز بودن پورت کافی نیست.</small>
      </Panel>
      <Panel title={`کانفیگ‌ها (${shown.length}/${items.length})`} icon={<Table2 size={16} />} actions={<>
        <input placeholder="جست‌وجو" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">همه</option><option value="ok">سالم</option><option value="fail">ناموفق</option><option value="new">تست‌نشده</option></select></>}>
        <div className="row mid">
          <label className="check"><input type="checkbox" checked={shown.length > 0 && chosen.length === shown.length} onChange={(e) => { const ids = new Set(shown.map((i) => i.id)); setItems((o) => o.map((i) => (ids.has(i.id) ? { ...i, on: e.target.checked } : i))); }} /> همه</label>
          <input style={{ width: 120 }} value={prefix} onChange={(e) => setPrefix(e.target.value)} /><input type="number" value={start} onChange={(e) => setStart(+e.target.value)} /><button onClick={bulkRename}>تغییر نام شماره‌دار</button>
          <input style={{ width: 110 }} placeholder="نام گروه" value={group} onChange={(e) => setGroup(e.target.value)} /><button onClick={() => setItems((o) => o.map((i) => (chosen.some((c) => c.id === i.id) ? { ...i, group } : i)))}>گروه‌بندی</button>
          <button onClick={() => setItems((o) => o.map((i) => (chosen.some((c) => c.id === i.id) ? { ...i, link: i.original, name: nameOf(i.original) } : i)))}>بازگشت به اصل</button>
          <button className="danger" onClick={() => confirm(`${chosen.length} مورد حذف شود؟`) && setItems((o) => o.filter((i) => !chosen.some((c) => c.id === i.id)))}>حذف</button>
        </div>
        <div className="row">
          <button onClick={() => copy(text(chosen))}>کپی انتخاب‌شده</button><button onClick={() => copy(text(items))}>کپی همه</button>
          <Btn onClick={() => exportAll("netscope-selected.txt", text(chosen))}>خروجی متن</Btn><Btn onClick={() => exportAll("netscope-configs.json", json(chosen))}>خروجی JSON</Btn>
          <Btn onClick={() => exportAll("netscope-ok.txt", text(items.filter((i) => i.r?.ok)))}>سالم‌ها</Btn><Btn onClick={() => exportAll("netscope-failed.txt", text(items.filter((i) => i.r && !i.r.ok)))}>ناموفق‌ها</Btn>
          <Btn onClick={() => exportAll("netscope-results.csv", csv([["name", "ok", "delay", "mbps", "ip", "route", "error"], ...items.map((i) => [i.name, i.r ? String(i.r.ok) : "", i.r?.delay ?? "", i.r?.mbps ?? "", i.r?.ip ?? "", i.r?.route ?? "", i.r?.error ?? ""])]))}>CSV</Btn>
        </div>
        <Table empty="کانفیگی وارد نشده." head={["", "نام", "گروه", "مشخصات", "IP / مسیر", "نتیجه", "تأخیر", "Mbps"]} rows={shown.slice(0, 500).map((i) => { const m = meta[i.id]; return [
          <input type="checkbox" checked={i.on} onChange={(e) => patch(i.id, { on: e.target.checked })} />,
          <><input value={i.name} onChange={(e) => { try { patch(i.id, { name: e.target.value, link: rename(i.link, e.target.value) }); } catch { patch(i.id, { name: e.target.value }); } }} /><details><summary>لینک</summary><pre>{i.link}</pre></details></>,
          i.group, <small className="ltr">{m ? `${m.protocol} · ${m.network} · ${m.security} · ${m.host}:${m.port}` : i.link.split("://")[0]}</small>,
          <small><L>{i.r?.ip ?? ""}</L><br />{i.r?.route}</small>,
          !i.r ? "—" : i.r.ok ? <Badge tone="good">سالم</Badge> : <><Badge tone="bad">ناموفق</Badge><br /><small className="bad">{i.r.error}</small></>,
          <L>{i.r?.delay ?? "—"}</L>, <L>{i.r?.mbps ?? "—"}</L>]; })} />
        {shown.length > 500 && <p className="muted">۵۰۰ ردیف اول نمایش داده می‌شود؛ تست و خروجی همه را شامل می‌شود.</p>}
      </Panel>
      <Panel title="خروجی رمزشده برای Hiddify" icon={<Lock size={16} />} actions={<Btn kind="primary" disabled={!chosen.length} onClick={encode}>ساخت از {chosen.length} مورد</Btn>}>
        <div className="row">
          <Field label="قفل"><select value={share.lock} onChange={(e) => setShare({ ...share, lock: e.target.value })}><option value="none">بدون رمزنگاری</option><option value="full">کامل (henc://)</option><option value="fields">فقط بخش‌های مهم (ورودی sing-box JSON)</option><option value="open">رمز بازکردن</option></select></Field>
          <Field label="استتار"><select value={share.method} onChange={(e) => setShare({ ...share, method: e.target.value })}>{methods.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>
          <Field label="زبان متن"><select value={share.lang} onChange={(e) => setShare({ ...share, lang: e.target.value })}><option value="fa">فارسی</option><option value="en">English</option></select></Field>
          <Field label="رمز (اختیاری)"><input type="password" value={share.password} onChange={(e) => setShare({ ...share, password: e.target.value })} /></Field>
          <Field label="Device ID (اختیاری)"><input className="ltr" value={share.hwid} onChange={(e) => setShare({ ...share, hwid: e.target.value })} /></Field>
        </div>
        {out && <><textarea className="mono" dir="auto" readOnly value={out} /><div className="row"><button onClick={() => copy(out)}>کپی</button><span className="muted">{[...out].length} کاراکتر</span></div></>}
        <small className="muted">با هسته‌ی رسمی Hiddify ساخته می‌شود (مسیر آن در تنظیمات). رمز در برنامه ذخیره یا ثبت نمی‌شود.</small>
      </Panel>
    </Sheet>
  );
}
function nameOf(link: string) {
  try {
    if (link.startsWith("vmess://")) return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(link.slice(8)), (c) => c.charCodeAt(0)))).ps ?? "";
    if (link.startsWith("{")) return JSON.parse(link).remarks ?? "";
    return decodeURIComponent(link.split("#")[1] ?? "");
  } catch { return ""; }
}
