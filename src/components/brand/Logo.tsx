/**
 * Símbolo "ticket + pulso". O desenho é o mesmo de src/brand/ (icon.svg e icon-small.svg).
 * Use `variant="small"` até 32 px: traços mais grossos e um pico só.
 */
const ART = {
  full: {
    rx: 14,
    ticket: "M11 21a5 5 0 0 1 5-5h32a5 5 0 0 1 5 5v5a6 6 0 0 0 0 12v5a5 5 0 0 1-5 5H16a5 5 0 0 1-5-5v-5a6 6 0 0 0 0-12z",
    ticketWidth: 4.5,
    pulse: "M19 32h7l3-7 6 14 3-7h7",
    pulseWidth: 4,
  },
  small: {
    rx: 12,
    ticket: "M8 19a5 5 0 0 1 5-5h38a5 5 0 0 1 5 5v6a7 7 0 0 0 0 14v6a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5v-6a7 7 0 0 0 0-14z",
    ticketWidth: 6.5,
    pulse: "M19 33h9l4-9 4 9h9",
    pulseWidth: 6,
  },
};

type Props = {
  size?: number;
  /** Nome acessível. Sem ele o símbolo é decorativo. */
  title?: string;
  variant?: keyof typeof ART;
  className?: string;
};

export function Logo({ size = 40, title, variant = "full", className }: Props) {
  const a = ART[variant];
  return (
    <svg
      viewBox="0 0 64 64" width={size} height={size} fill="none" className={className}
      // o canto acompanha o do desenho, para um contorno em CSS seguir a borda
      style={{ borderRadius: (a.rx / 64) * size }}
      {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
    >
      <rect width="64" height="64" rx={a.rx} fill="#191919" />
      <path d={a.ticket} stroke="#FFFFFF" strokeWidth={a.ticketWidth} strokeLinejoin="round" />
      <path d={a.pulse} stroke="#8C9BFF" strokeWidth={a.pulseWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
