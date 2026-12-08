import { site } from "@/content/site";
import { BOOKING_TIME_ZONE, bookingTexts } from "@/content/booking";
import { formatDateFi, formatTimeFi, toMinutes, zonedToUtc } from "@/lib/booking/time";
import { emailDefaults, emailTexts, fill, type EmailContent } from "@/lib/cms/emails";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Row = [label: string, value: string | undefined];

function layout(title: string, intro: string, rows: Row[], outro: string[]): string {
  const rowsHtml = rows
    .filter(([, v]) => v)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#4d5a56;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td><td style="padding:6px 0;color:#1c2e2a;white-space:pre-wrap">${escapeHtml(value!)}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html lang="fi"><body style="margin:0;background:#f6efe8;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55">
<div style="max-width:560px;margin:0 auto;padding:40px 24px">
<p style="margin:0 0 32px;font-weight:600;letter-spacing:-0.01em;color:#1a352f;font-family:Georgia,serif;font-size:22px">${escapeHtml(site.name)}</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#1c2e2a;font-weight:600">${escapeHtml(title)}</h1>
<p style="margin:0 0 24px;color:#1c2e2a">${escapeHtml(intro)}</p>
<table role="presentation" style="border-collapse:collapse;margin:0 0 24px">${rowsHtml}</table>
${outro.map((p) => `<p style="margin:0 0 16px;color:#1c2e2a">${escapeHtml(p)}</p>`).join("")}
<p style="margin:32px 0 0;color:#4d5a56;font-size:14px">${escapeHtml(site.legalName)} · ${escapeHtml(site.tagline)}</p>
</div></body></html>`;
}

function plain(title: string, intro: string, rows: Row[], outro: string[]): string {
  return [
    title,
    "",
    intro,
    "",
    // Multi-line values (e.g. several appointment times) start on their own line.
    ...rows.filter(([, v]) => v).map(([l, v]) => (v!.includes("\n") ? `${l}:\n  ${v!.split("\n").join("\n  ")}` : `${l}: ${v}`)),
    "",
    ...outro.flatMap((p) => [p, ""]),
    `${site.legalName}`,
  ].join("\n");
}

export type BookingEmailData = {
  bookingId: string;
  serviceName: string;
  date: string;
  startTime: string;
  endTime: string;
  name: string;
  email: string;
  phone?: string;
  notes?: string;
  cancelReason?: string;
  siteUrl: string;
  /** Chosen meeting method (Tapaamistavat) and its resolved instructions. */
  meetingMethod?: string;
  meetingMethodDetails?: string;
  meetingLocation?: string;
  meetingUrl?: string;
};

/** Rows shared by the confirmation, reminder and owner notification. */
function meetingRows(t: EmailContent, b: { meetingMethod?: string; meetingMethodDetails?: string }): Row[] {
  return [
    [t.meeting.label, b.meetingMethod],
    [t.meeting.detailsLabel, b.meetingMethodDetails],
  ];
}

/** Customer texts come from Asetukset → Asiakkaan sähköpostit (defaults when not given). */
export function bookingConfirmationEmail(b: BookingEmailData, content: EmailContent = emailDefaults) {
  const t = emailTexts(content).confirmation;
  const when = `${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}–${formatTimeFi(b.endTime)}`;
  const title = t.title;
  const intro = fill(t.intro, { nimi: b.name, tapa: b.meetingMethod ?? "", tapaohjeet: b.meetingMethodDetails ?? "" });
  const rows: Row[] = [
    ["Palvelu", b.serviceName],
    ["Aika", when],
    ...meetingRows(emailTexts(content), b),
    ["Nimi", b.name],
    ["Sähköposti", b.email],
    ["Puhelin", b.phone],
    ["Lisätiedot", b.notes],
  ];
  const outro = [
    bookingTexts.cancellation,
    `Yhteydenottolomake: ${b.siteUrl}/yhteystiedot`,
    t.closing,
  ];
  return {
    subject: `${t.subject}: ${b.serviceName} ${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}`,
    text: plain(title, intro, rows, outro),
    html: layout(title, intro, rows, outro),
    ics: bookingIcs(b),
  };
}

/** Reminder sent about a day before the appointment; texts are editable in the admin. */
export function bookingReminderEmail(b: BookingEmailData, content: EmailContent = emailDefaults) {
  const t = emailTexts(content).reminder;
  const when = `${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}–${formatTimeFi(b.endTime)}`;
  const title = t.title;
  const intro = fill(t.intro, { nimi: b.name, tapa: b.meetingMethod ?? "", tapaohjeet: b.meetingMethodDetails ?? "" });
  const rows: Row[] = [
    ["Palvelu", b.serviceName],
    ["Aika", when],
    ...meetingRows(emailTexts(content), b),
    ["Nimi", b.name],
  ];
  const outro = [fill(t.closing, { ajanvaraus: `${b.siteUrl}/ajanvaraus` })];
  return {
    subject: `${t.subject}: ${b.serviceName} ${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}`,
    text: plain(title, intro, rows, outro),
    html: layout(title, intro, rows, outro),
    ics: bookingIcs(b),
  };
}

export function bookingNotificationEmail(b: BookingEmailData) {
  const when = `${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}–${formatTimeFi(b.endTime)}`;
  const title = "Uusi ajanvaraus";
  const intro = "Verkkosivujen kautta tehtiin uusi varaus.";
  const rows: Row[] = [
    ["Palvelu", b.serviceName],
    ["Aika", when],
    ["Tapaaminen", b.meetingMethod],
    ["Tapaamisen ohjeet", b.meetingMethodDetails],
    ["Asiakas", b.name],
    ["Sähköposti", b.email],
    ["Puhelin", b.phone],
    ["Lisätiedot", b.notes],
    ["Varaus-ID", b.bookingId],
  ];
  const outro = [`Varauksen tiedot ja hallinta: ${b.siteUrl}/admin/varaukset/${b.bookingId}`];
  return {
    subject: `Uusi varaus: ${b.serviceName} ${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)} – ${b.name}`,
    text: plain(title, intro, rows, outro),
    html: layout(title, intro, rows, outro),
  };
}

export type BookingGroupEmailData = {
  groupId: string;
  serviceName: string;
  occurrences: { date: string; startTime: string; endTime: string }[];
  name: string;
  email: string;
  phone?: string;
  notes?: string;
  siteUrl: string;
  meetingMethod?: string;
  meetingMethodDetails?: string;
  meetingLocation?: string;
  meetingUrl?: string;
};

/** "torstai 15.10.2026 klo 12.00–13.00", one line per appointment. */
function groupLines(g: BookingGroupEmailData): string {
  return g.occurrences
    .map((o) => `${formatDateFi(o.date)} klo ${formatTimeFi(o.startTime)}–${formatTimeFi(o.endTime)}`)
    .join("\n");
}

/** One confirmation for every appointment booked together (never one per time). */
export function bookingGroupConfirmationEmail(g: BookingGroupEmailData, content: EmailContent = emailDefaults) {
  const t = emailTexts(content).confirmation;
  const count = g.occurrences.length;
  const title = t.title;
  const intro = fill(t.groupIntro, { nimi: g.name, aikoja: String(count), tapa: g.meetingMethod ?? "", tapaohjeet: g.meetingMethodDetails ?? "" });
  const rows: Row[] = [
    ["Palvelu", g.serviceName],
    [`Ajat (${count})`, groupLines(g)],
    ...meetingRows(emailTexts(content), g),
    ["Nimi", g.name],
    ["Sähköposti", g.email],
    ["Puhelin", g.phone],
    ["Lisätiedot", g.notes],
  ];
  const outro = [
    bookingTexts.cancellation,
    `Yhteydenottolomake: ${g.siteUrl}/yhteystiedot`,
    t.closing,
  ];
  return {
    subject: `${t.subject}: ${g.serviceName} (${count} aikaa)`,
    text: plain(title, intro, rows, outro),
    html: layout(title, intro, rows, outro),
  };
}

export function bookingGroupNotificationEmail(g: BookingGroupEmailData) {
  const count = g.occurrences.length;
  const title = "Uusi ajanvaraus (useampi aika)";
  const intro = `Asiakas varasi ${count} aikaa yhdellä varauksella.`;
  const rows: Row[] = [
    ["Palvelu", g.serviceName],
    [`Ajat (${count})`, groupLines(g)],
    ["Tapaaminen", g.meetingMethod],
    ["Tapaamisen ohjeet", g.meetingMethodDetails],
    ["Asiakas", g.name],
    ["Sähköposti", g.email],
    ["Puhelin", g.phone],
    ["Lisätiedot", g.notes],
    ["Varausryhmä-ID", g.groupId],
  ];
  const outro = [`Ajat näkyvät kalenterissa: ${g.siteUrl}/admin/kalenteri`];
  return {
    subject: `Uusi varaus: ${g.serviceName} (${count} aikaa) – ${g.name}`,
    text: plain(title, intro, rows, outro),
    html: layout(title, intro, rows, outro),
  };
}

export function bookingCancellationEmail(b: BookingEmailData, content: EmailContent = emailDefaults) {
  const t = emailTexts(content).cancellation;
  const when = `${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}–${formatTimeFi(b.endTime)}`;
  const title = t.title;
  const intro = fill(t.intro, { nimi: b.name });
  const rows: Row[] = [
    ["Palvelu", b.serviceName],
    ["Aika", when],
    ["Lisätieto", b.cancelReason],
  ];
  const outro = [fill(t.closing, { ajanvaraus: `${b.siteUrl}/ajanvaraus`, yhteystiedot: `${b.siteUrl}/yhteystiedot` })];
  return {
    subject: `${t.subject}: ${b.serviceName} ${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}`,
    text: plain(title, intro, rows, outro),
    html: layout(title, intro, rows, outro),
  };
}

export function bookingCancellationNotificationEmail(b: BookingEmailData) {
  const when = `${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)}–${formatTimeFi(b.endTime)}`;
  const title = "Ajanvaraus peruttu";
  const intro = "Verkkosivujen kautta tehty varaus on peruttu.";
  const rows: Row[] = [
    ["Palvelu", b.serviceName],
    ["Aika", when],
    ["Asiakas", b.name],
    ["Sähköposti", b.email],
    ["Varaus-ID", b.bookingId],
  ];
  const outro = [`Varauksen tiedot: ${b.siteUrl}/admin/varaukset/${b.bookingId}`];
  return {
    subject: `Varaus peruttu (ylläpito): ${b.serviceName} ${formatDateFi(b.date)} klo ${formatTimeFi(b.startTime)} – ${b.name}`,
    text: plain(title, intro, rows, outro),
    html: layout(title, intro, rows, outro),
  };
}

const topicLabels: Record<string, string> = {
  koulutus: "Koulutus / organisaatio",
  ryhma: "Ryhmäohjaus tai ryhmäliikunta",
  yleinen: "Yleinen",
};

export function contactNotificationEmail(c: {
  name: string;
  email: string;
  phone?: string;
  message: string;
  topic?: string;
}) {
  const title = "Uusi yhteydenotto";
  const intro = "Verkkosivujen yhteydenottolomakkeelta tuli uusi viesti. Voit vastata suoraan tähän viestiin.";
  const rows: Row[] = [
    ["Nimi", c.name],
    ["Sähköposti", c.email],
    ["Puhelin", c.phone],
    ["Aihe", c.topic ? topicLabels[c.topic] : undefined],
    ["Viesti", c.message],
  ];
  return {
    subject: `Yhteydenotto: ${c.name}${c.topic ? ` (${topicLabels[c.topic]})` : ""}`,
    text: plain(title, intro, rows, []),
    html: layout(title, intro, rows, []),
  };
}

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsEscape(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Calendar invite so the customer can add the appointment with one tap. */
export function bookingIcs(b: BookingEmailData): string {
  const tz = BOOKING_TIME_ZONE;
  const start = zonedToUtc(b.date, toMinutes(b.startTime), tz);
  const end = zonedToUtc(b.date, toMinutes(b.endTime), tz);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UraDynamo//Ajanvaraus//FI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${b.bookingId}@uradynamo.fi`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsEscape(`${b.serviceName} – ${site.name}`)}`,
    `DESCRIPTION:${icsEscape([bookingTexts.cancellation, b.meetingMethod ? `Tapaamistapa: ${b.meetingMethod}` : "", b.meetingMethodDetails ? `Tapaamisen ohjeet: ${b.meetingMethodDetails}` : ""].filter(Boolean).join("\n"))}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
