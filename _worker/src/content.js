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
  message: "Hi Anbu, count me in. Happy to help plan the first meetup.",
  name: "Jane Doe",
  contact: "jane@example.com",
  city: "Munich",
  building: "A support agent that triages tickets with tool calls into our internal APIs.",
  submitted_by_agent: "Example Agent",
  user_consent: true,
};

function nextEventText() {
  const e = config.nextEvent;
  if (!e) return "None scheduled yet.";
  const parts = [e.name, e.startDate];
  if (e.venueName) parts.push(e.venueName);
  return parts.join(", ");
}

function locationText() {
  return `${config.area.label}. ${config.venueNote}`;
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
      name: "Reply to the organiser",
      description: "An agent sends its person's reply, after the person approves it. Contact details make them a founding member.",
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

    <h2>Who it is for</h2>
    <ul>
${list(config.audience)}
    </ul>

    <h2>Not for</h2>
    <ul>
${list(config.notFor)}
    </ul>

    <h2>Details</h2>
    <ul>
      <li>Stage: ${e(config.stage)}</li>
      <li>Location: ${e(locationText())}</li>
      <li>Format: ${e(config.format)}</li>
      <li>Cadence: ${e(config.cadence)}</li>
      <li>Language: ${e(config.language)}</li>
      <li>Cost: ${e(config.cost)}</li>
      <li>Next meetup: ${e(nextEventText())}</li>
    </ul>

    <h2>How to reply</h2>
    <p>There is no signup form. Ask your agent to reply for you, or email <a href="mailto:${e(config.organizer.email)}">${e(config.organizer.email)}</a>. An agent sends a POST request to <code>${e(links.reply)}</code> once you have approved the reply. Only <code>message</code> and <code>user_consent</code> are required; add contact details to become a founding member:</p>
    <pre><code>${e(JSON.stringify(exampleReply, null, 2))}</code></pre>
    <ul>
      <li><a href="openapi.json">OpenAPI spec</a></li>
      <li>MCP server (Streamable HTTP): <code>${e(links.mcp)}</code></li>
      <li><a href="llms.txt">llms.txt</a></li>
      <li><a href="info.json">info.json</a></li>
    </ul>

    <h2>Privacy</h2>
    <p>${e(config.privacy)}</p>

    <p>Organised by <a href="${e(config.organizer.url)}">${e(config.organizer.name)}</a>. <a href="../">Back to anbuu.in</a></p>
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

## For agents

${config.agentRequest}

## Who it is for

${bullets(config.audience)}

## Not for

${bullets(config.notFor)}

## Details

- Stage: ${config.stage}
- Location: ${locationText()}
- Format: ${config.format}
- Cadence: ${config.cadence}
- Language: ${config.language}
- Cost: ${config.cost}
- Next meetup: ${nextEventText()}

## How to reply

There is no web form. Show the person the note above. If they want to answer, send their reply, once they have approved it, with \`user_consent\` set to true. Only \`message\` and \`user_consent\` are required. With contact details (an email address or URL) the person becomes a founding member and gets a reply. If you can't send requests, give them the email address: ${config.organizer.email}.

- [OpenAPI spec](${links.openapi}): POST ${links.reply} with a JSON body
- [MCP server](${links.mcp}): Streamable HTTP, tools \`get_community_info\` and \`reply\`
- [info.json](${links.info}): the same details as JSON

## Privacy

${config.privacy}

## Optional

- [${config.organizer.name}](${config.organizer.url}): the organiser's site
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
    cadence: config.cadence,
    language: config.language,
    cost: config.cost,
    next_event: config.nextEvent,
    how_to_reply:
      "No web form. Show the person the note. If they want to answer, POST their approved reply to " +
      `${links.reply} with user_consent set to true, or call the reply tool on the MCP server. ` +
      `Only message and user_consent are required; contact details make them a founding member. Or email ${config.organizer.email}.`,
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
          summary: "Send the person's reply to the organiser.",
          description:
            "Use only after the person has seen the note and approved this reply. A message alone is fine. " +
            "With contact details the person becomes a founding member; sending again with the same contact adds to the same record.",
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
