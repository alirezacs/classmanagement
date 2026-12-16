import "server-only";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
}

type EmailProvider = "local" | "resend" | "smtp";

export class EmailDeliveryError extends Error { override readonly name = "EmailDeliveryError"; }
export interface LocalEmailMessage { readonly id: string; readonly to: string; readonly subject: string; readonly text: string; readonly createdAt: string; }
const localMailbox = new Map<string, LocalEmailMessage>();

function sanitizeProviderDescription(value: string): string {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[redacted-token]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240) || "provider returned no details";
}

function resolveEmailProvider(): EmailProvider {
  const configured = (process.env.EMAIL_PROVIDER ?? process.env.EMAIL_MODE)?.trim().toLowerCase();
  if (configured === "local" || configured === "resend" || configured === "smtp") return configured;
  if (configured) throw new EmailDeliveryError(`Unsupported email provider "${configured}" (expected local, resend, or smtp)`);
  if (process.env.SMTP_HOST) return "smtp";
  if (process.env.RESEND_API_KEY) return "resend";
  return process.env.NODE_ENV === "production" ? "resend" : "local";
}

/** True only when the process-local development mailbox is the active transport. */
export function localEmailInboxEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  try { return resolveEmailProvider() === "local"; } catch { return false; }
}

export function listLocalEmailMessages(): LocalEmailMessage[] { return [...localMailbox.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }

function storeLocalEmail(message: EmailMessage): void { const id = randomUUID(); localMailbox.set(id, { id, to: message.to, subject: message.subject, text: message.text, createdAt: new Date().toISOString() }); }

async function sendWithResend(message: EmailMessage, from: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new EmailDeliveryError("Resend is selected but RESEND_API_KEY is not set");
  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: message.to, subject: message.subject, text: message.text, ...(message.html ? { html: message.html } : {}) }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    const description = sanitizeProviderDescription(error instanceof Error ? error.message : String(error));
    throw new EmailDeliveryError(`Email provider request failed: ${description}`);
  }
  if (!response.ok) { let description = "provider returned no details"; try { const payload = await response.json() as { message?: unknown; error?: unknown; name?: unknown }; const candidate = [payload.message, payload.error, payload.name].find((item): item is string => typeof item === "string"); if (candidate) description = sanitizeProviderDescription(candidate); } catch { /* deliberately omit non-JSON provider bodies */ } throw new EmailDeliveryError(`Email provider rejected request (HTTP ${response.status}): ${description}`); }
}

interface SmtpSettings { readonly host: string; readonly port: number; readonly secure: boolean; readonly user: string; readonly password: string; }

function readSmtpSettings(): SmtpSettings {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  const port = Number(process.env.SMTP_PORT ?? "465");
  if (!host || !user || !password) throw new EmailDeliveryError("SMTP is selected but SMTP_HOST, SMTP_USER, and SMTP_PASSWORD are required");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new EmailDeliveryError("SMTP_PORT must be a valid TCP port");
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE.toLowerCase() === "true" : port === 465;
  return { host, port, secure, user, password };
}

async function sendWithSmtp(message: EmailMessage, from: string): Promise<void> {
  const settings = readSmtpSettings();
  const transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    requireTLS: !settings.secure,
    auth: { user: settings.user, pass: settings.password },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
    tls: { minVersion: "TLSv1.2" },
  });
  try {
    const info = await transporter.sendMail({ from, to: message.to, subject: message.subject, text: message.text, ...(message.html ? { html: message.html } : {}) });
    if (info.rejected.length > 0 || info.accepted.length === 0) throw new EmailDeliveryError("SMTP rejected the recipient");
  } catch (error) {
    if (error instanceof EmailDeliveryError) throw error;
    const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : undefined;
    const description = sanitizeProviderDescription(error instanceof Error ? error.message : String(error));
    throw new EmailDeliveryError(`SMTP delivery failed${code ? ` (${code})` : ""}: ${description}`);
  }
}

/** Server-only transactional transport. Local mode is process-local and development-only. */
export async function sendTransactionalEmail(message: EmailMessage): Promise<void> {
  const provider = resolveEmailProvider();
  if (provider === "local") {
    if (process.env.NODE_ENV === "production") throw new EmailDeliveryError("Local email provider is not available in production");
    storeLocalEmail(message);
    return;
  }
  const from = process.env.EMAIL_FROM;
  if (!from) throw new EmailDeliveryError("EMAIL_FROM is required for email delivery");
  if (provider === "smtp") await sendWithSmtp(message, from);
  else await sendWithResend(message, from);
}
