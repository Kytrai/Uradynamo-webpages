import Link from "next/link";

export const inputClass =
  "w-full min-w-0 max-w-full min-h-12 rounded-xl border border-ink/20 bg-white px-3.5 text-[1rem] text-ink hover:border-ink/40 focus:border-pine focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2";

export const labelClass = "mb-1.5 block text-[0.95rem] font-medium [overflow-wrap:anywhere]";

export function PageHeader({ title, lead, actions }: { title: string; lead?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="break-words text-[1.875rem] leading-tight sm:text-[2.25rem]">{title}</h1>
        {lead && <div className="mt-2 max-w-2xl break-words text-ink-soft">{lead}</div>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-white/70 p-5 [overflow-wrap:anywhere] sm:p-6 ${className}`}>
      {title && <h2 className="mb-4 break-words font-sans text-lg font-semibold text-ink">{title}</h2>}
      {children}
    </section>
  );
}

/**
 * Understated "back to parent" link for admin subpages. Rendered near the top
 * of the page, below the admin header; never dominant over the page title.
 */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 py-1 text-[0.95rem] font-medium text-pine underline-offset-4 hover:underline"
    >
      <span aria-hidden="true">←</span> {children}
    </Link>
  );
}

const badgeTones = {
  green: "bg-pine-soft text-pine-deep",
  rose: "bg-rose-soft text-rose-text",
  grey: "bg-paper-deep text-ink-soft",
  red: "bg-[#f7d9d6] text-error",
} as const;

export function Badge({ tone = "grey", children }: { tone?: keyof typeof badgeTones; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium ${badgeTones[tone]}`}>{children}</span>;
}

export const statusLabels: Record<string, { label: string; tone: keyof typeof badgeTones }> = {
  confirmed: { label: "Vahvistettu", tone: "green" },
  pending: { label: "Odottaa", tone: "rose" },
  cancelled: { label: "Peruttu", tone: "grey" },
  failed: { label: "Epäonnistunut", tone: "red" },
};

export const emailKindLabels: Record<string, string> = {
  booking_confirmation: "Vahvistus asiakkaalle",
  booking_notification: "Ilmoitus UraDynamolle",
  booking_cancellation: "Peruutusilmoitus asiakkaalle",
};

export const emailStatusLabels: Record<string, { label: string; tone: keyof typeof badgeTones }> = {
  sent: { label: "Lähetetty", tone: "green" },
  pending: { label: "Jonossa", tone: "rose" },
  sending: { label: "Lähetetään", tone: "rose" },
  failed: { label: "Epäonnistui", tone: "red" },
};
