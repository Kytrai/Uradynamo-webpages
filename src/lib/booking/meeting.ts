/**
 * Meeting methods (tapaamistavat) shared by the booking form (browser), emails
 * and the server. No database imports here: the admin and booking APIs map
 * their rows to these plain values.
 */

export type MeetingMethodKind = "phone" | "whatsapp" | "video" | "in_person" | "other";
export type Caller = "us" | "customer";

export type MeetingMethodFields = {
  id: string;
  name: string;
  kind: MeetingMethodKind;
  details: string;
  location: string;
  link: string;
  caller: Caller;
};

/** What the booking page receives: ready-to-show instructions as well. */
export type MeetingMethodOption = MeetingMethodFields & {
  /** Instructions without the customer's phone number (the email fills it in). */
  instructions: string;
};

export const meetingKindLabels: Record<MeetingMethodKind, string> = {
  phone: "Puhelu",
  whatsapp: "WhatsApp",
  video: "Videopuhelu",
  in_person: "Paikan päällä",
  other: "Muu",
};

/** True when the customer's phone number is needed to arrange the meeting. */
export const needsPhone = (kind: MeetingMethodKind) => kind === "phone" || kind === "whatsapp";

/**
 * The instruction shown under the method in the booking form and included in
 * the confirmation/reminder. `phone` is the customer's number, known only when
 * the booking is created; the form preview omits it.
 */
export function meetingInstructions(method: MeetingMethodFields, phone?: string): string {
  const parts: string[] = [];
  if (method.kind === "in_person") {
    if (method.location.trim()) parts.push(method.location.trim());
    if (method.details.trim()) parts.push(method.details.trim());
  } else if (method.kind === "video") {
    parts.push(method.link.trim() || "Kokouslinkki lähetetään erikseen.");
    if (method.details.trim()) parts.push(method.details.trim());
  } else if (needsPhone(method.kind)) {
    const channel = method.kind === "whatsapp" ? "WhatsAppilla" : "puhelimitse";
    if (method.caller === "us") {
      parts.push(phone ? `Soitan sinulle ${channel} numeroon ${phone}.` : `Soitan sinulle ${channel}.`);
    } else {
      parts.push(`Soita meille ${channel}.`);
    }
    if (method.details.trim()) parts.push(method.details.trim());
  } else if (method.details.trim()) {
    parts.push(method.details.trim());
  }
  return parts.join("\n");
}

/** Short one-line hint for compact lists (falls back to the kind label). */
export function meetingShortHint(method: MeetingMethodFields): string {
  if (method.kind === "in_person") return method.location.trim() || meetingKindLabels.in_person;
  if (method.kind === "video") return method.link.trim() || "Linkki lähetetään erikseen";
  if (needsPhone(method.kind)) return method.caller === "us" ? "Soitamme sinulle" : "Soitat meille";
  return method.details.trim() || meetingKindLabels.other;
}
