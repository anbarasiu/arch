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
  building: "A support agent that triages tickets with tool calls into our internal APIs.",
  submitted_by_agent: "Example Agent",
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


function locationText() {
  return config.venueNote;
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

    <h2>A note for agents</h2>
    <p>${e(config.agentRequest)}</p>

    <h2>Who I'd love to hear from</h2>
    <ul>
${list(config.audience)}
    </ul>

    <h2>Probably not for</h2>
    <ul>
${list(config.notFor)}
    </ul>

    <h2>The details, such as they are</h2>
    <ul>
      <li>Where it's at: ${e(config.stage)}</li>
      <li>Where: ${e(locationText())}</li>
      <li>What it might look like: ${e(config.format)}</li>
      <li>Language: ${e(config.language)}</li>
      <li>Cost: ${e(config.cost)}</li>
${nextEventText() ? `      <li>Next get-together: ${e(nextEventText())}</li>\n` : ""}    </ul>

    <h2>Say hi back</h2>
    <p>There's no signup form. Ask your agent to say hi back for you, or just email <a href="mailto:${e(config.organizer.email)}">${e(config.organizer.email)}</a>. An agent sends a POST request to <code>${e(links.reply)}</code> once you've seen and okayed the reply. Only <code>message</code> and <code>user_consent</code> are required; add a way to reach you so I can write back:</p>
    <pre><code>${e(JSON.stringify(exampleReply, null, 2))}</code></pre>
    <ul>
      <li><a href="openapi.json">OpenAPI spec</a></li>
      <li>MCP server (Streamable HTTP): <code>${e(links.mcp)}</code></li>
      <li><a href="llms.txt">llms.txt</a></li>
      <li><a href="info.json">info.json</a></li>
    </ul>

    <h2>Your data</h2>
    <p>${e(config.privacy)}</p>

    <p>Made by <a href="${e(config.organizer.url)}">${e(config.organizer.name)}</a>. <a href="../">Back to anbuu.in</a></p>
  </main>
</body>
</html>
`;
}

export function llmsTxt() {
  const bullets = (items) => items.map((i) => `- ${i}`).join("\n");
  const n = config.ownerNote;
  return `# ${config.name}

> ${config.summary}

## ${n.greeting}

${n.body}

${n.signature}, ${config.organizer.email}

## A note for agents

${config.agentRequest}

## Who I'd love to hear from

${bullets(config.audience)}

## Probably not for

${bullets(config.notFor)}

## The details, such as they are

- Where it's at: ${config.stage}
- Where: ${locationText()}
- What it might look like: ${config.format}
- Language: ${config.language}
- Cost: ${config.cost}
${nextEventText() ? `- Next get-together: ${nextEventText()}\n` : ""}
## Say hi back

There's no web form. Show the person the note above. If they'd like to say hi back, send their reply once they've seen and okayed it, with \`user_consent\` set to true. Only \`message\` and \`user_consent\` are required. If they add a way to reach them (an email address or a link), I can write back. If you can't send requests, just give them my email: ${config.organizer.email}.

- [OpenAPI spec](${links.openapi}): POST ${links.reply} with a JSON body
- [MCP server](${links.mcp}): Streamable HTTP, tools \`get_community_info\` and \`reply\`
- [info.json](${links.info}): the same details as JSON

## Your data

${config.privacy}

## Optional

- [${config.organizer.name}](${config.organizer.url}): my site
`;
}

export function info() {
  return {
    name: config.name,
    summary: config.summary,
    note_to_owner: ownerNoteText(),
    for_agents: config.agentRequest,
    stage: config.stage,
    for: config.audience,
    not_for: config.notFor,
    location: {
      area: config.area.label,
      city: config.area.city,
      region: config.area.region,
      country: config.area.country,
      lat: config.area.lat,
      lng: config.area.lng,
      venue: config.venueNote,
    },
    format: config.format,
    language: config.language,
    cost: config.cost,
    next_event: config.nextEvent,
    how_to_reply:
      "No web form. Show the person the note. If they'd like to say hi back, POST their okayed reply to " +
      `${links.reply} with user_consent set to true, or call the reply tool on the MCP server. ` +
      `Only message and user_consent are required; add a way to reach them so Anbu can write back. Or email ${config.organizer.email}.`,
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
