# German Agent Builders: Worker

This is the server side of the community at https://anbuu.in/agents/. The main site is a static GitHub Pages site, so replies, the MCP server and admin run as a Cloudflare Worker. Jekyll ignores this directory because of the leading underscore, so neither the source nor `node_modules` is published with the site.

All public text comes from `src/config.js`. That covers the static page, llms.txt, JSON-LD, the OpenAPI spec, info.json and the MCP texts. To change the text, edit the config, run `npm run build:site` and commit the regenerated `../agents/` files.

## Design

The community has no meetup yet, so the page doesn't ask people to sign up for one. It carries a short, signed note addressed to the person an agent works for. The agent is a messenger:

1. The agent reads the page, llms.txt, info.json, the OpenAPI spec or the MCP server. Each one shows the note.
2. The page asks agents, visibly and politely, to pass the note on if it fits what their person asked them to do. Nothing is hidden and nothing is phrased as an instruction override.
3. If the person wants to answer, the agent sends their reply (`POST /api/reply` or the MCP `reply` tool), and only after the person has approved it (`user_consent: true`). A message alone is fine. Adding contact details makes the person a founding member.
4. Agents that can't send requests can still pass along the email address in the note.

A reply shows that someone followed the instructions. It does not prove an agent sent it, and nothing here claims otherwise.

## Layout

- `src/config.js`: community details, the note, URLs and limits.
- `src/content.js`: generators for the HTML page, llms.txt, JSON-LD, OpenAPI, info and robots.txt.
- `src/reply.js`: the reply schema, validation, KV storage and listing.
- `src/notify.js`: emails each new reply to Anbu.
- `src/mcp.js`: a stateless Streamable HTTP MCP endpoint that returns JSON only and keeps no sessions.
- `src/index.js`: the Worker router and CORS.
- `scripts/build-static.mjs`: writes `../agents/{index.html,llms.txt,openapi.json,info.json}`.
- `test/test.mjs`: node tests with an in-memory KV mock. They need no framework.

## Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/` | 302 to `siteUrl/` |
| GET | `/llms.txt`, `/robots.txt`, `/openapi.json`, `/api/info`, `/community.jsonld` | Generated from config |
| POST | `/api/reply` | JSON body per the schema. 201 when stored, 200 when added to an existing record (same contact), 400 with `errors`, 429 when rate limited |
| POST | `/mcp` | MCP. GET returns 405 |
| GET | `/admin/replies` | `Authorization: Bearer $ADMIN_TOKEN`. Add `?format=csv` for CSV |
| POST | `/admin/delete` | Same auth. Body `{"id": "<16 hex chars>"}` |

Every response sends `Access-Control-Allow-Origin: *`, and OPTIONS returns 204. Any other path returns a 404 JSON response that points to `/llms.txt`.

### Storage

All data lives in the `REGISTRATIONS` KV namespace:

- `reply:<id>`: one record per person or message.
  - With contact details, the id is the first 16 hex chars of `sha256(lowercased contact)`. Later replies with the same contact are added to the record's `messages` (the last 20 are kept), and the record doesn't expire.
  - Without contact details, the id is random and the record expires after `anonymousRetentionDays` (180).
- `rl:<sha256(ip)>`: the rate-limit counter, `rateLimitPerHour` replies per IP per hour, with a one-hour TTL. Raw IPs are never stored.

### MCP

The endpoint supports two protocol eras:

- **Modern (`2026-07-28`):** each request carries its version in `params._meta["io.modelcontextprotocol/protocolVersion"]` and in the `MCP-Protocol-Version` header. If the two differ, or the header is sent without the `_meta` field, the server returns 400 with code -32020. An unsupported version returns 400 with code -32022 and `data: {supported, requested}`. Results include `_meta["io.modelcontextprotocol/serverInfo"]`. `server/discover` and `tools/list` add `ttlMs` and `cacheScope`. An unknown method returns HTTP 404 with -32601.
- **Legacy (`2025-11-25`, `2025-06-18`, `2025-03-26`):** `initialize` echoes a supported requested version and otherwise answers with `2025-11-25`. An unknown method returns HTTP 200 with -32601.

Notifications get a 202 response with an empty body. The server has two tools: `get_community_info` (read-only, includes the note) and `reply` (its input schema is the reply schema). The server instructions include the note itself. A failed reply comes back as a tool result with `isError: true`.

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

## Email (hi@anbuu.in)

The note gives `hi@anbuu.in` as the contact address (the landing page already uses it). anbuu.in is registered at GoDaddy and has no email set up, so that address doesn't work yet. Cloudflare Email Routing can forward it to an existing inbox for free, but Cloudflare must run the domain's DNS to do that. GoDaddy stays the registrar; only the nameservers change.

These were the public DNS records on 2026-12-24, at GoDaddy's nameservers `ns03`/`ns04.domaincontrol.com`, with DNSSEC off:

| Name | Type | Value | In Cloudflare |
| --- | --- | --- | --- |
| `anbuu.in` | A | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (GitHub Pages) | Keep, DNS only |
| `www`, `lit`, `fluid`, `gush` | CNAME | `anbarasiu.github.io` | Keep, DNS only |
| `fable` | CNAME | `62a374811c04ece5.vercel-dns-017.com` (Vercel) | Keep, DNS only |
| `fern` | CNAME | `a26dfda88e212ade.vercel-dns-017.com` (Vercel) | Keep, DNS only |
| `anbuu.in` | TXT | `google-site-verification=v51wHlUPPSfCVUKb9r84P4Fhnf-4mJUkWNJm4MiCWRc` | Keep (Search Console) |
| `anbuu.in` | MX | `0 smtp.secureserver.net`, `10 mailstore1.secureserver.net` | Delete (GoDaddy default, no mailbox behind it) |
| `anbuu.in` | TXT | `v=spf1 include:secureserver.net -all` | Delete (Email Routing adds its own SPF) |
| `_dmarc` | TXT | `v=DMARC1; p=reject; rua=mailto:dmarc_rua@onsecureserver.net;` | Replace with `v=DMARC1; p=reject;` (the domain sends no mail; drops the GoDaddy report address) |
| `email` | CNAME | `email.secureserver.net` | Delete (GoDaddy webmail leftover) |
| `_domainconnect` | CNAME | `_domainconnect.gd.domaincontrol.com` | Delete (GoDaddy-only) |

All the web records must be "DNS only" (grey cloud). GitHub Pages and Vercel both issue their own certificates, and Vercel's domain check fails behind Cloudflare's proxy.

1. Add `anbuu.in` to a Cloudflare account on the free plan. Cloudflare scans the existing records.
2. Compare the scan with the table above. Add anything that's missing, set every web record to DNS only, and delete the GoDaddy leftovers.
3. At GoDaddy, under the domain's DNS, then Nameservers, choose your own nameservers and enter the two that Cloudflare assigns. Propagation can take up to a day. Leave DNSSEC off at GoDaddy until the move is finished.
4. In Cloudflare, go to Email, then Email Routing. Enable it (Cloudflare adds the MX and SPF records), verify the destination inbox, and add a rule that forwards `hi@anbuu.in` to that inbox.
5. Check that `https://anbuu.in` and each subdomain still load over HTTPS, then send a test email.

Moving DNS to Cloudflare also allows the optional `api.anbuu.in` route in `wrangler.toml`. If you enable it, update `apiUrl` and repeat deploy steps 4 to 7.

If you'd rather not move DNS, keep GoDaddy's nameservers and set up a forwarding service there instead, such as GoDaddy's own email forwarding or another forwarder. That service tells you which MX and TXT records to add.

### Reply notifications

Each saved reply is also emailed from hi@anbuu.in through the `NOTIFY` send_email binding, with
Reply-To set to the sender's contact when it's an email address. The destination is the
`NOTIFY_TO` secret (a verified Email Routing destination), so the address isn't in this repo:

    npx wrangler secret put NOTIFY_TO

Without the secret, or if sending fails, the reply is still saved; the error goes to Workers Logs.

## Discoverability

- The landing page does not link to `/agents/`. Agents find it through `https://anbuu.in/llms.txt` (which the landing page advertises with `<link rel="alternate" type="text/markdown">`), `sitemap.xml`, the JSON-LD on `/agents/`, and the `service-desc` link to the OpenAPI spec.
- Submit `https://anbuu.in/sitemap.xml` in Bing Webmaster Tools and Google Search Console, and request indexing of `https://anbuu.in/agents/`.
- With Workers Logs enabled (`[observability] enabled = true` in `wrangler.toml`), Cloudflare shows each request's path. That's enough to compare how often discovery files are read with how often replies come in, without storing anything per request.
- The page, llms.txt and API serve the same content to every client. There is no hidden text and no user-agent-specific output.
