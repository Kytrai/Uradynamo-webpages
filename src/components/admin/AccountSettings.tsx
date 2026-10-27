"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { buttonClass } from "@/components/ui/ButtonLink";
import { csrfToken, setCsrfToken } from "@/lib/cloudflare/client";
import { emailSchema } from "@/lib/validation";
import { Card, PageHeader, inputClass, labelClass } from "./ui";

type Account = {
  email: string;
  hasPassword: boolean;
  mustChangePassword: boolean;
  needsCurrentPassword: boolean;
  authMethod: "password" | "magic_link";
  passwordChangedAt: number | null;
};

const errors: Record<string, string> = {
  wrong_password: "Nykyinen salasana on väärin.",
  password_too_short: "Uuden salasanan pitää olla vähintään 12 merkkiä pitkä.",
  password_too_long: "Uusi salasana on liian pitkä (enintään 128 merkkiä).",
  password_too_common: "Salasana on liian helppo arvata. Käytä esimerkiksi useamman sanan lausetta.",
  password_contains_email: "Salasana ei saa sisältää sähköpostiosoitettasi.",
  password_reused: "Uusi salasana ei voi olla sama kuin nykyinen.",
  password_required: "Aseta uusi salasana.",
  current_password_required: "Vahvista sähköpostin vaihto nykyisellä salasanalla.",
  invalid_email: "Tarkista sähköpostiosoite.",
  email_taken: "Tällä sähköpostilla on jo ylläpitotunnus.",
  nothing_to_change: "Et muuttanut mitään.",
  rate_limited: "Liian monta yritystä. Odota 15 minuuttia ja yritä uudelleen.",
};

const fmt = (ms: number) =>
  new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", dateStyle: "short", timeStyle: "short" }).format(new Date(ms));

/** Change the signed-in admin's sign-in email and password. */
export function AccountSettings() {
  const router = useRouter();
  const ids = { email: useId(), current: useId(), next: useId(), repeat: useId(), rules: useId(), confirm: useId() };
  const [account, setAccount] = useState<Account | null>(null);
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const [confirm, setConfirm] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    const session = await (await fetch("/api/admin/session")).json();
    if (!session.csrf) throw new Error();
    setCsrfToken(session.csrf);
    const value = (await (await fetch("/api/admin/account")).json()) as Account;
    setAccount(value);
    setEmail(value.email);
  }
  useEffect(() => {
    void Promise.resolve()
      .then(load)
      .catch(() => window.location.assign(new URL("/admin/login", window.location.origin).href));
  }, []);

  if (!account) return <p role="status">Ladataan…</p>;

  const passwordNeeded = account.mustChangePassword || !account.hasPassword;
  const value = email.trim();
  const emailChanged = value.toLowerCase() !== account.email.toLowerCase();
  // The address is checked in the browser before anything is sent; the server
  // checks it again and never trusts this copy alone.
  const emailValid = emailSchema.safeParse(value).success;
  const changingPassword = next !== "" || repeat !== "";
  const tooShort = changingPassword && [...next].length < 12;
  const mismatch = changingPassword && next !== repeat;
  // The current password is asked for in the password fields only when a new
  // one is set. The address change turns on saving by itself and gets its own
  // confirmation field below the address instead.
  const currentNeeded = account.needsCurrentPassword && changingPassword;
  const confirmNeeded = emailChanged && account.needsCurrentPassword;
  const canSave =
    !busy &&
    (emailChanged || changingPassword || passwordNeeded) &&
    (!emailChanged || emailValid) &&
    (!changingPassword || (!tooShort && !mismatch)) &&
    (!passwordNeeded || (next !== "" && !tooShort && !mismatch)) &&
    (!currentNeeded || current !== "");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const nextEmail = email.trim();
    const changed = nextEmail.toLowerCase() !== account!.email.toLowerCase();
    if (changed && !emailSchema.safeParse(nextEmail).success) {
      setStatus({ ok: false, text: errors.invalid_email });
      return;
    }
    // Saving an address change needs the current password as a separate
    // confirmation. The Save button is already active without it, so an empty
    // confirmation is caught here, before anything is sent.
    const proof = current !== "" ? current : confirm;
    if (changed && account!.needsCurrentPassword && proof === "") {
      setStatus({ ok: false, text: errors.current_password_required });
      document.getElementById(ids.confirm)?.focus();
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/admin/account", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify({
          currentPassword: proof !== "" ? proof : undefined,
          email: changed ? nextEmail : undefined,
          newPassword: changingPassword ? next : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        window.location.assign(new URL("/admin/login", window.location.origin).href);
        return;
      }
      if (!response.ok) {
        setStatus({ ok: false, text: errors[data.error] ?? "Tallennus epäonnistui. Yritä uudelleen." });
        return;
      }
      const wasForced = account!.mustChangePassword;
      setCurrent("");
      setConfirm("");
      setNext("");
      setRepeat("");
      await load();
      setStatus({
        ok: true,
        text: `Tallennettu.${data.passwordChanged ? " Salasana on vaihdettu." : ""} Muut kirjautumiset on kirjattu ulos. Kirjaudu jatkossa osoitteella ${data.email}.`,
      });
      if (wasForced) {
        router.push("/admin");
        router.refresh();
      }
    } catch {
      setStatus({ ok: false, text: "Yhteysvirhe. Tarkista verkkoyhteys ja yritä uudelleen." });
    } finally {
      setBusy(false);
    }
  }

  const passwordInput = (id: string, label: string, value: string, set: (v: string) => void, autoComplete: string, describedBy?: string) => (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => set(e.target.value)}
        autoComplete={autoComplete}
        aria-describedby={describedBy}
        maxLength={128}
        className={inputClass}
      />
    </div>
  );

  return (
    <>
      <PageHeader
        title="Oma tili"
        lead="Kirjautumissähköposti ja salasana. Muutokset kirjaavat ulos kaikki muut laitteet, joilla olet kirjautuneena."
      />
      {account.mustChangePassword && (
        <div role="alert" className="mb-6 max-w-2xl rounded-2xl border border-rose/40 bg-rose-soft px-5 py-4">
          <p className="font-semibold">Vaihda oletussalasana ennen jatkamista.</p>
          <p className="mt-1 text-[0.95rem]">
            Kirjauduit oletustunnuksilla. Aseta oma salasana, niin muu ylläpito avautuu. Voit samalla vaihtaa
            kirjautumissähköpostin omaksi osoitteeksesi.
          </p>
        </div>
      )}
      <form onSubmit={save} className="max-w-2xl space-y-6" noValidate>
        <Card title="Kirjautumissähköposti">
          <label htmlFor={ids.email} className={labelClass}>
            Sähköposti
          </label>
          <input
            id={ids.email}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={254}
            className={inputClass}
            aria-invalid={emailChanged && !emailValid ? true : undefined}
            aria-describedby={emailChanged && !emailValid ? `${ids.email}-error` : `${ids.email}-hint`}
          />
          {emailChanged && !emailValid ? (
            <p id={`${ids.email}-error`} role="alert" className="mt-1.5 text-sm text-error">
              {errors.invalid_email}
            </p>
          ) : (
            <p id={`${ids.email}-hint`} className="mt-1.5 text-sm text-ink-soft">
              Tällä osoitteella kirjaudut ylläpitoon. Unohtuneen salasanan palautuslinkki lähetetään tähän osoitteeseen.
              Osoitteen vaihto vahvistetaan erikseen nykyisellä salasanalla – salasana itse pysyy ennallaan.
            </p>
          )}
          {confirmNeeded && (
            <div className="mt-4">
              <label htmlFor={ids.confirm} className={labelClass}>
                Vahvista nykyisellä salasanalla
              </label>
              <input
                id={ids.confirm}
                type={show ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="current-password"
                maxLength={128}
                aria-describedby={`${ids.confirm}-hint`}
                className={inputClass}
              />
              <p id={`${ids.confirm}-hint`} className="mt-1.5 text-sm text-ink-soft">
                Salasana ei muutu – se vain vahvistaa, että sähköpostiosoitteen vaihdit sinä.
              </p>
            </div>
          )}
        </Card>

        <Card title={passwordNeeded ? "Aseta uusi salasana" : "Vaihda salasana"}>
          <div className="space-y-4">
            {account.needsCurrentPassword && (
              <div>
                {passwordInput(ids.current, "Nykyinen salasana", current, setCurrent, "current-password", `${ids.current}-hint`)}
                <p id={`${ids.current}-hint`} className="mt-1.5 text-sm text-ink-soft">
                  {changingPassword || passwordNeeded
                    ? "Vahvistaa salasananvaihdon."
                    : "Vain salasanan vaihtoa varten – sähköpostin vaihdolla on oma vahvistuskenttä."}
                </p>
              </div>
            )}
            {passwordInput(ids.next, "Uusi salasana", next, setNext, "new-password", ids.rules)}
            {passwordInput(ids.repeat, "Uusi salasana uudelleen", repeat, setRepeat, "new-password")}
            <label className="flex min-h-11 items-center gap-2 text-[0.95rem]">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-5 w-5 accent-[var(--color-pine)]" />
              Näytä salasanat
            </label>
            <ul id={ids.rules} className="space-y-1 text-sm" aria-live="polite">
              <li className={next && !tooShort ? "text-pine" : "text-ink-soft"}>{next && !tooShort ? "✓" : "•"} Vähintään 12 merkkiä</li>
              <li className={repeat && !mismatch ? "text-pine" : "text-ink-soft"}>{repeat && !mismatch ? "✓" : "•"} Salasanat ovat samat</li>
              <li className="text-ink-soft">• Vinkki: useamman sanan lause on helppo muistaa ja vaikea arvata.</li>
            </ul>
            {account.passwordChangedAt && (
              <p className="text-sm text-ink-soft">Salasana vaihdettu viimeksi {fmt(account.passwordChangedAt)}.</p>
            )}
          </div>
        </Card>

        {status && (
          <p role={status.ok ? "status" : "alert"} className={`break-words ${status.ok ? "text-pine" : "text-error"}`}>
            {status.text}
          </p>
        )}
        <button type="submit" disabled={!canSave} className={buttonClass("primary", "disabled:opacity-50")}>
          {busy ? "Tallennetaan…" : "Tallenna muutokset"}
        </button>
      </form>
    </>
  );
}
