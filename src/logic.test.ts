import assert from "node:assert/strict";
import { test } from "node:test";
import { csv, diagnose, fingerprint, health, inCidr, rename, route, splitConfigs, stats, type Probes } from "./logic.ts";

const ok: Probes = { adapter: "ok", gateway: "ok", dnsSystem: "ok", dnsDoh: "ok", tcp: "ok", tls: "ok", http: "ok", domestic: "ok", world: "ok" };

test("stats counts losses", () => assert.deepEqual(stats([10, null, 30, 20]), { n: 4, avg: 20, min: 10, max: 30, jitter: 15, loss: 25 }));
test("health refuses to score a handful of pings", () => {
  assert.equal(health([1], null), null);
  assert.equal(health(Array(20).fill(50), { ok: 5, total: 5 })!.score, 100);
  assert.equal(health(Array(20).fill(null), null)!.score, 20);
});
test("diagnosis follows the failing layer", () => {
  assert.match(diagnose({ ...ok, tls: "fail", http: "fail" }, []).summary, /TLS/);
  assert.match(diagnose({ ...ok, dnsSystem: "fail" }, []).summary, /DNS/);
  assert.match(diagnose({ ...ok, tcp: "fail", http: "fail" }, []).summary, /TCP/);
  assert.match(diagnose({ ...ok, gateway: "fail", domestic: "fail", world: "fail", http: "fail" }, []).summary, /گیت‌وی/);
  // many home routers ignore ping: that alone must not blame the gateway
  assert.match(diagnose({ ...ok, gateway: "fail" }, []).summary, /سالم/);
});
test("rename and fingerprint ignore only the alias", () => {
  const v = "vless://id@a.com:443?type=ws#old";
  assert.equal(rename(v, "سیمرغ 1"), "vless://id@a.com:443?type=ws#" + encodeURIComponent("سیمرغ 1"));
  assert.equal(fingerprint(v), fingerprint(rename(v, "x")));
  const m = "vmess://" + btoa(JSON.stringify({ add: "a.com", port: 1, ps: "old" }));
  assert.equal(fingerprint(m), fingerprint(rename(m, "سیمرغ 2")));
  assert.equal(splitConfigs(btoa(v + "\nhello")).length, 1);
});
test("cloudflare ranges", () => {
  assert.ok(inCidr("104.16.1.1", "104.16.0.0/13"));
  assert.equal(route("188.114.97.1", "tls"), "CDN: Cloudflare");
  assert.equal(route("91.0.0.1", "tls"), "مستقیم یا CDN ناشناخته");
});
test("csv neutralises formulas", () => assert.match(csv([["=1+1"]]), /"'=1\+1"/));
