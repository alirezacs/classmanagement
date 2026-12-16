import "server-only";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { AccessDeniedError, hasPermission, requireAuthorizationContext, requireClassAccess, requireClassScopedPermission } from "@/server/authorization";

export const CERTIFICATE_MAX_BYTES = 4 * 1024 * 1024;
export const CERTIFICATE_MAX_LABEL = "4 MB";
export class CertificateError extends Error { override readonly name = "CertificateError"; }

export type CertificateUpload = { name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> };

const certificateSelect = { id: true, enrollmentId: true, fileName: true, mimeType: true, size: true, createdAt: true } as const;
const certificateFileSelect = { fileName: true, mimeType: true, size: true, data: true } as const;

function ascii(buffer: Uint8Array, start: number, text: string) { return [...text].every((character, index) => buffer[start + index] === character.charCodeAt(0)); }

/** Detect the real content type from magic bytes instead of trusting the client. */
export function detectCertificateMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 5 && ascii(bytes, 0, "%PDF-")) return "application/pdf";
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, "PNG") && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) return "image/webp";
  return null;
}

function safeFileName(name: string) {
  const cleaned = name.replace(/[\\/]/g, "-").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
  return cleaned || "certificate";
}

function assertUploadSize(size: number) {
  if (size <= 0) throw new CertificateError("Choose a non-empty certificate file");
  if (size > CERTIFICATE_MAX_BYTES) throw new CertificateError(`Certificates must be ${CERTIFICATE_MAX_LABEL} or smaller`);
}

export async function listClassCertificates(userId: string, classId: string) {
  const access = await requireClassAccess(userId, classId);
  if (access.role === "STUDENT") {
    const item = await db.certificate.findUnique({ where: { enrollmentId: access.enrollment.id }, select: { ...certificateSelect, enrollment: { select: { student: { select: { name: true, image: true } } } } } });
    return { role: access.role, items: item ? [{ ...certificateSelectItem(item), student: item.enrollment.student }] : [] };
  }
  const items = await db.certificate.findMany({ where: { classId }, orderBy: { createdAt: "desc" }, select: { ...certificateSelect, enrollment: { select: { student: { select: { name: true, image: true } } } } } });
  return { role: access.role, items: items.map((item) => ({ ...certificateSelectItem(item), student: item.enrollment.student })) };
}

function certificateSelectItem(item: { id: string; enrollmentId: string; fileName: string; mimeType: string; size: number; createdAt: Date }) {
  return { id: item.id, enrollmentId: item.enrollmentId, fileName: item.fileName, mimeType: item.mimeType, size: item.size, createdAt: item.createdAt };
}

export async function saveCertificate(userId: string, classId: string, enrollmentId: string, upload: CertificateUpload) {
  await requireClassScopedPermission(userId, classId, "certificates.manage.own", "certificates.manage.any");
  const enrollment = await db.enrollment.findFirst({ where: { id: enrollmentId, classId, status: { in: ["ACTIVE", "WITHDRAWN"] } }, select: { id: true } });
  if (!enrollment) throw new AccessDeniedError("Not found");
  assertUploadSize(upload.size);
  const bytes = new Uint8Array(await upload.arrayBuffer());
  if (bytes.byteLength !== upload.size) throw new CertificateError("The certificate file could not be read completely");
  assertUploadSize(bytes.byteLength);
  const mimeType = detectCertificateMime(bytes);
  if (!mimeType) throw new CertificateError("Certificates must be a PDF, PNG, JPEG, or WebP file");
  const fileName = safeFileName(upload.name);
  return db.$transaction(async (tx) => {
    const certificate = await tx.certificate.upsert({
      where: { enrollmentId },
      update: { fileName, mimeType, size: bytes.byteLength, data: bytes, uploadedById: userId },
      create: { enrollmentId, classId, fileName, mimeType, size: bytes.byteLength, data: bytes, uploadedById: userId },
      select: certificateSelect,
    });
    await writeAudit({ actorId: userId, action: "certificates.upload", targetType: "Enrollment", targetId: enrollmentId, details: { classId, fileName, mimeType, size: bytes.byteLength } }, tx);
    return certificate;
  }, { isolationLevel: "Serializable" });
}

export async function removeCertificate(userId: string, classId: string, enrollmentId: string) {
  await requireClassScopedPermission(userId, classId, "certificates.manage.own", "certificates.manage.any");
  return db.$transaction(async (tx) => {
    const result = await tx.certificate.deleteMany({ where: { enrollmentId, classId } });
    if (result.count === 1) await writeAudit({ actorId: userId, action: "certificates.remove", targetType: "Enrollment", targetId: enrollmentId, details: { classId } }, tx);
    return result;
  }, { isolationLevel: "Serializable" });
}

/**
 * Students may download their own certificate even after the class is archived.
 * Teachers and administrators need the certificate management permission.
 */
export async function getCertificateFile(userId: string, classId: string, enrollmentId: string) {
  const context = await requireAuthorizationContext();
  if (context.id !== userId) throw new AccessDeniedError("Not found");
  const certificate = await db.certificate.findFirst({ where: { enrollmentId, classId }, select: { ...certificateFileSelect, enrollment: { select: { studentId: true, status: true } } } });
  if (!certificate) throw new AccessDeniedError("Not found");
  const isOwnStudent = certificate.enrollment.studentId === userId && certificate.enrollment.status === "ACTIVE" && hasPermission(context, "classes.read.enrolled");
  if (!isOwnStudent) {
    const classRecord = await db.class.findUnique({ where: { id: classId }, select: { ownerId: true } });
    if (!classRecord) throw new AccessDeniedError("Not found");
    const canManage = hasPermission(context, "certificates.manage.any") || (classRecord.ownerId === userId && hasPermission(context, "certificates.manage.own"));
    if (!canManage) throw new AccessDeniedError("Not found");
  }
  return { fileName: certificate.fileName, mimeType: certificate.mimeType, size: certificate.size, data: certificate.data };
}
