import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { auth } from "@/auth";
import { api } from "@/lib/api-client";
import type { NotificationItem } from "@/lib/actions/notifications";

// Used by the service worker's background sync to replay unread notifications.
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json([], { status: 401 });

  try {
    const items = await api.get<NotificationItem[]>("/notifications");
    return NextResponse.json(
      items
        .filter((n) => !n.read)
        .map((n) => ({ title: n.title, body: n.description, tag: n.id, data: { url: n.href } })),
    );
  } catch (err) {
    // A 401 from the API makes api-client redirect to sign-out; let Next send that redirect.
    unstable_rethrow(err);
    return NextResponse.json([], { status: 502 });
  }
}
