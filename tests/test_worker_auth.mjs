// Worker auth: install-token registration, legacy token switch, revocation. No network:
// every request below stops at auth or at the "unknown endpoint" 404, before any Riot call.
import assert from "node:assert";
import worker from "../cloudflare-worker/worker.js";

const base = { RIOT_API_KEY: "RGAPI-test-key", INSTALL_TOKEN_SECRET: "unit-test-secret" };
const call = (path, { env = base, headers = {}, method = "GET", body } = {}) =>
  worker.fetch(new Request("https://w.test" + path, { method, headers, body }), env, {});
const register = (installId, env = base) =>
  call("/api/register", { env, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ installId }) });

const id = "0123456789abcdef0123456789abcdef";
const reg = await register(id);
assert.strictEqual(reg.status, 200);
const { token } = await reg.json();
assert.match(token, /^0123456789abcdef0123456789abcdef\.[A-Za-z0-9_-]{43}$/);

// Valid install token passes auth (404 = reached routing), a forged one does not.
assert.strictEqual((await call("/api/nope", { headers: { "X-Customs-Install": token } })).status, 404);
const forged = id + "." + "A".repeat(43);
assert.strictEqual((await call("/api/nope", { headers: { "X-Customs-Install": forged } })).status, 403);
const otherId = "f".repeat(32) + token.slice(32);
assert.strictEqual((await call("/api/nope", { headers: { "X-Customs-Install": otherId } })).status, 403);
// A token signed with another secret is rejected.
assert.strictEqual((await call("/api/nope", { env: { ...base, INSTALL_TOKEN_SECRET: "other" }, headers: { "X-Customs-Install": token } })).status, 403);

// Bad registration input.
assert.strictEqual((await register("not-hex")).status, 400);
assert.strictEqual((await call("/api/register")).status, 405);
assert.strictEqual((await register(id, { RIOT_API_KEY: "RGAPI-test-key" })).status, 404, "off without a secret");

// Legacy token works until LEGACY_TOKEN_DISABLED=1.
const legacy = { "X-Customs-Token": "loc_secure_tok_9b2f41d7e8" };
assert.strictEqual((await call("/api/nope", { headers: legacy })).status, 404);
assert.strictEqual((await call("/api/nope", { env: { ...base, LEGACY_TOKEN_DISABLED: "1" }, headers: legacy })).status, 403);
assert.strictEqual((await call("/api/nope")).status, 403, "no token");

// Revocation blocks both registration and use.
const revoked = { ...base, REVOKED_INSTALLS: "x, " + id };
assert.strictEqual((await call("/api/nope", { env: revoked, headers: { "X-Customs-Install": token } })).status, 403);
assert.strictEqual((await register(id, revoked)).status, 403);

// Per-install limiter is keyed by install, per-IP limiter by IP.
const seen = [];
const limiter = (deny) => ({ limit: async ({ key }) => { seen.push(key); return { success: !deny(key) }; } });
const limited = { ...base, RATE_LIMITER: limiter(() => false), INSTALL_LIMITER: limiter((k) => k === "install:" + id) };
assert.strictEqual((await call("/api/nope", { env: limited, headers: { "X-Customs-Install": token, "CF-Connecting-IP": "1.2.3.4" } })).status, 429);
assert.deepStrictEqual(seen, ["ip:1.2.3.4", "install:" + id]);

// Input validation added earlier: bad puuid / matchId never reach Riot.
assert.strictEqual((await call("/api/matches?puuid=../../x&region=euw", { headers: legacy })).status, 400);
assert.strictEqual((await call("/api/match-detail?matchId=EUW1_1/../x&region=euw", { headers: legacy })).status, 400);

const health = await (await call("/api/health")).json();
assert.strictEqual(health.installRegistration, true);
console.log("worker auth: ok");
