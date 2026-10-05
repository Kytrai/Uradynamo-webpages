import Link from "next/link";
import { after } from "next/server";
import { ActionForm } from "@/components/admin/ActionForm";
import { Badge, Card, PageHeader, emailKindLabels } from "@/components/admin/ui";
import { dashboardStats, failedEmails, listBookings } from "@/lib/admin/booking-admin";
import { processOutbox } from "@/lib/booking/outbox";
import { formatDateFi, formatTimeFi } from "@/lib/booking/time";
import { getDb } from "@/lib/db";
import { pageDefinitions } from "@/lib/cms/pages";
import { retryEmailAction } from "./booking-actions";

export const metadata = { title: "Yleiskatsaus" };

export default async function DashboardPage() {
  const sql = getDb()!;
  const [stats, upcoming, failed, pages] = await Promise.all([
    dashboardStats(sql),
    listBookings(sql, "upcoming", 8),
    failedEmails(sql),
    sql<{ key: string; hasUnpublishedChanges: boolean }[]>`select key, has_unpublished_changes as "hasUnpublishedChanges" from public.pages`,
  ]);
  // Opportunistic retry of due emails (in addition to the scheduled job).
  after(() => processOutbox(sql, { limit: 10 }).catch(() => undefined));
  const unpublished = pages.filter((p) => p.hasUnpublishedChanges);

  return (
    <>
      <PageHeader title="Yleiskatsaus" lead={`Tänään on ${formatDateFi(stats.today)}.`} />

      {failed.length > 0 && (
        <Card title="Lähettämättä jääneet viestit" className="mb-6 border-error/40 bg-[#fdf3f2]">
          <p className="mb-4 text-ink-soft">
            Näitä viestejä ei saatu lähetettyä useista yrityksistä huolimatta. Varaukset ovat silti voimassa.
          </p>
          <ul className="divide-y divide-line">
            {failed.map((f) => (
              <li key={f.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Link href={`/admin/varaukset/${f.bookingId}`} className="font-medium underline">
                    {f.customerName}, {formatDateFi(f.date)} klo {formatTimeFi(f.startTime)}
                  </Link>
                  <p className="text-sm text-ink-soft">
                    {emailKindLabels[f.kind]} · {f.attempts} yritystä
                  </p>
                </div>
                <ActionForm action={retryEmailAction} submitLabel="Yritä uudelleen" variant="secondary" compact>
                  <input type="hidden" name="id" value={f.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Varauksia tänään" value={stats.todayBookings} href="/admin/kalenteri" />
        <Stat label="Varauksia 7 päivän aikana" value={stats.weekBookings} href="/admin/kalenteri" />
        <Stat label="Uusia varauksia (7 pv)" value={stats.createdLast7} href="/admin/varaukset" />
        <Stat
          label="Viestejä jonossa uudelleenyritykseen"
          value={stats.pendingEmails}
          tone={stats.pendingEmails ? "rose" : undefined}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Tulevat varaukset">
          {upcoming.length === 0 ? (
            <p className="text-ink-soft">Ei tulevia varauksia.</p>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.map((b) => (
                <li key={b.id}>
                  <Link href={`/admin/varaukset/${b.id}`} className="flex flex-col py-3 hover:text-pine sm:flex-row sm:justify-between">
                    <span className="font-medium">
                      {formatDateFi(b.date)} klo {formatTimeFi(b.startTime)}
                    </span>
                    <span className="text-ink-soft">
                      {b.serviceName} · {b.customerName}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/varaukset" className="mt-4 inline-block font-medium text-pine underline">
            Kaikki varaukset
          </Link>
        </Card>

        <Card title="Sivuston sisältö">
          {unpublished.length > 0 ? (
            <p className="mb-3">
              <Badge tone="rose">Julkaisematta</Badge>{" "}
              {unpublished.map((p) => pageDefinitions.find((d) => d.key === p.key)?.label ?? p.key).join(", ")}
            </p>
          ) : (
            <p className="mb-3 text-ink-soft">Kaikki muutokset on julkaistu.</p>
          )}
          <ul className="grid gap-1 sm:grid-cols-2">
            {pageDefinitions.map((d) => (
              <li key={d.key}>
                <Link href={`/admin/sisalto/${d.key}`} className="flex min-h-11 items-center rounded-lg px-2 hover:bg-paper-deep">
                  {d.label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-ink-soft">
            Hylättyjä varausyrityksiä (aika ehdittiin varata tai suljettu) 7 päivän aikana: {stats.rejectedLast7}
          </p>
        </Card>
      </div>
    </>
  );
}

function Stat({ label, value, href, tone }: { label: string; value: number; href?: string; tone?: "rose" }) {
  const body = (
    <div className={`rounded-2xl border border-line p-5 ${tone === "rose" ? "bg-rose-soft" : "bg-white/70"}`}>
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-1 font-display text-[2.25rem] font-semibold leading-none text-pine">{value}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
