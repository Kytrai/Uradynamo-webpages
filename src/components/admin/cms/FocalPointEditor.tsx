"use client";

import { useRef } from "react";

const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));

/**
 * Click or drag on the photo to mark its most important spot (e.g. a face).
 * Keyboard: focus the marker and use the arrow keys (Shift = bigger steps).
 * The previews show how the photo is cropped in the site's layouts.
 */
export function FocalPointEditor({
  src,
  focalX,
  focalY,
  onChange,
}: {
  src: string;
  focalX: number;
  focalY: number;
  onChange: (x: number, y: number) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const setFromPointer = (e: React.PointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    onChange(clamp(((e.clientX - r.left) / r.width) * 100), clamp(((e.clientY - r.top) / r.height) * 100));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    onChange(clamp(focalX + m[0]), clamp(focalY + m[1]));
  };

  const position = `${focalX}% ${focalY}%`;

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm text-ink-soft">
          Napauta tai vedä kuvan tärkeimpään kohtaan. Rajaukset pitävät sen aina näkyvissä.
        </p>
        <div
          ref={frame}
          className="relative mx-auto w-fit max-w-full cursor-crosshair touch-none select-none overflow-hidden rounded-xl bg-paper-deep"
          onPointerDown={(e) => {
            dragging.current = true;
            (e.target as Element).setPointerCapture?.(e.pointerId);
            setFromPointer(e);
          }}
          onPointerMove={(e) => dragging.current && setFromPointer(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" draggable={false} className="block max-h-[42dvh] w-auto max-w-full" />
          <button
            type="button"
            onKeyDown={onKey}
            aria-label={`Tärkein kohta: ${focalX} % vasemmalta, ${focalY} % ylhäältä. Siirrä nuolinäppäimillä.`}
            className="absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-pine/70 shadow-[0_0_0_2px_rgba(26,53,47,0.8)] focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-rose"
            style={{ left: `${focalX}%`, top: `${focalY}%` }}
          >
            <span aria-hidden="true" className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
          </button>
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Näin kuva rajautuu sivuilla</p>
        <div className="flex flex-wrap items-end gap-3">
          {[
            { label: "Leveä", ratio: "21 / 9" },
            { label: "Vaaka", ratio: "4 / 3" },
            { label: "Pysty", ratio: "4 / 5" },
          ].map((p) => (
            <figure key={p.label}>
              <div className="h-20 overflow-hidden rounded-lg bg-paper-deep sm:h-24" style={{ aspectRatio: p.ratio }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="h-full w-full object-cover" style={{ objectPosition: position }} />
              </div>
              <figcaption className="mt-1 text-xs text-ink-soft">{p.label}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}
