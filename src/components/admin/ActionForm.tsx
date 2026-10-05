"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass } from "@/components/ui/ButtonLink";
import type { ActionResult } from "@/app/admin/(panel)/booking-actions";

type Action = (state: ActionResult | null, form: FormData) => Promise<ActionResult>;

/** Form bound to a server action, with pending state and a result message. */
export function ActionForm({
  action,
  children,
  submitLabel,
  variant = "primary",
  confirm,
  resetOnSuccess,
  className = "",
  compact,
}: {
  action: Action;
  children?: React.ReactNode;
  submitLabel: string;
  variant?: "primary" | "secondary";
  confirm?: string;
  resetOnSuccess?: boolean;
  className?: string;
  compact?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <div className={compact ? "" : "mt-4"}>
        <Submit label={submitLabel} variant={variant} compact={compact} />
      </div>
      {state && (
        <p role={state.ok ? "status" : "alert"} className={`mt-3 text-[0.95rem] ${state.ok ? "text-pine" : "text-error"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}

function Submit({ label, variant, compact }: { label: string; variant: "primary" | "secondary"; compact?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={buttonClass(variant, `${compact ? "min-h-10 px-4 text-sm" : ""} disabled:opacity-60`)}
    >
      {pending ? "Tallennetaan…" : label}
    </button>
  );
}
