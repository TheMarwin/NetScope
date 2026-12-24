import { GitCompare, Radar as RadarIcon, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { call, useStored } from "../lib";
import { Btn, Field, L, Panel, Sheet, Table } from "../ui";

export default function RadarPage() {
  const [token, setToken] = useStored("radar.cf", "");
  const [data, setData] = useState<{ rows: any[]; at: string }>();
  const [local, setLocal] = useState<any[]>([]);
  const load = async () => {
    const r = await call("http_get", { url: "https://api.cloudflare.com/client/v4/radar/annotations/outages?location=IR&dateRange=28d&format=json", proxy: "system", token });
    const j = JSON.parse(r.body);
    if (!j.success) throw new Error(j.errors?.[0]?.message ?? `HTTP ${r.status}`);
    setData({ rows: j.result.annotations, at: new Date().toLocaleString("fa-IR") });
    const hist = await call<any[]>("history_list", { limit: 300 });
    setLocal(hist.filter((h) => /"(ok|pass)":0[,}]/.test(h.data)).slice(0, 30));
  };
  return (
    <Sheet>
      <Panel title="منابع بیرونی" icon={<RadarIcon size={16} />}>
        <div className="row">{[["chabokan", "رادار چابکان", "https://radar.chabokan.net/"], ["arvan", "رادار ابر آروان", "https://radar.arvancloud.ir/"], ["cloudflare", "Cloudflare Radar (ایران)", "https://radar.cloudflare.com/ir"]].map(([id, n, url]) => <Btn key={id} onClick={() => call("open_site", { label: id, url })}>{n}</Btn>)}</div>
        <p className="muted">این صفحه‌ها همان سایت اصلی‌اند و داده‌شان داخل NetScope ذخیره نمی‌شود.</p>
      </Panel>
      <Panel span={7} title="قطعی‌های ایران، ۲۸ روز (منبع: Cloudflare Radar)" icon={<TriangleAlert size={16} />} actions={<Btn kind="primary" onClick={load}>دریافت</Btn>}>
        <Field label="توکن API کلادفلر (دسترسی Radar Read)"><input className="ltr" type="password" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
        {data && <small className="muted">دریافت: {data.at}</small>}
        <Table empty={data ? "Cloudflare برای این بازه رویدادی ثبت نکرده." : "هنوز دریافت نشده."} head={["شروع", "پایان", "توضیح"]} rows={(data?.rows ?? []).map((o) => [<L>{o.startDate?.slice(0, 16)}</L>, <L>{o.endDate?.slice(0, 16) ?? "ادامه دارد"}</L>, o.description])} />
      </Panel>
      <Panel span={5} title="تست‌های ناموفق خودت" icon={<GitCompare size={16} />}>
        <Table empty="بعد از «دریافت» برای مقایسه‌ی زمانی نمایش داده می‌شود." head={["زمان", "تست"]} rows={local.map((h) => [new Date(h.ts * 1000).toLocaleString("fa-IR"), h.kind])} />
      </Panel>
    </Sheet>
  );
}
