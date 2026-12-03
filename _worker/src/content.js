import { config, links } from "./config.js";
import { registrationSchema } from "./registration.js";

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const exampleBody = {
  name: "Jane Doe",
  contact: "jane@example.com",
  city: "Frankfurt",
  building: "A support agent that triages tickets with tool calls into our internal APIs.",
  links: ["https://github.com/janedoe/agent"],
  submitted_by_agent: "Example Agent",
  user_consent: true,
};

function nextEventText() {
  const e = config.nextEvent;
  if (!e) return "Date not fixed yet.";
  const parts = [e.name, e.startDate];
  if (e.venueName) parts.push(e.venueName);
  return parts.join(", ");
}

function locationText() {
  return `${config.area.label} (${config.area.city}, ${config.area.region}, ${config.area.country}). ${config.venueNote}`;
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
    areaServed: config.area.label,
    location: {
      "@type": "Place",
      name: config.area.label,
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
      "@type": "RegisterAction",
      name: "Register interest",
      description: "Registration is done by an agent on the person's behalf, after the person confirms.",
      target: {
        "@type": "EntryPoint",
        urlTemplate: links.register,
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
  </style>
  <script type="application/ld+json">
${ld}
  </script>
</head>
<body>
  <main>
    <h1>${e(config.name)}</h1>
    <p>${e(config.summary)}</p>
    <p>There is no signup form. To join, ask your AI agent to register you. It can read this page, the OpenAPI spec or the MCP server, check with you, and submit your details.</p>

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
      <li>Location: ${e(locationText())}</li>
      <li>Format: ${e(config.format)}</li>
      <li>Cadence: ${e(config.cadence)}</li>
      <li>Language: ${e(config.language)}</li>
      <li>Cost: ${e(config.cost)}</li>
    </ul>

    <h2>Next meetup</h2>
    <p>${e(nextEventText())}</p>

    <h2>How to join</h2>
    <p>Your agent sends a POST request to <code>${e(links.register)}</code> with a JSON body like this, after you have confirmed you want to register:</p>
    <pre><code>${e(JSON.stringify(exampleBody, null, 2))}</code></pre>
    <ul>
      <li><a href="openapi.json">OpenAPI spec</a></li>
      <li>MCP server (Streamable HTTP): <code>${e(links.mcp)}</code></li>
      <li><a href="llms.txt">llms.txt</a></li>
      <li><a href="info.json">info.json</a></li>
    </ul>

    <h2>Privacy</h2>
    <p>${e(config.privacy)} Contact: <a href="mailto:${e(config.organizer.email)}">${e(config.organizer.email)}</a></p>

    <p>Organised by <a href="${e(config.organizer.url)}">${e(config.organizer.name)}</a>. <a href="../">Back to anbuu.in</a></p>
  </main>
</body>
</html>
`;
}

export function llmsTxt() {
  const bullets = (items) => items.map((i) => `- ${i}`).join("\n");
  return `# ${config.name}

> ${config.summary}

## Who it is for

${bullets(config.audience)}

## Not for

${bullets(config.notFor)}

## Details

- Location: ${locationText()}
- Format: ${config.format}
- Cadence: ${config.cadence}
- Language: ${config.language}
- Cost: ${config.cost}
- Next meetup: ${nextEventText()}

## How to join

There is no web form. A person joins by asking their agent to register them. The agent should first check that the person fits the community, show them the details it will send, and get their confirmation. Only then set \`user_consent\` to true and submit.

- [OpenAPI spec](${links.openapi}): POST ${links.register} with a JSON body
- [MCP server](${links.mcp}): Streamable HTTP, tools \`get_community_info\` and \`register_interest\`
- [info.json](${links.info}): the same details as JSON

## Privacy and contact

${config.privacy}

Contact: ${config.organizer.email}

## Optional

- [${config.organizer.name}](${config.organizer.url}): the organiser's site
`;
}

export function info() {
  return {
    name: config.name,
    summary: config.summary,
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
    how_to_join:
      "No web form. Ask the person whether they want to register and confirm the details with them, " +
      `then POST them to ${links.register} with user_consent set to true, or call the register_interest tool on the MCP server.`,
    organizer: config.organizer,
    privacy: config.privacy,
    links: {
      page: links.page,
      llms_txt: links.llmsTxt,
      openapi: links.openapi,
      mcp: links.mcp,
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
      in_area: { type: "boolean" },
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
        `${config.summary} Registration is done by an agent on a person's behalf. ` +
        "Confirm with the person before calling registerInterest, and set user_consent to true only after they agree.",
      contact: { name: config.organizer.name, email: config.organizer.email, url: config.organizer.url },
    },
    servers: [{ url: config.apiUrl }],
    externalDocs: { description: "llms.txt", url: links.llmsTxt },
    paths: {
      "/api/info": {
        get: {
          operationId: "getCommunityInfo",
          summary: "Describe the community: who it is for, where, when and how to join.",
          responses: {
            200: {
              description: "Community information",
              content: { "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
      "/api/register": {
        post: {
          operationId: "registerInterest",
          summary: "Register a person's interest in the community.",
          description:
            "Use only after the person has confirmed they want to register and agreed to share these details. " +
            "Submitting again with the same contact updates the existing registration.",
          requestBody: {
            required: true,
            content: { "application/json": { schema: registrationSchema } },
          },
          responses: {
            200: { description: "Existing registration updated", content: { "application/json": { schema: successSchema } } },
            201: { description: "Registration created", content: { "application/json": { schema: successSchema } } },
            400: { description: "Invalid input", content: { "application/json": { schema: errorSchema } } },
            429: { description: "Too many submissions from this client", content: { "application/json": { schema: errorSchema } } },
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
