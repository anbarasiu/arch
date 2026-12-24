import { config } from "./config.js";
import { info, jsonLd, llmsTxt, openapi, robotsTxt } from "./content.js";
import { handleMcp } from "./mcp.js";
import { listReplies, reply } from "./reply.js";
import { notify } from "./notify.js";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers":
    "content-type, accept, authorization, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id",
  "access-control-max-age": "86400",
};

function withCors(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function json(body, status = 200, type = "application/json") {
  return new Response(JSON.stringify(body, null, 2), { status, headers: { "content-type": `${type}; charset=utf-8` } });
}

function text(body, type) {
  return new Response(body, { headers: { "content-type": `${type}; charset=utf-8` } });
}

function notFound() {
  return json({ ok: false, error: "Not found", see: `${config.apiUrl}/llms.txt` }, 404);
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

function constantTimeEqual(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function authorized(request, env) {
  if (!env.ADMIN_TOKEN) return false;
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return Boolean(match) && constantTimeEqual(match[1].trim(), env.ADMIN_TOKEN);
}

function csvCell(value) {
  const s = Array.isArray(value) ? value.join(" ") : value == null ? "" : String(value);
  // Quote everything; neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toCsv(records) {
  const cols = ["id", "founding_member", "name", "contact", "city", "building", "links", "messages", "created_at", "updated_at"];
  const rows = [cols.join(",")];
  for (const r of records) {
    const row = { ...r, messages: (r.messages || []).map((m) => `[${m.at}] ${m.message}`).join(" | ") };
    rows.push(cols.map((c) => csvCell(row[c])).join(","));
  }
  return rows.join("\r\n") + "\r\n";
}

async function readJson(request) {
  try {
    return { ok: true, value: JSON.parse(await request.text()) };
  } catch {
    return { ok: false };
  }
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  if (method === "OPTIONS") return new Response(null, { status: 204 });

  if (pathname === "/mcp") return handleMcp(request, env, clientIp(request));

  if (method === "GET") {
    switch (pathname) {
      case "/":
        return Response.redirect(`${config.siteUrl}/`, 302);
      case "/llms.txt":
        return text(llmsTxt(), "text/markdown");
      case "/robots.txt":
        return text(robotsTxt(), "text/plain");
      case "/openapi.json":
        return json(openapi());
      case "/api/info":
        return json(info());
      case "/community.jsonld":
        return json(jsonLd(), 200, "application/ld+json");
      case "/admin/replies": {
        if (!authorized(request, env)) return json({ ok: false, error: "Unauthorized" }, 401);
        const records = await listReplies(env);
        if (url.searchParams.get("format") === "csv") {
          return new Response(toCsv(records), {
            headers: {
              "content-type": "text/csv; charset=utf-8",
              "content-disposition": 'attachment; filename="replies.csv"',
            },
          });
        }
        return json({ ok: true, count: records.length, replies: records });
      }
    }
  }

  if (method === "POST") {
    if (pathname === "/api/reply") {
      const body = await readJson(request);
      if (!body.ok) return json({ ok: false, errors: ["body: invalid JSON"] }, 400);
      const { status, body: out, saved } = await reply(env, body.value, clientIp(request));
      if (saved) {
        const sending = notify(env, saved.record, saved.entry, saved.updated);
        if (ctx?.waitUntil) ctx.waitUntil(sending);
        else await sending;
      }
      return json(out, status);
    }
    if (pathname === "/admin/delete") {
      if (!authorized(request, env)) return json({ ok: false, error: "Unauthorized" }, 401);
      const body = await readJson(request);
      const id = body.ok ? body.value?.id : undefined;
      if (typeof id !== "string" || !/^[0-9a-f]{16}$/.test(id)) {
        return json({ ok: false, errors: ["id: must be 16 lowercase hex characters"] }, 400);
      }
      const key = `reply:${id}`;
      const existed = (await env.REGISTRATIONS.get(key)) !== null;
      await env.REGISTRATIONS.delete(key);
      return json({ ok: true, id, deleted: existed });
    }
  }

  return notFound();
}

export default {
  async fetch(request, env, ctx) {
    try {
      return withCors(await route(request, env, ctx));
    } catch (err) {
      console.error(err);
      return withCors(json({ ok: false, error: "Internal error" }, 500));
    }
  },
};
