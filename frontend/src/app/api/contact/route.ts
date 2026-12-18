import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const contactSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  company: z.string().trim().max(120).optional(),
  topic: z.string().trim().min(2).max(100),
  message: z.string().trim().min(5).max(2000),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid inquiry details" },
      { status: 400 },
    );
  }

  const apiBase = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1";
  try {
    const res = await fetch(`${apiBase}/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
      const msg = Array.isArray(err?.message) ? err.message[0] : err?.message;
      return NextResponse.json({ error: msg ?? "Could not send message" }, { status: res.status });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Service unavailable — please try again shortly" }, { status: 502 });
  }
}
