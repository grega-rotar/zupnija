/**
 * The parish logo: a cross in a ring, with an arc in each quarter. Drawn from
 * "LOGO - župnija Pirniče - vektorsko.jpg" (Blaž Jezeršek, 2026-11-16); the
 * arc ends sit inside the ring, so no clip path (and no id) is needed.
 */
export function ParishLogo({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" fill="none" stroke="currentColor" aria-hidden="true" className={className}>
      <circle r="46.45" strokeWidth="2.3" />
      <path d="M0-46V46M-46 0H46" strokeWidth="6.6" />
      <path
        d="M-7.1-45.5V-34.4A27.3 27.3 0 0 1-34.4-7.1H-45.5M7.1-45.5V-34.4A27.3 27.3 0 0 0 34.4-7.1H45.5M-7.1 45.5V34.4A27.3 27.3 0 0 0-34.4 7.1H-45.5M7.1 45.5V34.4A27.3 27.3 0 0 1 34.4 7.1H45.5"
        strokeWidth="3.6"
      />
    </svg>
  );
}
