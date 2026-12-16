import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  context: { id: "teacher-1", permissions: new Set<string>() } as { id: string; permissions: Set<string> },
  classRecord: { id: "class-1", status: "ACTIVE", ownerId: "teacher-1" },
  access: null as unknown,
  enrollment: { id: "e1" } as null | { id: string },
  single: null as null | Record<string, unknown>,
  many: [] as Array<Record<string, unknown>>,
  file: null as null | { fileName: string; mimeType: string; size: number; data: Uint8Array; enrollment: { studentId: string; status: string } },
  downloadClass: { ownerId: "teacher-1" } as null | { ownerId: string },
  upsert: vi.fn(async (input: unknown) => ({ id: "cert-1", ...(input as { create: object }).create })),
  deleteMany: vi.fn(async () => ({ count: 1 })),
  audit: vi.fn(async () => ({})),
}));

vi.mock("@/server/authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requireAuthorizationContext: vi.fn(async () => state.context),
  requireClassScopedPermission: vi.fn(async () => state.classRecord),
  requireClassAccess: vi.fn(async () => state.access),
  hasPermission: vi.fn((context: { permissions: Set<string> }, permission: string) => context.permissions.has(permission)),
}));
vi.mock("@/server/audit", () => ({ writeAudit: state.audit }));
vi.mock("@/server/db", () => ({ db: {
  $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback({ certificate: { upsert: state.upsert, deleteMany: state.deleteMany } })),
  enrollment: { findFirst: vi.fn(async () => state.enrollment) },
  certificate: {
    findUnique: vi.fn(async () => state.single),
    findMany: vi.fn(async () => state.many),
    findFirst: vi.fn(async () => state.file),
  },
  class: { findUnique: vi.fn(async () => state.downloadClass) },
} }));

import { AccessDeniedError } from "@/server/authorization";
import { CERTIFICATE_MAX_BYTES, CertificateError, detectCertificateMime, getCertificateFile, listClassCertificates, removeCertificate, saveCertificate } from "@/server/services/certificates";

const pdf = () => new TextEncoder().encode("%PDF-1.7\ncertificate");
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const webp = () => new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

function upload(bytes: Uint8Array, name = "certificate.pdf", type = "application/pdf") {
  const arrayBuffer = vi.fn(async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  return { name, type, size: bytes.byteLength, arrayBuffer };
}

describe("certificates", () => {
  beforeEach(() => {
    state.context = { id: "teacher-1", permissions: new Set(["classes.read.own", "classes.read.enrolled", "certificates.manage.own"]) };
    state.classRecord = { id: "class-1", status: "ACTIVE", ownerId: "teacher-1" };
    state.access = null;
    state.enrollment = { id: "e1" };
    state.single = null;
    state.many = [];
    state.file = null;
    state.downloadClass = { ownerId: "teacher-1" };
    vi.clearAllMocks();
  });

  it("detects supported certificate formats from their content", () => {
    expect(detectCertificateMime(pdf())).toBe("application/pdf");
    expect(detectCertificateMime(png())).toBe("image/png");
    expect(detectCertificateMime(jpeg())).toBe("image/jpeg");
    expect(detectCertificateMime(webp())).toBe("image/webp");
    expect(detectCertificateMime(new TextEncoder().encode("not a certificate"))).toBeNull();
  });

  it("stores one certificate per enrollment with its uploader", async () => {
    const bytes = pdf();
    const file = upload(bytes);
    await saveCertificate("teacher-1", "class-1", "e1", file);
    expect(state.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { enrollmentId: "e1" }, create: expect.objectContaining({ enrollmentId: "e1", classId: "class-1", fileName: "certificate.pdf", mimeType: "application/pdf", size: bytes.byteLength, uploadedById: "teacher-1" }) }));
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "certificates.upload", targetId: "e1" }), expect.anything());
  });

  it("rejects oversized files before reading them", async () => {
    const file = upload(pdf());
    file.size = CERTIFICATE_MAX_BYTES + 1;
    await expect(saveCertificate("teacher-1", "class-1", "e1", file)).rejects.toBeInstanceOf(CertificateError);
    expect(file.arrayBuffer).not.toHaveBeenCalled();
  });

  it("rejects content that is not a real certificate format", async () => {
    await expect(saveCertificate("teacher-1", "class-1", "e1", upload(new TextEncoder().encode("plain text")))).rejects.toBeInstanceOf(CertificateError);
    expect(state.upsert).not.toHaveBeenCalled();
  });

  it("rejects an enrollment outside the class", async () => {
    state.enrollment = null;
    await expect(saveCertificate("teacher-1", "class-1", "other", upload(pdf()))).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("removes a certificate and writes an audit entry", async () => {
    await removeCertificate("teacher-1", "class-1", "e1");
    expect(state.deleteMany).toHaveBeenCalledWith({ where: { enrollmentId: "e1", classId: "class-1" } });
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "certificates.remove", targetId: "e1" }), expect.anything());
  });

  it("shows a student only their own certificate", async () => {
    state.access = { role: "STUDENT", enrollment: { id: "e1" } };
    state.single = { id: "cert-1", enrollmentId: "e1", fileName: "my.pdf", mimeType: "application/pdf", size: 12, createdAt: new Date(), enrollment: { student: { name: "Student", image: null } } };
    const result = await listClassCertificates("student-1", "class-1");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ enrollmentId: "e1", fileName: "my.pdf" });
  });

  it("returns the class certificate list to teachers", async () => {
    state.access = { role: "OWNER", enrollment: null };
    state.many = [{ id: "cert-1", enrollmentId: "e1", fileName: "s.pdf", mimeType: "application/pdf", size: 12, createdAt: new Date(), enrollment: { student: { name: "Student", image: null } } }];
    const result = await listClassCertificates("teacher-1", "class-1");
    expect(result.items[0]).toMatchObject({ enrollmentId: "e1", student: { name: "Student" } });
  });

  it("lets an enrolled student download their certificate after archiving", async () => {
    state.context = { id: "student-1", permissions: new Set(["classes.read.enrolled"]) };
    const bytes = pdf();
    state.file = { fileName: "my.pdf", mimeType: "application/pdf", size: bytes.byteLength, data: bytes, enrollment: { studentId: "student-1", status: "ACTIVE" } };
    await expect(getCertificateFile("student-1", "class-1", "e1")).resolves.toMatchObject({ fileName: "my.pdf", size: bytes.byteLength });
  });

  it("does not let another student download the certificate", async () => {
    state.context = { id: "student-2", permissions: new Set(["classes.read.enrolled"]) };
    state.file = { fileName: "my.pdf", mimeType: "application/pdf", size: 12, data: pdf(), enrollment: { studentId: "student-1", status: "ACTIVE" } };
    await expect(getCertificateFile("student-2", "class-1", "e1")).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("lets the owning teacher download a student certificate", async () => {
    state.file = { fileName: "my.pdf", mimeType: "application/pdf", size: 12, data: pdf(), enrollment: { studentId: "student-1", status: "ACTIVE" } };
    await expect(getCertificateFile("teacher-1", "class-1", "e1")).resolves.toMatchObject({ fileName: "my.pdf" });
  });

  it("denies a teacher without certificate permission", async () => {
    state.context = { id: "teacher-2", permissions: new Set(["classes.read.own"]) };
    state.downloadClass = { ownerId: "teacher-2" };
    state.file = { fileName: "my.pdf", mimeType: "application/pdf", size: 12, data: pdf(), enrollment: { studentId: "student-1", status: "ACTIVE" } };
    await expect(getCertificateFile("teacher-2", "class-1", "e1")).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
