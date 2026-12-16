"use client";
import { Building2, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Dialog } from "@/components/ui/dialog";

type Manager = { id: string; name: string; email: string };
type DepartmentRow = { id: string; code: string; name: string; description: string | null; manager: Manager | null; _count: { classes: number } };
const control = "mt-2 h-10 w-full rounded-xl border bg-[var(--surface)] px-3 text-sm font-normal";

async function request(url: string, method: "POST" | "PATCH" | "DELETE", body?: object) {
  const init: RequestInit = body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { method };
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Request could not be completed");
  return payload;
}

export function DepartmentManager({ departments, users, permissions }: { departments: DepartmentRow[]; users: Manager[]; permissions: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<DepartmentRow | null>(null);
  const canCreate = permissions.includes("departments.create");
  const canUpdate = permissions.includes("departments.update");
  const canDelete = permissions.includes("departments.delete");

  function close() { if (!pending) { setOpen(false); setError(""); } }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true); setError("");
    try {
      await request("/api/admin/departments", "POST", { code: form.get("code"), name: form.get("name"), description: form.get("description") || null, managerId: form.get("managerId") });
      setOpen(false); setNotice("Department created."); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Department could not be created."); }
    finally { setPending(false); }
  }

  async function update(department: DepartmentRow, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request(`/api/admin/departments/${department.id}`, "PATCH", { code: form.get("code"), name: form.get("name"), description: form.get("description") || null, managerId: form.get("managerId") || null });
      setNotice(`${department.name} updated.`); router.refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Department could not be updated."); }
  }

  async function remove(department: DepartmentRow) {
    try {
      await request(`/api/admin/departments/${department.id}`, "DELETE");
      setNotice(`${department.name} deleted.`); router.refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Department could not be deleted."); }
  }

  return <section className="mt-8 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-[var(--muted)]">Every department has one manager and can own many classes.</p>
      {canCreate && <Button onClick={() => setOpen(true)}><Plus className="me-2 size-4" aria-hidden="true" />Create department</Button>}
    </div>
    {notice && <p role="status" className="rounded-xl border px-4 py-3 text-sm text-[var(--muted)]">{notice}</p>}
    <div className="grid gap-4 xl:grid-cols-2">
      {departments.map((department) => <article key={department.id} className="rounded-2xl border bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]"><Building2 className="size-5" aria-hidden="true" /></span>
            <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.14em] text-[var(--accent)]">{department.code}</p><h2 className="mt-1 truncate text-lg font-semibold">{department.name}</h2><p className="mt-1 text-sm text-[var(--muted)]">{department._count.classes} {department._count.classes === 1 ? "class" : "classes"}</p></div>
          </div>
          {canDelete && <button type="button" onClick={() => setDeleting(department)} aria-label={`Delete ${department.name}`} className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"><Trash2 className="size-4" aria-hidden="true" /></button>}
        </div>
        <dl className="mt-4 space-y-1 text-sm"><div className="flex gap-2"><dt className="text-[var(--muted)]">Manager</dt><dd className="font-medium">{department.manager ? `${department.manager.name} · ${department.manager.email}` : "Not assigned"}</dd></div>{department.description && <div className="flex gap-2"><dt className="text-[var(--muted)]">About</dt><dd>{department.description}</dd></div>}</dl>
        {canUpdate && <details className="mt-4 border-t pt-3"><summary className="cursor-pointer text-sm font-semibold text-[var(--accent)]">Edit department</summary><form onSubmit={(event) => update(department, event)} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">Code<input name="code" defaultValue={department.code} required maxLength={24} className={control} /></label>
          <label className="text-sm font-semibold">Name<input name="name" defaultValue={department.name} required maxLength={120} className={control} /></label>
          <label className="text-sm font-semibold sm:col-span-2">Manager<select name="managerId" required defaultValue={department.manager?.id ?? ""} className={control}><option value="" disabled>Select a manager</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}</select></label>
          <label className="text-sm font-semibold sm:col-span-2">Description<textarea name="description" defaultValue={department.description ?? ""} rows={2} maxLength={1000} className="mt-2 w-full resize-y rounded-xl border bg-[var(--surface)] p-3 text-sm font-normal" /></label>
          <div className="sm:col-span-2"><Button>Save department</Button></div>
        </form></details>}
      </article>)}
    </div>
    {!departments.length && <div className="rounded-2xl border border-dashed bg-[var(--surface)] px-6 py-14 text-center"><Building2 className="mx-auto size-9 text-[var(--muted)]" aria-hidden="true" /><h2 className="mt-4 text-lg font-semibold">No departments yet</h2><p className="mt-2 text-sm text-[var(--muted)]">Create the first department before adding classes.</p></div>}
    <Dialog open={open} onClose={close} title="Create a department">
      <form onSubmit={create} className="space-y-4">
        <label className="block text-sm font-semibold">Code<input name="code" required maxLength={24} placeholder="e.g. ICT" className={control} /></label>
        <label className="block text-sm font-semibold">Name<input name="name" required maxLength={120} placeholder="e.g. Information and Communication Technology" className={control} /></label>
        <label className="block text-sm font-semibold">Manager<select name="managerId" required defaultValue="" className={control}><option value="" disabled>Select a manager</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}</select></label>
        <label className="block text-sm font-semibold">Description <span className="font-normal text-[var(--muted)]">(optional)</span><textarea name="description" rows={3} maxLength={1000} className="mt-2 w-full resize-y rounded-xl border bg-[var(--surface)] p-3 text-sm font-normal" /></label>
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" disabled={pending} onClick={close}>Cancel</Button><Button disabled={pending}>{pending && <LoaderCircle className="me-2 size-4 animate-spin" aria-hidden="true" />}{pending ? "Creating…" : "Create department"}</Button></div>
      </form>
    </Dialog>
    <ConfirmationDialog open={Boolean(deleting)} onOpenChange={(value) => { if (!value) setDeleting(null); }} title="Delete department" description={deleting ? `Delete ${deleting.name}? A department can only be deleted when it has no classes and at least one other department remains.` : ""} confirmLabel="Delete department" onConfirm={() => { if (deleting) void remove(deleting); }} />
  </section>;
}
