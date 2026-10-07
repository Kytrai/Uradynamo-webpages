import { AccountSettings } from "@/components/admin/AccountSettings";
import { AdminShell } from "@/components/admin/AdminShell";
import { requireAdmin } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Oma tili" };

/** Outside the (panel) group: it must stay reachable while a password change is required. */
export default async function AccountPage() {
  const admin = await requireAdmin({ allowPasswordChange: true });
  return (
    <AdminShell email={admin.email} restricted={admin.mustChangePassword}>
      <AccountSettings />
    </AdminShell>
  );
}
