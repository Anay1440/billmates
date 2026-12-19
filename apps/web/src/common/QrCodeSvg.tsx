import { useMemo } from "react";
import { THEME_REGISTRY } from "@billmates/themes";
import { useTheme } from "../context/ThemeContext";
import { buildQrMatrixLayout } from "./qrMatrix";

const DOT_RADIUS = 0.44;

function buildFinderRingPath(x: number, y: number): string {
  const outer = `M${x + 1.8} ${y}H${x + 5.2}A1.8 1.8 0 0 1 ${x + 7} ${y + 1.8}V${y + 5.2}A1.8 1.8 0 0 1 ${x + 5.2} ${y + 7}H${x + 1.8}A1.8 1.8 0 0 1 ${x} ${y + 5.2}V${y + 1.8}A1.8 1.8 0 0 1 ${x + 1.8} ${y}Z`;
  const inner = `M${x + 2} ${y + 1}H${x + 5}A1 1 0 0 1 ${x + 6} ${y + 2}V${y + 5}A1 1 0 0 1 ${x + 5} ${y + 6}H${x + 2}A1 1 0 0 1 ${x + 1} ${y + 5}V${y + 2}A1 1 0 0 1 ${x + 2} ${y + 1}Z`;
  return `${outer} ${inner}`;
}

export function QrCodeSvg({
  value,
  label = "Invitation QR code",
  caption,
  size = 188,
}: {
  value: string;
  label?: string;
  caption?: string;
  size?: number;
}) {
  const { accent } = useTheme();
  const palette = THEME_REGISTRY[accent].light;
  const ink = palette.accent;
  const layout = useMemo(() => {
    try {
      return buildQrMatrixLayout(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!layout) {
    return (
      <div
        role="img"
        aria-label={label}
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-2xl border border-[var(--bm-border)] bg-white p-3 text-center text-xs text-neutral-500"
      >
        Unable to generate QR code
      </div>
    );
  }

  return (
    <figure
      className="inline-flex flex-col items-center rounded-2xl bg-white p-3 shadow-sm"
      style={{
        border: `1.5px solid ${palette.border}`,
      }}
    >
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${layout.totalSize} ${layout.totalSize}`}
        width={size}
        height={size}
        className="block"
      >
        <rect
          width={layout.totalSize}
          height={layout.totalSize}
          fill="#ffffff"
        />
        <g fill={ink}>
          {layout.eyes.map((eye) => (
            <g key={`${eye.x}-${eye.y}`}>
              <path
                d={buildFinderRingPath(eye.x, eye.y)}
                fillRule="evenodd"
              />
              <rect
                x={eye.x + 2}
                y={eye.y + 2}
                width={3}
                height={3}
                rx={0.95}
                ry={0.95}
              />
            </g>
          ))}
          {layout.dots.map((dot) => (
            <circle
              key={`${dot.x}-${dot.y}`}
              cx={dot.x + 0.5}
              cy={dot.y + 0.5}
              r={DOT_RADIUS}
            />
          ))}
        </g>
      </svg>

      {caption ? (
        <figcaption
          className="mt-2 text-center text-[11px] font-medium tracking-tight"
          style={{ color: palette.textMuted }}
        >
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
