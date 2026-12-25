import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminActor, isAdminConfigured } from "@/lib/admin-auth";
import { listStaff } from "@/lib/team";
import AdminLoginPortal from "../AdminLoginPortal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team Sign In — Glova Admin", robots: { index: false, follow: false } };

export default async function StaffLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const actor = await getAdminActor();
  if (actor) redirect("/admin");

  const [params, staffList] = await Promise.all([searchParams, listStaff()]);
  const activeStaff = staffList
    .filter((member) => member.active)
    .map(({ id, name, email, role }) => ({ id, name, email, role }));

  return (
    <AdminLoginPortal
      configured={isAdminConfigured()}
      staff={activeStaff}
      initialTab="staff"
      error={params.error ? "Invalid or disabled staff account / PIN. Please check your credentials and try again." : ""}
    />
  );
}
