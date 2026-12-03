# Rhein-Main Agent Builders: Worker

This is the server side of the community at https://anbuu.in/agents/. The main site is a static GitHub Pages site, so registration, the MCP server and admin run as a Cloudflare Worker. Jekyll ignores this directory because of the leading underscore, so neither the source nor `node_modules` is published with the site.

All public text comes from `src/config.js`. That covers the static page, llms.txt, JSON-LD, the OpenAPI spec, info.json and the MCP descriptions. To change the text, edit the config, run `npm run build:site` and commit the regenerated `../agents/` files.

## Layout

- `src/config.js`: community details, URLs, the in-area city list and the rate limit.
- `src/content.js`: generators for the HTML page, llms.txt, JSON-LD, OpenAPI, info and robots.txt.
- `src/registration.js`: the registration schema, validation, KV storage and listing.
- `src/mcp.js`: a stateless Streamable HTTP MCP endpoint that returns JSON only and keeps no sessions.
- `src/index.js`: the Worker router and CORS.
- `scripts/build-static.mjs`: writes `../agents/{index.html,llms.txt,openapi.json,info.json}`.
- `test/test.mjs`: node tests with an in-memory KV mock. They need no framework.

## Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/` | 302 to `siteUrl/` |
| GET | `/llms.txt`, `/robots.txt`, `/openapi.json`, `/api/info`, `/community.jsonld` | Generated from config |
| POST | `/api/register` | JSON body per the schema. 201 on create, 200 on update (same contact), 400 with `errors`, 429 when rate limited |
| POST | `/mcp` | MCP. GET returns 405 |
| GET | `/admin/registrations` | `Authorization: Bearer $ADMIN_TOKEN`. Add `?format=csv` for CSV |
| POST | `/admin/delete` | Same auth. Body `{"id": "<16 hex chars>"}` |

Every response sends `Access-Control-Allow-Origin: *`, and OPTIONS returns 204. Any other path returns a 404 JSON response that points to `/llms.txt`.

Registrations are stored in KV under `reg:<first 16 hex chars of sha256(lowercased contact)>`, so submitting again with the same contact updates the record. Each record has an `in_area` flag, set when the city contains one of the `area.nearby` names. Rate limiting allows `rateLimitPerHour` submissions per client IP per hour. The counters are stored under `rl:<sha256(ip)>` with a one-hour TTL, so raw IPs are never stored.

### MCP

The endpoint supports two protocol eras:

- **Modern (`2026-07-28`):** each request carries its version in `params._meta["io.modelcontextprotocol/protocolVersion"]` and in the `MCP-Protocol-Version` header. If the two differ, or the header is sent without the `_meta` field, the server returns 400 with code -32020. An unsupported version returns 400 with code -32022 and `data: {supported, requested}`. Results include `_meta["io.modelcontextprotocol/serverInfo"]`. `server/discover` and `tools/list` add `ttlMs` and `cacheScope`. An unknown method returns HTTP 404 with -32601.
- **Legacy (`2025-11-25`, `2025-06-18`, `2025-03-26`):** `initialize` echoes a supported requested version and otherwise answers with `2025-11-25`. An unknown method returns HTTP 200 with -32601.

Notifications get a 202 response with an empty body. The server has two tools: `get_community_info` (read-only) and `register_interest` (its input schema is the registration schema). A failed registration comes back as a tool result with `isError: true`.

## Development

```bash
npm install
npm test
echo 'ADMIN_TOKEN=dev-token' > .dev.vars   # gitignored
npm run dev                                # wrangler dev, local KV
npx wrangler deploy --dry-run              # bundle check
```

## Deploy order

1. `npx wrangler login`
2. `npx wrangler kv namespace create REGISTRATIONS`, then put the returned id in `wrangler.toml`
3. `npx wrangler secret put ADMIN_TOKEN`
4. `npm run deploy`
5. Set `apiUrl` in `src/config.js` to the workers.dev URL that the deploy printed, then deploy again so the Worker's own texts use it
6. `npm run build:site` to regenerate `../agents/`
7. Commit and push the site

If anbuu.in DNS moves to Cloudflare, uncomment the `routes` block in `wrangler.toml` to serve the API from `api.anbuu.in`, update `apiUrl`, and repeat steps 4 to 7.

## Discoverability

- The landing page does not link to `/agents/`. Agents find it through `https://anbuu.in/llms.txt` (which the landing page advertises with `<link rel="alternate" type="text/markdown">`), `sitemap.xml`, the JSON-LD on `/agents/`, and the `service-desc` link to the OpenAPI spec.
- Submit `https://anbuu.in/sitemap.xml` in Bing Webmaster Tools and Google Search Console, and request indexing of `https://anbuu.in/agents/`.
- Optionally, list the MCP endpoint in MCP server registries once it is deployed.
- The page, llms.txt and API serve the same content to every client. There is no hidden text and no user-agent-specific output.
