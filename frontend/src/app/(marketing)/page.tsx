import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { LandingPage } from "./_components/landing-page";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Monja — AI-First Workplace Platform",
  description: "People, attendance, leave, payroll and teamwork in one place for growing companies in India. Start free on the Basic plan.",
};

export default async function MarketingRootPage() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  return <LandingPage />;
}
