import { describe, expect, it } from "vitest";
import { bookingTexts } from "@/content/booking";
import { emailDefaults, emailTexts, type EmailContent } from "@/lib/cms/emails";
import { contentSchema } from "@/lib/cms/fields";
import { getPageDefinition } from "@/lib/cms/pages";
import { sanitizeRichText } from "@/lib/cms/sanitize";
import { bookingCancellationEmail, bookingConfirmationEmail, bookingGroupConfirmationEmail } from "@/lib/email/templates";

const booking = {
  bookingId: "b1",
  serviceName: "Fysioterapia",
  date: "2030-01-07",
  startTime: "09:00",
  endTime: "10:00",
  name: "Maija",
  email: "m@x.fi",
  siteUrl: "https://uradynamo.fi",
};
const group = { ...booking, groupId: "g1", occurrences: [booking, { ...booking, date: "2030-01-14" }] };
type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
const edited = () => structuredClone(emailDefaults) as Mutable<EmailContent>;

describe("customer email texts as an admin settings page", () => {
  it("is a valid settings page", () => {
    const def = getPageDefinition("sahkopostit")!;
    expect(def).toMatchObject({ group: "settings" });
    expect(contentSchema(def.fields, sanitizeRichText).safeParse(def.defaults).success).toBe(true);
  });

  it("defaults reproduce the previous messages", () => {
    const c = bookingConfirmationEmail(booking);
    expect(c.subject).toBe("Varausvahvistus: Fysioterapia maanantai 7.1.2030 klo 9.00");
    expect(c.text.split("\n").slice(0, 3)).toEqual(["Ajanvarauksesi on vahvistettu", "", "Hei Maija, kiitos varauksesta! Tässä varauksesi tiedot."]);
    expect(c.text).toContain(`${bookingTexts.cancellation}\n\nYhteydenottolomake: https://uradynamo.fi/yhteystiedot\n\nTervetuloa!`);
    const g = bookingGroupConfirmationEmail(group);
    expect(g.subject).toBe("Varausvahvistus: Fysioterapia (2 aikaa)");
    expect(g.text).toContain("Hei Maija, kiitos varauksesta! Varasit 2 aikaa. Tässä kaikkien aikojen tiedot.");
    const x = bookingCancellationEmail(booking);
    expect(x.subject).toBe("Varaus peruttu: Fysioterapia maanantai 7.1.2030 klo 9.00");
    expect(x.text).toContain("Varauksesi on peruttu\n\nHei Maija, alla oleva varaus on peruttu.");
    expect(x.text).toContain("Voit varata uuden ajan osoitteessa https://uradynamo.fi/ajanvaraus tai ottaa yhteyttä: https://uradynamo.fi/yhteystiedot");
  });

  it("uses edited texts with placeholders, keeps the cancellation rule and escapes HTML", () => {
    const t = edited();
    t.confirmation.subject = "Tervetuloa";
    t.confirmation.intro = "Moi {nimi} <b>!</b>";
    t.confirmation.groupIntro = "{nimi}: {aikoja} aikaa, {tuntematon}";
    t.confirmation.closing = "Nähdään!";
    t.cancellation.closing = "Uusi aika: {ajanvaraus}";
    const c = bookingConfirmationEmail(booking, t);
    expect(c.subject).toBe("Tervetuloa: Fysioterapia maanantai 7.1.2030 klo 9.00");
    expect(c.text).toContain("Moi Maija <b>!</b>");
    expect(c.html).toContain("Moi Maija &lt;b&gt;!&lt;/b&gt;");
    expect(c.text).toContain(bookingTexts.cancellation);
    expect(c.text).toContain("Nähdään!");
    expect(bookingGroupConfirmationEmail(group, t).text).toContain("Maija: 2 aikaa, {tuntematon}");
    expect(bookingCancellationEmail(booking, t).text).toContain("Uusi aika: https://uradynamo.fi/ajanvaraus");
  });

  it("emptied or missing texts fall back to the defaults", () => {
    const t = edited();
    t.confirmation.title = " ";
    expect(emailTexts(t).confirmation.title).toBe("Ajanvarauksesi on vahvistettu");
    expect(emailTexts({ cancellation: { subject: "Peruttu" } })).toEqual({
      confirmation: emailDefaults.confirmation,
      cancellation: { ...emailDefaults.cancellation, subject: "Peruttu" },
      reminder: emailDefaults.reminder,
      meeting: emailDefaults.meeting,
    });
  });
});
