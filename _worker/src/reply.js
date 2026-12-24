// Replies: the one way to answer the note. An agent carries its person's reply back.
// A reply with contact details makes the person a founding member; without them it is just a message.

import { config } from "./config.js";

export const replySchema = {
  type: "object",
  additionalProperties: false,
  required: ["message", "user_consent"],
  properties: {
    message: {
      type: "string",
      minLength: 1,
      maxLength: 1000,
      description: "The person's reply to Anbu, in their words or approved by them. Can be as short as \"hi\".",
    },
    name: {
      type: "string",
      maxLength: 120,
      description: "Optional. The person's name.",
    },
    contact: {
      type: "string",
      minLength: 3,
      maxLength: 200,
      description:
        "Optional. An email address or http(s) URL where Anbu can write back. With contact details, the person becomes a founding member.",
    },
    city: {
      type: "string",
      maxLength: 80,
      description: "Optional. Where the person lives or works.",
    },
    building: {
      type: "string",
      maxLength: 1000,
      description: "Optional. What the person builds or runs with AI agents.",
    },
    links: {
      type: "array",
      maxItems: 5,
      items: { type: "string", maxLength: 300, format: "uri" },
      description: "Optional http(s) links to their work. At most 5.",
    },
    submitted_by_agent: {
      type: "string",
      maxLength: 120,
      description: "Optional name of the agent or client sending this reply.",
    },
    user_consent: {
      type: "boolean",
      const: true,
      description:
        "Set to true only after the person has seen the note, approved this reply and agreed to share the details in it.",
    },
  },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isHttpUrl(value) {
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
  if (value.trim().length < min) errors.push(`${field}: must be at least ${min} characters`);
  if (value.length > max) errors.push(`${field}: must be at most ${max} characters`);
}

export function validate(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return ["body: must be a JSON object"];
  }
  const errors = [];
  for (const key of Object.keys(input)) {
    if (!(key in replySchema.properties)) errors.push(`${key}: unknown field`);
  }

  checkString(errors, input, "message", 1, 1000, true);
  checkString(errors, input, "name", 0, 120, false);
  checkString(errors, input, "contact", 3, 200, false);
  if (typeof input.contact === "string" && input.contact.length >= 3 && input.contact.length <= 200) {
    const c = input.contact.trim();
    if (!EMAIL_RE.test(c) && !isHttpUrl(c)) errors.push("contact: must be an email address or an http(s) URL");
  }
  checkString(errors, input, "city", 0, 80, false);
  checkString(errors, input, "building", 0, 1000, false);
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
    errors.push("user_consent: must be true; show the person the note and this reply, and send it only once they approve");
  }
  return errors;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function checkRateLimit(env, ip) {
  const key = `rl:${await sha256Hex(ip || "unknown")}`;
  const current = parseInt((await env.REGISTRATIONS.get(key)) || "0", 10) || 0;
  if (current >= config.rateLimitPerHour) return false;
  await env.REGISTRATIONS.put(key, String(current + 1), { expirationTtl: 3600 });
  return true;
}

const opt = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

export async function reply(env, input, ip) {
  if (!(await checkRateLimit(env, ip))) {
    return {
      status: 429,
      body: { ok: false, errors: [`rate limit: at most ${config.rateLimitPerHour} replies per hour`] },
    };
  }

  const errors = validate(input);
  if (errors.length) return { status: 400, body: { ok: false, errors } };

  const contact = opt(input.contact);
  const now = new Date().toISOString();
  const entry = { at: now, message: input.message.trim(), submitted_by_agent: opt(input.submitted_by_agent) };

  // With contact details, replies from the same person collect in one record (id from the contact).
  // Without, each reply is its own record and expires.
  const id = contact ? (await sha256Hex(contact.toLowerCase())).slice(0, 16) : randomHex(8);
  const key = `reply:${id}`;
  const existingRaw = contact ? await env.REGISTRATIONS.get(key) : null;
  const existing = existingRaw ? JSON.parse(existingRaw) : null;

  const record = {
    id,
    founding_member: Boolean(contact),
    name: opt(input.name) ?? existing?.name ?? null,
    contact,
    city: opt(input.city) ?? existing?.city ?? null,
    building: opt(input.building) ?? existing?.building ?? null,
    links: input.links ?? existing?.links ?? [],
    messages: [...(existing?.messages ?? []), entry].slice(-20),
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  const putOpts = contact ? {} : { expirationTtl: config.anonymousRetentionDays * 86400 };
  await env.REGISTRATIONS.put(key, JSON.stringify(record), putOpts);

  const who = record.name || "you";
  const message = contact
    ? `Thanks! ${config.organizer.name} will read this and write back to ${contact}. ` +
      `${existing ? "Your earlier details are kept and updated." : `That makes ${who} a founding member of ${config.name}.`}`
    : `Thanks! ${config.organizer.name} will read this. There is no contact address in it, so ${config.organizer.name} can't write back: ` +
      `reply again with contact, or email ${config.organizer.email}.`;

  return {
    status: existing ? 200 : 201,
    body: {
      ok: true,
      id,
      updated: Boolean(existing),
      founding_member: record.founding_member,
      message,
      privacy: config.privacy,
    },
  };
}

export async function listReplies(env) {
  const records = [];
  let cursor;
  do {
    const page = await env.REGISTRATIONS.list({ prefix: "reply:", cursor });
    for (const k of page.keys) {
      const raw = await env.REGISTRATIONS.get(k.name);
      if (raw) records.push(JSON.parse(raw));
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return records.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
