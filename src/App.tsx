import { Activity, BellRing, Clock, Gauge, Globe, History, KeyRound, ListTree, PanelRightClose, PanelRightOpen, Pin, Radar, Server, Settings2, ShieldCheck, Stethoscope, Waypoints, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { Net, beep, call, inApp, ipInfo, read, useEvent, useNow, useSettings, useStored } from "./lib";
import { builtin } from "./themes";
import Dashboard from "./pages/Dashboard";
import Dns from "./pages/Dns";
import Diagnostics from "./pages/Diagnostics";
import Vpn from "./pages/Vpn";
import Speed from "./pages/Speed";
import Websites from "./pages/Websites";
import Servers from "./pages/Servers";
import Domains from "./pages/Domains";
import Configs from "./pages/Configs";
import RadarPage from "./pages/Radar";
import Toolbox from "./pages/Toolbox";
import Timezone from "./pages/Timezone";
import Monitoring from "./pages/Monitoring";
import HistoryPage from "./pages/History";
import SettingsPage from "./pages/Settings";

export const tabs = [
  { id: "dash", label: "داشبورد", icon: Activity, page: Dashboard },
  { id: "dns", label: "آزمایشگاه DNS", icon: Waypoints, page: Dns },
  { id: "diag", label: "تشخیص شبکه", icon: Stethoscope, page: Diagnostics },
  { id: "vpn", label: "آزمایشگاه VPN", icon: ShieldCheck, page: Vpn },
  { id: "speed", label: "تست سرعت", icon: Gauge, page: Speed },
  { id: "web", label: "دسترسی سایت‌ها", icon: Globe, page: Websites },
  { id: "ip", label: "IP و سرور", icon: Server, page: Servers },
  { id: "domains", label: "دامنه‌ها", icon: ListTree, page: Domains },
  { id: "configs", label: "مدیریت کانفیگ", icon: KeyRound, page: Configs },
  { id: "radar", label: "رادار اینترنت", icon: Radar, page: RadarPage },
  { id: "tools", label: "ابزار ویندوز", icon: Wrench, page: Toolbox },
  { id: "tz", label: "منطقه زمانی", icon: Clock, page: Timezone },
  { id: "monitor", label: "مرکز پایش", icon: BellRing, page: Monitoring },
  { id: "history", label: "تاریخچه و گزارش", icon: History, page: HistoryPage },
  { id: "settings", label: "تنظیمات", icon: Settings2, page: SettingsPage },
];

export const go = (id: string) => { location.hash = id; };

function StatusBar() {
  const [net, setNet] = useStored<Net>("net", {});
  const [label] = useStored("net.label", "");
  const now = useNow();
  const [online, setOnline] = useState(navigator.onLine);
  const refresh = () => { if (inApp) ipInfo("system").then(setNet).catch(() => setNet({})); };
  useEffect(() => {
    refresh();
    const change = () => { setOnline(navigator.onLine); setTimeout(refresh, 2000); };
    window.addEventListener("online", change); window.addEventListener("offline", change);
    return () => { window.removeEventListener("online", change); window.removeEventListener("offline", change); };
  }, []);
  return (
    <div className="status">
      <span className={online ? "good" : "bad"}><i className={`dot ${online ? "" : "pulse"}`} />{online ? "شبکه فعال" : "بدون شبکه"}</span>
      <span>IP: <b className="ltr">{net.ip ?? "—"}</b></span>
      <span className="opt">{label || "اپراتور"}: <b>{net.isp ?? "—"}</b></span>
      <span className="opt">خروجی: <b>{net.country ?? "—"}</b></span>
      <button className="ghost" onClick={refresh}>تازه‌سازی</button>
      <span className="end ltr mono">{new Date(now).toLocaleTimeString("en-GB")}</span>
    </div>
  );
}

export default function App() {
  const { s, set, themes } = useSettings();
  const [active, setActive] = useState(() => location.hash.slice(1) || "dash");
  const [visited, setVisited] = useState([active]);

  useEffect(() => {
    const f = () => { const id = location.hash.slice(1); if (tabs.some((t) => t.id === id)) { setActive(id); setVisited((v) => (v.includes(id) ? v : [...v, id])); } };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    const colors = themes[s.theme] ?? builtin["Midnight Engineering"];
    const root = document.documentElement.style;
    Object.entries(colors).forEach(([k, v]) => root.setProperty(`--${k}`, v));
    root.setProperty("--fs", `${s.fontSize}px`);
    // native popups, spinners and scrollbars follow the theme
    root.colorScheme = parseInt(colors.bg.slice(1, 3), 16) > 128 ? "light" : "dark";
    root.setProperty("--side", `${s.sideWidth}px`);
  }, [s.theme, s.custom, s.fontSize, s.sideWidth]);
  useEvent<{ changed: boolean | null }>("monitor", (e) => { if (e.changed != null) beep(e.changed); });
  useEffect(() => { if (inApp) setTimeout(() => call("history_prune", { days: read<{ retention?: number }>("settings.v2", {}).retention ?? 90 }).catch(() => {}), 3000); }, []);

  const known = tabs.map((t) => t.id);
  const ordered = [...s.order.filter((id) => known.includes(id)), ...known.filter((id) => !s.order.includes(id))];
  const order = [...ordered.filter((id) => s.pinned.includes(id)), ...ordered.filter((id) => !s.pinned.includes(id))];
  const move = (from: string, to: string) => {
    if (!from || from === to) return;
    const next = order.filter((x) => x !== from);
    next.splice(order.indexOf(to), 0, from);
    set({ order: next });
  };

  return (
    <div className={`shell ${s.layout === "top" ? "top" : ""} ${s.collapsed && s.layout === "side" ? "collapsed" : ""} ${s.compact ? "compact" : ""} ${s.motion ? "" : "still"}`}>
      <nav aria-label="بخش‌ها">
        <div className="brand"><span>NetScope</span><Radar size={20} /></div>
        <ul>
          {order.map((id) => {
            const t = tabs.find((x) => x.id === id)!;
            const pinned = s.pinned.includes(id);
            return (
              <li key={id} className={`tab ${active === id ? "on" : ""}`} title={t.label} tabIndex={0} draggable
                onDragStart={(e) => e.dataTransfer.setData("text/plain", id)} onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); move(e.dataTransfer.getData("text/plain"), id); }}
                onClick={() => go(id)} onKeyDown={(e) => e.key === "Enter" && go(id)}>
                {active === id && <i className="mark" />}
                <t.icon size={17} /><span>{t.label}</span>
                <button className={`pin ghost ${pinned ? "set" : ""}`} title={pinned ? "برداشتن سنجاق" : "سنجاق کردن"}
                  onClick={(e) => { e.stopPropagation(); set({ pinned: pinned ? s.pinned.filter((x) => x !== id) : [...s.pinned, id] }); }}><Pin size={13} /></button>
              </li>
            );
          })}
        </ul>
        {s.layout === "side" && <button className="collapse" title="جمع یا باز کردن منو" onClick={() => set({ collapsed: !s.collapsed })}>{s.collapsed ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}</button>}
      </nav>
      <div className="workspace">
        <StatusBar />
        <main>
          {/* visited pages stay mounted so running tests survive page switches */}
          {tabs.filter((t) => visited.includes(t.id)).map((t) => (
            <div key={t.id} className="page" style={{ display: active === t.id ? undefined : "none" }}><t.page /></div>
          ))}
        </main>
      </div>
    </div>
  );
}
