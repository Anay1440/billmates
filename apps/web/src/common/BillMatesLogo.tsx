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
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" transform="rotate(12 500 500)">
        <path
          strokeWidth="30"
          d="M 424 402 H 588 C 608 460, 564 528, 572 594 L 531 568 L 490 594 L 449 568 L 408 594 C 400 528, 444 460, 424 402 Z"
        />
        <path strokeWidth="26" d="M 480 456 H 540" />
        <path strokeWidth="26" d="M 470 510 H 514" />
      </g>
      <circle cx="500" cy="500" r="215" fill="none" stroke="currentColor" strokeWidth="34" />
    </svg>
  );
}
