/**
 * Puja-specific icons the general icon set (lucide-react) doesn't have,
 * drawn in the same style (24px grid, 2px rounded strokes, currentColor)
 * so they sit next to lucide icons and stay sharp at any size.
 *
 * Use these instead of emoji: emoji come from the device's emoji font, so
 * they look different (and often blurry) on every phone / PC.
 */

export function DiyaIcon({ className = "h-5 w-5", strokeWidth = 2, ...props }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {/* flame */}
      <path d="M12 2.5c1.7 2 2.5 3.6 2.5 4.9a2.5 2.5 0 0 1-5 0c0-1.3.8-2.9 2.5-4.9Z" fill="currentColor" fillOpacity="0.2" />
      {/* lamp bowl with spout */}
      <path d="M2.5 12.5h16.5l2.5-1.5c-.4 4.4-4.4 7.5-9.5 7.5s-8.9-2.4-9.5-6Z" />
      {/* base */}
      <path d="M9 21.5h6" />
    </svg>
  );
}

/** ॐ as text: a font glyph, so it is as crisp as the surrounding text. */
export function OmIcon({ className = "text-lg", ...props }) {
  return (
    <span aria-hidden="true" className={`inline-block font-semibold leading-none ${className}`} {...props}>
      ॐ
    </span>
  );
}
