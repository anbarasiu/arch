// Emails Anbu when someone says hi back, through Cloudflare Email Routing's send_email binding.
// The destination address lives in the NOTIFY_TO secret, so it never appears in the public repo,
// and it must be a verified Email Routing destination. Saving the reply never depends on this.

import { config } from "./config.js";

const oneLine = (s) => String(s ?? "").replace(/[\r\n]+/g, " ").trim();
const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

export function notificationText(record, entry, updated) {
  const who = record.name || record.contact || "Someone";
  const subject = `${updated ? "New message from" : "Hi back from"} ${oneLine(who)}`;
  const lines = [
    entry.message,
    "",
    `Name: ${record.name ?? "-"}`,
    `Contact: ${record.contact ?? "- (no way to write back)"}`,
    `City: ${record.city ?? "-"}`,
  ];
  if (record.building) lines.push(`Building: ${record.building}`);
  if (record.links?.length) lines.push(`Links: ${record.links.join(", ")}`);
  if (entry.submitted_by_agent) lines.push(`Sent by agent: ${entry.submitted_by_agent}`);
  lines.push("", `Reply id: ${record.id}`, `All replies: ${config.apiUrl}/admin/replies`);
  return { subject, text: lines.join("\n") };
}

export function buildRawEmail({ from, to, subject, text, replyTo, messageId, date }) {
  const headers = [
    `From: ${config.name} <${from}>`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${b64(oneLine(subject))}?=`,
    `Message-ID: <${messageId}@${from.split("@")[1]}>`,
    `Date: ${date.toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
  ];
  const rt = oneLine(replyTo);
  if (rt && EMAIL.test(rt)) headers.push(`Reply-To: ${rt}`);
  const body = b64(text).replace(/.{1,76}/g, "$&\r\n");
  return `${headers.join("\r\n")}\r\n\r\n${body}`;
}

export async function notify(env, record, entry, updated, deps = {}) {
  if (!env.NOTIFY || !env.NOTIFY_TO) return false;
  try {
    const EmailMessage = deps.EmailMessage ?? (await import("cloudflare:email")).EmailMessage;
    const from = config.organizer.email;
    const { subject, text } = notificationText(record, entry, updated);
    const raw = buildRawEmail({
      from,
      to: env.NOTIFY_TO,
      subject,
      text,
      replyTo: record.contact,
      messageId: crypto.randomUUID(),
      date: new Date(),
    });
    await env.NOTIFY.send(new EmailMessage(from, env.NOTIFY_TO, raw));
    return true;
  } catch (err) {
    console.error("notify failed", err);
    return false;
  }
}
