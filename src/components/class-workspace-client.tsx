"use client";
/* eslint-disable @typescript-eslint/no-unused-vars -- title prefix is retained for schedule generation */
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, CalendarPlus, ChevronDown, Eye, EyeOff, FileArchive, FileText, Lock, Paperclip, Pencil, Plus, RefreshCw, Trash2, UsersRound, Award, Download, Upload } from "lucide-react";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Dialog } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { instantToZonedInput, zonedInputToInstant } from "@/lib/timezone";

type AttendanceRecord = { id?: string; enrollmentId?: string; status: string; privateNote?: string | null; moment: string; segmentNumber: number };
export type SessionFileItem = { id: string; batchId: string; relativePath: string; fileName: string; mimeType: string; size: number; originalSize: number; optimized: boolean; visibleToStudents: boolean; createdAt: string; batch: { id: string; zipFileName: string; createdAt: string; storedSize: number } };
export type WorkspaceData = { classId: string; base: string; student: boolean; admin: boolean; summary: { id: string; title: string; description: string | null; status: string; timeZone: string; startsOn: string | null; endsOn: string | null; role: string; department: { id: string; code: string; name: string } | null; enrollmentCounts: Record<string, number> }; departments: Array<{ id: string; code: string; name: string }>; roster: Array<{ id?: string; status?: string; enrolledAt?: string | null; absenceCount?: number; student: { name: string; image: string | null } }>; sessions: Array<{ id: string; sequence: number; title: string; startsAt: string; endsAt: string; status: string; cancellationReason?: string | null; entracteCount: number; notes?: string | null; files: SessionFileItem[]; attendance: AttendanceRecord[] }>; grades: { role: string; items: Array<{ enrollmentId: string; status: string; finalGrade: number | null; gradeReleasedAt: string | null; gradedAt: string | null; student: { name: string; image: string | null } }> }; certificates: { role: string; items: Array<{ id: string; enrollmentId: string; fileName: string; mimeType: string; size: number; createdAt: string; student: { name: string; image: string | null } }> } };

export function ClassWorkspaceClient({ data, section }: { data: WorkspaceData; section: string }) { if (section === "people") return <People data={data} />; if (section === "sessions") return <Sessions data={data} />; if (section === "grades") return <Grades data={data} />; if (section === "certificates") return <Certificates data={data} />; return <Overview data={data} />; }

function Overview({ data }: { data: WorkspaceData }) { const activeStudents = data.summary.enrollmentCounts.ACTIVE ?? 0; const next = data.sessions.find((item) => item.status !== "CANCELLED" && new Date(item.startsAt) >= new Date()); return <div className="mt-8 grid gap-6 xl:grid-cols-[1.3fr_.7fr]"><section className="space-y-6"><div className="grid gap-4 sm:grid-cols-3"><Metric icon={UsersRound} value={String(activeStudents)} label="Active students" /><Metric icon={CalendarDays} value={String(data.sessions.length)} label="Scheduled sessions" /><Metric icon={CalendarDays} value={String(data.sessions.filter((item) => item.status === "COMPLETED").length)} label="Completed sessions" /></div><section className="rounded-2xl border bg-[var(--surface)] p-5"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">Next session</p>{next ? <><h2 className="mt-1 text-xl font-semibold">{next.title}</h2><p className="mt-3 text-sm text-[var(--muted)]">{formatWeekday(next.startsAt, data.summary.timeZone)} · {formatDate(next.startsAt, data.summary.timeZone)} · {formatTime(next.startsAt, data.summary.timeZone)} · {minutes(next)} minutes</p><a href={`${data.base}/sessions`} className="mt-5 inline-flex text-sm font-semibold text-[var(--accent)]">View sessions →</a></> : <p className="mt-3 text-sm text-[var(--muted)]">No upcoming sessions.</p>}</section></section><aside className="space-y-4"><section className="rounded-2xl border bg-[var(--surface)] p-5"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">About this class</p><p className="mt-3 text-sm leading-6 text-[var(--muted)]">{data.summary.description ?? "No description yet."}</p><p className="mt-4 text-xs text-[var(--muted)]">Timezone · {data.summary.timeZone}</p></section>{!data.student && <EditClass data={data} />}</aside></div>; }
function Metric({ icon: Icon, value, label }: { icon: typeof UsersRound; value: string; label: string }) { return <div className="rounded-2xl border bg-[var(--surface)] p-5"><Icon className="size-5 text-[var(--accent)]" /><p className="mt-4 text-2xl font-semibold">{value}</p><p className="text-sm text-[var(--muted)]">{label}</p></div>; }

function People({ data }: { data: WorkspaceData }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function addStudent(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    const response = await fetch(`/api/classes/${data.classId}/enrollments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, temporaryPassword: password || undefined }) });
    const result = await response.json().catch(() => ({})) as { temporaryPassword?: string | null };
    setPending(false);
    if (response.ok) {
      setMessage(result.temporaryPassword ? `Student added. Temporary password: ${result.temporaryPassword}.` : "Student added. This email already had an account, so its existing password was kept.");
      setName(""); setEmail(""); setPassword(""); setOpen(false); router.refresh();
    } else setMessage("Student could not be added.");
  }

  const teacherView = !data.student && !data.admin;
  const visibleRoster = teacherView ? data.roster.filter((row) => row.status !== "REMOVED") : data.roster;
  return <section className="mt-8 rounded-2xl border bg-[var(--surface)] p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">{data.student ? "Classmates" : "Roster"}</p><h2 className="mt-1 text-xl font-semibold">{visibleRoster.length} {data.student ? "classmates" : "students"}</h2></div>{!data.student && <button onClick={() => setOpen(true)} className="inline-flex h-10 items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"><Plus className="me-2 size-4" />Add student</button>}</div>{message && <p role="status" className="mt-4 rounded-xl border px-4 py-3 text-sm text-[var(--muted)]">{message}</p>}<div className="mt-5 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b text-xs uppercase tracking-[.12em] text-[var(--muted)]"><tr><th className="px-3 py-3">Student</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Joined</th>{teacherView && <th className="px-3 py-3 text-right">Actions</th>}</tr></thead><tbody>{visibleRoster.map((row, index) => <tr key={row.id ?? `${row.student.name}-${index}`} className="border-b last:border-0"><td className="px-3 py-4 font-semibold"><span>{row.student.name}</span>{!data.student && (row.absenceCount ?? 0) > 3 && <span title={`${row.absenceCount} absences`} className="ms-2 inline-flex size-5 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800" aria-label={`${row.absenceCount} absences`}>!</span>}</td><td className="px-3 py-4">{row.status && <StatusBadge tone={row.status === "ACTIVE" ? "success" : "neutral"}>{row.status}</StatusBadge>}</td><td className="px-3 py-4 text-[var(--muted)]">{row.enrolledAt ? formatDate(row.enrolledAt, data.summary.timeZone) : "—"}</td>{teacherView && <td className="px-3 py-4 text-right">{row.id && row.status === "ACTIVE" && <RemoveStudentButton classId={data.classId} enrollmentId={row.id} studentName={row.student.name} onResult={setMessage} />}</td>}</tr>)}</tbody></table></div><Dialog open={open} onClose={() => setOpen(false)} title="Add a student"><form onSubmit={addStudent} className="space-y-5"><label className="block text-sm font-semibold">Full name<input value={name} onChange={(event) => setName(event.target.value)} required className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label><label className="block text-sm font-semibold">Email<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label><label className="block text-sm font-semibold">Temporary password<input value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label><div className="flex justify-end gap-2"><button type="button" onClick={() => setOpen(false)} className="h-10 rounded-xl border px-4 text-sm font-semibold">Cancel</button><button disabled={pending} className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white">{pending ? "Adding…" : "Add student"}</button></div></form></Dialog></section>;
}

function RemoveStudentButton({ classId, enrollmentId, studentName, onResult }: { classId: string; enrollmentId: string; studentName: string; onResult: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function remove() {
    setPending(true);
    const response = await fetch(`/api/classes/${classId}/enrollments/${enrollmentId}`, { method: "DELETE" });
    setPending(false);
    if (!response.ok) { onResult(`${studentName} could not be removed from the class.`); return; }
    onResult(`${studentName} was removed from the class.`);
    router.refresh();
  }
  return <><button type="button" disabled={pending} onClick={() => setOpen(true)} className="inline-flex h-9 items-center rounded-lg border px-3 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--surface-muted)] disabled:opacity-50"><Trash2 className="me-1.5 size-3.5" />{pending ? "Removing…" : "Remove"}</button><ConfirmationDialog open={open} onOpenChange={setOpen} title={`Remove ${studentName}?`} description="The student will lose access to this class. Existing attendance history will be retained." confirmLabel="Remove student" onConfirm={() => void remove()} /></>;
}

function schedulePayload(mode: "count" | "total", startDate: string, weekdays: number[], localStartTime: string, durationMinutes: string, sessionCount: string, totalTeachingMinutes: string, entracteCount: string, titlePrefix: string) { const common = { startDate, weekdays, localStartTime, entracteCount: Number(entracteCount), titlePrefix }; return mode === "count" ? { mode, ...common, durationMinutes: Number(durationMinutes), sessionCount: Number(sessionCount) } : { mode, ...common, totalTeachingMinutes: Number(totalTeachingMinutes), sessionDurationMinutes: Number(durationMinutes) }; }

const GRADE_MAX = 100;

function Grades({ data }: { data: WorkspaceData }) {
  const [rows, setRows] = useState(() => data.grades.items.map((item) => ({ ...item, grade: item.finalGrade === null ? "" : String(item.finalGrade), release: Boolean(item.gradeReleasedAt) })));
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();

  if (data.student) {
    const own = data.grades.items[0];
    return <section className="mt-8 rounded-2xl border bg-[var(--surface)] p-5"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">Final grade</p>{own ? <><p className="mt-3 text-5xl font-semibold">{formatGrade(own.finalGrade)}<span className="ms-2 text-lg text-[var(--muted)]">/ {GRADE_MAX}</span></p><p className="mt-2 text-sm text-[var(--muted)]">Released {own.gradeReleasedAt ? formatDate(own.gradeReleasedAt, data.summary.timeZone) : "—"}</p></> : <p className="mt-3 text-sm text-[var(--muted)]">No final grade has been released for you yet.</p>}</section>;
  }

  const activeRows = rows.filter((row) => row.status === "ACTIVE");
  const locked = data.summary.status === "ARCHIVED";
  function update(enrollmentId: string, patch: Partial<{ grade: string; release: boolean }>) { setRows((current) => current.map((row) => row.enrollmentId === enrollmentId ? { ...row, ...patch } : row)); }
  async function save(next?: { releaseAll?: boolean }) {
    setPending(true); setMessage("Saving…");
    const records = next?.releaseAll === undefined ? activeRows.map((row) => ({ enrollmentId: row.enrollmentId, finalGrade: row.grade.trim() === "" ? null : Number(row.grade), release: row.release })) : undefined;
    const response = await fetch(`/api/classes/${data.classId}/grades`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records, releaseAll: next?.releaseAll }) });
    const result = await response.json().catch(() => ({})) as { error?: string };
    setPending(false);
    if (!response.ok) { setMessage(result.error ?? "Grades could not be saved."); return; }
    if (next?.releaseAll !== undefined) setRows((current) => current.map((row) => row.grade.trim() === "" ? row : { ...row, release: next.releaseAll! }));
    setMessage(next?.releaseAll === true ? "All grades released." : next?.releaseAll === false ? "All grades hidden." : "Grades saved.");
    router.refresh();
  }
  return <section className="mt-8 rounded-2xl border bg-[var(--surface)] p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">Gradebook</p><h2 className="mt-1 text-xl font-semibold">Final grades</h2><p className="mt-1 text-sm text-[var(--muted)]">Scale 0–{GRADE_MAX}. Students only see a grade after it is released.{locked ? " This class is archived, so grades are read-only." : ""}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => void save()} disabled={pending || locked || activeRows.length === 0} className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Saving…" : "Save grades"}</button><button type="button" onClick={() => void save({ releaseAll: true })} disabled={pending || locked} className="h-10 rounded-xl border px-4 text-sm font-semibold disabled:opacity-50">Release all</button><button type="button" onClick={() => void save({ releaseAll: false })} disabled={pending || locked} className="h-10 rounded-xl border px-4 text-sm font-semibold disabled:opacity-50">Hide all</button></div></div>{message && <p role="status" className="mt-4 rounded-xl border px-4 py-3 text-sm text-[var(--muted)]">{message}</p>}<div className="mt-5 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="border-b text-xs uppercase tracking-[.12em] text-[var(--muted)]"><tr><th className="px-3 py-3">Student</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Final grade (0–{GRADE_MAX})</th><th className="px-3 py-3">Visible to student</th><th className="px-3 py-3">Last saved</th></tr></thead><tbody>{activeRows.map((row) => <tr key={row.enrollmentId} className="border-b last:border-0"><td className="px-3 py-4 font-semibold">{row.student.name}</td><td className="px-3 py-4"><StatusBadge tone="success">{row.status}</StatusBadge></td><td className="px-3 py-4"><input aria-label={`Final grade for ${row.student.name}`} type="number" min={0} max={GRADE_MAX} step="0.25" inputMode="decimal" value={row.grade} onChange={(event) => update(row.enrollmentId, { grade: event.target.value })} placeholder="—" disabled={locked} className="h-9 w-24 rounded-lg border bg-transparent px-2 text-sm disabled:opacity-50" /></td><td className="px-3 py-4"><label className="inline-flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={row.release} disabled={locked || row.grade.trim() === ""} onChange={(event) => update(row.enrollmentId, { release: event.target.checked })} aria-label={`Release grade for ${row.student.name}`} className="size-4 accent-[var(--accent)]" />Released</label></td><td className="px-3 py-4 text-xs text-[var(--muted)]">{row.gradedAt ? formatDate(row.gradedAt, data.summary.timeZone) : "—"}</td></tr>)}</tbody></table></div>{activeRows.length === 0 && <p className="mt-5 rounded-xl border border-dashed p-8 text-center text-sm text-[var(--muted)]">No active students to grade.</p>}</section>;
}

function Certificates({ data }: { data: WorkspaceData }) {
  const [message, setMessage] = useState("");
  if (data.student) {
    const own = data.certificates.items[0];
    return <section className="mt-8 rounded-2xl border bg-[var(--surface)] p-5"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">Certificate</p>{own ? <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"><div className="flex min-w-0 items-center gap-3"><Award className="size-8 shrink-0 text-[var(--accent)]" /><div className="min-w-0"><p className="truncate font-semibold">{own.fileName}</p><p className="mt-1 text-xs text-[var(--muted)]">{formatBytes(own.size)} · Issued {formatDate(own.createdAt, data.summary.timeZone)}</p></div></div><a href={certificateUrl(data.classId, own.enrollmentId)} target="_blank" rel="noreferrer" className="inline-flex h-10 shrink-0 items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"><Download className="me-2 size-4" />Download</a></div> : <p className="mt-3 text-sm text-[var(--muted)]">No certificate has been issued for you yet.</p>}</section>;
  }
  const activeRows = data.roster.filter((row) => row.id && row.status === "ACTIVE");
  const byEnrollment = new Map(data.certificates.items.map((item) => [item.enrollmentId, item]));
  return <section className="mt-8 rounded-2xl border bg-[var(--surface)] p-5"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">Certificates</p><h2 className="mt-1 text-xl font-semibold">Student certificates</h2><p className="mt-1 text-sm text-[var(--muted)]">Upload one PDF or image per student. Students can download their own certificate immediately.</p></div>{message && <p role="status" className="mt-4 rounded-xl border px-4 py-3 text-sm text-[var(--muted)]">{message}</p>}<div className="mt-5 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b text-xs uppercase tracking-[.12em] text-[var(--muted)]"><tr><th className="px-3 py-3">Student</th><th className="px-3 py-3">Certificate</th><th className="px-3 py-3">Issued</th><th className="px-3 py-3 text-right">Actions</th></tr></thead><tbody>{activeRows.map((row) => { const certificate = byEnrollment.get(row.id!); return <tr key={row.id} className="border-b last:border-0"><td className="px-3 py-4 font-semibold">{row.student.name}</td><td className="px-3 py-4">{certificate ? <span className="inline-flex items-center gap-2"><Award className="size-4 shrink-0 text-[var(--accent)]" />{certificate.fileName}<span className="text-xs text-[var(--muted)]">({formatBytes(certificate.size)})</span></span> : <span className="text-[var(--muted)]">Not issued</span>}</td><td className="px-3 py-4 text-[var(--muted)]">{certificate ? formatDate(certificate.createdAt, data.summary.timeZone) : "—"}</td><td className="px-3 py-4 text-right"><div className="flex flex-wrap justify-end gap-2">{certificate && <a href={certificateUrl(data.classId, certificate.enrollmentId)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-lg border px-3 text-xs font-semibold"><Download className="me-1.5 size-3.5" />Download</a>}<CertificateUploadButton classId={data.classId} enrollmentId={row.id!} studentName={row.student.name} existing={Boolean(certificate)} onResult={setMessage} />{certificate && <RemoveCertificateButton classId={data.classId} enrollmentId={certificate.enrollmentId} studentName={row.student.name} onResult={setMessage} />}</div></td></tr>; })}</tbody></table></div>{activeRows.length === 0 && <p className="mt-5 rounded-xl border border-dashed p-8 text-center text-sm text-[var(--muted)]">No active students to issue certificates to.</p>}</section>;
}

function CertificateUploadButton({ classId, enrollmentId, studentName, existing, onResult }: { classId: string; enrollmentId: string; studentName: string; existing: boolean; onResult: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setPending(true); setError("");
    const body = new FormData(); body.set("file", file);
    const response = await fetch(certificateUrl(classId, enrollmentId), { method: "POST", body });
    const result = await response.json().catch(() => ({})) as { error?: string };
    setPending(false);
    if (!response.ok) { setError(result.error ?? "Certificate could not be uploaded."); return; }
    setOpen(false); setFile(null); onResult(`Certificate ${existing ? "replaced" : "uploaded"} for ${studentName}.`); router.refresh();
  }
  return <><button type="button" onClick={() => { setOpen(true); setError(""); }} className="inline-flex h-9 items-center rounded-lg border px-3 text-xs font-semibold"><Upload className="me-1.5 size-3.5" />{existing ? "Replace" : "Upload"}</button><Dialog open={open} onClose={() => setOpen(false)} title={`${existing ? "Replace" : "Upload"} certificate for ${studentName}`}><form onSubmit={upload} className="space-y-5"><label className="block text-sm font-semibold">Certificate file<input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} required className="mt-2 block w-full text-sm font-normal" /></label><p className="text-xs text-[var(--muted)]">PDF, PNG, JPEG, or WebP · up to 4 MB.</p>{error && <p role="alert" className="rounded-xl border px-4 py-3 text-sm text-[var(--danger)]">{error}</p>}<div className="flex justify-end gap-2"><button type="button" onClick={() => setOpen(false)} className="h-10 rounded-xl border px-4 text-sm font-semibold">Cancel</button><button disabled={pending || !file} className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Uploading…" : existing ? "Replace certificate" : "Upload certificate"}</button></div></form></Dialog></>;
}

function RemoveCertificateButton({ classId, enrollmentId, studentName, onResult }: { classId: string; enrollmentId: string; studentName: string; onResult: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function remove() {
    setPending(true);
    const response = await fetch(certificateUrl(classId, enrollmentId), { method: "DELETE" });
    setPending(false);
    if (!response.ok) { onResult(`Certificate for ${studentName} could not be removed.`); return; }
    onResult(`Certificate for ${studentName} was removed.`); router.refresh();
  }
  return <><button type="button" disabled={pending} onClick={() => setOpen(true)} className="inline-flex h-9 items-center rounded-lg border px-3 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--surface-muted)] disabled:opacity-50"><Trash2 className="me-1.5 size-3.5" />{pending ? "Removing…" : "Remove"}</button><ConfirmationDialog open={open} onOpenChange={setOpen} title={`Remove certificate for ${studentName}?`} description="The student will no longer be able to download this certificate." confirmLabel="Remove certificate" onConfirm={() => void remove()} /></>;
}

function certificateUrl(classId: string, enrollmentId: string) { return `/api/classes/${classId}/enrollments/${enrollmentId}/certificate`; }
function formatBytes(bytes: number) { if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`; return `${(bytes / 1024 / 1024).toFixed(1)} MB`; }

function Sessions({ data }: { data: WorkspaceData }) { const [open, setOpen] = useState(false); const [regenerate, setRegenerate] = useState(false); const [mode, setMode] = useState<"count" | "total">("count"); const [preview, setPreview] = useState<Array<{ title: string; localStart: string; durationMinutes: number; partial: boolean }>>([]); const [message, setMessage] = useState(""); const [pending, setPending] = useState(false); const router = useRouter(); const [startDate, setStartDate] = useState(""); const [localStartTime, setLocalStartTime] = useState("09:00"); const [durationMinutes, setDurationMinutes] = useState("60"); const [sessionCount, setSessionCount] = useState("8"); const [totalTeachingMinutes, setTotalTeachingMinutes] = useState("480"); const [entracteCount, setEntracteCount] = useState("0"); const [titlePrefix, setTitlePrefix] = useState("Session"); const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]); const payload = () => schedulePayload(mode, startDate, weekdays, localStartTime, durationMinutes, sessionCount, totalTeachingMinutes, entracteCount, titlePrefix); const todayKey = zonedDayKey(new Date().toISOString(), data.summary.timeZone); const focusSession = data.sessions.find((item) => item.status !== "CANCELLED" && zonedDayKey(item.startsAt, data.summary.timeZone) === todayKey && new Date(item.endsAt) >= new Date()) ?? data.sessions.find((item) => item.status !== "CANCELLED" && new Date(item.startsAt) >= new Date()); const focusId = focusSession?.id; useEffect(() => { if (focusId) document.getElementById(`session-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [focusId]);
  async function previewSchedule() { setPending(true); setMessage(""); const response = await fetch(`/api/classes/${data.classId}/sessions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ generate: true, preview: true, input: payload() }) }); const result = await response.json().catch(() => ({})) as { items?: typeof preview; error?: string }; setPending(false); if (!response.ok) { setPreview([]); setMessage(result.error ?? "Schedule is invalid."); return; } setPreview(result.items ?? []); }
  async function saveSchedule() { setPending(true); const response = await fetch(`/api/classes/${data.classId}/sessions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ generate: true, regenerate, input: payload() }) }); const result = await response.json().catch(() => ({})) as { error?: string; repeated?: boolean; removed?: number }; setPending(false); if (!response.ok) { setMessage(result.error ?? "Schedule could not be saved."); return; } setMessage(regenerate ? `Schedule regenerated. Removed ${result.removed ?? 0} previous sessions.` : result.repeated ? "These sessions already exist." : "Sessions generated."); setOpen(false); setPreview([]); router.refresh(); }
  function openSchedule(replace: boolean) { setRegenerate(replace); setMessage(""); setOpen(true); }
  function toggle(day: number) { setWeekdays((current) => current.includes(day) ? current.filter((item) => item !== day) : [...current, day].sort()); }
  return <section className="mt-8 rounded-2xl border bg-[var(--surface)] p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[var(--accent)]">Class timeline</p><h2 className="mt-1 text-xl font-semibold">{data.sessions.length} sessions</h2><p className="mt-1 text-sm text-[var(--muted)]">Timezone: {data.summary.timeZone}</p></div>{!data.student && <div className="flex flex-wrap gap-2"><CreateSession data={data} /><button onClick={() => openSchedule(false)} className="inline-flex h-10 items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"><Plus className="me-2 size-4" />Generate schedule</button><button onClick={() => openSchedule(true)} className="inline-flex h-10 items-center rounded-xl border px-4 text-sm font-semibold"><RefreshCw className="me-2 size-4" />Regenerate</button></div>}</div>{message && <p role="status" className="mt-4 rounded-xl border px-4 py-3 text-sm text-[var(--muted)]">{message}</p>}<div className="mt-5 space-y-3">{data.sessions.length ? data.sessions.map((session) => <div id={`session-${session.id}`} key={session.id} className={`rounded-xl border p-4 transition-shadow ${focusId === session.id ? "ring-2 ring-[var(--accent)] shadow-lg" : ""}`}><div className="grid gap-3 sm:grid-cols-[52px_1fr_auto] sm:items-center"><span className="text-sm font-semibold text-[var(--accent)]">{String(session.sequence).padStart(2, "0")}</span><div><p className="font-semibold">{session.title}{zonedDayKey(session.startsAt, data.summary.timeZone) === todayKey ? <span className="ms-2 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent)]">Today</span> : focusId === session.id ? <span className="ms-2 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--muted)]">Next</span> : null}</p><p className="mt-1 text-xs text-[var(--muted)]">{formatWeekday(session.startsAt, data.summary.timeZone)} · {formatDate(session.startsAt, data.summary.timeZone)} · {formatTime(session.startsAt, data.summary.timeZone)}–{formatTime(session.endsAt, data.summary.timeZone)} · {minutes(session)} minutes · {session.entracteCount} Entracte</p>{session.status === "CANCELLED" && <p className="mt-1 text-xs text-red-700">Cancellation reason: {session.cancellationReason ?? "—"}</p>}</div><div className="flex flex-wrap items-center justify-end gap-2 sm:col-start-3"><SessionFilesDialogButton data={data} session={session} />{!data.student && <EditSession data={data} session={session} />}<SessionStatusControl key={`${session.id}-${session.status}-${session.cancellationReason ?? ""}`} data={data} session={session} /></div></div><AttendancePanel data={data} session={session} /></div>) : <p className="rounded-xl border border-dashed p-8 text-center text-sm text-[var(--muted)]">No sessions have been created.</p>}</div><Dialog open={open} onClose={() => setOpen(false)} title={regenerate ? "Regenerate class schedule" : "Generate class schedule"}><div className="space-y-5">{regenerate && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Regeneration permanently deletes every existing session and its attendance records, then creates the new schedule. This cannot be undone.</p>}<div className="grid grid-cols-2 rounded-xl border p-1"><button onClick={() => setMode("count")} className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === "count" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"}`}>Number of sessions</button><button onClick={() => setMode("total")} className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === "total" ? "bg-[var(--accent)] text-white" : "text-[var(--muted)]"}`}>Total teaching time</button></div><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Start date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label><label className="text-sm font-semibold">Local start time<input type="time" value={localStartTime} onChange={(event) => setLocalStartTime(event.target.value)} className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label><label className="text-sm font-semibold">Session minutes<input type="number" value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label><label className="text-sm font-semibold">Entracte count<input type="number" min="0" max="20" value={entracteCount} onChange={(event) => setEntracteCount(event.target.value)} className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label>{mode === "count" ? <label className="text-sm font-semibold">Session count<input type="number" value={sessionCount} onChange={(event) => setSessionCount(event.target.value)} className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label> : <label className="text-sm font-semibold">Total minutes<input type="number" value={totalTeachingMinutes} onChange={(event) => setTotalTeachingMinutes(event.target.value)} className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3 font-normal" /></label>}</div><fieldset><legend className="text-sm font-semibold">Teaching days</legend><div className="mt-2 grid grid-cols-7 gap-1">{[[0, "Sun"], [1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"]].map(([day, label]) => <button type="button" key={day} onClick={() => toggle(Number(day))} className={`rounded-lg border px-1 py-2 text-xs font-semibold ${weekdays.includes(Number(day)) ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)]"}`}>{label}</button>)}</div></fieldset><button onClick={previewSchedule} disabled={pending || !startDate || weekdays.length === 0} className="h-10 rounded-xl border px-4 text-sm font-semibold">{pending ? "Calculating…" : "Preview schedule"}</button>{preview.length > 0 && <div className="overflow-hidden rounded-xl border"><div className="border-b px-4 py-3 text-sm font-semibold">Preview · {preview.length} sessions · {entracteCount} Entracte each</div><div className="max-h-52 overflow-y-auto">{preview.map((item) => <div key={item.localStart} className="flex justify-between gap-2 border-b px-4 py-2 text-sm"><span>{item.title}</span><span className="text-xs text-[var(--muted)]">{formatWeekday(zonedInputToInstant(item.localStart, data.summary.timeZone).toISOString(), data.summary.timeZone)} · {item.localStart.replace("T", " ")} · {item.durationMinutes} min{item.partial ? " · shorter final" : ""}</span></div>)}</div><div className="flex justify-end p-3"><button onClick={() => { if (!regenerate || window.confirm("Regenerate will permanently delete all existing sessions and attendance records. Continue?")) void saveSchedule(); }} disabled={pending} className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white">{pending ? "Saving…" : regenerate ? "Regenerate sessions" : "Create sessions"}</button></div></div>}</div></Dialog></section>;
}

function CreateSession({ data }: { data: WorkspaceData }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    let startsAt: string; let endsAt: string;
    try {
      startsAt = zonedInputToInstant(String(form.get("startsAt")), data.summary.timeZone).toISOString();
      endsAt = zonedInputToInstant(String(form.get("endsAt")), data.summary.timeZone).toISOString();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Enter valid session times."); return; }
    setPending(true); setMessage("");
    try {
      const response = await fetch(`/api/classes/${data.classId}/sessions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: form.get("title"), startsAt, endsAt, notes: form.get("notes") || null, entracteCount: Number(form.get("entracteCount")) }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Session could not be created.");
      setOpen(false); setMessage(""); router.refresh();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Session could not be created."); }
    finally { setPending(false); }
  }
  function close() { if (!pending) { setOpen(false); setMessage(""); } }
  return <><button onClick={() => setOpen(true)} className="inline-flex h-10 items-center rounded-xl border px-4 text-sm font-semibold"><CalendarPlus className="me-2 size-4" />Add session</button><Dialog open={open} onClose={close} title="Add a session"><form onSubmit={create} className="space-y-4"><label className="block text-sm font-semibold">Title<input name="title" defaultValue="Session" required maxLength={200} className="mt-2 h-10 w-full rounded-lg border bg-transparent px-3 font-normal" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Starts<input name="startsAt" type="datetime-local" required className="mt-2 h-10 w-full rounded-lg border bg-transparent px-2 font-normal" /></label><label className="text-sm font-semibold">Ends<input name="endsAt" type="datetime-local" required className="mt-2 h-10 w-full rounded-lg border bg-transparent px-2 font-normal" /></label></div><p className="text-xs text-[var(--muted)]">Times use the class timezone: {data.summary.timeZone}.</p><label className="block text-sm font-semibold">Entracte count<input name="entracteCount" type="number" min="0" max="20" defaultValue={0} className="mt-2 h-10 w-full rounded-lg border bg-transparent px-3 font-normal" /></label><label className="block text-sm font-semibold">Notes<textarea name="notes" rows={3} className="mt-2 w-full rounded-lg border bg-transparent p-3 font-normal" /></label>{message && <p role="alert" className="text-sm text-[var(--danger)]">{message}</p>}<div className="flex justify-end gap-2 border-t pt-4"><button type="button" onClick={close} disabled={pending} className="h-10 rounded-xl border px-4 text-sm font-semibold">Cancel</button><button disabled={pending} className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white">{pending ? "Creating…" : "Create session"}</button></div></form></Dialog></>;
}

function EditSession({ data, session }: { data: WorkspaceData; session: WorkspaceData["sessions"][number] }) { const [open, setOpen] = useState(false); const [message, setMessage] = useState(""); const router = useRouter(); async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); let startsAt: string; let endsAt: string; try { startsAt = zonedInputToInstant(String(form.get("startsAt")), data.summary.timeZone).toISOString(); endsAt = zonedInputToInstant(String(form.get("endsAt")), data.summary.timeZone).toISOString(); } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Enter valid session times."); return; } const response = await fetch(`/api/classes/${data.classId}/sessions/${session.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: form.get("title"), startsAt, endsAt, notes: form.get("notes"), entracteCount: Number(form.get("entracteCount")) }) }); setMessage(response.ok ? "Saved." : "Could not save."); if (response.ok) { setOpen(false); router.refresh(); } } const start = instantToZonedInput(session.startsAt, data.summary.timeZone); const end = instantToZonedInput(session.endsAt, data.summary.timeZone); return <><button onClick={() => setOpen(true)} aria-label={`Edit ${session.title}`} className="inline-flex h-9 items-center rounded-lg border px-2 text-xs font-semibold"><Pencil className="me-1 size-3" />Edit</button><Dialog open={open} onClose={() => setOpen(false)} title={`Edit ${session.title}`}><form onSubmit={save} className="space-y-4"><label className="block text-sm font-semibold">Title<input name="title" defaultValue={session.title} required className="mt-2 h-10 w-full rounded-lg border bg-transparent px-3 font-normal" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Starts<input name="startsAt" type="datetime-local" defaultValue={start} required className="mt-2 h-10 w-full rounded-lg border bg-transparent px-2 font-normal" /></label><label className="text-sm font-semibold">Ends<input name="endsAt" type="datetime-local" defaultValue={end} required className="mt-2 h-10 w-full rounded-lg border bg-transparent px-2 font-normal" /></label></div><p className="text-xs text-[var(--muted)]">Times use the class timezone: {data.summary.timeZone}.</p><label className="block text-sm font-semibold">Entracte count<input name="entracteCount" type="number" min="0" max="20" defaultValue={session.entracteCount} className="mt-2 h-10 w-full rounded-lg border bg-transparent px-3 font-normal" /></label><label className="block text-sm font-semibold">Notes<textarea name="notes" defaultValue={session.notes ?? ""} rows={3} className="mt-2 w-full rounded-lg border bg-transparent p-3 font-normal" /></label><button className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white">Save changes</button>{message && <p role="status" className="text-sm text-[var(--muted)]">{message}</p>}</form></Dialog></>; }

function SessionStatusControl({ data, session }: { data: WorkspaceData; session: WorkspaceData["sessions"][number] }) { const [status, setStatus] = useState(session.status); const [reason, setReason] = useState(session.cancellationReason ?? ""); const [feedback, setFeedback] = useState(""); async function change(value: string) { if (value === "CANCELLED" && !reason.trim()) { setStatus(value); setFeedback("Enter a cancellation reason."); return; } const previous = status; setStatus(value); setFeedback("Saving…"); const response = await fetch(`/api/classes/${data.classId}/sessions/${session.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: value, cancellationReason: value === "CANCELLED" ? reason : null }) }); const result = await response.json().catch(() => ({})) as { error?: string }; if (!response.ok) { setStatus(previous); setFeedback(result.error ?? "Could not save"); } else setFeedback("Saved"); } if (data.student) return <StatusBadge tone={session.status === "CANCELLED" ? "danger" : session.status === "COMPLETED" ? "success" : "neutral"}>{session.status}</StatusBadge>; return <div className="flex flex-wrap items-center justify-end gap-2"><label className="sr-only" htmlFor={`status-${session.id}`}>Session status</label><select id={`status-${session.id}`} value={status} onChange={(event) => void change(event.target.value)} className="h-9 rounded-full border bg-[var(--surface)] px-3 text-xs font-bold"><option value="DRAFT">Scheduled</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select>{status === "CANCELLED" && <input value={reason} onChange={(event) => setReason(event.target.value)} onBlur={() => { if (reason.trim()) void change("CANCELLED"); }} placeholder="Cancellation reason" className="h-9 w-44 rounded-lg border bg-transparent px-2 text-xs" />}<span role="status" className="max-w-56 text-xs text-[var(--muted)]">{feedback}</span></div>; }

function AttendancePanel({ data, session }: { data: WorkspaceData; session: WorkspaceData["sessions"][number] }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  const saveQueue = useRef(Promise.resolve());
  const segmentCount = session.entracteCount + 1;
  const segments = Array.from({ length: segmentCount }, (_, index) => index + 1);
  const [records, setRecords] = useState(() => data.roster.filter((row) => row.id && row.status === "ACTIVE").flatMap((row) => segments.map((segmentNumber) => {
    const found = session.attendance.find((item) => item.enrollmentId === row.id && item.moment === "SEGMENT" && item.segmentNumber === segmentNumber)
      ?? (segmentNumber === 1 ? session.attendance.find((item) => item.enrollmentId === row.id && item.moment === "SESSION" && item.segmentNumber === 0) : undefined);
    return { enrollmentId: row.id!, status: found?.status ?? "ABSENT", privateNote: found?.privateNote ?? "", moment: "SEGMENT", segmentNumber };
  })));
  if (data.student) return <div className="mt-4 border-t pt-3"><button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex w-full items-center justify-between rounded-lg px-1 py-2 text-left text-sm font-semibold text-[var(--accent)]"><span>{open ? "Hide class attendance" : "View class attendance"}</span><ChevronDown aria-hidden="true" className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} /></button>{open && <div className="mt-2 overflow-x-auto rounded-xl border"><table className="min-w-full text-sm"><thead className="bg-[var(--surface-muted)] text-xs uppercase tracking-[.08em] text-[var(--muted)]"><tr><th className="px-3 py-3 text-left">Student</th>{segments.map((segmentNumber) => <th key={segmentNumber} className="px-3 py-3 text-center">{session.entracteCount === 0 ? "Session" : `Part ${segmentNumber}`}</th>)}</tr></thead><tbody>{data.roster.filter((row) => row.id && row.status === "ACTIVE").map((row) => <tr key={row.id} className="border-t"><td className="whitespace-nowrap px-3 py-3 font-medium">{row.student.name}</td>{segments.map((segmentNumber) => { const record = session.attendance.find((item) => item.enrollmentId === row.id && ((item.moment === "SEGMENT" && item.segmentNumber === segmentNumber) || (segmentNumber === 1 && item.moment === "SESSION" && item.segmentNumber === 0))); return <td key={segmentNumber} className="px-3 py-3 text-center"><StatusBadge tone={record?.status === "PRESENT" ? "success" : record?.status === "ABSENT" ? "danger" : "neutral"}>{record?.status ?? "NOT RECORDED"}</StatusBadge></td>; })}</tr>)}</tbody></table></div>}</div>;
  function update(enrollmentId: string, segmentNumber: number, value: boolean) { const nextRecords = records.map((record) => record.enrollmentId === enrollmentId && record.segmentNumber === segmentNumber ? { ...record, status: value ? "PRESENT" : "ABSENT" } : record); setRecords(nextRecords); saveQueue.current = saveQueue.current.then(() => save(nextRecords)).catch(() => undefined); }
  async function save(nextRecords = records) { setMessage("Saving…"); const response = await fetch(`/api/classes/${data.classId}/sessions/${session.id}/attendance`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records: nextRecords }) }); setMessage(response.ok ? "Attendance saved." : "Attendance could not be saved."); if (response.ok) router.refresh(); }
  return <div className="mt-4 border-t pt-3"><button onClick={() => setOpen((value) => !value)} className="text-sm font-semibold text-[var(--accent)]">{open ? "Hide attendance" : "Record attendance"}</button>{open && <div className="mt-3 overflow-x-auto rounded-xl border"><table className="min-w-full text-sm"><thead className="bg-[var(--surface-muted)] text-xs uppercase tracking-[.08em] text-[var(--muted)]"><tr><th className="px-3 py-3 text-left">Student</th>{session.entracteCount === 0 ? <th className="px-3 py-3 text-center">Session</th> : Array.from({ length: session.entracteCount }, (_, index) => <Fragment key={`header-${index + 1}`}><th className="px-3 py-3 text-center">Before E{index + 1}</th><th className="px-3 py-3 text-center">After E{index + 1}</th></Fragment>)}<th className="px-3 py-3 text-left">Private note</th></tr></thead><tbody>{data.roster.filter((row) => row.id && row.status === "ACTIVE").map((row) => <tr key={row.id} className="border-t"><td className="whitespace-nowrap px-3 py-3 font-medium">{row.student.name}</td>{session.entracteCount === 0 ? <AttendanceCheckbox checked={records.find((record) => record.enrollmentId === row.id && record.segmentNumber === 1)?.status === "PRESENT"} onChange={(checked) => update(row.id!, 1, checked)} label={`Mark ${row.student.name} present`} /> : Array.from({ length: session.entracteCount }, (_, index) => <Fragment key={`cells-${row.id}-${index + 1}`}><AttendanceCheckbox checked={records.find((record) => record.enrollmentId === row.id && record.segmentNumber === index + 1)?.status === "PRESENT"} onChange={(checked) => update(row.id!, index + 1, checked)} label={`Mark ${row.student.name} present before Entracte ${index + 1}`} /><AttendanceCheckbox checked={records.find((record) => record.enrollmentId === row.id && record.segmentNumber === index + 2)?.status === "PRESENT"} onChange={(checked) => update(row.id!, index + 2, checked)} label={`Mark ${row.student.name} present after Entracte ${index + 1}`} /></Fragment>)}<td className="min-w-48 px-3 py-2"><input value={records.find((record) => record.enrollmentId === row.id && record.segmentNumber === 1)?.privateNote ?? ""} onChange={(event) => setRecords((current) => current.map((record) => record.enrollmentId === row.id && record.segmentNumber === 1 ? { ...record, privateNote: event.target.value } : record))} placeholder="Private note" className="h-9 w-full rounded-lg border bg-transparent px-2 text-xs" /></td></tr>)}</tbody></table><div className="border-t p-3"><p role="status" className="text-sm text-[var(--muted)]">{message}</p></div></div>}</div>;
}

function AttendanceCheckbox({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return <td className="px-3 py-3 text-center"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} aria-label={label} className="size-5 accent-[var(--accent)]" /></td>;
}
function EditClass({ data }: { data: WorkspaceData }) { const [open, setOpen] = useState(false); const [message, setMessage] = useState(""); const router = useRouter(); async function save(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); const response = await fetch(data.admin ? `/api/admin/classes/${data.classId}` : `/api/classes/${data.classId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: form.get("title"), description: form.get("description"), timeZone: form.get("timeZone"), status: form.get("status"), ...(data.admin && form.get("departmentId") ? { departmentId: form.get("departmentId") } : {}) }) }); setMessage(response.ok ? "Class updated." : "Class could not be updated."); if (response.ok) { setOpen(false); router.refresh(); } } return <section className="rounded-2xl border bg-[var(--surface)] p-5"><button onClick={() => setOpen((value) => !value)} className="inline-flex items-center text-sm font-semibold text-[var(--accent)]"><Pencil className="me-2 size-4" />Edit class</button>{open && <form onSubmit={save} className="mt-4 space-y-3"><input name="title" defaultValue={data.summary.title} required className="h-10 w-full rounded-xl border bg-transparent px-3 text-sm" /><textarea name="description" defaultValue={data.summary.description ?? ""} className="w-full rounded-xl border bg-transparent p-3 text-sm" rows={3} />{data.admin && data.departments.length > 0 && <label className="block text-sm font-semibold">Department<select name="departmentId" defaultValue={data.summary.department?.id ?? data.departments[0]?.id} className="mt-2 h-10 w-full rounded-xl border bg-transparent px-3 text-sm">{data.departments.map((department) => <option key={department.id} value={department.id}>{department.name} ({department.code})</option>)}</select></label>}<input name="timeZone" defaultValue={data.summary.timeZone} required className="h-10 w-full rounded-xl border bg-transparent px-3 text-sm" /><label className="block text-sm font-semibold">Class status<select name="status" defaultValue={data.summary.status} className="mt-2 h-10 w-full rounded-xl border bg-transparent px-3 text-sm"><option value="DRAFT">Draft</option><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option></select></label><button className="h-10 rounded-xl bg-[var(--accent)] px-3 text-sm font-semibold text-white">Save changes</button>{message && <p className="text-sm text-[var(--muted)]">{message}</p>}</form>}</section>; }
function minutes(session: { startsAt: string; endsAt: string }) { return Math.round((new Date(session.endsAt).getTime() - new Date(session.startsAt).getTime()) / 60000); }
function formatDate(value: string, timeZone: string) { const parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value)); const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])); return `${values.year}/${values.month}/${values.day}`; }
function formatWeekday(value: string, timeZone: string) { return new Intl.DateTimeFormat("fa-IR", { timeZone, weekday: "long" }).format(new Date(value)); }
function formatTime(value: string, timeZone: string) { return new Intl.DateTimeFormat("fa-IR", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value)); }
function zonedDayKey(value: string, timeZone: string) { return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value)); }
function formatGrade(value: number | null) { if (value === null) return "—"; return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""); }

const SESSION_FILE_MAX_BYTES = 50 * 1024 * 1024;

function isPreviewableMime(mimeType: string) { return ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"].includes(mimeType); }
function sessionFileUrl(classId: string, sessionId: string, fileId: string) { return `/api/classes/${classId}/sessions/${sessionId}/files/${fileId}`; }
function uploadFilePath(file: File) { const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath; return relative && relative.length > 0 ? relative : file.name; }

function SessionFilesDialogButton({ data, session }: { data: WorkspaceData; session: WorkspaceData["sessions"][number] }) {
  const [open, setOpen] = useState(false);
  const count = session.files.length;
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`${data.student ? "View" : "Manage"} files for ${session.title}`} className="inline-flex h-9 items-center rounded-lg border px-2.5 text-xs font-semibold"><Paperclip className="me-1 size-3.5" />Files{count > 0 ? ` (${count})` : ""}</button>
    <Dialog open={open} onClose={() => setOpen(false)} title={`${data.student ? "Files" : "Manage files"} · ${session.title}`} wide><SessionFilesPanel data={data} session={session} embedded /></Dialog>
  </>;
}

function SessionFilesPanel({ data, session, embedded = false }: { data: WorkspaceData; session: WorkspaceData["sessions"][number]; embedded?: boolean }) {
  const [message, setMessage] = useState("");
  const lockedClass = data.summary.status === "ARCHIVED";
  const files = session.files;
  const batches: SessionFileItem[][] = [];
  const byBatch = new Map<string, SessionFileItem[]>();
  for (const file of files) {
    const list = byBatch.get(file.batchId) ?? [];
    list.push(file);
    byBatch.set(file.batchId, list);
  }
  for (const list of byBatch.values()) batches.push(list);
  batches.sort((a, b) => new Date(b[0]!.batch.createdAt).getTime() - new Date(a[0]!.batch.createdAt).getTime());
  return <div className={embedded ? "" : "mt-4 border-t pt-3"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold text-[var(--muted)]">{embedded ? (files.length > 0 ? `${files.length} file${files.length === 1 ? "" : "s"}` : "No files uploaded") : `Session files${files.length > 0 ? ` · ${files.length}` : ""}`}</p>
      {!data.student && !lockedClass && <SessionFileUploadButton data={data} session={session} onResult={setMessage} />}
    </div>
    {!data.student && lockedClass && <p className="mt-1 text-xs text-[var(--muted)]">This class is archived, so session files are read-only.</p>}
    {message && <p role="status" className="mt-2 rounded-lg border px-3 py-2 text-xs text-[var(--muted)]">{message}</p>}
    {files.length === 0 ? <p className="mt-2 text-xs text-[var(--muted)]">{data.student ? "No files have been shared for this session yet." : "No files have been uploaded for this session yet."}</p> : <div className="mt-3 space-y-3">
      {batches.map((batchFiles) => { const batch = batchFiles[0]!.batch; return <div key={batch.id} className="rounded-xl border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--muted)]">{batchFiles.length} file{batchFiles.length === 1 ? "" : "s"} · Uploaded {formatDate(batch.createdAt, data.summary.timeZone)} · {formatBytes(batch.storedSize)} ZIP</p>
          {!data.student && <a href={`/api/classes/${data.classId}/sessions/${session.id}/files/batches/${batch.id}/archive`} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold"><FileArchive className="me-1.5 size-3.5" />Download ZIP</a>}
        </div>
        <ul className="mt-2 divide-y rounded-lg border">
          {batchFiles.map((file) => <SessionFileRow key={file.id} data={data} session={session} file={file} lockedClass={lockedClass} onResult={setMessage} />)}
        </ul>
      </div>; })}
    </div>}
  </div>;
}

function SessionFileRow({ data, session, file, lockedClass, onResult }: { data: WorkspaceData; session: WorkspaceData["sessions"][number]; file: SessionFileItem; lockedClass: boolean; onResult: (message: string) => void }) {
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const router = useRouter();
  const hidden = !file.visibleToStudents;
  const previewable = isPreviewableMime(file.mimeType);
  const url = sessionFileUrl(data.classId, session.id, file.id);

  async function toggleVisibility() {
    setPending(true);
    const response = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visibleToStudents: !file.visibleToStudents }) });
    const result = await response.json().catch(() => ({})) as { error?: string };
    setPending(false);
    if (!response.ok) { onResult(result.error ?? "Visibility could not be updated."); return; }
    onResult(!file.visibleToStudents ? "File is now visible to students." : "File is now hidden from students.");
    router.refresh();
  }

  async function remove() {
    setPending(true);
    const response = await fetch(url, { method: "DELETE" });
    const result = await response.json().catch(() => ({})) as { error?: string };
    setPending(false);
    if (!response.ok) { onResult(result.error ?? "File could not be deleted."); return; }
    onResult("File deleted.");
    router.refresh();
  }

  return <li className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
    <div className="flex min-w-0 items-center gap-2">
      {data.student && hidden ? <Lock className="size-4 shrink-0 text-[var(--muted)]" aria-hidden="true" /> : <FileText className="size-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
      <div className="min-w-0">
        <p className="truncate font-medium" title={file.relativePath}>{file.relativePath}</p>
        <p className="text-xs text-[var(--muted)]">{formatBytes(file.size)}{!data.student && hidden ? " · Hidden from students" : ""}{!data.student && file.optimized ? " · image optimized" : ""}</p>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {data.student && hidden ? <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--muted)]" title="Hidden by the teacher"><Lock className="size-3" aria-hidden="true" />Locked</span> : <>
        {previewable && <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold">View</a>}
        <a href={`${url}?download=1`} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold"><Download className="me-1 size-3.5" />Download</a>
      </>}
      {!data.student && <>
        <button type="button" disabled={pending || lockedClass} onClick={() => void toggleVisibility()} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold disabled:opacity-50" title={hidden ? "Hidden from students" : "Visible to students"}>{hidden ? <EyeOff className="me-1 size-3.5" /> : <Eye className="me-1 size-3.5" />}{hidden ? "Hidden" : "Visible"}</button>
        <button type="button" disabled={pending || lockedClass} onClick={() => setConfirmOpen(true)} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold text-[var(--danger)] disabled:opacity-50"><Trash2 className="me-1 size-3.5" />Delete</button>
      </>}
    </div>
    {!data.student && <ConfirmationDialog open={confirmOpen} onOpenChange={setConfirmOpen} title={`Delete ${file.fileName}?`} description="The file will be removed from this session upload. Students will no longer be able to access it." confirmLabel="Delete file" onConfirm={() => void remove()} />}
  </li>;
}

function SessionFileUploadButton({ data, session, onResult }: { data: WorkspaceData; session: WorkspaceData["sessions"][number]; onResult: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [visible, setVisible] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ uploaded: number; total: number } | null>(null);
  const router = useRouter();
  const totalSize = files.reduce((sum, file) => sum + file.size, 0);

  function choose(input: HTMLInputElement | null) {
    const next = Array.from(input?.files ?? []);
    setFiles(next);
    setError("");
    setProgress(null);
  }

  function close() { if (!busy) { setOpen(false); setError(""); setProgress(null); } }

  async function upload() {
    if (busy) return;
    if (files.length === 0) { setError("Choose at least one file or a folder."); return; }
    if (files.length > 500) { setError("Each upload can contain at most 500 files."); return; }
    if (totalSize > SESSION_FILE_MAX_BYTES) { setError("Each upload can be at most 50 MB in total."); return; }
    setBusy(true); setError(""); setProgress({ uploaded: 0, total: totalSize });
    let uploadId: string | null = null;
    try {
      const initResponse = await fetch(`/api/classes/${data.classId}/sessions/${session.id}/files/uploads`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibleToStudents: visible, files: files.map((file) => ({ path: uploadFilePath(file), size: file.size })) }),
      });
      const initResult = await initResponse.json().catch(() => ({})) as { uploadId?: string; chunkSize?: number; error?: string };
      if (!initResponse.ok || !initResult.uploadId || !initResult.chunkSize) throw new Error(initResult.error ?? "Upload could not be started.");
      uploadId = initResult.uploadId;
      let uploaded = 0;
      for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
        const file = files[fileIndex]!;
        const chunkCount = Math.ceil(file.size / initResult.chunkSize);
        for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
          const start = chunkIndex * initResult.chunkSize;
          const chunk = file.slice(start, Math.min(start + initResult.chunkSize, file.size));
          const chunkResponse = await fetch(`/api/classes/${data.classId}/sessions/${session.id}/files/uploads/${uploadId}/chunks?file=${fileIndex}&chunk=${chunkIndex}`, {
            method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: chunk,
          });
          if (!chunkResponse.ok) {
            const chunkResult = await chunkResponse.json().catch(() => ({})) as { error?: string };
            throw new Error(chunkResult.error ?? "Upload failed while sending chunks.");
          }
          uploaded += chunk.size;
          setProgress({ uploaded, total: totalSize });
        }
      }
      const finalResponse = await fetch(`/api/classes/${data.classId}/sessions/${session.id}/files/uploads/${uploadId}/finalize`, { method: "POST" });
      const finalResult = await finalResponse.json().catch(() => ({})) as { error?: string };
      if (!finalResponse.ok) throw new Error(finalResult.error ?? "Upload could not be finalized.");
      uploadId = null;
      const count = files.length;
      setBusy(false); setOpen(false); setFiles([]); setProgress(null);
      onResult(`Uploaded ${count} file${count === 1 ? "" : "s"} for ${session.title}.`);
      router.refresh();
    } catch (cause) {
      if (uploadId) { try { await fetch(`/api/classes/${data.classId}/sessions/${session.id}/files/uploads/${uploadId}`, { method: "DELETE" }); } catch { /* ignore cleanup failure */ } }
      setBusy(false);
      setError(cause instanceof Error ? cause.message : "Upload failed.");
    }
  }

  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.uploaded / progress.total) * 100)) : busy ? 100 : 0;
  return <>
    <button type="button" onClick={() => { setOpen(true); setError(""); setFiles([]); setProgress(null); }} className="inline-flex h-9 items-center rounded-lg border px-3 text-xs font-semibold"><Upload className="me-1.5 size-3.5" />Upload files</button>
    <Dialog open={open} onClose={close} title={`Upload files · ${session.title}`}>
      <div className="space-y-4">
        <p className="text-xs text-[var(--muted)]">Choose individual files or a whole folder. Up to 50 MB per upload; all file types are accepted. Everything in one upload is stored as a single ZIP, and images are optimized before zipping.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={`cursor-pointer rounded-xl border px-3 py-3 text-center text-sm font-semibold ${busy ? "pointer-events-none opacity-50" : ""}`}>
            Select files
            <input type="file" multiple disabled={busy} onChange={(event) => choose(event.target)} className="sr-only" />
          </label>
          <label className={`cursor-pointer rounded-xl border px-3 py-3 text-center text-sm font-semibold ${busy ? "pointer-events-none opacity-50" : ""}`}>
            Select folder
            <input type="file" multiple disabled={busy} ref={(node) => { if (node) { node.setAttribute("webkitdirectory", ""); node.setAttribute("directory", ""); } }} onChange={(event) => choose(event.target)} className="sr-only" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={visible} disabled={busy} onChange={(event) => setVisible(event.target.checked)} className="size-4 accent-[var(--accent)]" />Show these files to students</label>
        {files.length > 0 && <div className="rounded-xl border p-3 text-xs">
          <p className="font-semibold">{files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(totalSize)}</p>
          <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-[var(--muted)]">
            {files.slice(0, 8).map((file, index) => <li key={`${uploadFilePath(file)}-${index}`} className="truncate">{uploadFilePath(file)}</li>)}
            {files.length > 8 && <li>…and {files.length - 8} more</li>}
          </ul>
        </div>}
        {progress && <div className="space-y-1.5"><div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${percent}%` }} /></div><p role="status" className="text-xs text-[var(--muted)]">{busy ? `${percent}% · ${formatBytes(progress.uploaded)} of ${formatBytes(progress.total)}${percent >= 100 ? " · processing…" : ""}` : ""}</p></div>}
        {error && <p role="alert" className="rounded-xl border px-4 py-3 text-sm text-[var(--danger)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={close} disabled={busy} className="h-10 rounded-xl border px-4 text-sm font-semibold disabled:opacity-50">Cancel</button>
          <button type="button" onClick={() => void upload()} disabled={busy || files.length === 0} className="h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Uploading…" : "Upload files"}</button>
        </div>
      </div>
    </Dialog>
  </>;
}
