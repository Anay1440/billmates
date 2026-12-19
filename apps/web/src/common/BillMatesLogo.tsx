interface BillMatesLogoProps {
  size: number;
  className?: string;
}

export function BillMatesLogo({ size, className = "" }: BillMatesLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="260 260 480 480"
      width={size}
      height={size}
      role="img"
      aria-label="BillMates logo"
      className={`bm-logo shrink-0 ${className}`.trim()}
    >
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="44">
        <path d="M 390.1 484.6 A 111 111 0 0 1 500.0 389.0" />
        <path d="M 609.9 515.4 A 111 111 0 0 1 500.0 611.0" />
        <path d="M 476.0 525.2 C 492.0 508.7, 508.0 491.3, 524.0 474.8" />
      </g>
      <circle cx="500" cy="500" r="215" fill="none" stroke="currentColor" strokeWidth="34" />
    </svg>
  );
}
