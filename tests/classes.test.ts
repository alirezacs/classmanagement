import { describe, expect, it, vi } from "vitest";

const { updateMock, permissionMock } = vi.hoisted(() => ({ updateMock: vi.fn(), permissionMock: vi.fn() }));

vi.mock("@/server/db", () => ({ db: { class: { update: updateMock } } }));
vi.mock("@/server/authorization", () => ({
  requireClassAccess: vi.fn(),
  requireClassOwner: vi.fn(),
  requireActiveEnrollment: vi.fn(),
  requireAuthorizationContext: vi.fn(),
  hasPermission: vi.fn(),
  requireClassScopedPermission: permissionMock,
  AccessDeniedError: class AccessDeniedError extends Error {},
}));

import { AccessDeniedError } from "@/server/authorization";
import { updateClassInput, updateOwnedClass } from "@/server/services/classes";

describe("class updates", () => {
  it("accepts a partial update when renaming a class", () => {
    expect(updateClassInput.parse({ title: "Renamed class" })).toEqual({ title: "Renamed class" });
  });

  it("keeps date-order validation for updates", () => {
    expect(() => updateClassInput.parse({ startsOn: "2026-02-02", endsOn: "2026-02-01" })).toThrow(/End date must be after start date/);
  });

  it("updates the status of a draft class", async () => {
    permissionMock.mockResolvedValueOnce({ id: "class-1", status: "DRAFT" });
    updateMock.mockResolvedValueOnce({ id: "class-1", status: "ACTIVE" });

    await expect(updateOwnedClass("user-1", "class-1", { title: "Renamed class", description: "", timeZone: "Asia/Tehran", status: "ACTIVE" })).resolves.toMatchObject({ status: "ACTIVE" });
    expect(updateMock).toHaveBeenCalledWith({ where: { id: "class-1" }, data: { title: "Renamed class", description: "", timeZone: "Asia/Tehran", status: "ACTIVE" } });
  });

  it("updates an already active class", async () => {
    permissionMock.mockResolvedValueOnce({ id: "class-1", status: "ACTIVE" });
    updateMock.mockResolvedValueOnce({ id: "class-1", status: "DRAFT" });

    await expect(updateOwnedClass("user-1", "class-1", { status: "DRAFT" })).resolves.toMatchObject({ status: "DRAFT" });
  });

  it("refuses writes to archived classes", async () => {
    permissionMock.mockResolvedValueOnce({ id: "class-1", status: "ARCHIVED" });

    await expect(updateOwnedClass("user-1", "class-1", { status: "ACTIVE" })).rejects.toBeInstanceOf(AccessDeniedError);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
