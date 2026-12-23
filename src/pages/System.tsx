import { Clock, History, Palette, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { call, useApp, useStored } from "../lib";
import { themes, vars } from "../themes";
import { Btn, Card, Field, Table } from "../ui";

const zones: [string, string, string][] = [
  ["تهران", "Iran Standard Time", "Asia/Tehran"], ["استانبول / ترکیه", "Turkey Standard Time", "Europe/Istanbul"], ["دبی / امارات", "Arabian Standard Time", "Asia/Dubai"],
  ["فرانکفورت، برلین، آلمان، هلند", "W. Europe Standard Time", "Europe/Berlin"], ["پاریس، مادرید", "Romance Standard Time", "Europe/Paris"], ["لندن / انگلیس", "GMT Standard Time", "Europe/London"],
  ["هلسینکی / فنلاند", "FLE Standard Time", "Europe/Helsinki"], ["مسکو", "Russian Standard Time", "Europe/Moscow"], ["ایروان", "Caucasus Standard Time", "Asia/Yerevan"],
  ["نیویورک", "Eastern Standard Time", "America/New_York"], ["شیکاگو", "Central Standard Time", "America/Chicago"], ["لس‌آنجلس", "Pacific Standard Time", "America/Los_Angeles"],
  ["تورنتو / کانادا", "Eastern Standard Time", "America/Toronto"], ["سنگاپور", "Singapore Standard Time", "Asia/Singapore"], ["توکیو / ژاپن", "Tokyo Standard Time", "Asia/Tokyo"],
  ["هند", "India Standard Time", "Asia/Kolkata"], ["سیدنی", "AUS Eastern Standard Time", "Australia/Sydney"],
];

export function TimeZone() {
  const { beep } = useApp();
  const [home, setHome] = useStored("tz.home", "");
  const [current, setCurrent] = useState("");
  const [pick, setPick] = useState(3);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const refresh = async () => setCurrent(await call("tz_get"));
  useEffect(() => { refresh().catch(() => {}); }, []);
  const apply = async (id: string) => {
    const before = await call<string>("tz_get");
    if (!home) setHome(before);
    await call("tz_set", { id }); await refresh(); beep(true);
  };
  return (
    <Card title="منطقه زمانی ویندوز" icon={<Clock size={17} />}>
      <p>فعلی: <b className="ltr">{current || "—"}</b> · منطقه‌ی خودت: <b className="ltr">{home || "ثبت نشده (اولین تغییر ثبتش می‌کند)"}</b></p>
      <div className="row"><select value={pick} onChange={(e) => setPick(+e.target.value)}>{zones.map((z, i) => <option key={z[0]} value={i}>{z[0]}</option>)}</select>
        <Btn kind="primary" onClick={() => apply(zones[pick][1])}>تغییر</Btn>
        <Btn disabled={!home} onClick={() => apply(home)}>برگشت به منطقه‌ی خودم</Btn></div>
      <p>ساعت آنجا: <b className="big ltr">{now.toLocaleTimeString("en-GB", { timeZone: zones[pick][2] })}</b></p>
    </Card>
  );
}

export function HistoryPage() {
  const [rows, setRows] = useState<any[]>([]);
  const load = async () => setRows(await call("history_list", { limit: 300 }));
  const csv = () => navigator.clipboard.writeText(["time,kind,data", ...rows.map((r) => `${new Date(r.ts * 1000).toISOString()},${r.kind},"${r.data.replace(/"/g, '""')}"`)].join("\n"));
  return (
    <Card title="تاریخچه‌ی تست‌ها" icon={<History size={17} />} actions={<><Btn kind="primary" onClick={load}>بارگذاری</Btn><button onClick={csv}>کپی CSV</button>
      <Btn kind="danger" onClick={async () => { await call("history_clear"); setRows([]); }}>پاک کردن</Btn></>}>
      <Table head={["زمان", "نوع", "جزئیات"]} rows={rows.map((r) => [new Date(r.ts * 1000).toLocaleString("fa-IR"), r.kind, <small className="ltr">{r.data}</small>])} />
    </Card>
  );
}

const names: Record<string, string> = { bg: "پس‌زمینه", panel: "کارت‌ها", border: "خطوط", text: "متن", muted: "متن کم‌رنگ", accent: "رنگ اصلی", good: "موفق", warn: "هشدار", bad: "خطا" };

export function SettingsPage() {
  const { s, set, beep } = useApp();
  const current = s.theme === "custom" ? { ...themes.ice, ...s.custom } : themes[s.theme] ?? themes.ice;
  return (<>
    <Card title="ظاهر و رفتار" icon={<Settings2 size={17} />}>
      <Field label="چیدمان تب‌ها"><select value={s.layout} onChange={(e) => set({ layout: e.target.value as "side" | "top" })}><option value="side">کنار (Sidebar)</option><option value="top">نوار افقی</option></select></Field>
      <label><input type="checkbox" checked={s.motion} onChange={(e) => set({ motion: e.target.checked })} /> انیمیشن‌ها</label>
      <label><input type="checkbox" checked={s.sound} onChange={(e) => set({ sound: e.target.checked })} /> صدا (پایان تست و قطع/وصل)</label>
      <div className="row"><button onClick={() => beep(true)}>تست صدا</button><button onClick={() => set({ order: [] })}>ترتیب پیش‌فرض تب‌ها</button></div>
      <p className="muted">تب‌ها را با کشیدن جابه‌جا کن.</p>
      <Field label="مسیر xray.exe (خالی = کنار برنامه)"><input className="ltr" value={s.xray} onChange={(e) => set({ xray: e.target.value })} /></Field>
    </Card>
    <Card title="تم‌ها" icon={<Palette size={17} />}>
      <div className="row">{[...Object.keys(themes), "custom"].map((n) => {
        const c = n === "custom" ? { ...themes.ice, ...s.custom } : themes[n];
        return <button key={n} className={s.theme === n ? "primary" : ""} onClick={() => set({ theme: n })}><i style={{ width: 14, height: 14, borderRadius: 9, background: c.accent, border: `3px solid ${c.bg}` }} />{n === "custom" ? "تم من" : n}</button>;
      })}</div>
      <p className="muted">تغییر هر رنگ، «تم من» را از روی تم فعلی می‌سازد.</p>
      <div className="row">{vars.map((v) => <Field key={v} label={names[v]}><input type="color" value={current[v]} onChange={(e) => set({ theme: "custom", custom: { ...current, [v]: e.target.value } })} /></Field>)}</div>
    </Card>
  </>);
}
