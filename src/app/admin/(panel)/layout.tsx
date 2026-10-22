import { AdminSessionShell } from "@/components/admin/AdminSessionShell";

export const dynamic = "force-static";

export default function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  return <AdminSessionShell>{children}</AdminSessionShell>;
}
