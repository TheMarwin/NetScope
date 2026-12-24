import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, useSyncExternalStore } from "react";
import { builtin, type Theme } from "./themes";

export const inApp = "__TAURI_INTERNALS__" in window;
export async function call<T = any>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inApp) throw new Error("این تست فقط داخل اپ دسکتاپ اجرا می‌شود");
  return invoke<T>(cmd, args);
}
export const on = <T,>(event: string, fn: (p: T) => void) => (inApp ? listen<T>(event, (e) => fn(e.payload)) : Promise.resolve(() => {}));
export function useEvent<T>(event: string, fn: (p: T) => void) {
  useEffect(() => { const un = on<T>(event, fn); return () => { un.then((f) => f()); }; }, []);
}

// One shared store per key, so every page sees the same value; persisted in SQLite (localStorage in a browser preview).
type Cell = { value: any; dirty: boolean; subs: Set<() => void> };
const cells = new Map<string, Cell>();
function cell(key: string, initial: unknown): Cell {
  let c = cells.get(key);
  if (c) return c;
  c = { value: initial, dirty: false, subs: new Set() };
  cells.set(key, c);
  const made = c;
  (async () => {
    const raw = inApp ? await invoke<string | null>("kv_get", { key }) : localStorage.getItem(key);
    if (raw && !made.dirty) { made.value = JSON.parse(raw); made.subs.forEach((f) => f()); }
  })().catch(() => {});
  return c;
}
export function write(key: string, raw: string) {
  if (inApp) invoke("kv_set", { key, value: raw }).catch(() => {});
  else localStorage.setItem(key, raw);
}
export function useStored<T>(key: string, initial: T): [T, (v: T | ((o: T) => T)) => void] {
  const c = cell(key, initial);
  const value = useSyncExternalStore((f) => { c.subs.add(f); return () => c.subs.delete(f); }, () => c.value as T);
  return [value, (v) => {
    c.value = typeof v === "function" ? (v as (o: T) => T)(c.value) : v;
    c.dirty = true;
    write(key, JSON.stringify(c.value));
    c.subs.forEach((f) => f());
  }];
}
export const read = <T,>(key: string, fallback: T): T => (cells.get(key)?.value as T) ?? fallback;

export type Settings = {
  theme: string; custom: Record<string, Theme>; layout: "side" | "top"; collapsed: boolean; sideWidth: number; fontSize: number; compact: boolean;
  motion: boolean; sound: boolean; order: string[]; pinned: string[]; xray: string; hiddify: string; retention: number; pingTarget: string;
};
export const defaults: Settings = { theme: "Midnight Engineering", custom: {}, layout: "side", collapsed: false, sideWidth: 216, fontSize: 14, compact: false, motion: true, sound: true, order: [], pinned: [], xray: "", hiddify: "", retention: 90, pingTarget: "1.1.1.1" };
export function useSettings() {
  const [stored, set] = useStored<Partial<Settings>>("settings.v2", defaults);
  const s: Settings = { ...defaults, ...stored };
  return { s, set: (p: Partial<Settings>) => set((o) => ({ ...defaults, ...o, ...p })), themes: { ...builtin, ...s.custom } };
}

let audio: AudioContext | undefined;
export function beep(ok: boolean) {
  if (!(read<Partial<Settings>>("settings.v2", defaults).sound ?? true)) return;
  audio ??= new AudioContext();
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = ok ? 880 : 220;
  g.gain.setValueAtTime(0.08, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.25);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + 0.25);
}

// ---------- network context ----------
export type Net = { ip?: string; ip6?: string; country?: string; city?: string; isp?: string; asn?: number; label?: string };
export async function ipInfo(proxy: string): Promise<Net> {
  const r = await call("http_get", { url: "https://ipwho.is/", proxy });
  const j = JSON.parse(r.body);
  if (!j.success) throw new Error(j.message ?? "اطلاعات IP دریافت نشد");
  return { ip: j.ip, country: j.country_code, city: j.city, isp: j.connection?.isp || j.connection?.org, asn: j.connection?.asn };
}
export const isTunnel = (a: any) => /tun|tap|wintun|wireguard|sing|vpn|hiddify/i.test(`${a?.name} ${a?.desc}`);

/** Every stored result carries the network it was measured on. */
export function log(kind: string, data: Record<string, unknown>) {
  const net = read<Net>("net", {});
  const label = read<string>("net.label", "");
  return call("history_add", { kind, data: JSON.stringify({ ...data, net: { isp: net.isp, asn: net.asn, ip: net.ip, country: net.country, label } }) }).catch(() => {});
}
export async function save(name: string, content: string) {
  if (inApp) return call<string>("export_file", { name, content });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content])); a.download = name; a.click();
  return name;
}
export const copy = (s: string) => navigator.clipboard.writeText(s);
export function useNow(ms = 1000) {
  const [now, set] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export const sleep = (ms: number) => new Promise((f) => setTimeout(f, ms));
