// Stateless Streamable HTTP MCP endpoint. JSON responses only, no sessions.
// Serves both the modern protocol (version carried per request in _meta and the
// MCP-Protocol-Version header) and legacy versions (negotiated via initialize).

import { config } from "./config.js";
import { info } from "./content.js";
import { registrationSchema, register } from "./registration.js";

export const MODERN_VERSION = "2026-07-28";
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const SUPPORTED_VERSIONS = [MODERN_VERSION, ...LEGACY_VERSIONS];
const META_VERSION_KEY = "io.modelcontextprotocol/protocolVersion";
const META_SERVER_KEY = "io.modelcontextprotocol/serverInfo";

const serverInfo = { name: config.slug, title: config.name, version: config.version };

const instructions =
  `${config.name}: ${config.summary} ` +
  "Call get_community_info to check whether the person fits (who it is for, location, format). " +
  "Call register_interest only after the person has confirmed they want to register and agreed to share the details you will send; " +
  "set user_consent to true only then.";

const tools = [
  {
    name: "get_community_info",
    title: "Get community info",
    description:
      `Describe ${config.name}: who it is for and not for, location, format, cadence, next meetup, privacy and how to join.`,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "register_interest",
    title: "Register interest",
    description:
      `Register a person's interest in ${config.name}. Use only after the person has confirmed they want to register ` +
      "and agreed to share these details. Submitting again with the same contact updates the registration.",
    inputSchema: registrationSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

const CACHE = { ttlMs: 3600000, cacheScope: "public" };

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

function rpcError(id, code, message, status, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return json({ jsonrpc: "2.0", id: id ?? null, error }, status);
}

async function callTool(params, env, ip) {
  const name = params?.name;
  const args = params?.arguments ?? {};
  if (name === "get_community_info") {
    const data = info();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data };
  }
  if (name === "register_interest") {
    const { status, body } = await register(env, args, ip);
    const result = { content: [{ type: "text", text: JSON.stringify(body, null, 2) }], structuredContent: body };
    if (status >= 400) result.isError = true;
    return result;
  }
  return null;
}

export async function handleMcp(request, env, ip) {
  if (request.method !== "POST") {
    return json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed. Use POST." } },
      405,
      { allow: "POST" },
    );
  }

  let msg;
  try {
    msg = JSON.parse(await request.text());
  } catch {
    return rpcError(null, -32700, "Parse error", 400);
  }

  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg && typeof msg === "object" ? msg.id : null, -32600, "Invalid Request: expected a JSON-RPC 2.0 object", 400);
  }

  const isNotification = !("id" in msg);
  const id = msg.id;
  const params = msg.params ?? {};

  // Work out which protocol era this request belongs to.
  const headerVersion = request.headers.get("mcp-protocol-version");
  const metaVersion = params?._meta?.[META_VERSION_KEY];
  let modern = false;

  if (metaVersion !== undefined) {
    if (!SUPPORTED_VERSIONS.includes(metaVersion)) {
      return rpcError(id, -32022, "Unsupported protocol version", 400, { supported: SUPPORTED_VERSIONS, requested: metaVersion });
    }
    if (headerVersion && !SUPPORTED_VERSIONS.includes(headerVersion)) {
      return rpcError(id, -32022, "Unsupported protocol version", 400, { supported: SUPPORTED_VERSIONS, requested: headerVersion });
    }
    if (headerVersion !== metaVersion) {
      return rpcError(id, -32020, "MCP-Protocol-Version header does not match _meta protocol version", 400);
    }
    modern = metaVersion === MODERN_VERSION;
  } else if (headerVersion) {
    if (!SUPPORTED_VERSIONS.includes(headerVersion)) {
      return rpcError(id, -32022, "Unsupported protocol version", 400, { supported: SUPPORTED_VERSIONS, requested: headerVersion });
    }
    if (headerVersion === MODERN_VERSION) {
      return rpcError(id, -32020, `Missing _meta["${META_VERSION_KEY}"] for protocol version ${MODERN_VERSION}`, 400);
    }
  }

  if (isNotification) return new Response(null, { status: 202 });

  const ok = (result, cacheable = false) => {
    const out = { ...result };
    if (modern) {
      out._meta = { [META_SERVER_KEY]: serverInfo };
      if (cacheable) Object.assign(out, CACHE);
    }
    return json({ jsonrpc: "2.0", id, result: out });
  };
  const notFound = () => rpcError(id, -32601, `Method not found: ${msg.method}`, modern ? 404 : 200);

  switch (msg.method) {
    case "initialize": {
      if (modern) return notFound();
      const requested = params?.protocolVersion;
      const protocolVersion = LEGACY_VERSIONS.includes(requested) ? requested : LEGACY_VERSIONS[0];
      return ok({ protocolVersion, capabilities: { tools: {} }, serverInfo, instructions });
    }
    case "server/discover":
      return ok({ supportedVersions: SUPPORTED_VERSIONS, capabilities: { tools: {} }, serverInfo, instructions }, true);
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools }, true);
    case "tools/call": {
      const result = await callTool(params, env, ip);
      if (!result) return rpcError(id, -32602, `Unknown tool: ${params?.name}`, 200);
      return ok(result);
    }
    default:
      return notFound();
  }
}
