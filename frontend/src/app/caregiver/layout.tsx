import DashboardShell from "@/components/DashboardShell";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { fetchAuthStatus, fetchProfile } from "@/lib/api";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const request = { cookie: (await cookies()).toString() };
  const auth = await fetchAuthStatus(request);
  const publicDemo = process.env.PUBLIC_DEMO_MODE?.trim().toLowerCase() === "true";
  if (!publicDemo && auth?.caregiver_login_configured && auth.role !== "caregiver") redirect("/login?next=/caregiver");
  const profile = await fetchProfile(request);

  return (
    <DashboardShell profile={profile}>{children}</DashboardShell>
  );
}
