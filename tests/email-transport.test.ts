import { afterEach, describe, expect, it, vi } from "vitest";

import { EmailDeliveryError, listLocalEmailMessages, localEmailInboxEnabled, sendTransactionalEmail } from "@/server/email";

afterEach(() => { vi.unstubAllEnvs(); });

describe("transactional email transport", () => {
  it("stores messages in the local mailbox during development", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "local");
    vi.stubEnv("NODE_ENV", "test");
    const subject = `local-${Date.now()}`;

    await sendTransactionalEmail({ to: "student@example.test", subject, text: "body" });

    expect(listLocalEmailMessages().some((message) => message.subject === subject)).toBe(true);
    expect(localEmailInboxEnabled()).toBe(true);
  });

  it("rejects local delivery in production", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "local");
    vi.stubEnv("NODE_ENV", "production");

    await expect(sendTransactionalEmail({ to: "student@example.test", subject: "production", text: "body" })).rejects.toBeInstanceOf(EmailDeliveryError);
    expect(localEmailInboxEnabled()).toBe(false);
  });

  it("fails closed when SMTP credentials are missing", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "smtp");
    vi.stubEnv("EMAIL_FROM", "Classroom <no-reply@example.test>");
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("SMTP_USER", "");
    vi.stubEnv("SMTP_PASSWORD", "");

    await expect(sendTransactionalEmail({ to: "student@example.test", subject: "smtp", text: "body" })).rejects.toThrow("SMTP is selected but SMTP_HOST, SMTP_USER, and SMTP_PASSWORD are required");
  });

  it("rejects an invalid SMTP port before connecting", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "smtp");
    vi.stubEnv("EMAIL_FROM", "Classroom <no-reply@example.test>");
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_USER", "sender@example.test");
    vi.stubEnv("SMTP_PASSWORD", "app-password");
    vi.stubEnv("SMTP_PORT", "not-a-port");

    await expect(sendTransactionalEmail({ to: "student@example.test", subject: "smtp", text: "body" })).rejects.toThrow("SMTP_PORT must be a valid TCP port");
  });

  it("rejects an unknown provider", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "mailgun");

    await expect(sendTransactionalEmail({ to: "student@example.test", subject: "unknown", text: "body" })).rejects.toThrow("Unsupported email provider");
  });
});
