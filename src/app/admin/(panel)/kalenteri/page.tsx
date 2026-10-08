import { Suspense } from "react";
import { AdminCalendar } from "@/components/admin/calendar/AdminCalendar";

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Ladataan kalenteria…</p>}>
      <AdminCalendar />
    </Suspense>
  );
}
