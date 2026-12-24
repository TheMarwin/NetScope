import { Database, Palette, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { beep, copy, save, useSettings } from "../lib";
import { builtin, isTheme, vars } from "../themes";
import { Btn, Field, Panel, Sheet } from "../ui";

const names: Record<string, string> = { bg: "پس‌زمینه", surface: "سطح اصلی", surface2: "سطح دوم", border: "خطوط", text: "متن", muted: "متن دوم", accent: "رنگ اصلی", accent2: "رنگ دوم", good: "موفق", warn: "هشدار", bad: "خطا" };

export default function SettingsPage() {
  const { s, set, themes } = useSettings();
  const [json, setJson] = useState("");
  const current = themes[s.theme] ?? builtin["Midnight Engineering"];
  const own = s.theme in s.custom;
  const fresh = (base: string) => { let n = base, i = 2; while (n in themes) n = `${base} ${i++}`; return n; };
  const duplicate = () => { const name = fresh(`${s.theme} (کپی)`); set({ custom: { ...s.custom, [name]: current }, theme: name }); };
  const color = (v: string, value: string) => {
    const name = own ? s.theme : fresh("تم من");
    set({ custom: { ...s.custom, [name]: { ...current, [v]: value } }, theme: name });
  };
  const importTheme = () => {
    const j = JSON.parse(json);
    if (!isTheme(j.colors)) throw new Error("ساختار تم نامعتبر است");
    const name = fresh(String(j.name || "تم واردشده"));
    set({ custom: { ...s.custom, [name]: j.colors }, theme: name }); setJson("");
  };
  const toggle = (key: "compact" | "motion" | "sound", label: string) => <label className="check"><input type="checkbox" checked={s[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}</label>;

  return (
    <Sheet>
      <Panel span={5} title="ظاهر و رفتار" icon={<SlidersHorizontal size={16} />}>
        <Field label="ناوبری"><select value={s.layout} onChange={(e) => set({ layout: e.target.value as "side" | "top" })}><option value="side">ستون سمت راست</option><option value="top">نوار افقی بالا</option></select></Field>
        <Field label={`عرض ستون: ${s.sideWidth}px`}><input type="range" min={180} max={300} value={s.sideWidth} onChange={(e) => set({ sideWidth: +e.target.value })} /></Field>
        <Field label={`اندازه‌ی قلم: ${s.fontSize}px`}><input type="range" min={12} max={18} value={s.fontSize} onChange={(e) => set({ fontSize: +e.target.value })} /></Field>
        {toggle("compact", "حالت فشرده")}{toggle("motion", "انیمیشن‌ها")}{toggle("sound", "صدای هشدار")}
        <div className="row"><button onClick={() => beep(true)}>تست صدا</button><button onClick={() => set({ order: [], pinned: [] })}>ترتیب پیش‌فرض منو</button></div>
        <small className="muted">صفحه‌های منو را با کشیدن جابه‌جا و با آیکن سنجاق ثابت کن.</small>
      </Panel>
      <Panel span={7} title="تم" icon={<Palette size={16} />} actions={<><button onClick={duplicate}>تکثیر</button>
        {own && <button className="danger" onClick={() => { const { [s.theme]: _, ...rest } = s.custom; set({ custom: rest, theme: "Midnight Engineering" }); }}>حذف</button>}</>}>
        <div className="row">{Object.entries(themes).map(([n, c]) => <button key={n} className={s.theme === n ? "primary" : ""} onClick={() => set({ theme: n })}><i className="swatch" style={{ background: c.accent, outline: `2px solid ${c.bg}` }} />{n}</button>)}</div>
        <div className="row">{vars.map((v) => <Field key={v} label={names[v]}><input type="color" value={current[v]} onChange={(e) => color(v, e.target.value)} /></Field>)}</div>
        <small className="muted">تغییر رنگ روی تم داخلی، یک تم جدید می‌سازد.</small>
        <textarea className="ltr" placeholder='{"name":"…","colors":{…}}' value={json} onChange={(e) => setJson(e.target.value)} />
        <div className="row"><Btn disabled={!json} onClick={importTheme}>وارد کردن</Btn><button onClick={() => copy(JSON.stringify({ name: s.theme, colors: current }, null, 2))}>کپی تم فعلی</button><Btn onClick={async () => alert(await save("netscope-theme.json", JSON.stringify({ name: s.theme, colors: current }, null, 2)))}>ذخیره‌ی فایل</Btn></div>
      </Panel>
      <Panel title="هسته‌ها و داده" icon={<Database size={16} />}>
        <div className="row">
          <Field label="مسیر xray.exe (خالی = کنار برنامه)" grow><input className="ltr" value={s.xray} onChange={(e) => set({ xray: e.target.value })} /></Field>
          <Field label="مسیر HiddifyCore.exe (خالی = پوشه‌ی hiddify کنار برنامه)" grow><input className="ltr" value={s.hiddify} onChange={(e) => set({ hiddify: e.target.value })} /></Field>
          <Field label="نگهداری تاریخچه (روز، ۰ = همیشه)"><input type="number" min={0} value={s.retention} onChange={(e) => set({ retention: +e.target.value })} /></Field>
        </div>
        <small className="muted">پایگاه داده و لاگ: <span className="ltr">%APPDATA%\com.marwinvpn.networkradar</span>. کانفیگ‌ها آنجا بدون رمز ذخیره می‌شوند.</small>
      </Panel>
    </Sheet>
  );
}
