"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/ButtonLink";
import { Field } from "@/components/ui/Field";
import { bookingTexts } from "@/content/booking";
import { addDays, formatDateFi, formatTimeFi, isoWeekday } from "@/lib/booking/time";
import { bookingSchema, fieldErrors } from "@/lib/validation";

export type BookingServiceOption = {
  slug: string;
  name: string;
  description: string;
  duration: number;
};

type Day = { date: string; slots: string[] };
type Details = { name: string; email: string; phone: string; notes: string };
type Confirmed = { id: string; service: string; date: string; startTime: string; endTime: string };

const STEP_TITLES = [
  "Valitse palvelu",
  "Valitse päivä",
  "Valitse aika",
  "Sinun tietosi",
  "Tarkista varaus",
  "Varaus vahvistettu",
];

const WEEKDAYS = ["ma", "ti", "ke", "to", "pe", "la", "su"];
const monthFmt = new Intl.DateTimeFormat("fi-FI", { month: "long", year: "numeric", timeZone: "UTC" });

function formatDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function BookingFlow({
  services,
  initialService,
}: {
  services: BookingServiceOption[];
  initialService?: string;
}) {
  const [step, setStep] = useState(0);
  // A service can be preselected from the URL (?palvelu=…), e.g. from a
  // service page CTA. It is highlighted, and the customer confirms it.
  const [service, setService] = useState<BookingServiceOption | null>(
    () => services.find((s) => s.slug === initialService) ?? null,
  );
  const [days, setDays] = useState<Day[] | null>(null);
  const [loadingDays, setLoadingDays] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [details, setDetails] = useState<Details>({ name: "", email: "", phone: "", notes: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const startedAt = useRef<number>(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  // Move focus to the step heading whenever the step changes (screen readers
  // and keyboard users land at the start of the new step).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  async function loadDays(s: BookingServiceOption) {
    setLoadingDays(true);
    setDays(null);
    try {
      const res = await fetch(`/api/booking/availability?service=${encodeURIComponent(s.slug)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { days: Day[] };
      setDays(data.days);
      setMonth((m) => m ?? data.days[0]?.date.slice(0, 7) ?? null);
      return data.days;
    } catch {
      setNotice("Vapaiden aikojen haku epäonnistui. Yritä hetken päästä uudelleen.");
      setDays([]);
      return [];
    } finally {
      setLoadingDays(false);
    }
  }

  function chooseService(s: BookingServiceOption) {
    setService(s);
    setDate(null);
    setTime(null);
    setMonth(null);
    setNotice(null);
    setStep(1);
    void loadDays(s);
  }

  const day = days?.find((d) => d.date === date) ?? null;

  function submitDetails(e: React.FormEvent) {
    e.preventDefault();
    const parsed = bookingSchema.safeParse({
      service: service?.slug,
      date,
      time,
      ...details,
    });
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      const first = ["name", "email", "phone", "notes"].find((k) => errs[k]);
      if (first) document.getElementById(`booking-${first}`)?.focus();
      return;
    }
    setErrors({});
    setStep(4);
  }

  async function confirm() {
    if (!service || !date || !time) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: service.slug,
          date,
          time,
          ...details,
          website: honeypot,
          elapsedMs: Date.now() - startedAt.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201) {
        setConfirmed(data.booking);
        setStep(5);
        return;
      }
      if (res.status === 409) {
        setTime(null);
        setNotice("Valitsemasi aika ehdittiin juuri varata. Valitse toinen aika.");
        await loadDays(service);
        setStep(2);
        return;
      }
      if (res.status === 422 && data.fields) {
        setErrors(data.fields);
        setStep(3);
        return;
      }
      if (res.status === 429) {
        setNotice("Liian monta yritystä lyhyessä ajassa. Odota hetki ja yritä uudelleen.");
        return;
      }
      setNotice("Varauksen tallennus epäonnistui. Yritä uudelleen tai ota yhteyttä yhteydenottolomakkeella.");
    } catch {
      setNotice("Yhteysvirhe. Tarkista verkkoyhteys ja yritä uudelleen.");
    } finally {
      setSubmitting(false);
    }
  }

  const back = () => {
    setNotice(null);
    setStep((s) => Math.max(0, s - 1));
  };

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
      <div className="lg:col-span-8">
        {step < 5 && <Progress step={step} />}

        <div className="mt-8">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-title outline-none focus-visible:outline-2"
          >
            {STEP_TITLES[step]}
          </h2>

          <div aria-live="polite" role="status" className="empty:hidden mt-5 rounded-2xl bg-rose-soft px-5 py-4 text-ink">
            {notice}
          </div>

          {step === 0 && (
            <fieldset className="mt-6">
              <legend className="sr-only">Palvelu</legend>
              <ul className="border-t border-line">
                {services.map((s) => {
                  const selected = service?.slug === s.slug;
                  return (
                    <li key={s.slug} className="border-b border-line">
                      <button
                        type="button"
                        onClick={() => chooseService(s)}
                        aria-pressed={selected}
                        className={`group grid w-full gap-1 py-6 text-left transition-colors sm:grid-cols-12 sm:gap-6 ${selected ? "text-pine" : "hover:text-pine"}`}
                      >
                        <span className="text-xl tracking-[-0.015em] sm:col-span-5">{s.name}</span>
                        <span className="text-ink-soft sm:col-span-5">{s.description}</span>
                        <span className="text-sm text-ink-soft sm:col-span-2 sm:text-right sm:text-base">
                          {formatDuration(s.duration)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-6 text-ink-soft">
                {bookingTexts.organisationNote}{" "}
                <Link href="/yhteystiedot?aihe=koulutus" className="link-underline text-pine">
                  Ota yhteyttä
                </Link>
                .
              </p>
            </fieldset>
          )}

          {step === 1 && (
            <div className="mt-6">
              {loadingDays && <p className="py-10 text-ink-soft">Haetaan vapaita aikoja…</p>}
              {!loadingDays && days && days.length === 0 && (
                <p className="py-6 text-ink-soft">
                  Vapaita aikoja ei juuri nyt ole.{" "}
                  <Link href="/yhteystiedot" className="link-underline text-pine">
                    Ota yhteyttä
                  </Link>
                  , niin etsitään sopiva aika yhdessä.
                </p>
              )}
              {!loadingDays && days && days.length > 0 && month && (
                <Calendar
                  days={days}
                  month={month}
                  onMonth={setMonth}
                  selected={date}
                  onSelect={(d) => {
                    setDate(d);
                    setTime(null);
                    setNotice(null);
                    setStep(2);
                  }}
                />
              )}
            </div>
          )}

          {step === 2 && (
            <div className="mt-6">
              {date && <p className="mb-6 text-lg first-letter:uppercase">{formatDateFi(date)}</p>}
              {day && day.slots.length > 0 ? (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                  {day.slots.map((t) => (
                    <li key={t}>
                      <button
                        type="button"
                        aria-pressed={time === t}
                        onClick={() => {
                          setTime(t);
                          setNotice(null);
                          setStep(3);
                        }}
                        className={`min-h-12 w-full rounded-full border text-[1.0625rem] tabular-nums transition-colors ${time === t ? "border-pine bg-pine text-paper" : "border-ink/20 hover:border-pine hover:text-pine"}`}
                      >
                        {formatTimeFi(t)}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-soft">Tälle päivälle ei ole enää vapaita aikoja. Valitse toinen päivä.</p>
              )}
            </div>
          )}

          {step === 3 && (
            <form noValidate onSubmit={submitDetails} className="mt-6 grid gap-6">
              <Field
                id="booking-name"
                label="Nimi"
                required
                autoComplete="name"
                value={details.name}
                error={errors.name}
                onChange={(v) => setDetails((d) => ({ ...d, name: v }))}
              />
              <Field
                id="booking-email"
                label="Sähköposti"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                value={details.email}
                error={errors.email}
                hint="Lähetämme varausvahvistuksen tähän osoitteeseen."
                onChange={(v) => setDetails((d) => ({ ...d, email: v }))}
              />
              <Field
                id="booking-phone"
                label="Puhelin"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                value={details.phone}
                error={errors.phone}
                onChange={(v) => setDetails((d) => ({ ...d, phone: v }))}
              />
              <Field
                id="booking-notes"
                label="Lisätietoja"
                multiline
                value={details.notes}
                error={errors.notes}
                hint="Esimerkiksi mitä haluaisit käsitellä. Älä kirjoita tähän arkaluonteisia terveystietoja."
                onChange={(v) => setDetails((d) => ({ ...d, notes: v }))}
              />
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="booking-website">Jätä tämä kenttä tyhjäksi</label>
                <input
                  id="booking-website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                <button type="button" onClick={back} className={buttonClass("secondary")}>
                  Takaisin
                </button>
                <button type="submit" className={buttonClass("primary")}>
                  Jatka tarkistukseen
                </button>
              </div>
            </form>
          )}

          {step === 4 && service && date && time && (
            <div className="mt-6">
              <dl className="border-t border-line">
                <Row label="Palvelu" value={`${service.name} (${formatDuration(service.duration)})`} />
                <Row label="Aika" value={`${formatDateFi(date)} klo ${formatTimeFi(time)}`} />
                <Row label="Nimi" value={details.name} />
                <Row label="Sähköposti" value={details.email} />
                {details.phone && <Row label="Puhelin" value={details.phone} />}
                {details.notes && <Row label="Lisätietoja" value={details.notes} />}
              </dl>
              <p className="mt-6 text-sm text-ink-soft">
                Vahvistamalla hyväksyt{" "}
                <Link href="/ajanvarausehdot" className="link-underline">
                  ajanvarausehdot
                </Link>
                . Tietojasi käsitellään{" "}
                <Link href="/tietosuoja" className="link-underline">
                  tietosuojaselosteen
                </Link>{" "}
                mukaisesti.
              </p>
              <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                <button type="button" onClick={back} className={buttonClass("secondary")} disabled={submitting}>
                  Muokkaa tietoja
                </button>
                <button
                  type="button"
                  onClick={confirm}
                  disabled={submitting}
                  aria-busy={submitting}
                  className={buttonClass("primary", "disabled:opacity-60")}
                >
                  {submitting ? "Vahvistetaan…" : "Vahvista varaus"}
                </button>
              </div>
            </div>
          )}

          {step === 5 && confirmed && (
            <div className="mt-6">
              <p className="text-lead text-ink-soft">
                Kiitos, {details.name.split(" ")[0]}! Varauksesi on tallennettu ja vahvistus on matkalla osoitteeseen{" "}
                <strong className="font-medium text-ink">{details.email}</strong>.
              </p>
              <dl className="mt-8 border-t border-line">
                <Row label="Palvelu" value={confirmed.service} />
                <Row
                  label="Aika"
                  value={`${formatDateFi(confirmed.date)} klo ${formatTimeFi(confirmed.startTime)}–${formatTimeFi(confirmed.endTime)}`}
                />
              </dl>
              <p className="mt-6 text-ink-soft">{bookingTexts.cancellation}</p>
              <Link href="/" className={buttonClass("secondary", "mt-8")}>
                Takaisin etusivulle
              </Link>
            </div>
          )}

          {(step === 1 || step === 2) && (
            <button type="button" onClick={back} className={buttonClass("secondary", "mt-10")}>
              Takaisin
            </button>
          )}
        </div>
      </div>

      {step < 5 && (
        <aside aria-label="Valintasi" className={`lg:col-span-4 ${service ? "" : "max-lg:hidden"}`}>
          <div className="rounded-[1.5rem] bg-paper-deep p-6 sm:p-8 lg:sticky lg:top-28">
            <h2 className="eyebrow font-sans">Valintasi</h2>
            <dl className="mt-5 space-y-4">
              <Summary label="Palvelu" value={service ? service.name : null} />
              <Summary label="Päivä" value={date ? formatDateFi(date) : null} />
              <Summary label="Aika" value={time ? `klo ${formatTimeFi(time)}` : null} />
            </dl>
            <p className="mt-6 border-t border-line pt-5 text-sm text-ink-soft">{bookingTexts.cancellation}</p>
          </div>
        </aside>
      )}
    </div>
  );
}

function Progress({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Varauksen vaiheet">
      {bookingTexts.steps.map((label, i) => (
        <li key={label} aria-current={i === step ? "step" : undefined}>
          <span
            className={`block h-[3px] rounded-full transition-colors ${i <= step ? "bg-pine" : "bg-line"}`}
            aria-hidden="true"
          />
          <span className={`mt-2 hidden text-sm sm:block ${i === step ? "text-ink" : "text-ink-soft"}`}>
            {label}
          </span>
          <span className="sr-only">
            {i < step ? " (valmis)" : i === step ? " (nykyinen vaihe)" : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 border-b border-line py-4 sm:grid-cols-12 sm:gap-6">
      <dt className="text-ink-soft sm:col-span-4">{label}</dt>
      <dd className="whitespace-pre-wrap break-words sm:col-span-8">{value}</dd>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className={value ? "text-lg tracking-[-0.01em]" : "text-ink-soft/70"}>{value ?? "–"}</dd>
    </div>
  );
}

function Calendar({
  days,
  month,
  onMonth,
  selected,
  onSelect,
}: {
  days: Day[];
  month: string;
  onMonth: (m: string) => void;
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  const available = useMemo(() => new Map(days.map((d) => [d.date, d.slots.length])), [days]);
  const months = useMemo(() => [...new Set(days.map((d) => d.date.slice(0, 7)))], [days]);
  const idx = months.indexOf(month);

  const first = `${month}-01`;
  const lead = isoWeekday(first) - 1;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = first; d.slice(0, 7) === month; d = addDays(d, 1)) cells.push(d);

  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <p className="text-lg capitalize" aria-live="polite">
          {monthFmt.format(new Date(`${first}T00:00:00Z`))}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onMonth(months[idx - 1])}
            disabled={idx <= 0}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-ink/20 disabled:opacity-30"
            aria-label="Edellinen kuukausi"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 5 7 10l5 5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => onMonth(months[idx + 1])}
            disabled={idx < 0 || idx >= months.length - 1}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-ink/20 disabled:opacity-30"
            aria-label="Seuraava kuukausi"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1 sm:gap-2">
        {WEEKDAYS.map((w) => (
          <div key={w} className="pb-2 text-center text-sm text-ink-soft">
            {w}
          </div>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-1 sm:gap-2">
        {cells.map((d, i) =>
          d === null ? (
            <li key={`empty-${i}`} aria-hidden="true" />
          ) : (
            <li key={d}>
              {available.has(d) ? (
                <button
                  type="button"
                  onClick={() => onSelect(d)}
                  aria-pressed={selected === d}
                  aria-label={`${formatDateFi(d)}, ${available.get(d)} vapaata aikaa`}
                  className={`flex aspect-square w-full min-h-11 items-center justify-center rounded-full text-[1.0625rem] font-medium tabular-nums transition-colors ${selected === d ? "bg-pine text-paper" : "bg-pine-soft text-pine-deep hover:bg-pine hover:text-paper"}`}
                >
                  {Number(d.slice(8))}
                </button>
              ) : (
                <span className="flex aspect-square w-full min-h-11 items-center justify-center text-[1.0625rem] tabular-nums text-ink-soft/60">
                  <span aria-hidden="true">{Number(d.slice(8))}</span>
                  <span className="sr-only">{formatDateFi(d)}, ei vapaita aikoja</span>
                </span>
              )}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
