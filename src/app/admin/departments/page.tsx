import { PageHeader } from "@/components/ui/page-header";
import { DepartmentManager } from "@/components/admin-department-tools";
import { db } from "@/server/db";
import { hasPermission, requirePermission } from "@/server/authorization";
import { listDepartments } from "@/server/services/departments";

export const dynamic = "force-dynamic";

export default async function AdminDepartmentsPage() {
  const context = await requirePermission("departments.read");
  const [departments, users] = await Promise.all([
    listDepartments(),
    hasPermission(context, "users.read")
      ? db.user.findMany({ where: { disabledAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } })
      : [],
  ]);
  const rows = departments.map(({ id, code, name, description, manager, _count }) => ({ id, code, name, description, manager, _count }));
  return <><PageHeader eyebrow="Organisation" title="Departments" description="Every class belongs to a department. Give each department a manager and keep the structure clear." /><DepartmentManager departments={rows} users={users} permissions={[...context.permissions]} /></>;
}
