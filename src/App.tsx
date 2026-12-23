import { MotionConfig, Reorder, motion } from "framer-motion";
import { Activity, Clock, Gauge, Globe, History, Layers, ListTree, Radar, Scissors, Server, Settings2, ShieldCheck, Waypoints, Wrench } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Ctx, Settings, defaults, tone, useStored } from "./lib";
import { themes } from "./themes";
import Dashboard from "./pages/Dashboard";
import Dns from "./pages/Dns";
import { Compare, Fragment, Disrupt } from "./pages/Vpn";
import { Speed, Sites, RadarPage } from "./pages/Web";
import { CleanIp, Domains, Panel } from "./pages/Server";
import { TimeZone, HistoryPage, SettingsPage } from "./pages/System";

export const tabs = [
  { id: "dash", label: "داشبورد", icon: Activity, page: Dashboard },
  { id: "dns", label: "DNS", icon: Waypoints, page: Dns },
  { id: "compare", label: "تست کانفیگ", icon: ShieldCheck, page: Compare },
  { id: "disrupt", label: "عیب‌یابی اختلال", icon: Wrench, page: Disrupt },
  { id: "frag", label: "فرگمنت", icon: Scissors, page: Fragment },
  { id: "speed", label: "تست سرعت", icon: Gauge, page: Speed },
  { id: "sites", label: "سایت‌ها", icon: Globe, page: Sites },
  { id: "ip", label: "IP تمیز", icon: Server, page: CleanIp },
  { id: "domains", label: "دامنه‌ها", icon: ListTree, page: Domains },
  { id: "panel", label: "ابزار پنل", icon: Layers, page: Panel },
  { id: "radar", label: "رادار اینترنت", icon: Radar, page: RadarPage },
  { id: "tz", label: "منطقه زمانی", icon: Clock, page: TimeZone },
  { id: "history", label: "تاریخچه", icon: History, page: HistoryPage },
  { id: "settings", label: "تنظیمات", icon: Settings2, page: SettingsPage },
];

export default function App() {
  const [s, setAll] = useStored<Settings>("settings", defaults);
  const [active, setActive] = useState(() => location.hash.slice(1) || "dash");
  const [visited, setVisited] = useState([active]);
  const set = useCallback((p: Partial<Settings>) => setAll((o) => ({ ...o, ...p })), [setAll]);
  const beep = useCallback((ok: boolean) => { if (s.sound) tone(ok); }, [s.sound]);

  useEffect(() => {
    const colors = s.theme === "custom" ? { ...themes.ice, ...s.custom } : themes[s.theme] ?? themes.ice;
    Object.entries(colors).forEach(([k, v]) => document.documentElement.style.setProperty(`--${k}`, v));
  }, [s.theme, s.custom]);

  const order = [...s.order.filter((id) => tabs.some((t) => t.id === id)), ...tabs.map((t) => t.id).filter((id) => !s.order.includes(id))];
  const open = (id: string) => { setActive(id); setVisited((v) => (v.includes(id) ? v : [...v, id])); };

  return (
    <Ctx.Provider value={{ s, set, beep }}>
      <MotionConfig reducedMotion={s.motion ? "user" : "always"}>
        <div className={`shell ${s.layout} ${s.motion ? "" : "still"}`}>
          <nav>
            <div className="brand"><Radar size={20} /><span>Network Radar</span></div>
            <Reorder.Group axis={s.layout === "top" ? "x" : "y"} values={order} onReorder={(o) => set({ order: o })}>
              {order.map((id) => {
                const t = tabs.find((x) => x.id === id)!;
                return (
                  <Reorder.Item key={id} value={id} className={`tab ${active === id ? "on" : ""}`} onClick={() => open(id)} title={t.label}>
                    {active === id && <motion.i layoutId="pill" className="pill" />}
                    <t.icon size={17} /><span>{t.label}</span>
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>
          </nav>
          <main>
            {/* visited pages stay mounted so running tests survive tab switches */}
            {tabs.filter((t) => visited.includes(t.id)).map((t) => (
              <div key={t.id} className="page" style={{ display: active === t.id ? undefined : "none" }}><t.page /></div>
            ))}
          </main>
        </div>
      </MotionConfig>
    </Ctx.Provider>
  );
}
