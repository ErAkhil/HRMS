import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { auth } from "@/auth";
import { api } from "@/lib/api-client";

export async function POST() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    await api.patch("/auth/preferences", { notifications: { pushEnabled: false } });
    return NextResponse.json({ message: "Unsubscribed successfully" });
  } catch (err) {
    // A 401 from the API makes api-client redirect to sign-out; let Next send that redirect.
    unstable_rethrow(err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
