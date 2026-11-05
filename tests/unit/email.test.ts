import { describe, expect, it } from "vitest";
import { bookingCancellationEmail, bookingCancellationNotificationEmail, bookingConfirmationEmail, contactNotificationEmail, escapeHtml } from "@/lib/email/templates";

const booking = {
  bookingId: "b1",
  serviceName: "Uraohjaus",
  date: "2030-01-07",
  startTime: "09:00",
  endTime: "10:00",
  name: "Testi <script>",
  email: "a@b.fi",
  siteUrl: "https://uradynamo.fi",
};

describe("email templates", () => {
  it("escapes user content in HTML", () => {
    expect(escapeHtml(`<a href="x">'`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;");
    const mail = bookingConfirmationEmail(booking);
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("Testi &lt;script&gt;");
  });

  it("includes service, date and time, and a UTC calendar event", () => {
    const mail = bookingConfirmationEmail(booking);
    expect(mail.subject).toContain("Uraohjaus");
    expect(mail.text).toContain("maanantai 7.1.2030 klo 9.00–10.00");
    expect(mail.ics).toContain("DTSTART:20300107T070000Z");
    expect(mail.ics).toContain("DTEND:20300107T080000Z");
  });

  it("builds the contact notification", () => {
    const mail = contactNotificationEmail({ name: "Maija", email: "m@x.fi", message: "Hei", topic: "koulutus" });
    expect(mail.subject).toBe("Yhteydenotto: Maija (Koulutus / organisaatio)");
  });
});

describe("cancellation email", () => {
  it("includes service, time and reason", () => {
    const mail = bookingCancellationEmail({ ...booking, cancelReason: "Sairastuminen" });
    expect(mail.subject).toBe("Varaus peruttu: Uraohjaus maanantai 7.1.2030 klo 9.00");
    expect(mail.text).toContain("Sairastuminen");
    expect(mail.text).toContain("https://uradynamo.fi/ajanvaraus");
  });
  it("includes the booking and admin link in the owner notification", () => {
    const mail = bookingCancellationNotificationEmail(booking);
    expect(mail.subject).toContain("Varaus peruttu (ylläpito): Uraohjaus");
    expect(mail.text).toContain("a@b.fi");
    expect(mail.text).toContain("https://uradynamo.fi/admin/varaukset/b1");
    expect(mail.html).toContain("Testi &lt;script&gt;");
  });
});
