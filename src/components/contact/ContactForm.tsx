"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import {useSearchParams} from 'next/navigation';
import { buttonClass } from "@/components/ui/ButtonLink";
import { Field } from "@/components/ui/Field";
import { Turnstile } from "@/components/ui/Turnstile";
import { contactSchema, fieldErrors } from "@/lib/validation";

type Status = "idle" | "sending" | "sent" | "error";
type Topic = "koulutus" | "ryhma" | "yleinen";

const prompts: Record<Topic, string> = {
  koulutus: "Kerro organisaatiostanne, kohderyhmästä ja toivotusta aiheesta tai ajankohdasta.",
  ryhma: "Kerro ryhmän koosta, toiveista ja sopivista ajoista.",
  yleinen: "",
};

type Texts = { formNote: string; successTitle: string; successText: string };

/** Keep the query-dependent boundary invisible so the complete form is present
 * in static HTML. Suspending the entire form shifts the desktop page on hydrate. */
function QueryTopic({onTopic}:{onTopic:(topic:Topic|undefined)=>void}) {
  const query=useSearchParams().get('aihe');
  useEffect(()=>{onTopic(['koulutus','ryhma','yleinen'].includes(query??'')?query as Topic:undefined);},[query,onTopic]);
  return null;
}

export function ContactForm({ topic: initialTopic, texts }: { topic?: Topic; texts: Texts }) {
  const [queryTopic,setQueryTopic]=useState<Topic|undefined>();
  const topic=initialTopic??queryTopic;
  const [values, setValues] = useState({ name: "", email: "", phone: "", message: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [errorText, setErrorText] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const startedAt = useRef(0);
  const submissionKey = useRef<string | null>(null);
  const [turnstileToken,setTurnstileToken] = useState("");
  const [challengeReset,setChallengeReset] = useState(0);
  const doneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  useEffect(() => {
    if (status === "sent") doneRef.current?.focus();
  }, [status]);

  const set = (key: keyof typeof values) => (v: string) => setValues((s) => ({ ...s, [key]: v }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = contactSchema.safeParse({ ...values, topic });
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      const first = ["name", "email", "phone", "message"].find((k) => errs[k]);
      if (first) document.getElementById(`contact-${first}`)?.focus();
      return;
    }
    setErrors({});
    if (!turnstileToken) return;
    submissionKey.current ??= crypto.randomUUID();
    setStatus("sending");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          idempotencyKey: submissionKey.current,
          turnstileToken,
          topic,
          website: honeypot,
          elapsedMs: Date.now() - startedAt.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatus("sent");
        return;
      }
      if (res.status === 422 && data.fields) {
        setErrors(data.fields);
        setStatus("idle");
        return;
      }
      setErrorText(
        res.status === 429
          ? "Liian monta viestiä lyhyessä ajassa. Yritä hetken päästä uudelleen."
          : "Viestin lähetys epäonnistui. Yritä hetken päästä uudelleen.",
      );
      setStatus("error");
    } catch {
      setErrorText("Yhteysvirhe. Tarkista verkkoyhteys ja yritä uudelleen.");
      setStatus("error");
    } finally {
      setTurnstileToken("");
      setChallengeReset(n => n + 1);
    }
  }

  if (status === "sent") {
    return (
      <div ref={doneRef} tabIndex={-1} role="status" className="rounded-[1.5rem] bg-pine-soft p-8 outline-none sm:p-10">
        <h2 className="text-title">{texts.successTitle}</h2>
        <p className="mt-4 text-lead text-ink-soft">{texts.successText}</p>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-6" aria-describedby="contact-required-note">
      <Suspense fallback={null}><QueryTopic onTopic={setQueryTopic}/></Suspense>
      <p id="contact-required-note" className="text-sm text-ink-soft">
        {texts.formNote}
      </p>
      <Field id="contact-name" name="name" label="Nimi" required autoComplete="name" value={values.name} error={errors.name} onChange={set("name")} />
      <Field
        id="contact-email"
        name="email"
        label="Sähköposti"
        type="email"
        required
        autoComplete="email"
        inputMode="email"
        value={values.email}
        error={errors.email}
        onChange={set("email")}
      />
      <Field
        id="contact-phone"
        name="phone"
        label="Puhelin"
        type="tel"
        autoComplete="tel"
        inputMode="tel"
        value={values.phone}
        error={errors.phone}
        onChange={set("phone")}
      />
      <Field
        id="contact-message"
        name="message"
        label="Viesti"
        required
        multiline
        value={values.message}
        error={errors.message}
        hint={topic ? prompts[topic] || undefined : undefined}
        onChange={set("message")}
      />
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="contact-website">Jätä tämä kenttä tyhjäksi</label>
        <input id="contact-website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
      </div>
      <div role="alert" className="empty:hidden rounded-2xl bg-rose-soft px-5 py-4">
        {status === "error" ? errorText : ""}
      </div>
      <div>
        <Turnstile action="contact" onToken={setTurnstileToken} reset={challengeReset} defer />
        <button
          type="submit"
          disabled={status === "sending" || !turnstileToken}
          aria-busy={status === "sending"}
          className={buttonClass("primary", "w-full disabled:opacity-60 sm:w-auto")}
        >
          {status === "sending" ? "Lähetetään…" : "Lähetä viesti"}
        </button>
      </div>
    </form>
  );
}
