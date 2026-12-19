import { useId } from "react";

interface BillMatesLogoProps {
  size: number;
  className?: string;
}

const DOT_CENTERS: ReadonlyArray<readonly [number, number]> = [
  [715.0, 500.0],
  [580.5, 699.3],
  [285.0, 500.0],
  [419.5, 300.7],
];

export function BillMatesLogo({ size, className = "" }: BillMatesLogoProps) {
  const uid = useId();
  const clipId = `${uid}-inner-clip`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="176 176 648 648"
      width={size}
      height={size}
      role="img"
      aria-label="BillMates logo"
      className={`bm-logo shrink-0 ${className}`.trim()}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="500" cy="500" r="282" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="49">
          <path d="M 696.4 587.4 A 215 215 0 0 1 654.7 649.3" />
          <path d="M 492.5 714.9 A 215 215 0 0 1 419.5 699.3" />
          <path d="M 303.6 412.6 A 215 215 0 0 1 345.3 350.7" />
          <path d="M 507.5 285.1 A 215 215 0 0 1 580.5 300.7" />
          <path d="M 390.1 484.6 A 111 111 0 0 1 500.0 389.0" />
          <path d="M 609.9 515.4 A 111 111 0 0 1 500.0 611.0" />
          <path d="M 469.8 531.7 C 489.9 511.1, 510.1 488.9, 530.2 468.3" />
          <path d="M 622.0 398.0 A 175 175 0 0 1 698.0 390.0" />
          <path d="M 762.0 406.0 A 175 175 0 0 1 824.1 452.5" />
          <path d="M 378.0 602.0 A 175 175 0 0 1 302.0 610.0" />
          <path d="M 238.0 594.0 A 175 175 0 0 1 175.9 547.5" />
        </g>
        <g fill="currentColor">
          {DOT_CENTERS.map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="24.5" />
          ))}
        </g>
      </g>
      <circle cx="500" cy="500" r="300.5" fill="none" stroke="currentColor" strokeWidth="37" />
    </svg>
  );
}
