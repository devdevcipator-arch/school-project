// Server-only: transactional email through Brevo (https://api.brevo.com/v3/smtp/email).
// Env: BREVO_API_KEY, BREVO_SENDER_EMAIL (a verified sender in Brevo), BREVO_SENDER_NAME (optional fallback name).
// Never import this from a client component: the API key must stay on the server.

export type Email = {
  to: { email: string; name?: string };
  subject: string;
  text: string;
  html?: string;
  /** Display name on the From line, e.g. the school's name. The address is always BREVO_SENDER_EMAIL. */
  fromName?: string;
  replyTo?: { email: string; name?: string };
};

export const brevoReady = () => !!(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL);

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain text turned into a simple HTML body, so line breaks survive in every mail client. */
export const textToHtml = (text: string) =>
  `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#061E29">${escape(text).replace(/\r?\n/g, "<br>")}</div>`;

/** Sends one email. Throws with Brevo's message on failure; returns Brevo's messageId. */
export async function sendEmail(mail: Email): Promise<string> {
  const { BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME } = process.env;
  if (!BREVO_API_KEY || !BREVO_SENDER_EMAIL) throw new Error("Email sending is not set up yet.");

  const name = (mail.fromName || BREVO_SENDER_NAME || "School").replace(/[\r\n"]/g, " ").trim();
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": BREVO_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { email: BREVO_SENDER_EMAIL, name },
      to: [mail.to],
      subject: mail.subject,
      textContent: mail.text,
      htmlContent: mail.html ?? textToHtml(mail.text),
      ...(mail.replyTo && { replyTo: mail.replyTo }),
    }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!res.ok) throw new Error(json.message || `Brevo error ${res.status}`);
  return json.messageId ?? "";
}
