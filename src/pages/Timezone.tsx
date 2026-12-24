import { Clock, History } from "lucide-react";
import { useEffect, useState } from "react";
import { beep, call, inApp, useNow, useStored } from "../lib";
import { Btn, L, Panel, Sheet, Stat, Table } from "../ui";

const quick: [string, string, string][] = [["تهران", "Iran Standard Time", "Asia/Tehran"], ["برلین", "W. Europe Standard Time", "Europe/Berlin"], ["لندن", "GMT Standard Time", "Europe/London"], ["نیویورک", "Eastern Standard Time", "America/New_York"], ["توکیو", "Tokyo Standard Time", "Asia/Tokyo"], ["استانبول", "Turkey Standard Time", "Europe/Istanbul"], ["دبی", "Arabian Standard Time", "Asia/Dubai"]];

export default function Timezone() {
  const [home, setHome] = useStored("tz.home", "");
  const [hist, setHist] = useStored<{ at: number; from: string; to: string }[]>("tz.history", []);
  const [current, setCurrent] = useState("");
  const [zones, setZones] = useState<{ id: string; name: string; offset: number }[]>([]);
  const [search, setSearch] = useState(""), [pick, setPick] = useState("W. Europe Standard Time");
  const now = useNow();
  useEffect(() => { if (!inApp) return; call("tz_get").then(setCurrent).catch(() => {}); call("tz_list").then(setZones).catch(() => {}); }, []);
  const apply = async (id: string) => {
    const before = await call<string>("tz_get");
    if (before === id) return;
    if (!home) setHome(before);
    await call("tz_set", { id });
    setCurrent(await call("tz_get"));
    setHist((h) => [{ at: Date.now(), from: before, to: id }, ...h].slice(0, 50)); beep(true);
  };
  const list = zones.length ? zones : quick.map(([n, id]) => ({ id, name: n, offset: 0 }));
  const found = list.filter((z) => `${z.id} ${z.name} ${quick.find((q) => q[1] === z.id)?.[0] ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const zone = list.find((z) => z.id === pick);
  // preview from the zone's standard offset; named cities use real DST rules
  const iana = quick.find((q) => q[1] === pick)?.[2];
  const preview = iana ? new Date(now).toLocaleTimeString("en-GB", { timeZone: iana }) : zone ? new Date(now + zone.offset * 60000).toISOString().slice(11, 19) : null;

  return (
    <Sheet>
      <Panel span={7} title="منطقه زمانی ویندوز" icon={<Clock size={16} />}>
        <div className="stats"><Stat label="فعلی" value={current || null} /><Stat label="منطقه‌ی خودت" value={home || null} /><Stat label={iana ? "ساعت مقصد" : "ساعت مقصد (بدون DST)"} value={preview} /></div>
        <div className="row"><input placeholder="جست‌وجوی شهر، کشور یا شناسه" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="grow" value={pick} onChange={(e) => setPick(e.target.value)}>{!found.some((z) => z.id === pick) && <option value={pick}>{pick}</option>}{found.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></div>
        <div className="row">{quick.map(([n, id]) => <button key={id} onClick={() => setPick(id)}>{n}</button>)}</div>
        <div className="row"><Btn kind="primary" onClick={() => apply(pick)}>تغییر</Btn><Btn disabled={!home || home === current} onClick={() => apply(home)}>برگشت به منطقه‌ی خودم</Btn></div>
        <p className="muted">فقط منطقه‌ی زمانی عوض می‌شود، نه ساعت واقعی سیستم.</p>
      </Panel>
      <Panel span={5} title="تاریخچه‌ی تغییر" icon={<History size={16} />}>
        <Table empty="تغییری ثبت نشده." head={["زمان", "از", "به"]} rows={hist.map((h) => [new Date(h.at).toLocaleString("fa-IR"), <L>{h.from}</L>, <L>{h.to}</L>])} />
      </Panel>
    </Sheet>
  );
}
