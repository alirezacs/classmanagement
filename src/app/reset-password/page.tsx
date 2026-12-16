"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="grid min-h-screen place-items-center px-6"><p className="text-sm text-[var(--muted)]">Loading…</p></main>}><ResetPasswordForm /></Suspense>;
}

function ResetPasswordForm() {
  const params = useSearchParams();
  const token = params.get("token");
  const linkError = params.get("error") === "INVALID_TOKEN";
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password"));
    const confirmation = String(data.get("confirmPassword"));
    if (password !== confirmation) { setSuccess(false); setMessage("Passwords do not match."); return; }
    setPending(true); setMessage("");
    const result = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (result.error) { setSuccess(false); setMessage(result.error.message ?? "The reset link is invalid or expired."); return; }
    setSuccess(true); setMessage("Password updated. Existing sessions have been revoked.");
  }

  return <main className="mx-auto flex min-h-screen max-w-md items-center px-6">
    <section className="w-full rounded-2xl border bg-[var(--surface)] p-6">
      <h1 className="text-2xl font-semibold">Set a new password</h1>
      {success ? <div className="mt-6 space-y-4">
        <p role="status" className="rounded-xl border p-3 text-sm text-[var(--success)]">Password updated. Existing sessions have been revoked.</p>
        <Button asChild className="w-full"><Link href="/sign-in">Sign in with your new password</Link></Button>
      </div> : !token || linkError ? <div className="mt-4 space-y-4"><p className="text-sm text-[var(--danger)]">This reset link is invalid or has expired.</p><Link href="/forgot-password" className="inline-block text-sm font-semibold text-[var(--accent)]">Request a new link</Link></div> : <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block text-sm font-semibold">New password<input name="password" type="password" minLength={8} maxLength={128} required autoComplete="new-password" className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3" /></label>
        <label className="block text-sm font-semibold">Confirm new password<input name="confirmPassword" type="password" minLength={8} maxLength={128} required autoComplete="new-password" className="mt-2 h-11 w-full rounded-xl border bg-transparent px-3" /></label>
        <Button className="w-full" disabled={pending}>{pending ? "Updating…" : "Update password"}</Button>
        {message && <p role="status" className="rounded-xl border p-3 text-sm text-[var(--danger)]">{message}</p>}
      </form>}
      {!success && <Link href="/sign-in" className="mt-5 inline-block text-sm font-semibold text-[var(--accent)]">Return to sign in</Link>}
    </section>
  </main>;
}
