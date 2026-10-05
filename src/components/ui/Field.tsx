import type { HTMLAttributes } from "react";

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  type?: string;
  multiline?: boolean;
  autoComplete?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  name?: string;
};

/** Labelled form field with hint and error wired up via aria-describedby. */
export function Field({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  required,
  type = "text",
  multiline,
  autoComplete,
  inputMode,
  name,
}: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  const base = `w-full rounded-2xl border bg-white/70 px-4 text-[1.0625rem] text-ink transition-colors placeholder:text-ink-soft/60 focus:bg-white focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 ${error ? "border-error" : "border-ink/20 hover:border-ink/40 focus:border-pine"}`;

  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-medium">
        {label}
        {required ? (
          <span aria-hidden="true" className="text-rose-text">
            {" "}*
          </span>
        ) : (
          <span className="font-normal text-ink-soft"> (valinnainen)</span>
        )}
      </label>
      {multiline ? (
        <textarea
          id={id}
          name={name ?? id}
          rows={5}
          value={value}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          className={`${base} min-h-36 py-3`}
        />
      ) : (
        <input
          id={id}
          name={name ?? id}
          type={type}
          value={value}
          required={required}
          autoComplete={autoComplete}
          inputMode={inputMode}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          className={`${base} min-h-13 py-3`}
        />
      )}
      {error && (
        <p id={errorId} className="mt-2 text-[0.9375rem] text-error">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="mt-2 text-[0.9375rem] text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}
