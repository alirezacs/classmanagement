import { AccessDeniedError, AuthenticationRequiredError } from "@/server/authorization";
import { RateLimitError } from "@/server/throttle";
import { AdminOperationError } from "@/server/services/admin";
import { SessionFileError, SessionFileStorageError, SessionFileTooLargeError } from "@/server/services/session-file-errors";

export function protectedRouteError(error: unknown): Response {
  if (error instanceof AuthenticationRequiredError) return Response.json({ error: "Authentication required" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof RateLimitError) return Response.json({ error: "Try again later" }, { status: 429, headers: { "Cache-Control": "private, no-store", "Retry-After": "900" } });
  if (error instanceof AccessDeniedError) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof AdminOperationError) return Response.json({ error: error.message }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof Error && error.name === "SessionScheduleError") return Response.json({ error: error.message }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof Error && error.name === "GradeError") return Response.json({ error: error.message }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof Error && error.name === "CertificateError") return Response.json({ error: error.message }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof Error && error.name === "DepartmentError") return Response.json({ error: error.message }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof SessionFileTooLargeError) return Response.json({ error: error.message }, { status: 413, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof SessionFileError) return Response.json({ error: error.message }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (error instanceof SessionFileStorageError) return Response.json({ error: error.message || "File storage is temporarily unavailable" }, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  return Response.json({ error: "Request could not be completed" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
}

