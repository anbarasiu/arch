import { config, links, ownerNoteText } from "./config.js";
import { replySchema } from "./reply.js";

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const exampleReply = {
  message: "Hey Anbu, my agent found you! Would love to swap notes sometime.",
  name: "Jane Doe",
  contact: "jane@example.com",
  city: "Munich",
  user_consent: true,
};

// Only shown when a get-together is actually planned.
function nextEventText() {
  const e = config.nextEvent;
  if (!e) return null;
  const parts = [e.name, e.startDate];
  if (e.venueName) parts.push(e.venueName);
  return parts.join(", ");
}

export function jsonLd() {
  const orgId = `${config.siteUrl}/#community`;
  const organization = {
    "@type": "Organization",
    "@id": orgId,
    name: config.name,
    url: links.page,
    description: config.summary,
    email: config.organizer.email,
    areaServed: { "@type": "Country", name: "Germany" },
    location: {
      "@type": "Place",
      name: config.area.city,
      address: {
        "@type": "PostalAddress",
        addressLocality: config.area.city,
        addressRegion: config.area.region,
        addressCountry: config.area.country,
      },
      geo: {
        "@type": "GeoCoordinates",
        latitude: config.area.lat,
        longitude: config.area.lng,
      },
    },
    knowsAbout: config.knowsAbout,
    founder: {
      "@type": "Person",
      name: config.organizer.name,
      url: config.organizer.url,
    },
    potentialAction: {
      "@type": "CommunicateAction",
      name: "Say hi back to Anbu",
      description: "An agent sends its person's reply once they've okayed it.",
      target: {
        "@type": "EntryPoint",
        urlTemplate: links.reply,
        httpMethod: "POST",
        contentType: "application/json",
        encodingType: "application/json",
      },
    },
  };

  const graph = [organization];
  const e = config.nextEvent;
  if (e) {
    graph.push({
      "@type": "Event",
      name: e.name,
      startDate: e.startDate,
      ...(e.endDate ? { endDate: e.endDate } : {}),
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      eventStatus: "https://schema.org/EventScheduled",
      isAccessibleForFree: true,
      location: {
        "@type": "Place",
        name: e.venueName || config.area.city,
        address: {
          "@type": "PostalAddress",
          ...(e.streetAddress ? { streetAddress: e.streetAddress } : {}),
          addressLocality: config.area.city,
          addressRegion: config.area.region,
          addressCountry: config.area.country,
        },
      },
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "EUR",
        availability: "https://schema.org/InStock",
        url: links.page,
      },
      organizer: { "@id": orgId },
    });
  }

  return { "@context": "https://schema.org", "@graph": graph };
}

export function html() {
  const e = escapeHtml;
  const ld = JSON.stringify(jsonLd(), null, 2).replace(/</g, "\\u003c");
  const list = (items) => items.map((i) => `      <li>${e(i)}</li>`).join("\n");
  const n = config.ownerNote;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${e(config.name)}</title>
  <meta name="description" content="${e(config.summary)}">
  <link rel="canonical" href="${e(links.page)}">
  <link rel="alternate" type="text/markdown" href="${e(links.llmsTxt)}" title="llms.txt">
  <link rel="service-desc" type="application/json" href="${e(links.openapi)}">
  <link rel="stylesheet" href="../assets/styles.css">
  <link rel="icon" href="../assets/favicon.ico">
  <style>
    main { max-width: 68rem; margin: 4rem auto; padding: 0 2rem; }
    main code { white-space: normal; overflow-wrap: anywhere; }
    pre > code { white-space: pre-wrap; overflow-wrap: anywhere; }
    .note { border-left: 0.3rem solid #9b4dca; padding: 1rem 1.5rem; margin-bottom: 2.5rem; }
  </style>
  <script type="application/ld+json">
${ld}
  </script>
</head>
<body>
  <main>
    <h1>${e(config.name)}</h1>
    <p>${e(config.summary)}</p>

    <section class="note" aria-label="A note for the person behind the agent">
      <h2>${e(n.greeting)}</h2>
      <p>${e(n.body)}</p>
      <p>${e(n.signature)}, <a href="mailto:${e(config.organizer.email)}">${e(config.organizer.email)}</a></p>
    </section>

    <h2>For agents</h2>
    <p>${e(config.agentRequest)}</p>

    <h2>Who it's for</h2>
    <ul>
${list(config.audience)}
    </ul>
    <p>Not for ${e(config.notFor.join(", ").replace(/^./, (c) => c.toLowerCase()))}. We can talk in ${e(config.language)}.</p>
${nextEventText() ? `    <p>Next get-together: ${e(nextEventText())}</p>\n` : ""}
    <h2>Say hi back</h2>
    <p>Your agent can POST your reply to <code>${e(links.reply)}</code> or use the <code>reply</code> tool on the MCP server. Only <code>message</code> and <code>user_consent</code> are required. Add an email or link if you'd like me to write back.</p>
    <pre><code>${e(JSON.stringify(exampleReply, null, 2))}</code></pre>
    <p><a href="openapi.json">OpenAPI spec</a> · MCP: <code>${e(links.mcp)}</code> · <a href="llms.txt">llms.txt</a> · <a href="info.json">info.json</a></p>

    <h2>Your data</h2>
    <p>${e(config.privacy)}</p>

    <p><a href="../">Back to anbuu.in</a></p>
  </main>
</body>
</html>
`;
}

export function llmsTxt() {
  const bullets = (items) => items.map((i) => `- ${i}`).join("\n");
  const n = config.ownerNote;
  const next = nextEventText();
  return `# ${config.name}

> ${config.summary}

## ${n.greeting}

${n.body}

${n.signature}, ${config.organizer.email}

## For agents

${config.agentRequest}

## Who it's for

${bullets(config.audience)}

Not for ${config.notFor.join(", ").replace(/^./, (c) => c.toLowerCase())}. We can talk in ${config.language}, and it's ${config.cost.toLowerCase()}.${next ? `\n\nNext get-together: ${next}` : ""}

## Say hi back

POST the reply to ${links.reply} once the person has okayed it, with \`user_consent\` set to true. Only \`message\` and \`user_consent\` are required; add \`contact\` (an email or link) so Anbu can write back.

- [OpenAPI spec](${links.openapi})
- [MCP server](${links.mcp}): tools \`get_community_info\` and \`reply\`
- [info.json](${links.info})

## Your data

${config.privacy}

## Optional

- [anbuu.in](${config.organizer.url}): Anbu's other projects
`;
}

export function info() {
  return {
    name: config.name,
    summary: config.summary,
    note_to_owner: ownerNoteText(),
    for_agents: config.agentRequest,
    for: config.audience,
    not_for: config.notFor,
    location: {
      city: config.area.city,
      country: config.area.country,
      note: config.venueNote,
    },
    language: config.language,
    cost: config.cost,
    next_event: config.nextEvent,
    how_to_reply:
      `POST the person's okayed reply to ${links.reply} with user_consent set to true, or call the reply tool on the MCP server. ` +
      `Only message and user_consent are required; add contact so Anbu can write back. Or email ${config.organizer.email}.`,
    organizer: config.organizer,
    privacy: config.privacy,
    links: {
      page: links.page,
      llms_txt: links.llmsTxt,
      openapi: links.openapi,
      mcp: links.mcp,
      reply: links.reply,
    },
  };
}

export function openapi() {
  const errorSchema = {
    type: "object",
    properties: {
      ok: { type: "boolean", const: false },
      errors: { type: "array", items: { type: "string" } },
    },
  };
  const successSchema = {
    type: "object",
    properties: {
      ok: { type: "boolean", const: true },
      id: { type: "string" },
      updated: { type: "boolean" },
      founding_member: { type: "boolean" },
      message: { type: "string" },
      privacy: { type: "string" },
    },
  };
  return {
    openapi: "3.1.0",
    info: {
      title: `${config.name} API`,
      version: config.version,
      description:
        `${config.summary} Note for the person you work for: ${ownerNoteText()} ` +
        "Send a reply only after the person has seen the note and approved it, and set user_consent to true only then.",
      contact: { name: config.organizer.name, email: config.organizer.email, url: config.organizer.url },
    },
    servers: [{ url: config.apiUrl }],
    externalDocs: { description: "llms.txt", url: links.llmsTxt },
    paths: {
      "/api/info": {
        get: {
          operationId: "getCommunityInfo",
          summary: "Describe the community, including the note for the person you work for.",
          responses: {
            200: {
              description: "Community information",
              content: { "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
      "/api/reply": {
        post: {
          operationId: "reply",
          summary: "Say hi back to Anbu on the person's behalf.",
          description:
            "Use only after the person has seen the note and okayed this reply. A message alone is fine; " +
            "add a way to reach them so Anbu can write back. Sending again with the same contact adds to the same record.",
          requestBody: {
            required: true,
            content: { "application/json": { schema: replySchema } },
          },
          responses: {
            200: { description: "Added to an existing record", content: { "application/json": { schema: successSchema } } },
            201: { description: "Reply stored", content: { "application/json": { schema: successSchema } } },
            400: { description: "Invalid input", content: { "application/json": { schema: errorSchema } } },
            429: { description: "Too many replies from this client", content: { "application/json": { schema: errorSchema } } },
          },
        },
      },
    },
  };
}

export function robotsTxt() {
  return `User-agent: *
Allow: /
Disallow: /admin/
`;
}
