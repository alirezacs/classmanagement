import { listLocalEmailMessages, localEmailInboxEnabled } from "@/server/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(): Promise<Response> { if (!localEmailInboxEnabled()) return Response.json({ error: "Unavailable" }, { status: 404, headers: { "Cache-Control": "no-store" } }); return Response.json({ messages: listLocalEmailMessages() }, { headers: { "Cache-Control": "no-store" } }); }
