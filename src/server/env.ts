import "server-only";
import { z } from "zod";
import { normalizePostgresConnectionString } from "@/server/postgres-url";

const serverEnvironmentSchema = z.object({
  DATABASE_URL_POOLED: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
});

export function readServerEnvironment() {
  return serverEnvironmentSchema.parse(process.env);
}

export function databaseUrlForBuildOrRuntime(): string {
  const value = process.env.DATABASE_URL_POOLED;
  if (value) return normalizePostgresConnectionString(value);
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return "postgresql://build:build@127.0.0.1:5432/build";
  }
  throw new Error("DATABASE_URL_POOLED is required at runtime");
}

export function authSecretForBuildOrRuntime(): string {
  const value = process.env.BETTER_AUTH_SECRET;
  if (value && value.length >= 32) return value;
  if (process.env.NEXT_PHASE === "phase-production-build") return "build-only-placeholder-not-used-runtime";
  throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters");
}

export function readPuterAuthToken(): string | null {
  const token = process.env.PUTER_AUTH_TOKEN?.trim();
  return token ? token : null;
}

export function rateLimitEnabled(): boolean {
  const value = process.env.RATE_LIMIT_ENABLED;
  if (value === undefined) return true;
  const normalized = value.trim().toLowerCase();
  return normalized !== "false" && normalized !== "0" && normalized !== "no" && normalized !== "off";
}

export function rateLimitMultiplier(): number {
  const raw = process.env.RATE_LIMIT_MULTIPLIER;
  if (raw === undefined || raw.trim() === "") return 1;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return 1;
  return value;
}

function scaledLimit(base: number, overrideEnv?: string): number {
  const override = overrideEnv ? Number(process.env[overrideEnv]) : NaN;
  const source = Number.isFinite(override) && override > 0 ? override : base;
  if (!rateLimitEnabled()) return source;
  const factor = rateLimitMultiplier();
  if (factor === 0) return source;
  return Math.max(1, Math.round(source * factor));
}

export function rateLimitAuthWindow(): number {
  const raw = Number(process.env.RATE_LIMIT_AUTH_WINDOW);
  return Number.isFinite(raw) && raw > 0 ? raw : 60;
}

export function rateLimitAuthMax(): number {
  return scaledLimit(30, "RATE_LIMIT_AUTH_MAX");
}

export function rateLimitSignInWindow(): number {
  const raw = Number(process.env.RATE_LIMIT_SIGN_IN_WINDOW);
  return Number.isFinite(raw) && raw > 0 ? raw : 15 * 60;
}

export function rateLimitSignInMax(): number {
  return scaledLimit(5, "RATE_LIMIT_SIGN_IN_MAX");
}

export function rateLimitSignUpWindow(): number {
  const raw = Number(process.env.RATE_LIMIT_SIGN_UP_WINDOW);
  return Number.isFinite(raw) && raw > 0 ? raw : 15 * 60;
}

export function rateLimitSignUpMax(): number {
  return scaledLimit(5, "RATE_LIMIT_SIGN_UP_MAX");
}

export function rateLimitPasswordResetWindow(): number {
  const raw = Number(process.env.RATE_LIMIT_PASSWORD_RESET_WINDOW);
  return Number.isFinite(raw) && raw > 0 ? raw : 15 * 60;
}

export function rateLimitPasswordResetMax(): number {
  return scaledLimit(5, "RATE_LIMIT_PASSWORD_RESET_MAX");
}

export function rateLimitSendVerificationWindow(): number {
  const raw = Number(process.env.RATE_LIMIT_SEND_VERIFICATION_WINDOW);
  return Number.isFinite(raw) && raw > 0 ? raw : 15 * 60;
}

export function rateLimitSendVerificationMax(): number {
  return scaledLimit(3, "RATE_LIMIT_SEND_VERIFICATION_MAX");
}

