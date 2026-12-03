import { config } from "./config.js";

export const registrationSchema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "contact", "city", "building", "user_consent"],
  properties: {
    name: {
      type: "string",
      minLength: 1,
      maxLength: 120,
      description: "The person's name.",
    },
    contact: {
      type: "string",
      minLength: 3,
      maxLength: 200,
      description: "How to reach the person: an email address or an http(s) URL (for example a LinkedIn or personal page).",
    },
    city: {
      type: "string",
      minLength: 1,
      maxLength: 80,
      description: "The city the person lives or works in.",
    },
    building: {
      type: "string",
      minLength: 10,
      maxLength: 1000,
      description: "What the person builds or runs with AI agents, in a few sentences.",
    },
    links: {
      type: "array",
      maxItems: 5,
      items: { type: "string", maxLength: 300, format: "uri" },
      description: "Optional http(s) links to their work (repositories, projects, write-ups). At most 5.",
    },
    submitted_by_agent: {
      type: "string",
      maxLength: 120,
      description: "Optional name of the agent or client submitting this registration.",
    },
    user_consent: {
      type: "boolean",
      const: true,
      description:
        "Set to true only after the person has confirmed they want to register and agreed to share these details with the organiser.",
    },
  },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return (u.protocol === "http:" || u.protocol === "https:") && Boolean(u.hostname);
  } catch {
    return false;
  }
}

function checkString(errors, input, field, min, max, required) {
  const value = input[field];
  if (value === undefined) {
    if (required) errors.push(`${field}: required`);
    return;
  }
  if (typeof value !== "string") {
    errors.push(`${field}: must be a string`);
    return;
  }
  const len = value.trim().length;
  if (len < min) errors.push(`${field}: must be at least ${min} characters`);
  if (value.length > max) errors.push(`${field}: must be at most ${max} characters`);
}

export function validate(input) {
  const errors = [];
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return ["body: must be a JSON object"];
  }

  const allowed = Object.keys(registrationSchema.properties);
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) errors.push(`${key}: unknown field`);
  }

  checkString(errors, input, "name", 1, 120, true);
  checkString(errors, input, "contact", 3, 200, true);
  if (typeof input.contact === "string" && input.contact.length >= 3 && input.contact.length <= 200) {
    const c = input.contact.trim();
    if (!EMAIL_RE.test(c) && !isHttpUrl(c)) {
      errors.push("contact: must be an email address or an http(s) URL");
    }
  }
  checkString(errors, input, "city", 1, 80, true);
  checkString(errors, input, "building", 10, 1000, true);
  checkString(errors, input, "submitted_by_agent", 0, 120, false);

  if (input.links !== undefined) {
    if (!Array.isArray(input.links)) {
      errors.push("links: must be an array of URLs");
    } else {
      if (input.links.length > 5) errors.push("links: at most 5 items");
      input.links.forEach((link, i) => {
        if (typeof link !== "string" || link.length > 300 || !isHttpUrl(link)) {
          errors.push(`links[${i}]: must be an http(s) URL of at most 300 characters`);
        }
      });
    }
  }

  if (input.user_consent !== true) {
    errors.push(
      "user_consent: must be true; ask the person to confirm they want to register and agree to share these details first",
    );
  }

  return errors;
}

export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isInArea(city) {
  const c = String(city || "").toLowerCase();
  return config.area.nearby.some((place) => c.includes(place));
}

async function checkRateLimit(env, ip) {
  const key = `rl:${await sha256Hex(ip || "unknown")}`;
  const current = parseInt((await env.REGISTRATIONS.get(key)) || "0", 10) || 0;
  if (current >= config.rateLimitPerHour) return false;
  await env.REGISTRATIONS.put(key, String(current + 1), { expirationTtl: 3600 });
  return true;
}

export async function register(env, input, ip) {
  if (!(await checkRateLimit(env, ip))) {
    return {
      status: 429,
      body: { ok: false, errors: [`rate limit: at most ${config.rateLimitPerHour} submissions per hour`] },
    };
  }

  const errors = validate(input);
  if (errors.length) return { status: 400, body: { ok: false, errors } };

  const fields = {
    name: input.name.trim(),
    contact: input.contact.trim(),
    city: input.city.trim(),
    building: input.building.trim(),
    links: input.links || [],
    submitted_by_agent: input.submitted_by_agent ? input.submitted_by_agent.trim() : null,
    user_consent: true,
  };

  const id = (await sha256Hex(fields.contact.toLowerCase())).slice(0, 16);
  const key = `reg:${id}`;
  const existingRaw = await env.REGISTRATIONS.get(key);
  const existing = existingRaw ? JSON.parse(existingRaw) : null;
  const now = new Date().toISOString();
  const in_area = isInArea(fields.city);

  const record = {
    id,
    ...fields,
    in_area,
    created_at: existing ? existing.created_at : now,
    updated_at: now,
  };
  await env.REGISTRATIONS.put(key, JSON.stringify(record));

  const message = in_area
    ? `Thanks, ${fields.name} is registered for ${config.name}. Meetup invites will go to ${fields.contact}.`
    : `Thanks, the registration for ${fields.name} is stored. Invites go mainly to people in ${config.area.label}, ` +
      `so ${fields.city} may not get every invite.`;

  return {
    status: existing ? 200 : 201,
    body: { ok: true, id, updated: Boolean(existing), in_area, message, privacy: config.privacy },
  };
}

export async function listRegistrations(env) {
  const records = [];
  let cursor;
  do {
    const page = await env.REGISTRATIONS.list({ prefix: "reg:", cursor });
    for (const k of page.keys) {
      const raw = await env.REGISTRATIONS.get(k.name);
      if (raw) records.push(JSON.parse(raw));
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  records.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return records;
}
