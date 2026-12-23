import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createContext, useContext, useEffect, useRef, useState } from "react";

export const inApp = "__TAURI_INTERNALS__" in window;
export async function call<T = any>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inApp) throw new Error("این تست فقط داخل اپ دسکتاپ اجرا می‌شود");
  return invoke<T>(cmd, args);
}
export const on = <T,>(event: string, fn: (p: T) => void) => (inApp ? listen<T>(event, (e) => fn(e.payload)) : Promise.resolve(() => {}));

/** State persisted in SQLite (localStorage when previewing in a browser). */
export function useStored<T>(key: string, initial: T): [T, (v: T | ((o: T) => T)) => void] {
  const [value, set] = useState<T>(initial);
  const loaded = useRef(false), dirty = useRef(false);
  useEffect(() => {
    (async () => {
      const raw = inApp ? await invoke<string | null>("kv_get", { key }) : localStorage.getItem(key);
      if (raw && !dirty.current) set(JSON.parse(raw));
      loaded.current = true;
    })().catch(() => (loaded.current = true));
  }, [key]);
  useEffect(() => {
    if (!dirty.current) return;
    const raw = JSON.stringify(value);
    if (inApp) invoke("kv_set", { key, value: raw }).catch(() => {});
    else localStorage.setItem(key, raw);
  }, [key, value]);
  return [value, (v) => { dirty.current = true; set(v); }];
}

export const log = (kind: string, data: unknown) => call("history_add", { kind, data: JSON.stringify(data) }).catch(() => {});

export type Settings = { theme: string; custom: Record<string, string>; layout: "side" | "top"; sound: boolean; motion: boolean; xray: string; order: string[] };
export const defaults: Settings = { theme: "ice", custom: {}, layout: "side", sound: true, motion: true, xray: "", order: [] };
export const Ctx = createContext<{ s: Settings; set: (p: Partial<Settings>) => void; beep: (ok: boolean) => void }>({ s: defaults, set: () => {}, beep: () => {} });
export const useApp = () => useContext(Ctx);

let audio: AudioContext | undefined;
export function tone(ok: boolean) {
  audio ??= new AudioContext();
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = ok ? 880 : 220;
  g.gain.setValueAtTime(0.08, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.25);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + 0.25);
}
export const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
export const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
