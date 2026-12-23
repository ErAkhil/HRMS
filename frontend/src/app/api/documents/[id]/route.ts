import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { clientAddressHeaders } from "@/lib/client-address";

const BASE = process.env.API_URL ?? "http://localhost:3001/api/v1";
const ID = /^[A-Za-z0-9_-]{1,50}$/;
const PASSED_HEADERS = ["content-type", "content-length", "content-disposition"] as const;

// Downloads go through here because a plain link can't carry the API token.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !session.accessToken) return NextResponse.json({ message: "Not signed in" }, { status: 401 });

  const { id } = await params;
  if (!ID.test(id)) return NextResponse.json({ message: "Document not found" }, { status: 404 });

  let res: Response;
  try {
    res = await fetch(`${BASE}/documents/${id}/file`, {
      headers: { Authorization: `Bearer ${session.accessToken}`, ...(await clientAddressHeaders()) },
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ message: "The server could not be reached" }, { status: 502 });
  }

  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
    const message = Array.isArray(err?.message) ? err.message[0] : err?.message;
    return NextResponse.json({ message: message ?? "Download failed" }, { status: res.status === 200 ? 502 : res.status });
  }

  const headers = new Headers({ "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" });
  for (const name of PASSED_HEADERS) {
    const value = res.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(res.body, { status: 200, headers });
}
