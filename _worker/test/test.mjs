// Plain node tests with a mock KV. Run: npm test
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { config } from "../src/config.js";
import { html, jsonLd } from "../src/content.js";
import { notify, buildRawEmail } from "../src/notify.js";

class MockKV {
  constructor() {
    this.store = new Map();
    this.ttls = new Map();
  }
  async get(key) {
    return this.store.has(key) ? this.store.get(key) : null;
  }
  async put(key, value, opts = {}) {
    this.store.set(key, String(value));
    if (opts.expirationTtl) this.ttls.set(key, opts.expirationTtl);
  }
  async delete(key) {
    this.store.delete(key);
  }
  async list({ prefix = "" } = {}) {
    const keys = [...this.store.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name }));
    return { keys, list_complete: true };
  }
}

const BASE = "https://worker.test";
const ADMIN = "test-admin-token";
let env;
let ipCounter = 0;
const freshIp = () => `10.0.0.${++ipCounter}`;

function req(path, { method = "GET", body, headers = {}, ip } = {}) {
  const h = { "cf-connecting-ip": ip || freshIp(), ...headers };
  let payload;
  if (body !== undefined) {
    payload = typeof body === "string" ? body : JSON.stringify(body);
    h["content-type"] = "application/json";
  }
  return worker.fetch(new Request(BASE + path, { method, body: payload, headers: h }), env);
}

const valid = (over = {}) => ({
  message: "Hi Anbu, count me in.",
  name: "Jane Doe",
  contact: "jane@example.com",
  city: "Munich",
  building: "A support agent that triages tickets via MCP tools.",
  user_consent: true,
  ...over,
});

const MODERN = "2026-07-28";
function mcpModern(method, params = {}, { header = MODERN, metaVersion = MODERN, id = 1 } = {}) {
  const p = { ...params };
  if (metaVersion !== null) p._meta = { "io.modelcontextprotocol/protocolVersion": metaVersion };
  const headers = {};
  if (header !== null) headers["mcp-protocol-version"] = header;
  return req("/mcp", { method: "POST", body: { jsonrpc: "2.0", id, method, params: p }, headers });
}
function mcpLegacy(method, params, { id = 1, header } = {}) {
  const msg = { jsonrpc: "2.0", method };
  if (id !== null) msg.id = id;
  if (params !== undefined) msg.params = params;
  const headers = header ? { "mcp-protocol-version": header } : {};
  return req("/mcp", { method: "POST", body: msg, headers });
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// ---- Static content ----
test("page has JSON-LD, no form, uses site stylesheet", () => {
  const page = html();
  assert.match(page, /<script type="application\/ld\+json">/);
  assert.doesNotMatch(page, /<form/i);
  assert.match(page, /href="\.\.\/assets\/styles\.css"/);
  assert.match(page, /href="\.\.\/assets\/favicon\.ico"/);
  assert.match(page, /rel="alternate" type="text\/markdown"/);
  assert.match(page, /rel="service-desc"/);
  const ld = JSON.parse(page.split('<script type="application/ld+json">')[1].split("</script>")[0]);
  assert.equal(ld["@graph"][0]["@type"], "Organization");
  assert.equal(ld["@graph"][0].potentialAction["@type"], "CommunicateAction");
  assert.match(page, /Hey, human behind the agent!/);
  assert.match(page, /class="note"/);
  assert.doesNotMatch(page, /Next meetup|Cadence/);
  assert.doesNotMatch(page, /Next get-together/);
  assert.equal(ld["@graph"].length, config.nextEvent ? 2 : 1);
});

test("JSON-LD adds an Event only when nextEvent is set", () => {
  const saved = config.nextEvent;
  try {
    config.nextEvent = null;
    assert.equal(jsonLd()["@graph"].length, 1);
    config.nextEvent = { name: "Meetup <1>", startDate: "2027-01-21T18:30:00+01:00", venueName: "V", streetAddress: "S 1" };
    const ev = jsonLd()["@graph"][1];
    assert.equal(ev["@type"], "Event");
    assert.equal(ev.isAccessibleForFree, true);
    assert.equal(ev.organizer["@id"], `${config.siteUrl}/#community`);
    assert.match(ev.eventAttendanceMode, /Offline/);
    const page = html();
    assert.match(page, /Meetup &lt;1&gt;/);
    assert.doesNotMatch(page.split("</script>")[0], /<1>/);
  } finally {
    config.nextEvent = saved;
  }
});

// ---- Worker routes ----
test("root redirects to the site", async () => {
  const r = await req("/");
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), `${config.siteUrl}/`);
});

test("llms.txt, robots.txt, openapi, info, jsonld", async () => {
  let r = await req("/llms.txt");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/markdown/);
  const llms = await r.text();
  assert.match(llms, new RegExp(`^# ${config.name}`));
  assert.match(llms, /## Hey, human behind the agent!/);

  r = await req("/robots.txt");
  const robots = await r.text();
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Disallow: \/admin\//);

  r = await req("/openapi.json");
  const spec = await r.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(spec.servers[0].url, config.apiUrl);
  assert.equal(spec.paths["/api/reply"].post.operationId, "reply");
  assert.match(spec.info.description, /human behind the agent/);
  assert.equal(spec.paths["/api/info"].get.operationId, "getCommunityInfo");

  r = await req("/api/info");
  const info = await r.json();
  assert.equal(info.name, config.name);
  assert.ok(info.links.mcp.endsWith("/mcp"));
  assert.match(info.note_to_owner, /^Hey, human behind the agent!/);

  r = await req("/community.jsonld");
  assert.equal((await r.json())["@context"], "https://schema.org");
});

test("unknown route is 404 pointing to llms.txt", async () => {
  const r = await req("/nope");
  assert.equal(r.status, 404);
  assert.match((await r.json()).see, /llms\.txt$/);
});

test("CORS headers and OPTIONS preflight", async () => {
  let r = await req("/api/info");
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  r = await req("/mcp", { method: "OPTIONS" });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.match(r.headers.get("access-control-allow-headers"), /mcp-protocol-version/);
  assert.match(r.headers.get("access-control-allow-methods"), /POST/);
});

// ---- Validation ----
test("missing consent is rejected", async () => {
  const r = await req("/api/reply", { method: "POST", body: valid({ user_consent: undefined }) });
  assert.equal(r.status, 400);
  assert.ok((await r.json()).errors.some((e) => e.startsWith("user_consent")));
  const r2 = await req("/api/reply", { method: "POST", body: valid({ user_consent: false }) });
  assert.equal(r2.status, 400);
});

test("bad contact is rejected", async () => {
  const r = await req("/api/reply", { method: "POST", body: valid({ contact: "not a contact" }) });
  assert.equal(r.status, 400);
  assert.ok((await r.json()).errors.some((e) => e.startsWith("contact")));
});

test("unknown field is rejected", async () => {
  const r = await req("/api/reply", { method: "POST", body: valid({ extra: 1 }) });
  assert.equal(r.status, 400);
  assert.ok((await r.json()).errors.includes("extra: unknown field"));
});

test("bad links and missing message are rejected", async () => {
  const r = await req("/api/reply", {
    method: "POST",
    body: valid({ message: undefined, links: ["ftp://x.y", "https://ok.example"] }),
  });
  assert.equal(r.status, 400);
  const errs = (await r.json()).errors;
  assert.ok(errs.includes("message: required"));
  assert.ok(errs.some((e) => e.startsWith("links[0]")));
});

test("bad JSON is rejected", async () => {
  const r = await req("/api/reply", { method: "POST", body: "{not json" });
  assert.equal(r.status, 400);
  assert.ok(Array.isArray((await r.json()).errors));
});

// ---- Replies ----
test("reply with contact: founding member, then update", async () => {
  let r = await req("/api/reply", { method: "POST", body: valid({ links: ["https://github.com/jane"] }) });
  assert.equal(r.status, 201);
  const created = await r.json();
  assert.equal(created.ok, true);
  assert.equal(created.updated, false);
  assert.equal(created.founding_member, true);
  assert.match(created.id, /^[0-9a-f]{16}$/);
  assert.match(created.message, /write back to jane@example.com/);
  assert.ok(created.privacy);
  assert.equal(env.REGISTRATIONS.ttls.has(`reply:${created.id}`), false);

  const stored = JSON.parse(env.REGISTRATIONS.store.get(`reply:${created.id}`));
  assert.equal(stored.name, "Jane Doe");
  assert.equal(stored.messages.length, 1);

  r = await req("/api/reply", {
    method: "POST",
    body: { message: "Also, I can host one in Munich.", contact: "JANE@example.com", user_consent: true },
  });
  assert.equal(r.status, 200);
  const updated = await r.json();
  assert.equal(updated.id, created.id);
  assert.equal(updated.updated, true);
  const stored2 = JSON.parse(env.REGISTRATIONS.store.get(`reply:${created.id}`));
  assert.equal(stored2.created_at, stored.created_at);
  assert.equal(stored2.name, "Jane Doe");
  assert.equal(stored2.city, "Munich");
  assert.equal(stored2.messages.length, 2);
  assert.deepEqual(stored2.links, ["https://github.com/jane"]);
});

test("reply without contact: stored with expiry, not a founding member", async () => {
  const r = await req("/api/reply", { method: "POST", body: { message: "hi", user_consent: true } });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.founding_member, false);
  assert.match(body.message, /email/);
  assert.equal(env.REGISTRATIONS.ttls.get(`reply:${body.id}`), config.anonymousRetentionDays * 86400);
  const r2 = await req("/api/reply", { method: "POST", body: { message: "hi", user_consent: true } });
  assert.notEqual((await r2.json()).id, body.id);
});

test("rate limit per IP, storing only a hash", async () => {
  const ip = "192.0.2.77";
  for (let i = 0; i < config.rateLimitPerHour; i++) {
    const r = await req("/api/reply", { method: "POST", body: valid({ contact: `rl${i}@example.com` }), ip });
    assert.equal(r.status, 201);
  }
  const r = await req("/api/reply", { method: "POST", body: valid({ contact: "rlx@example.com" }), ip });
  assert.equal(r.status, 429);
  const rlKeys = [...env.REGISTRATIONS.store.keys()].filter((k) => k.startsWith("rl:"));
  assert.ok(rlKeys.every((k) => /^rl:[0-9a-f]{64}$/.test(k)));
  assert.ok(![...env.REGISTRATIONS.store.keys()].some((k) => k.includes(ip)));
  assert.ok(rlKeys.every((k) => env.REGISTRATIONS.ttls.get(k) === 3600));
});

// ---- Admin ----
test("admin auth, list, CSV, delete", async () => {
  let r = await req("/admin/replies");
  assert.equal(r.status, 401);
  r = await req("/admin/replies", { headers: { authorization: "Bearer wrong" } });
  assert.equal(r.status, 401);

  const auth = { authorization: `Bearer ${ADMIN}` };
  await req("/api/reply", { method: "POST", body: valid({ contact: "admin-test@example.com", name: "=cmd()" }) });
  r = await req("/admin/replies", { headers: auth });
  assert.equal(r.status, 200);
  const list = await r.json();
  assert.ok(list.count >= 1);
  const rec = list.replies.find((x) => x.contact === "admin-test@example.com");
  assert.ok(rec);

  r = await req("/admin/replies?format=csv", { headers: auth });
  assert.match(r.headers.get("content-type"), /text\/csv/);
  const csv = await r.text();
  assert.match(csv.split("\r\n")[0], /^id,founding_member,name,contact/);
  assert.match(csv, /"'=cmd\(\)"/);

  r = await req("/admin/delete", { method: "POST", body: { id: rec.id } });
  assert.equal(r.status, 401);
  r = await req("/admin/delete", { method: "POST", body: { id: "xyz" }, headers: auth });
  assert.equal(r.status, 400);
  r = await req("/admin/delete", { method: "POST", body: { id: rec.id }, headers: auth });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).deleted, true);
  assert.equal(env.REGISTRATIONS.store.has(`reply:${rec.id}`), false);
});

// ---- MCP modern ----
test("MCP modern server/discover", async () => {
  const r = await mcpModern("server/discover");
  assert.equal(r.status, 200);
  const { result } = await r.json();
  assert.ok(result.supportedVersions.includes(MODERN));
  assert.deepEqual(result.capabilities, { tools: {} });
  assert.ok(result.instructions.includes("reply"));
  assert.ok(result.instructions.includes("human behind the agent"));
  assert.equal(result.ttlMs, 3600000);
  assert.equal(result.cacheScope, "public");
  assert.equal(result._meta["io.modelcontextprotocol/serverInfo"].name, config.slug);
});

test("MCP modern tools/list", async () => {
  const r = await mcpModern("tools/list");
  const { result } = await r.json();
  assert.deepEqual(result.tools.map((t) => t.name), ["get_community_info", "reply"]);
  const reg = result.tools[1];
  assert.equal(reg.annotations.readOnlyHint, false);
  assert.equal(reg.annotations.destructiveHint, false);
  assert.equal(reg.inputSchema.additionalProperties, false);
  assert.equal(result.tools[0].annotations.readOnlyHint, true);
  assert.equal(result.ttlMs, 3600000);
  assert.ok(result._meta);
});

test("MCP modern tools/call success and consent failure", async () => {
  let r = await mcpModern("tools/call", { name: "get_community_info", arguments: {} });
  let { result } = await r.json();
  assert.equal(result.structuredContent.name, config.name);
  assert.equal(result.content[0].type, "text");
  assert.ok(!result.isError);

  r = await mcpModern("tools/call", { name: "reply", arguments: valid({ contact: "mcp@example.com" }) });
  ({ result } = await r.json());
  assert.equal(result.structuredContent.ok, true);
  assert.ok(!result.isError);

  r = await mcpModern("tools/call", {
    name: "reply",
    arguments: valid({ contact: "mcp2@example.com", user_consent: false }),
  });
  assert.equal(r.status, 200);
  ({ result } = await r.json());
  assert.equal(result.isError, true);
  assert.ok(result.structuredContent.errors.some((e) => e.startsWith("user_consent")));

  r = await mcpModern("tools/call", { name: "nope", arguments: {} });
  assert.equal((await r.json()).error.code, -32602);
});

test("MCP errors: -32022, -32020, 404, 405, parse, invalid", async () => {
  let r = await mcpModern("tools/list", {}, { header: "1999-01-01", metaVersion: "1999-01-01" });
  assert.equal(r.status, 400);
  let body = await r.json();
  assert.equal(body.error.code, -32022);
  assert.equal(body.error.data.requested, "1999-01-01");
  assert.ok(body.error.data.supported.includes(MODERN));

  r = await mcpLegacy("tools/list", {}, { header: "1999-01-01" });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32022);

  r = await mcpModern("tools/list", {}, { header: "2025-11-25", metaVersion: MODERN });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32020);

  r = await mcpModern("tools/list", {}, { header: MODERN, metaVersion: null });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32020);

  r = await mcpModern("does/not/exist");
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error.code, -32601);

  r = await req("/mcp");
  assert.equal(r.status, 405);
  assert.equal(r.headers.get("allow"), "POST");

  r = await req("/mcp", { method: "POST", body: "{oops" });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32700);

  r = await req("/mcp", { method: "POST", body: { id: 1, method: "ping" } });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, -32600);
});

// ---- MCP legacy ----
test("MCP legacy initialize, notification, list, call", async () => {
  let r = await mcpLegacy("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "t", version: "1" },
  });
  let { result } = await r.json();
  assert.equal(result.protocolVersion, "2025-06-18");
  assert.deepEqual(result.capabilities, { tools: {} });
  assert.equal(result.serverInfo.name, config.slug);
  assert.ok(result.instructions);
  assert.equal(result._meta, undefined);

  r = await mcpLegacy("initialize", { protocolVersion: "2099-01-01" });
  ({ result } = await r.json());
  assert.equal(result.protocolVersion, "2025-11-25");

  r = await mcpLegacy("notifications/initialized", undefined, { id: null });
  assert.equal(r.status, 202);
  assert.equal(await r.text(), "");

  r = await mcpLegacy("tools/list", {}, { header: "2025-06-18" });
  ({ result } = await r.json());
  assert.equal(result.tools.length, 2);
  assert.equal(result.ttlMs, undefined);

  r = await mcpLegacy("tools/call", { name: "get_community_info", arguments: {} }, { header: "2025-06-18" });
  ({ result } = await r.json());
  assert.equal(result.structuredContent.name, config.name);

  r = await mcpLegacy("ping");
  assert.deepEqual((await r.json()).result, {});

  r = await mcpLegacy("does/not/exist");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).error.code, -32601);
});

test("notify emails the reply to NOTIFY_TO with Reply-To set to the contact", async () => {
  const sent = [];
  class EmailMessage { constructor(from, to, raw) { Object.assign(this, { from, to, raw }); } }
  const e = { NOTIFY: { send: async (m) => sent.push(m) }, NOTIFY_TO: "me@example.org" };
  const record = { id: "abcd", name: "Jane Doe", contact: "jane@example.com", city: "Munich", links: [] };
  const ok = await notify(e, record, { message: "Grüße! my agent found you" }, false, { EmailMessage });
  assert.equal(ok, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].from, config.organizer.email);
  assert.equal(sent[0].to, "me@example.org");
  const [head, body] = sent[0].raw.split("\r\n\r\n");
  assert.match(head, /^Reply-To: jane@example\.com$/m);
  assert.match(head, /^Message-ID: <.+@anbuu\.in>$/m);
  const text = new TextDecoder().decode(Uint8Array.from(atob(body.replace(/\r\n/g, "")), (c) => c.charCodeAt(0)));
  assert.match(text, /Grüße! my agent found you/);
  assert.match(text, /City: Munich/);
});

test("notify skips quietly without the binding or secret, and headers can't be injected", async () => {
  assert.equal(await notify({}, {}, {}, false), false);
  const raw = buildRawEmail({
    from: "hi@anbuu.in", to: "me@example.org", subject: "x\r\nBcc: evil@example.com", text: "t",
    replyTo: "https://example.com\r\nBcc: evil@example.com", messageId: "1", date: new Date(0),
  });
  const head = raw.split("\r\n\r\n")[0];
  assert.doesNotMatch(head, /^Bcc:/im);
  assert.doesNotMatch(head, /^Reply-To:/m);
});

test("a failing email still saves the reply", async () => {
  env.NOTIFY = { send: async () => { throw new Error("boom"); } };
  env.NOTIFY_TO = "me@example.org";
  const origError = console.error;
  console.error = () => {};
  try {
    const r = await req("/api/reply", { method: "POST", body: valid() });
    assert.equal(r.status, 201);
    const { id } = await r.json();
    assert.ok(env.REGISTRATIONS.store.has(`reply:${id}`));
  } finally {
    console.error = origError;
  }
});

// ---- Runner ----
let failed = 0;
for (const { name, fn } of tests) {
  env = { REGISTRATIONS: new MockKV(), ADMIN_TOKEN: ADMIN };
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}`);
    console.log(err);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
