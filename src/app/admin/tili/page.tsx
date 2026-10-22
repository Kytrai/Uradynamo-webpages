import { AccountSettings } from "@/components/admin/AccountSettings";
import { AdminSessionShell } from "@/components/admin/AdminSessionShell";

export const dynamic = "force-static";
export const metadata = { title: "Oma tili" };

/** Outside the (panel) group: it must stay reachable while a password change is required. */
export default function AccountPage() {
  return (
    <AdminSessionShell allowPasswordChange>
      <AccountSettings />
    </AdminSessionShell>
  );
}
