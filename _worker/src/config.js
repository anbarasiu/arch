// Single source of truth for every public description of the community.
// The page, llms.txt, JSON-LD, OpenAPI spec, info.json and MCP texts are all
// generated from this object. Values marked TODO should be checked before launch.

export const config = {
  name: "Rhein-Main Agent Builders", // TODO: confirm the name
  slug: "rhein-main-agent-builders",
  version: "1.0.0",

  siteUrl: "https://anbuu.in/agents",
  apiUrl: "https://rhein-main-agent-builders.REPLACE.workers.dev", // TODO: set after the first deploy

  summary:
    "An in-person community in Frankfurt and the Rhein-Main area for people who build with AI agents: " +
    "agent frameworks, MCP servers, tool use, evals and agent infrastructure in production.",

  audience: [
    "Engineers, founders and researchers who build or operate AI agents",
    "People who use coding agents or agent frameworks in their daily work",
    "People based in, or regularly in, Frankfurt / Rhein-Main",
  ],

  notFor: [
    "Recruiters and vendors looking for leads",
    "General AI-curious audiences without hands-on agent work",
  ],

  format:
    "Small meetups (about 15-30 people): short demos of real agent systems, followed by open discussion.", // TODO
  cadence: "Monthly, weekday evening", // TODO
  language: "English (German welcome)",
  cost: "Free",

  area: {
    label: "Frankfurt / Rhein-Main",
    city: "Frankfurt am Main",
    region: "Hessen",
    country: "DE",
    lat: 50.1109,
    lng: 8.6821,
    // Lowercase substrings matched against the city a registrant gives.
    nearby: [
      "frankfurt",
      "offenbach",
      "eschborn",
      "bad homburg",
      "oberursel",
      "darmstadt",
      "wiesbaden",
      "mainz",
      "hanau",
      "bad vilbel",
      "neu-isenburg",
      "langen",
      "rüsselsheim",
      "ruesselsheim",
      "friedberg",
      "kronberg",
      "königstein",
      "koenigstein",
      "dreieich",
      "maintal",
      "rhein-main",
    ],
  },

  venueNote: "Venue in Frankfurt, shared with registered members before each meetup.",

  organizer: {
    name: "Anbu",
    url: "https://anbuu.in",
    email: "agents@anbuu.in", // TODO: make sure this mailbox exists
  },

  // Set to an object when a date is fixed, for example:
  // nextEvent: {
  //   name: "Rhein-Main Agent Builders #1",
  //   startDate: "2027-01-21T18:30:00+01:00",
  //   endDate: "2027-01-21T21:00:00+01:00",
  //   venueName: "Example Venue",
  //   streetAddress: "Example Str. 1, 60311 Frankfurt am Main",
  // },
  nextEvent: null,

  privacy:
    "The details you submit (name, contact, city, what you build) are used only to invite you to meetups. " +
    "They are not shared or sold. Email the organiser to have them deleted.",

  knowsAbout: [
    "AI agents",
    "Agent frameworks",
    "Model Context Protocol",
    "Tool use",
    "Agent evaluation",
    "Agent infrastructure",
  ],

  rateLimitPerHour: 5,
};

export const links = {
  page: `${config.siteUrl}/`,
  llmsTxt: `${config.siteUrl}/llms.txt`,
  openapi: `${config.siteUrl}/openapi.json`,
  info: `${config.siteUrl}/info.json`,
  mcp: `${config.apiUrl}/mcp`,
  register: `${config.apiUrl}/api/register`,
};
