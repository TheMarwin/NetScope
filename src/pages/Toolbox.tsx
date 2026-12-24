import { Cable, Wrench } from "lucide-react";
import { useState } from "react";
import { call, copy } from "../lib";
import { Btn, L, Panel, Sheet, Table } from "../ui";

export default function Toolbox() {
  const [adapters, setAdapters] = useState<any[]>([]);
  const [out, setOut] = useState<[string, string]>();
  return (
    <Sheet>
      <Panel title="کارت‌های شبکه" icon={<Cable size={16} />} actions={<Btn kind="primary" onClick={async () => setAdapters(await call("adapters"))}>خواندن</Btn>}>
        <Table head={["نام", "توضیح", "نوع / سرعت", "گیت‌وی", "DNS"]} empty="دکمه‌ی خواندن را بزن." rows={adapters.map((a) => [a.name, <small>{a.desc}</small>, <L>{a.type} · {a.speed}</L>, <L>{a.gateway.join(" ")}</L>, <L>{a.dns.join(" ")}</L>])} />
      </Panel>
      <Panel title="بازرسی ویندوز (فقط خواندن)" icon={<Wrench size={16} />} actions={out && <button onClick={() => copy(out[1])}>کپی</button>}>
        <div className="row">{[["routes", "جدول مسیر"], ["proxy", "پروکسی"], ["firewall", "فایروال"], ["ports", "پورت‌های در حال شنود"], ["ipconfig", "ipconfig /all"], ["engines", "OpenSSH و هسته‌ها"]].map(([k, n]) => <Btn key={k} onClick={async () => setOut([n, await call("toolbox", { kind: k })])}>{n}</Btn>)}</div>
        {out && <><h2>{out[0]}</h2><pre>{out[1]}</pre></>}
      </Panel>
    </Sheet>
  );
}
