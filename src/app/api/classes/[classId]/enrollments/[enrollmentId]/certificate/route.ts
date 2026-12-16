import { requireAuthenticatedUser } from "@/server/authorization";
import { protectedRouteError } from "@/server/http";
import { CERTIFICATE_MAX_BYTES, CertificateError, getCertificateFile, removeCertificate, saveCertificate } from "@/server/services/certificates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function contentDisposition(fileName: string) {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export async function GET(_: Request, context: { params: Promise<{ classId: string; enrollmentId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, enrollmentId } = await context.params;
    const certificate = await getCertificateFile(user.id, classId, enrollmentId);
    return new Response(new Uint8Array(certificate.data), { headers: {
      "Content-Type": certificate.mimeType,
      "Content-Length": String(certificate.data.byteLength),
      "Content-Disposition": contentDisposition(certificate.fileName),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return protectedRouteError(error); }
}

export async function POST(request: Request, context: { params: Promise<{ classId: string; enrollmentId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, enrollmentId } = await context.params;
    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > CERTIFICATE_MAX_BYTES + 256 * 1024) throw new CertificateError("Certificates must be 4 MB or smaller");
    const form = await request.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") throw new CertificateError("Choose a certificate file");
    const certificate = await saveCertificate(user.id, classId, enrollmentId, file);
    return Response.json({ uploaded: true, certificate }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return protectedRouteError(error); }
}

export async function DELETE(_: Request, context: { params: Promise<{ classId: string; enrollmentId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, enrollmentId } = await context.params;
    const result = await removeCertificate(user.id, classId, enrollmentId);
    if (result.count !== 1) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    return Response.json({ removed: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return protectedRouteError(error); }
}
