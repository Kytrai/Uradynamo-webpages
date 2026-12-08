"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/ButtonLink";
import { Turnstile } from "@/components/ui/Turnstile";
import { PrivacyNotice } from "@/components/ui/PrivacyNotice";
import { Field } from "@/components/ui/Field";
import type { BookingFlowTexts } from "@/lib/cms/booking-page";
import { addDays, addMinutesToTime, formatDateFi, formatDayShortFi, formatTimeFi, isoWeekday, toMinutes } from "@/lib/booking/time";
import { bookingSchema, fieldErrors, MAX_GROUP_SLOTS } from "@/lib/validation";
import { meetingInstructions, needsPhone, type MeetingMethodOption } from "@/lib/booking/meeting";

export type BookingServiceOption = {
  slug: string;
  name: string;
  description: string;
  duration: number;
  /** Meeting methods the customer may choose; one is picked automatically. */
  methods?: MeetingMethodOption[];
};

type Day = { date: string; slots: string[] };
type Details = { name: string; email: string; phone: string; notes: string };
type Confirmed = { id: string; service: string; date: string; startTime: string; endTime: string; meetingMethod?: string | null };
type Pending = { key: string; service: string; date?: string; time?: string; kind?: "group" };
type Slot = { date: string; time: string };
type ConfirmedGroup = { groupId: string; service: string; occurrences: { date: string; startTime: string; endTime: string }[]; meetingMethod?: string | null };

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
const PENDING_KEY = "uradynamo.pendingBooking";

function formatDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function readPending(): Pending | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as Pending) : null;
  } catch {
    return null;
  }
}

function writePending(p: Pending | null) {
  try {
    if (p) sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage unavailable (private mode): the in-memory key still prevents duplicates.
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Form fill time for the server's bot heuristics (only ever called on submit). */
const elapsedSince = (start: number) => Date.now() - start;
const slotKey = (s: Slot) => `${s.date}T${s.time}`;
const bySlot = (a: Slot, b: Slot) => (slotKey(a) < slotKey(b) ? -1 : 1);
const MAX_SLOTS_TEXT = `Voit valita enintään ${MAX_GROUP_SLOTS} aikaa kerralla.`;

type RejectedData = {
  error?: string; message?: string;
  /** Server-side field errors travel in details (see ApiError in api.ts). */
  details?: { fields?: Record<string, string>; conflicts?: { date: string; time: string; reason: string }[] };
};
type SubmitOutcome<T> =
  | { kind: "confirmed"; result: T }
  | { kind: "rejected"; status: number; data: RejectedData }
  | { kind: "unknown" };

/**
 * Sends the booking with an idempotency key. Network failures and timeouts are
 * retried with the same key, so the server creates at most one booking (or
 * one booking group: the same key protects every time in it).
 */
async function submitWithRetry<T>(
  url: string, payload: Record<string, unknown>, pick: (data: Record<string, unknown>) => T,
): Promise<SubmitOutcome<T>> {
  const delays = [0, 1000, 3000];
  for (const delay of delays) {
    if (delay) await sleep(delay);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201 || res.status === 200) return { kind: "confirmed", result: pick(data) };
      if (res.status >= 500 && res.status !== 503) continue; // unclear outcome: retry with same key
      return { kind: "rejected", status: res.status, data };
    } catch {
      // Network error or timeout: the request may or may not have reached the server.
    }
  }
  return { kind: "unknown" };
}

async function lookupGroupStatus(key: string): Promise<"not_found" | "unknown" | ConfirmedGroup> {
  try {
    const res = await fetch(`/api/booking/group/status?key=${encodeURIComponent(key)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return "unknown";
    const data = await res.json();
    if (data.status === "not_found") return "not_found";
    if (data.group && data.status === "active") return data.group as ConfirmedGroup;
    return "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Authoritative re-check of every selected time (writes nothing). The
 * selection on screen is never trusted: null = check failed, [] = all free.
 */
async function checkGroup(service: string, slots: Slot[]): Promise<Slot[] | null> {
  try {
    const res = await fetch("/api/booking/group/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service, slots }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { conflicts: Slot[] };
    return data.conflicts.map((c) => ({ date: c.date, time: c.time }));
  } catch {
    return null;
  }
}

async function lookupStatus(key: string): Promise<"confirmed" | "not_found" | "unknown" | Confirmed> {
  try {
    const res = await fetch(`/api/booking/status?key=${encodeURIComponent(key)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return "unknown";
    const data = await res.json();
    if (data.status === "not_found") return "not_found";
    if (data.booking && data.status !== "cancelled") return data.booking as Confirmed;
    return "unknown";
  } catch {
    return "unknown";
  }
}

export function BookingFlow({
  services,
  initialService,
  texts,
}: {
  services: BookingServiceOption[];
  initialService?: string;
  texts: BookingFlowTexts;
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
  const [checkingSlot, setCheckingSlot] = useState<string | null>(null);
  const [details, setDetails] = useState<Details>({ name: "", email: "", phone: "", notes: "" });
  const [meetingMethodId, setMeetingMethodId] = useState<string | null>(
    () => {
      const initial = services.find((s) => s.slug === initialService);
      return initial?.methods?.length === 1 ? initial.methods[0].id : null;
    },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [unknownOutcome, setUnknownOutcome] = useState(false);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  // Multi-appointment mode: several explicit times for the same service,
  // booked together as one booking group. Off by default.
  const [multi, setMulti] = useState(false);
  const [selected, setSelected] = useState<Slot[]>([]);
  const [conflicts, setConflicts] = useState<Slot[]>([]);
  const [showSelected, setShowSelected] = useState(false);
  const [checkingGroup, setCheckingGroup] = useState(false);
  const [confirmedGroup, setConfirmedGroup] = useState<ConfirmedGroup | null>(null);
  const inFlight = useRef(false);
  const selectionFocus = useRef<HTMLElement | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken,setTurnstileToken] = useState("");
  const [challengeReset,setChallengeReset] = useState(0);
  const startedAt = useRef<number>(0);
  const idempotencyKey = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  // After a reload or lost connection: resolve a request that may have gone
  // through, so the customer never books twice and never sees a false result.
  useEffect(() => {
    const pending = readPending();
    if (!pending) return;
    let cancelled = false;
    void (async () => {
      if (pending.kind === "group") {
        const group = await lookupGroupStatus(pending.key);
        if (cancelled) return;
        if (typeof group === "object") {
          writePending(null);
          setConfirmedGroup(group);
          setStep(5);
        } else if (group === "not_found") {
          writePending(null);
        }
        return;
      }
      const result = await lookupStatus(pending.key);
      if (cancelled) return;
      if (typeof result === "object") {
        writePending(null);
        setConfirmed(result);
        setStep(5);
      } else if (result === "not_found") {
        writePending(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Move focus to the step heading whenever the step changes.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  async function fetchDays(s: BookingServiceOption, range?: { from: string; to: string }): Promise<Day[] | null> {
    const q = new URLSearchParams({ service: s.slug, ...(range ?? {}) });
    try {
      const res = await fetch(`/api/booking/availability?${q}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { days: Day[] };
      return data.days;
    } catch {
      return null;
    }
  }

  async function loadDays(s: BookingServiceOption) {
    setLoadingDays(true);
    setDays(null);
    const result = await fetchDays(s);
    setLoadingDays(false);
    if (!result) {
      setNotice(texts.unavailable);
      setDays([]);
      return;
    }
    setDays(result);
    setMonth((m) => (m && result.some((d) => d.date.startsWith(m)) ? m : (result[0]?.date.slice(0, 7) ?? null)));
  }

  function chooseService(s: BookingServiceOption) {
    setService(s);
    setDate(null);
    setTime(null);
    setMonth(null);
    setNotice(null);
    // A service with exactly one method shows it as information; several
    // require an explicit choice on the details step.
    setMeetingMethodId(s.methods?.length === 1 ? s.methods[0].id : null);
    // Times belong to one service: a new service starts a fresh selection.
    setSelected([]);
    setConflicts([]);
    idempotencyKey.current = null;
    setStep(1);
    void loadDays(s);
  }

  /** Re-checks the chosen time on the server before continuing. */
  async function chooseTime(t: string, forDate = date) {
    if (!service || !forDate) return;
    setDate(forDate);
    setCheckingSlot(t);
    setNotice(null);
    const fresh = await fetchDays(service, { from: forDate, to: forDate });
    setCheckingSlot(null);
    if (!fresh) {
      setNotice(texts.unavailable);
      return;
    }
    const freshSlots = fresh[0]?.slots ?? [];
    setDays((prev) =>
      prev ? prev.map((d) => (d.date === forDate ? { ...d, slots: freshSlots } : d)).filter((d) => d.slots.length > 0) : prev,
    );
    if (!freshSlots.includes(t)) {
      setTime(null);
      setNotice(texts.slotTaken);
      return;
    }
    setTime(t);
    idempotencyKey.current = null;
    setStep(3);
  }

  const day = days?.find((d) => d.date === date) ?? null;
  const methods = service?.methods ?? [];
  const chosenMethod = methods.find((m) => m.id === meetingMethodId) ?? null;
  const chosenInstructions = chosenMethod ? meetingInstructions(chosenMethod, details.phone || undefined) : "";
  const phoneRequired = Boolean(chosenMethod && needsPhone(chosenMethod.kind));
  const isGroup = multi && selected.length >= 2;
  const conflictKeys = new Set(conflicts.map(slotKey));
  const selectedKeys = new Set(selected.map(slotKey));
  const atMax = selected.length >= MAX_GROUP_SLOTS;
  const endOf = (t: string) => addMinutesToTime(t, service?.duration ?? 0);
  /** A time that would overlap one already chosen on the same day (one person, one appointment at a time). */
  const overlapsSelected = (slot: Slot) =>
    selected.some((s) => s.date === slot.date && s.time !== slot.time &&
      Math.abs(toMinutes(s.time) - toMinutes(slot.time)) < (service?.duration ?? 0));
  const slotLabel = (s: Slot) => `${formatDayShortFi(s.date)} klo ${formatTimeFi(s.time)}–${formatTimeFi(endOf(s.time))}`;

  function startMulti() {
    setMulti(true);
    setNotice(null);
    // A time already picked in the single flow becomes the first selection.
    if (date && time) setSelected([{ date, time }]);
  }

  function stopMulti() {
    setMulti(false);
    setSelected([]);
    setConflicts([]);
    setShowSelected(false);
    setNotice(null);
    setTime(null);
  }

  /** Tap toggles; the cap is enforced while selecting, never discovered on submit. */
  function toggleSlot(slot: Slot) {
    const key = slotKey(slot);
    if (selectedKeys.has(key)) {
      setSelected((prev) => prev.filter((s) => slotKey(s) !== key));
      setConflicts((prev) => prev.filter((s) => slotKey(s) !== key));
      setNotice(null);
      return;
    }
    if (atMax) {
      setNotice(MAX_SLOTS_TEXT);
      return;
    }
    if (overlapsSelected(slot)) {
      setNotice("Tämä aika menee päällekkäin jo valitsemasi ajan kanssa.");
      return;
    }
    setNotice(null);
    setSelected((prev) => [...prev, slot].sort(bySlot));
  }

  function removeSlot(slot: Slot) {
    const key = slotKey(slot);
    const remaining = selected.filter((s) => slotKey(s) !== key);
    setSelected(remaining);
    setConflicts((prev) => prev.filter((s) => slotKey(s) !== key));
    setNotice(null);
    idempotencyKey.current = null;
    // The removed row's button disappears: keep focus on the selection summary.
    setTimeout(() => selectionFocus.current?.focus(), 0);
    if (remaining.length === 0) setShowSelected(false);
    // Removing every time on the review step returns to the calendar.
    if (step >= 3 && remaining.length < 2) setStep(remaining.length ? 2 : 1);
  }

  /** Marks unavailable times, keeps every other selection for correction. */
  function showConflicts(found: Slot[]) {
    setConflicts(found);
    setShowSelected(true);
    const first = found[0];
    setNotice(
      found.length === 1
        ? `Yksi valitsemistasi ajoista ei ole enää vapaa: ${formatDayShortFi(first.date)} klo ${formatTimeFi(first.time)}. Poista se tai valitse toinen aika.`
        : `${found.length} valitsemistasi ajoista ei ole enää vapaana: ${found.map((c) => `${formatDayShortFi(c.date)} klo ${formatTimeFi(c.time)}`).join(", ")}. Poista ne tai valitse toiset ajat.`,
    );
  }

  /** "Jatka" with a multi-selection: authoritative re-check, then details. */
  async function continueMulti() {
    if (!service || selected.length === 0 || checkingGroup) return;
    if (selected.length === 1) {
      // One time is an ordinary single booking.
      await chooseTime(selected[0].time, selected[0].date);
      return;
    }
    setCheckingGroup(true);
    setNotice(null);
    const found = await checkGroup(service.slug, selected);
    setCheckingGroup(false);
    if (found === null) {
      setNotice(texts.unavailable);
      return;
    }
    if (found.length) {
      showConflicts(found);
      void loadDays(service);
      return;
    }
    setConflicts([]);
    idempotencyKey.current = null;
    setStep(3);
  }

  /** Moves between available days without leaving the times view. */
  function shiftDay(direction: -1 | 1) {
    if (!days || !date) return;
    const i = days.findIndex((d) => d.date === date);
    const next = i < 0 ? days.find((d) => (direction > 0 ? d.date > date : false)) : days[i + direction];
    if (next) setDate(next.date);
  }

  function submitDetails(e: React.FormEvent) {
    e.preventDefault();
    const probe = isGroup ? selected[0] : { date, time };
    const parsed = bookingSchema.safeParse({ service: service?.slug, date: probe.date, time: probe.time, ...details, meetingMethodId: meetingMethodId ?? undefined });
    const errs = parsed.success ? {} : fieldErrors(parsed.error);
    if (methods.length > 1 && !meetingMethodId) errs.meetingMethodId = "Valitse tapaamistapa.";
    if (phoneRequired && !details.phone.trim()) errs.phone = "Lisää puhelinnumero, jotta voimme sopia tapaamisen.";
    if (!parsed.success || Object.keys(errs).length) {
      setErrors(errs);
      const first = ["meetingMethodId", "name", "email", "phone", "notes"].find((k) => errs[k]);
      const id = first === "meetingMethodId" ? "booking-meeting-method-0" : first ? `booking-${first}` : undefined;
      if (id) document.getElementById(id)?.focus();
      return;
    }
    setErrors({});
    // A new key per reviewed booking; reused for every retry of this request.
    idempotencyKey.current = crypto.randomUUID();
    setStep(4);
  }

  async function goBackToTimes(message: string) {
    setTime(null);
    idempotencyKey.current = null;
    setNotice(message);
    if (service) await loadDays(service);
    setStep(2);
  }

  async function confirm() {
    if (isGroup) return confirmGroup();
    if (!service || !date || !time || submitting || inFlight.current || !turnstileToken) return;
    inFlight.current = true;
    const key = idempotencyKey.current ?? crypto.randomUUID();
    idempotencyKey.current = key;
    setSubmitting(true);
    setNotice(null);
    setUnknownOutcome(false);
    writePending({ key, service: service.slug, date, time });

    const outcome = await submitWithRetry<Confirmed>("/api/booking", {
      idempotencyKey: key,
      turnstileToken,
      service: service.slug,
      date,
      time,
      ...details,
      meetingMethodId: meetingMethodId ?? undefined,
      website: honeypot,
      elapsedMs: elapsedSince(startedAt.current),
    }, (data) => data.booking as Confirmed);
    inFlight.current = false;
    setTurnstileToken("");
    setChallengeReset(n => n + 1);

    if (outcome.kind === "confirmed") {
      writePending(null);
      setConfirmed(outcome.result);
      setSubmitting(false);
      setStep(5);
      return;
    }

    if (outcome.kind === "unknown") {
      // Never guess: ask the server whether the booking exists.
      const status = await lookupStatus(key);
      setSubmitting(false);
      if (typeof status === "object") {
        writePending(null);
        setConfirmed(status);
        setStep(5);
      } else if (status === "not_found") {
        writePending(null);
        setNotice("Yhteys katkesi, eikä varausta tallennettu. Tarkista verkkoyhteys ja yritä uudelleen.");
      } else {
        setUnknownOutcome(true);
      }
      return;
    }

    writePending(null);
    setSubmitting(false);
    const { status, data } = outcome;
    if (status === 409 && (data.error === "slot_taken" || data.error === "slot_not_open")) {
      await goBackToTimes(data.error === "slot_taken" ? texts.slotTaken : texts.slotNotOpen);
      return;
    }
    if (status === 422 && data.details?.fields) {
      setErrors(data.details.fields);
      idempotencyKey.current = null;
      setStep(3);
      return;
    }
    if (status === 429) {
      setNotice("Liian monta yritystä lyhyessä ajassa. Odota hetki ja yritä uudelleen.");
      return;
    }
    if (status === 404) {
      setNotice(data.message ?? texts.unavailable);
      return;
    }
    setNotice(data.message ?? texts.unavailable);
  }

  /**
   * Group submit: re-check every time on the server first; only if all are
   * still free, create the whole group in one transaction. Any unavailable
   * time means nothing is created; the other selections stay for correction.
   */
  async function confirmGroup() {
    if (!service || selected.length < 2 || submitting || inFlight.current || !turnstileToken) return;
    inFlight.current = true;
    setSubmitting(true);
    setNotice(null);
    setUnknownOutcome(false);
    const slots = selected;

    const found = await checkGroup(service.slug, slots);
    if (found === null || found.length) {
      inFlight.current = false;
      setSubmitting(false);
      if (found === null) setNotice(texts.unavailable);
      else await backToSelection(found);
      return;
    }

    const key = idempotencyKey.current ?? crypto.randomUUID();
    idempotencyKey.current = key;
    writePending({ key, service: service.slug, kind: "group" });
    const outcome = await submitWithRetry<ConfirmedGroup>("/api/booking/group", {
      idempotencyKey: key,
      turnstileToken,
      service: service.slug,
      slots,
      ...details,
      meetingMethodId: meetingMethodId ?? undefined,
      website: honeypot,
      elapsedMs: elapsedSince(startedAt.current),
    }, (data) => data as unknown as ConfirmedGroup);
    inFlight.current = false;
    setTurnstileToken("");
    setChallengeReset((n) => n + 1);

    if (outcome.kind === "confirmed") {
      writePending(null);
      setConfirmedGroup(outcome.result);
      setSubmitting(false);
      setStep(5);
      return;
    }
    if (outcome.kind === "unknown") {
      const status = await lookupGroupStatus(key);
      setSubmitting(false);
      if (typeof status === "object") {
        writePending(null);
        setConfirmedGroup(status);
        setStep(5);
      } else if (status === "not_found") {
        writePending(null);
        setNotice("Yhteys katkesi, eikä varausta tallennettu. Tarkista verkkoyhteys ja yritä uudelleen.");
      } else {
        setUnknownOutcome(true);
      }
      return;
    }

    writePending(null);
    setSubmitting(false);
    const { status, data } = outcome;
    if (status === 409 && data.error === "group_conflict") {
      const reported = data.details?.conflicts?.map((c) => ({ date: c.date, time: c.time })) ?? [];
      await backToSelection(reported.length ? reported : slots);
      return;
    }
    if (status === 422 && data.details?.fields) {
      setErrors(data.details.fields);
      idempotencyKey.current = null;
      setStep(3);
      return;
    }
    if (status === 429) {
      setNotice("Liian monta yritystä lyhyessä ajassa. Odota hetki ja yritä uudelleen.");
      return;
    }
    setNotice(data.message ?? texts.unavailable);
  }

  async function backToSelection(found: Slot[]) {
    idempotencyKey.current = null;
    if (found[0]) setDate(found[0].date);
    showConflicts(found);
    if (service) await loadDays(service);
    setStep(2);
  }

  async function recheckUnknown() {
    const key = idempotencyKey.current;
    if (!key) return;
    setSubmitting(true);
    if (isGroup) {
      const group = await lookupGroupStatus(key);
      setSubmitting(false);
      if (typeof group === "object") {
        writePending(null);
        setUnknownOutcome(false);
        setConfirmedGroup(group);
        setStep(5);
      } else if (group === "not_found") {
        writePending(null);
        setUnknownOutcome(false);
        setNotice("Varausta ei tallennettu. Voit yrittää uudelleen.");
      }
      return;
    }
    const status = await lookupStatus(key);
    setSubmitting(false);
    if (typeof status === "object") {
      writePending(null);
      setUnknownOutcome(false);
      setConfirmed(status);
      setStep(5);
    } else if (status === "not_found") {
      writePending(null);
      setUnknownOutcome(false);
      setNotice("Varausta ei tallennettu. Voit yrittää uudelleen.");
    }
  }

  const back = () => {
    setNotice(null);
    setStep((s) => Math.max(0, s - 1));
  };

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
      <div className="lg:col-span-8">
        {step < 5 && <Progress step={step} steps={texts.steps} />}

        <div className="mt-8">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-title outline-none focus-visible:outline-2"
          >
            {step === 2 && multi ? "Valitse ajat" : STEP_TITLES[step]}
          </h2>

          <div aria-live="polite" role="status" className="empty:hidden mt-5 rounded-2xl bg-rose-soft px-5 py-4 text-ink">
            {notice}
          </div>

          {step === 0 && (
            <fieldset className="mt-6 min-w-0">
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
              {texts.organisationNote && (
                <p className="mt-6 text-ink-soft">
                  {texts.organisationNote}{" "}
                  <Link href="/yhteystiedot?aihe=koulutus" className="link-underline text-pine">
                    {texts.organisationLink}
                  </Link>
                  .
                </p>
              )}
            </fieldset>
          )}

          {(step === 1 || step === 2) && service && !loadingDays && days && days.length > 0 && (
            <MultiToggle multi={multi} onStart={startMulti} onStop={stopMulti} />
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
                  marks={multi ? countByDate(selected) : undefined}
                  onSelect={(d) => {
                    setDate(d);
                    if (!multi) setTime(null);
                    setNotice(null);
                    setStep(2);
                  }}
                />
              )}
            </div>
          )}

          {step === 2 && multi && date && (
            <div className="mt-6">
              <DayNav
                date={date}
                hasPrev={Boolean(days && days.findIndex((d) => d.date === date) > 0)}
                hasNext={Boolean(days && days.some((d) => d.date > date))}
                onShift={shiftDay}
              />
              {day && day.slots.length > 0 ? (
                <ul aria-label={`Vapaat ajat, ${formatDateFi(date)}`} className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                  {day.slots.map((t) => {
                    const on = selectedKeys.has(slotKey({ date, time: t }));
                    const full = !on && atMax;
                    const overlap = !on && !full && overlapsSelected({ date, time: t });
                    return (
                      <li key={t}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-disabled={full || overlap || undefined}
                          aria-describedby={full ? "booking-max-note" : undefined}
                          aria-label={overlap ? `${formatTimeFi(t)}, päällekkäin valitun ajan kanssa` : undefined}
                          onClick={() => toggleSlot({ date, time: t })}
                          className={`flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full border-2 text-[1.0625rem] tabular-nums transition-colors ${on ? "border-pine bg-pine font-medium text-paper" : full || overlap ? "border-ink/10 text-ink-soft line-through decoration-1" : "border-ink/20 hover:border-pine hover:text-pine"}`}
                        >
                          {on && <CheckIcon />}
                          {formatTimeFi(t)}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-ink-soft">Tälle päivälle ei ole enää vapaita aikoja. Valitse toinen päivä.</p>
              )}
            </div>
          )}

          {step === 2 && !multi && (
            <div className="mt-6">
              {date && <p className="mb-6 text-lg first-letter:uppercase">{formatDateFi(date)}</p>}
              {day && day.slots.length > 0 ? (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                  {day.slots.map((t) => (
                    <li key={t}>
                      <button
                        type="button"
                        aria-pressed={time === t}
                        onClick={() => void chooseTime(t)}
                        disabled={checkingSlot !== null}
                        aria-busy={checkingSlot === t}
                        className={`min-h-12 w-full rounded-full border text-[1.0625rem] tabular-nums transition-colors ${time === t ? "border-pine bg-pine text-paper" : "border-ink/20 hover:border-pine hover:text-pine"}`}
                      >
                        {checkingSlot === t ? "…" : formatTimeFi(t)}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-soft">Tälle päivälle ei ole enää vapaita aikoja. Valitse toinen päivä.</p>
              )}
            </div>
          )}

          {(step === 3 || step === 4) && isGroup && service && (
            <section aria-labelledby="booking-selected-heading" className="mt-6 rounded-2xl border border-line bg-card p-5 sm:p-6">
              <h3
                id="booking-selected-heading"
                ref={(el) => { selectionFocus.current = el; }}
                tabIndex={-1}
                className="text-lg font-medium outline-none focus-visible:outline-2"
              >
                Valitut ajat
              </h3>
              <p className="mt-2">
                {service.name}
                <span className="block text-ink-soft">{formatDuration(service.duration)}</span>
              </p>
              <ul className="mt-4 space-y-1 tabular-nums">
                {selected.map((s) => (
                  <li key={slotKey(s)}>{slotLabel(s)}</li>
                ))}
              </ul>
              <p className="mt-4 font-medium">{selected.length} aikaa</p>
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={submitting || unknownOutcome}
                className="mt-3 min-h-11 text-pine link-underline disabled:opacity-50"
              >
                Muokkaa aikoja
              </button>
            </section>
          )}

          {step === 3 && (
            <form noValidate onSubmit={submitDetails} className="mt-6 grid gap-6">
              {methods.length > 1 && (
                <fieldset className="min-w-0" aria-describedby={errors.meetingMethodId ? "booking-method-error" : undefined}>
                  <legend className="text-[0.95rem] font-medium">
                    Tapaamistapa <span className="font-normal text-ink-soft">(valitse yksi)</span>
                  </legend>
                  <p className="mt-1 text-sm text-ink-soft">Miten haluat pitää tapaamisen?</p>
                  <ul className="mt-3 grid gap-2">
                    {methods.map((m, i) => (
                      <li key={m.id}>
                        <label
                          className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 px-4 py-3 transition-colors ${meetingMethodId === m.id ? "border-pine bg-pine-soft" : "border-ink/15 hover:border-pine/60"}`}
                        >
                          <input
                            id={`booking-meeting-method-${i}`}
                            type="radio"
                            name="booking-meeting-method"
                            value={m.id}
                            checked={meetingMethodId === m.id}
                            onChange={() => {
                              setMeetingMethodId(m.id);
                              setErrors((prev) => ({ ...prev, meetingMethodId: "", phone: "" }));
                            }}
                            className="mt-1 h-5 w-5 shrink-0 accent-pine"
                          />
                          <span className="min-w-0">
                            <span className="block font-medium">{m.name}</span>
                            {m.instructions && (
                              <span className="mt-0.5 block whitespace-pre-wrap text-sm text-ink-soft">{m.instructions}</span>
                            )}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {errors.meetingMethodId && (
                    <p id="booking-method-error" className="mt-2 text-sm text-error">{errors.meetingMethodId}</p>
                  )}
                </fieldset>
              )}
              {methods.length === 1 && (
                <div className="rounded-2xl bg-pine-soft px-5 py-4 text-pine-deep">
                  <p className="font-medium">Tapaamistapa: {methods[0].name}</p>
                  {methods[0].instructions && (
                    <p className="mt-1 whitespace-pre-wrap text-sm">{methods[0].instructions}</p>
                  )}
                </div>
              )}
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
                required={phoneRequired}
                autoComplete="tel"
                inputMode="tel"
                value={details.phone}
                error={errors.phone}
                hint={phoneRequired ? "Tarvitsemme numeron, jotta voimme sopia puhelun tai WhatsApp-yhteyden." : undefined}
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

          {step === 4 && service && (isGroup || (date && time)) && (
            <div className="mt-6">
              <dl className="border-t border-line">
                {!isGroup && date && time && (
                  <>
                    <Row label="Palvelu" value={`${service.name} (${formatDuration(service.duration)})`} />
                    <Row label="Aika" value={`${formatDateFi(date)} klo ${formatTimeFi(time)}`} />
                  </>
                )}
                {chosenMethod && <Row label="Tapaamistapa" value={chosenMethod.name} />}
                {chosenInstructions && <Row label="Tapaamisen ohjeet" value={chosenInstructions} />}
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
              {unknownOutcome && (
                <div role="alert" className="mt-6 rounded-2xl bg-rose-soft px-5 py-4">
                  <p>
                    Emme saaneet varmistusta siitä, tallentuiko varaus. Älä tee uutta varausta, vaan tarkista tilanne
                    hetken kuluttua.
                  </p>
                  <button type="button" onClick={recheckUnknown} className={buttonClass("secondary", "mt-4")} disabled={submitting}>
                    Tarkista varauksen tila
                  </button>
                </div>
              )}
              <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                <button type="button" onClick={back} className={buttonClass("secondary")} disabled={submitting || unknownOutcome}>
                  Muokkaa tietoja
                </button>
                <button
                  type="button"
                  onClick={confirm}
                  disabled={submitting || unknownOutcome || !turnstileToken}
                  aria-busy={submitting}
                  className={buttonClass("primary", "disabled:opacity-60")}
                >
                  {submitting ? "Vahvistetaan…" : isGroup ? `Vahvista ${selected.length} aikaa` : "Vahvista varaus"}
                </button>
                <Turnstile action="booking" onToken={setTurnstileToken} reset={challengeReset} />
              </div>
              <PrivacyNotice />
            </div>
          )}

          {step === 5 && confirmedGroup && (
            <div className="mt-6">
              <p className="text-lead text-ink-soft">
                {details.name ? `Kiitos, ${details.name.split(" ")[0]}! ` : "Kiitos! "}Varauksesi on tallennettu (
                {confirmedGroup.occurrences.length} aikaa).
                {details.email ? (
                  <>
                    {" "}Vahvistus kaikista ajoista lähetetään osoitteeseen{" "}
                    <strong className="font-medium text-ink">{details.email}</strong>.
                  </>
                ) : (
                  " Vahvistus lähetetään sähköpostiisi."
                )}
              </p>
              <dl className="mt-8 border-t border-line">
                <Row label="Palvelu" value={confirmedGroup.service} />
                <Row
                  label={`Ajat (${confirmedGroup.occurrences.length})`}
                  value={confirmedGroup.occurrences
                    .map((o) => `${formatDayShortFi(o.date)} klo ${formatTimeFi(o.startTime)}–${formatTimeFi(o.endTime)}`)
                    .join("\n")}
                />
                {chosenMethod && <Row label="Tapaamistapa" value={chosenMethod.name} />}
                {chosenInstructions && <Row label="Tapaamisen ohjeet" value={chosenInstructions} />}
              </dl>
              <p className="mt-6 text-ink-soft">{texts.cancellation}</p>
              <Link href="/" className={buttonClass("secondary", "mt-8")}>
                Takaisin etusivulle
              </Link>
            </div>
          )}

          {step === 5 && confirmed && (
            <div className="mt-6">
              <p className="text-lead text-ink-soft">
                {details.name ? `Kiitos, ${details.name.split(" ")[0]}! ` : "Kiitos! "}Varauksesi on tallennettu.
                {details.email ? (
                  <>
                    {" "}Vahvistus lähetetään osoitteeseen <strong className="font-medium text-ink">{details.email}</strong>.
                  </>
                ) : (
                  " Vahvistus lähetetään sähköpostiisi."
                )}
              </p>
              <dl className="mt-8 border-t border-line">
                <Row label="Palvelu" value={confirmed.service} />
                <Row
                  label="Aika"
                  value={`${formatDateFi(confirmed.date)} klo ${formatTimeFi(confirmed.startTime)}–${formatTimeFi(confirmed.endTime)}`}
                />
                {confirmed.meetingMethod && <Row label="Tapaamistapa" value={confirmed.meetingMethod} />}
                {chosenMethod && !confirmed.meetingMethod && <Row label="Tapaamistapa" value={chosenMethod.name} />}
                {chosenInstructions && <Row label="Tapaamisen ohjeet" value={chosenInstructions} />}
              </dl>
              <p className="mt-6 text-ink-soft">{texts.cancellation}</p>
              <Link href="/" className={buttonClass("secondary", "mt-8")}>
                Takaisin etusivulle
              </Link>
            </div>
          )}

          {(step === 1 || step === 2) && (
            <button type="button" onClick={back} className={buttonClass("secondary", "mt-10")}>
              {step === 2 && multi ? "Valitse toinen päivä" : "Takaisin"}
            </button>
          )}

          {(step === 1 || step === 2) && multi && service && (
            <section
              aria-label="Valitut ajat"
              className="sticky bottom-0 z-20 -mx-5 mt-8 border-t border-line bg-paper px-5 py-4 shadow-[0_-8px_24px_-16px_rgb(0_0_0/0.25)] sm:mx-0 sm:rounded-2xl sm:border"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p
                  ref={(el) => { selectionFocus.current = el; }}
                  tabIndex={-1}
                  aria-live="polite"
                  className="min-w-0 font-medium outline-none focus-visible:outline-2"
                >
                  {selected.length} {selected.length === 1 ? "aika" : "aikaa"} valittu
                  {atMax && (
                    <span id="booking-max-note" className="block text-sm font-normal text-ink-soft">
                      {MAX_SLOTS_TEXT}
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSelected((v) => !v)}
                    aria-expanded={showSelected}
                    aria-controls="booking-selected-times"
                    disabled={selected.length === 0}
                    className="min-h-11 rounded-full border border-ink/20 px-4 text-[0.9375rem] font-medium disabled:opacity-40"
                  >
                    {showSelected ? "Piilota valitut ajat" : "Näytä valitut ajat"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void continueMulti()}
                    disabled={selected.length === 0 || checkingGroup}
                    aria-busy={checkingGroup}
                    className={buttonClass("primary", "min-h-11 disabled:opacity-50")}
                  >
                    {checkingGroup ? "Tarkistetaan…" : conflicts.length ? "Tarkista uudelleen" : "Jatka"}
                  </button>
                </div>
              </div>
              {showSelected && selected.length > 0 && (
                <ul id="booking-selected-times" className="mt-3 max-h-[45vh] divide-y divide-line overflow-y-auto border-t border-line">
                  {selected.map((s) => {
                    const bad = conflictKeys.has(slotKey(s));
                    return (
                      <li key={slotKey(s)} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="tabular-nums">{slotLabel(s)}</p>
                          <p className="text-sm text-ink-soft">
                            {service.name}
                            {bad && (
                              <strong className="ml-2 inline-flex items-center gap-1 font-semibold text-error">
                                <span aria-hidden="true">!</span> Ei enää vapaa
                              </strong>
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeSlot(s)}
                          aria-label={`Poista ${formatDateFi(s.date)} klo ${formatTimeFi(s.time)}`}
                          className="min-h-11 shrink-0 rounded-full border border-ink/20 px-4 text-[0.9375rem]"
                        >
                          Poista
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>

      {step < 5 && (
        <aside aria-label="Valintasi" className={`lg:col-span-4 ${service ? "" : "max-lg:hidden"}`}>
          <div className="rounded-[1.5rem] border border-line bg-card p-6 sm:p-8 lg:sticky lg:top-28">
            <h2 className="eyebrow font-sans">Valintasi</h2>
            <dl className="mt-5 space-y-4">
              <Summary label="Palvelu" value={service ? service.name : null} />
              {multi ? (
                <div>
                  <dt className="text-sm text-ink-soft">Ajat</dt>
                  <dd className={selected.length ? "text-lg tracking-[-0.01em]" : "text-ink-soft/70"}>
                    {selected.length ? `${selected.length} valittu` : "–"}
                    {selected.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-sm tabular-nums tracking-normal text-ink-soft">
                        {selected.map((s) => (
                          <li key={slotKey(s)}>{slotLabel(s)}</li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
              ) : (
                <>
                  <Summary label="Päivä" value={date ? formatDateFi(date) : null} />
                  <Summary label="Aika" value={time ? `klo ${formatTimeFi(time)}` : null} />
                </>
              )}
            </dl>
            <p className="mt-6 border-t border-line pt-5 text-sm text-ink-soft">{texts.cancellation}</p>
          </div>
        </aside>
      )}
    </div>
  );
}

function countByDate(slots: Slot[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of slots) m.set(s.date, (m.get(s.date) ?? 0) + 1);
  return m;
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.25">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Secondary entry to multi-appointment mode; the default stays one time. */
function MultiToggle({ multi, onStart, onStop }: { multi: boolean; onStart: () => void; onStop: () => void }) {
  if (!multi) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={onStart} className="min-h-11 rounded-full border border-ink/20 px-5 font-medium hover:border-pine hover:text-pine">
          Valitse useampi aika
        </button>
        <span className="text-sm text-ink-soft">Voit varata saman palvelun useaksi kerraksi kerralla.</span>
      </div>
    );
  }
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-pine-soft px-5 py-3 text-pine-deep">
      <p className="text-[0.9375rem]">Valitse kaikki haluamasi ajat. Valinnat säilyvät, kun vaihdat päivää.</p>
      <button type="button" onClick={onStop} className="min-h-11 font-medium link-underline">
        Valitse vain yksi aika
      </button>
    </div>
  );
}

function DayNav({ date, hasPrev, hasNext, onShift }: {
  date: string; hasPrev: boolean; hasNext: boolean; onShift: (d: -1 | 1) => void;
}) {
  const arrow = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ink/20 disabled:opacity-30";
  return (
    <div className="mb-6 flex items-center justify-between gap-3">
      <button type="button" onClick={() => onShift(-1)} disabled={!hasPrev} className={arrow} aria-label="Edellinen vapaa päivä">
        <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M12 5 7 10l5 5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <p aria-live="polite" className="min-w-0 text-center text-lg first-letter:uppercase">{formatDateFi(date)}</p>
      <button type="button" onClick={() => onShift(1)} disabled={!hasNext} className={arrow} aria-label="Seuraava vapaa päivä">
        <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

function Progress({ step, steps }: { step: number; steps: string[] }) {
  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Varauksen vaiheet">
      {steps.map((label, i) => (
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
  marks,
  onSelect,
}: {
  days: Day[];
  month: string;
  onMonth: (m: string) => void;
  selected: string | null;
  /** Multi mode: how many times are chosen per date (shown with a badge, not color alone). */
  marks?: Map<string, number>;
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
                  aria-pressed={marks ? undefined : selected === d}
                  aria-label={`${formatDateFi(d)}, ${available.get(d)} vapaata aikaa${marks?.get(d) ? `, ${marks.get(d)} valittu` : ""}`}
                  className={`relative flex aspect-square w-full min-h-11 items-center justify-center rounded-full text-[1.0625rem] font-medium tabular-nums transition-colors ${!marks && selected === d ? "bg-pine text-paper" : marks?.get(d) ? "bg-pine-soft text-pine-deep ring-2 ring-pine ring-inset hover:bg-pine hover:text-paper" : "bg-pine-soft text-pine-deep hover:bg-pine hover:text-paper"}`}
                >
                  {Number(d.slice(8))}
                  {marks?.get(d) ? (
                    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-pine px-1 text-[0.6875rem] font-semibold leading-none text-paper">
                      {marks.get(d)}
                    </span>
                  ) : null}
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
