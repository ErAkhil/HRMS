import { getMyProfile } from "@/lib/actions/employees";
import { ProfileClient } from "./_components/profile-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "My Profile" };

export default async function ProfilePage() {
  const profile = await getMyProfile().catch(orElse(null));
  return <ProfileClient profile={profile} />;
}
