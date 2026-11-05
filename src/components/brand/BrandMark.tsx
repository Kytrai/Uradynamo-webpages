import { useId } from "react";

/**
 * UraDynamo logo mark: a leaping figure in front of a rose-gold crescent.
 * Vector redraw of the official logo (traced from the brand artwork).
 * `knockout` is the background colour: it draws the thin gap that separates
 * the figure from the crescent, so pass the colour of the surface behind.
 */
export const MARK_VIEWBOX = "70 70 850 895";
export const MARK_CRESCENT = "M376 93A437.6 437.6 0 1 1 343 940A424.3 424.3 0 1 0 376 93Z";
export const MARK_FIGURE = "M77 917C77 911 115 871 136 854C161 834 187 816 205 806C207 804 212 802 216 800C220 797 228 793 236 789C243 785 250 781 253 780C257 777 269 771 290 762C324 746 378 717 414 694C465 662 526 601 542 567C547 556 551 556 553 564C554 567 555 571 556 574C561 591 555 624 543 647C509 716 449 758 342 789C333 792 321 795 317 797C313 798 309 799 309 799C305 799 261 814 242 821C238 823 229 826 224 828C213 833 196 840 187 845C160 858 115 887 101 899C78 919 77 920 77 917ZM481 871C481 869 488 861 502 846C518 827 530 809 547 780C587 711 600 661 594 598C587 528 538 489 466 495C446 497 421 502 408 507C366 524 337 541 306 567C290 580 288 582 286 582C278 582 311 547 346 518C366 502 369 500 381 492C406 476 414 472 442 459C477 444 499 437 531 430C560 423 568 423 584 427C611 436 622 444 647 475C665 498 676 546 671 586C670 597 665 627 664 629C663 629 662 634 661 639C651 674 625 723 595 764C584 778 551 814 536 828C491 868 481 876 481 871ZM691 503C691 502 689 498 688 493C677 461 653 431 625 418C618 414 616 410 621 407C660 388 661 388 684 370C707 353 737 322 752 302C753 300 756 296 758 294C768 282 793 242 807 214C825 178 842 125 846 94C848 80 850 75 853 79C856 85 853 158 849 176C848 181 847 188 846 192C843 209 837 233 829 253C827 258 825 265 823 268C817 286 808 308 795 332C787 349 784 354 771 374C763 386 755 398 732 432C719 453 705 479 699 494C696 504 694 506 691 503ZM574 368C551 362 536 347 530 325C519 283 550 244 594 244C620 244 649 267 654 292C659 315 652 336 636 352C618 370 599 375 574 368Z";

/** Rose-gold gradient stops shared by the logo ring and crescent. */
export const ROSE_GOLD_STOPS: readonly (readonly [string, string])[] = [
  ["0", "#d9a589"],
  ["0.3", "#f6dccb"],
  ["0.55", "#c48466"],
  ["0.8", "#e7bca4"],
  ["1", "#a7664a"],
];

export function BrandMark({
  className = "",
  knockout = "var(--color-paper)",
  figure = "#1e3928",
  title,
}: {
  className?: string;
  knockout?: string;
  figure?: string;
  title?: string;
}) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox={MARK_VIEWBOX}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        {/* Metallic rose gold, linear-gradient(145deg, …) in SVG terms. */}
        <linearGradient id={`rg-${id}`} x1="0.21" y1="0.09" x2="0.79" y2="0.91">
          {ROSE_GOLD_STOPS.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <path fill={`url(#rg-${id})`} d={MARK_CRESCENT} />
      <path
        fill={figure}
        stroke={knockout}
        strokeWidth="14"
        strokeLinejoin="round"
        paintOrder="stroke"
        d={MARK_FIGURE}
      />
    </svg>
  );
}
