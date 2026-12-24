// Pure logic: scoring, evidence-based diagnosis, configuration editing. Unit tested in logic.test.ts.
export const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const round = (n: number | null | undefined) => (n == null ? null : Math.round(n));

export function stats(samples: (number | null)[]) {
  const ok = samples.filter((x): x is number => x != null);
  return {
    n: samples.length, avg: round(mean(ok)), min: ok.length ? Math.min(...ok) : null, max: ok.length ? Math.max(...ok) : null,
    jitter: round(mean(ok.slice(1).map((v, i) => Math.abs(v - ok[i])))),
    loss: samples.length ? Math.round(((samples.length - ok.length) / samples.length) * 100) : 0,
  };
}

/** Score = 100 − loss (≤40) − latency (≤25) − jitter (≤15) − DNS failures (≤20). Needs 20 samples. */
export function health(samples: (number | null)[], dns: { ok: number; total: number } | null) {
  if (samples.length < 20) return null;
  const s = stats(samples);
  const parts = [
    { name: "Packet Loss", penalty: Math.min(40, s.loss * 4), basis: `${s.loss}%` },
    { name: "تأخیر", penalty: s.avg == null ? 25 : Math.round(Math.min(25, Math.max(0, s.avg - 80) / 12)), basis: `${s.avg ?? "—"} ms (بدون جریمه تا ۸۰)` },
    { name: "Jitter", penalty: s.jitter == null ? 15 : Math.round(Math.min(15, Math.max(0, s.jitter - 10) / 3)), basis: `${s.jitter ?? "—"} ms (بدون جریمه تا ۱۰)` },
    ...(dns ? [{ name: "DNS", penalty: Math.round(20 * (1 - dns.ok / Math.max(1, dns.total))), basis: `${dns.ok}/${dns.total} موفق` }] : []),
  ];
  return { score: Math.max(0, 100 - parts.reduce((a, p) => a + p.penalty, 0)), parts };
}

export type Status = "ok" | "fail" | "unknown";
export type Evidence = { layer: string; tested: string; expected: string; actual: string; raw: string; status: Status };
export type Verdict = { summary: string; confidence: "بالا" | "متوسط" | "کم"; facts: string[]; next: string };
export type Probes = {
  adapter: Status; gateway: Status; dnsSystem: Status; dnsDoh: Status; tcp: Status; tls: Status; http: Status;
  /** control probes to unrelated destinations */
  domestic: Status; world: Status;
};

export function diagnose(p: Probes, evidence: Evidence[]): Verdict {
  const facts = evidence.filter((e) => e.status !== "unknown").map((e) => `${e.layer}: ${e.status === "ok" ? "موفق" : "ناموفق"}`);
  const v = (summary: string, confidence: Verdict["confidence"], next: string): Verdict => ({ summary, confidence, facts, next });
  if (p.adapter === "fail") return v("هیچ کارت شبکه‌ی فعالی پیدا نشد.", "بالا", "وای‌فای یا کابل و درایور کارت شبکه را بررسی کن.");
  if (p.domestic === "fail" && p.world === "fail" && p.http === "fail")
    return p.gateway === "fail"
      ? v("به مودم/گیت‌وی هم نمی‌رسی؛ احتمالاً مشکل داخل شبکه‌ی محلی است.", "متوسط", "مودم را ری‌استارت کن یا با کابل و دستگاه دیگر امتحان کن.")
      : v("مقصدهای نامرتبط همه ناموفق‌اند؛ مشکل احتمالاً در اتصال اپراتور یا بالادست است.", "متوسط", "اینترنت دیگری را امتحان کن و رادار اینترنت را ببین.");
  if (p.dnsSystem === "fail" && p.dnsDoh === "ok") return v("DNS سیستم جواب درست نمی‌دهد ولی DoH می‌دهد؛ احتمال دستکاری یا خرابی DNS.", "بالا", "در آزمایشگاه DNS، resolver دیگری اعمال کن.");
  if (p.dnsSystem === "fail" && p.dnsDoh === "fail") return v("نام دامنه از هیچ مسیری resolve نمی‌شود.", "متوسط", "املای دامنه و رکورد A آن را بررسی کن.");
  if (p.tcp === "fail") return p.world === "ok"
    ? v("اینترنت کار می‌کند ولی TCP به این مقصد برقرار نمی‌شود: IP/پورت مسدود است یا سرور خاموش است.", "متوسط", "همین IP را در آزمایشگاه IP از نودهای دیگر تست کن.")
    : v("TCP به مقصد و شاهد خارجی هر دو مشکل دارند.", "کم", "بعد از چند دقیقه یا روی اینترنت دیگر تکرار کن.");
  if (p.tls === "fail") return v("TCP وصل می‌شود ولی TLS شکست می‌خورد: مشکل احتمالاً در لایه‌ی TLS/SNI یا گواهی است.", "متوسط", "با SNI دیگر و روی اینترنت دیگر مقایسه کن؛ خطای خام را ببین.");
  if (p.http === "fail") return v("TCP و TLS سالم‌اند ولی HTTP پاسخ قابل قبول نمی‌دهد.", "متوسط", "کد وضعیت و متن خطا را ببین؛ 403/5xx معمولاً از خود مقصد است.");
  if (p.http === "ok") return v("همه‌ی لایه‌ها برای این مقصد سالم‌اند.", "بالا", "اگر مشکل متناوب است، در مرکز پایش مانیتور بساز.");
  return v("شواهد کافی برای نتیجه‌گیری نیست.", "کم", "تست را دوباره اجرا کن.");
}

export function report(target: string, ev: Evidence[], v: Verdict, context: string, at = new Date().toISOString()) {
  return [`NetScope — گزارش تشخیص`, `مقصد: ${target}`, `زمان: ${at}`, `شبکه: ${context}`, "",
    ...ev.map((e) => `[${e.status.toUpperCase()}] ${e.layer}\n  تست: ${e.tested}\n  انتظار: ${e.expected}\n  نتیجه: ${e.actual}\n  خام: ${e.raw}`),
    "", `تفسیر (فرضیه): ${v.summary}`, `اطمینان: ${v.confidence}`, `گام بعد: ${v.next}`].join("\n");
}

// ---------- configurations ----------
const b64decode = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const b64encode = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

/** New link with another alias; the input is never mutated. JSON configs use `remarks`. */
export function rename(link: string, name: string): string {
  if (link.startsWith("vmess://")) return "vmess://" + b64encode(JSON.stringify({ ...JSON.parse(b64decode(link.slice(8))), ps: name }));
  if (link.startsWith("{")) return JSON.stringify({ ...JSON.parse(link), remarks: name });
  return `${link.split("#")[0]}#${encodeURIComponent(name)}`;
}
/** Identity of a configuration regardless of its alias. */
export function fingerprint(link: string): string {
  try {
    if (link.startsWith("vmess://")) { const { ps: _, ...rest } = JSON.parse(b64decode(link.slice(8))); return "vmess:" + JSON.stringify(rest, Object.keys(rest).sort()); }
    if (link.startsWith("{")) { const { remarks: _, ...rest } = JSON.parse(link); return JSON.stringify(rest); }
  } catch { return link; }
  return link.split("#")[0];
}
/** Accepts pasted lines, a base64 subscription body, or one JSON config. */
export function splitConfigs(text: string): string[] {
  let t = text.trim();
  if (t.startsWith("{")) { try { return [JSON.stringify(JSON.parse(t))]; } catch { return []; } }
  if (!t.includes("://")) { try { t = b64decode(t); } catch { return []; } }
  return lines(t).filter((l) => /^(vless|vmess|trojan|ss):\/\//.test(l));
}

// published ranges: https://www.cloudflare.com/ips-v4
const cloudflare = ["173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22"];
const num = (ip: string) => ip.split(".").reduce((a, o) => a * 256 + Number(o), 0);
export const inCidr = (ip: string, cidr: string) => { const [base, bits] = cidr.split("/"); const size = 2 ** (32 - Number(bits)); return Math.floor(num(ip) / size) === Math.floor(num(base) / size); };
export function route(ip: string | undefined, security: string) {
  if (security === "reality") return "مستقیم (REALITY)";
  if (!ip || !/^[\d.]+$/.test(ip)) return "نامشخص";
  return cloudflare.some((c) => inCidr(ip, c)) ? "CDN: Cloudflare" : "مستقیم یا CDN ناشناخته";
}
export const csv = (rows: (string | number)[][]) => "\ufeff" + rows.map((r) => r.map((c) => { const s = String(c); return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; }).join(",")).join("\r\n");
