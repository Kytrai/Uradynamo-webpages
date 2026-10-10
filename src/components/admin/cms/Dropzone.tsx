"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ACCEPT_ATTR } from "./upload";

/**
 * Drop area for images: drag & drop, click/keyboard via the button, and paste
 * (Ctrl/Cmd+V) while `pasteTarget` is active. Works with mouse, touch and keyboard.
 */
export function Dropzone({
  onFiles,
  multiple = true,
  title = "Vedä kuvat tähän",
  buttonLabel = "Valitse kuvat",
  hint = "JPEG, PNG tai WebP. Kuvat pienennetään ja optimoidaan automaattisesti.",
  pasteTarget = false,
  compact = false,
  disabled = false,
  testId,
  accept = ACCEPT_ATTR,
  icon = "image",
}: {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  title?: string;
  buttonLabel?: string;
  hint?: string;
  pasteTarget?: boolean;
  compact?: boolean;
  disabled?: boolean;
  testId?: string;
  /** File input `accept` (defaults to images). */
  accept?: string;
  icon?: "image" | "video";
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const onFilesRef = useRef(onFiles);
  useEffect(() => {
    onFilesRef.current = onFiles;
  });

  useEffect(() => {
    if (!pasteTarget || disabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        onFilesRef.current(multiple ? files : files.slice(0, 1));
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [pasteTarget, multiple, disabled]);

  const hasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes("Files");

  return (
    <div
      data-testid={testId}
      onDragEnter={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(e) => {
        if (disabled) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
      className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition-colors ${
        over ? "border-pine bg-pine-soft/60" : "border-ink/20 bg-white/60 hover:border-pine/50"
      } ${compact ? "gap-2 p-4" : "gap-3 p-6 sm:p-10"} ${disabled ? "opacity-60" : ""}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width={compact ? 28 : 40} height={compact ? 28 : 40} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-pine">
        {icon === "video" ? (
          <>
            <rect x="2.5" y="5" width="14" height="14" rx="3" />
            <path d="m16.5 10 5-3v10l-5-3" strokeLinejoin="round" />
          </>
        ) : (
          <>
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <circle cx="9" cy="10" r="1.8" />
            <path d="m4 18 5-5 3.5 3.5L15 14l5 4" strokeLinejoin="round" />
          </>
        )}
      </svg>
      <p className={`font-semibold ${compact ? "text-[0.95rem]" : "text-lg"}`}>{over ? "Pudota kuvat" : title}</p>
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-describedby={hintId}
        className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 font-semibold text-paper hover:bg-pine-deep disabled:opacity-60"
      >
        {buttonLabel}
      </button>
      <p id={hintId} className="max-w-sm text-sm text-ink-soft">
        {hint}
        {pasteTarget ? " Voit myös liittää kuvan leikepöydältä (Ctrl+V)." : ""}
      </p>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}

export function UploadProgressList({
  queue,
  rejected,
  onDismiss,
  rejectedHint = "ei JPEG/PNG/WebP",
}: {
  queue: { key: string; name: string; previewUrl: string; progress: number; status: string; error?: string }[];
  rejected: string[];
  onDismiss: (key: string) => void;
  rejectedHint?: string;
}) {
  if (!queue.length && !rejected.length) return null;
  return (
    <div className="space-y-2" aria-live="polite">
      {rejected.length > 0 && (
        <p role="alert" className="break-words rounded-xl bg-rose-soft px-4 py-2 text-sm [overflow-wrap:anywhere]">
          Ohitettiin ({rejectedHint}): {rejected.join(", ")}
        </p>
      )}
      <ul className="space-y-2">
        {queue.map((q) => (
          <li key={q.key} className="flex items-center gap-3 rounded-xl border border-line bg-white/80 p-2">
            {q.previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={q.previewUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
            ) : (
              <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-pine text-paper">
                <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current">
                  <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
                </svg>
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{q.name}</p>
              {q.status === "error" ? (
                <p className="break-words text-sm text-error [overflow-wrap:anywhere]">{q.error}</p>
              ) : (
                <div
                  role="progressbar"
                  aria-label={`Ladataan ${q.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={q.progress}
                  className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper-deep"
                >
                  <div className={`h-full rounded-full transition-[width] ${q.status === "done" ? "bg-pine" : "bg-rose"}`} style={{ width: `${q.status === "waiting" ? 0 : q.progress}%` }} />
                </div>
              )}
            </div>
            <span className="shrink-0 text-sm text-ink-soft">
              {q.status === "done" ? "Valmis ✓" : q.status === "waiting" ? "Jonossa" : q.status === "uploading" ? `${q.progress} %` : ""}
            </span>
            {(q.status === "done" || q.status === "error") && (
              <button type="button" onClick={() => onDismiss(q.key)} className="min-h-10 shrink-0 rounded-full px-3 text-sm hover:bg-paper-deep" aria-label={`Piilota ${q.name}`}>
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
