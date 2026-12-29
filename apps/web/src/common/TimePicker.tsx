import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import * as P from "@radix-ui/react-popover";
import { Clock } from "lucide-react";

type DialMode = "hour" | "minute";

const DIAL_SIZE = 184;
const CENTER = DIAL_SIZE / 2;
const RADIUS = 68;
const HOUR_MARKS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const MINUTE_MARKS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

function parseTime(value: string): [number, number] {
  const [hStr, mStr] = value.split(":");
  const h = Number.parseInt(hStr ?? "", 10);
  const m = Number.parseInt(mStr ?? "", 10);
  return [
    Number.isFinite(h) && h >= 0 && h < 24 ? h : 0,
    Number.isFinite(m) && m >= 0 && m < 60 ? m : 0,
  ];
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function formatTime(hour: number, minute: number) {
  return `${pad(hour)}:${pad(minute)}`;
}

function pointForIndex(index: number, total: number) {
  const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
  return {
    x: CENTER + RADIUS * Math.cos(angle),
    y: CENTER + RADIUS * Math.sin(angle),
  };
}

function valueFromPointer(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  mode: DialMode,
  isPm: boolean,
) {
  const dx = clientX - (rect.left + rect.width / 2);
  const dy = clientY - (rect.top + rect.height / 2);
  let angle = Math.atan2(dy, dx) + Math.PI / 2;
  if (angle < 0) angle += Math.PI * 2;
  if (mode === "hour") {
    const slot = Math.round((angle / (Math.PI * 2)) * 12) % 12;
    return isPm ? (slot === 0 ? 12 : slot + 12) : slot;
  }
  return Math.round((angle / (Math.PI * 2)) * 60) % 60;
}

export function TimePicker({
  id,
  "aria-label": ariaLabel,
  value,
  onValueChange,
  className = "",
}: {
  id?: string;
  "aria-label"?: string;
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<DialMode>("hour");
  const dialRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const [hour, minute] = parseTime(value);
  const isPm = hour >= 12;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;

  function setHour(next: number) {
    onValueChange(formatTime(((next % 24) + 24) % 24, minute));
  }

  function setMinute(next: number) {
    onValueChange(formatTime(hour, ((next % 60) + 60) % 60));
  }

  function setPeriod(pm: boolean) {
    if (pm === isPm) return;
    setHour(pm ? hour + 12 : hour - 12);
  }

  function updateFromPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = dialRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = valueFromPointer(event.clientX, event.clientY, rect, mode, isPm);
    if (mode === "hour") setHour(next);
    else setMinute(next);
  }

  function handleDialPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.target instanceof HTMLButtonElement) return;
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  }

  function handleDialPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    updateFromPointer(event);
  }

  function handleDialPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (mode === "hour") setMode("minute");
  }

  function handleUnitKeyDown(event: KeyboardEvent<HTMLButtonElement>, unit: DialMode) {
    const step = event.shiftKey ? 5 : 1;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      if (unit === "hour") setHour(hour + step);
      else setMinute(minute + step);
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      if (unit === "hour") setHour(hour - step);
      else setMinute(minute - step);
    }
  }

  const handPoint =
    mode === "hour" ? pointForIndex(hour % 12, 12) : pointForIndex(minute, 60);
  const offTickMinute = mode === "minute" && minute % 5 !== 0;

  return (
    <P.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setMode("hour");
      }}
    >
      <P.Trigger
        id={id}
        type="button"
        aria-label={ariaLabel}
        className={"bm-select tabular-nums " + className}
      >
        <span>{formatTime(hour, minute)}</span>
        <Clock size={15} aria-hidden="true" />
      </P.Trigger>
      <P.Portal>
        <P.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="bm-popup w-[14.75rem] max-w-[calc(100vw-24px)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto p-3"
          aria-label="Choose time"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 text-xl font-semibold tabular-nums">
              <button
                type="button"
                aria-label="Hour"
                aria-pressed={mode === "hour"}
                onClick={() => setMode("hour")}
                onKeyDown={(e) => handleUnitKeyDown(e, "hour")}
                className={
                  "min-w-[2.75rem] rounded-xl px-1.5 py-1 text-center transition-colors cursor-pointer " +
                  (mode === "hour"
                    ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                    : "bg-[var(--bm-surface-subtle)] text-[var(--bm-text)]")
                }
              >
                {pad(hour12)}
              </button>
              <span aria-hidden="true" className="text-[var(--bm-text-muted)]">
                :
              </span>
              <button
                type="button"
                aria-label="Minute"
                aria-pressed={mode === "minute"}
                onClick={() => setMode("minute")}
                onKeyDown={(e) => handleUnitKeyDown(e, "minute")}
                className={
                  "min-w-[2.75rem] rounded-xl px-1.5 py-1 text-center transition-colors cursor-pointer " +
                  (mode === "minute"
                    ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                    : "bg-[var(--bm-surface-subtle)] text-[var(--bm-text)]")
                }
              >
                {pad(minute)}
              </button>
            </div>

            <div
              role="group"
              aria-label="AM or PM"
              className="flex flex-col overflow-hidden rounded-xl border border-[var(--bm-border)] text-xs font-semibold"
            >
              {(["AM", "PM"] as const).map((period) => {
                const active = period === "PM" ? isPm : !isPm;
                return (
                  <button
                    key={period}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPeriod(period === "PM")}
                    className={
                      "px-2.5 py-1 transition-colors cursor-pointer " +
                      (active
                        ? "bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
                        : "bg-[var(--bm-surface)] text-[var(--bm-text-muted)] hover:text-[var(--bm-text)]")
                    }
                  >
                    {period}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            ref={dialRef}
            role="group"
            aria-label={mode === "hour" ? "Hour dial" : "Minute dial"}
            onPointerDown={handleDialPointerDown}
            onPointerMove={handleDialPointerMove}
            onPointerUp={handleDialPointerUp}
            className="relative mx-auto mt-3 size-[184px] touch-none select-none rounded-full bg-[var(--bm-surface-subtle)]"
          >
            <svg
              aria-hidden="true"
              width={DIAL_SIZE}
              height={DIAL_SIZE}
              viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
              className="pointer-events-none absolute inset-0"
            >
              <line
                x1={CENTER}
                y1={CENTER}
                x2={handPoint.x}
                y2={handPoint.y}
                stroke="var(--bm-accent)"
                strokeWidth={2}
              />
              <circle cx={CENTER} cy={CENTER} r={3.5} fill="var(--bm-accent)" />
              <circle cx={handPoint.x} cy={handPoint.y} r={15} fill="var(--bm-accent)" />
              {offTickMinute ? (
                <circle
                  cx={handPoint.x}
                  cy={handPoint.y}
                  r={2.5}
                  fill="var(--bm-on-accent)"
                />
              ) : null}
            </svg>

            {(mode === "hour" ? HOUR_MARKS : MINUTE_MARKS).map((mark, index) => {
              const pt = pointForIndex(index, 12);
              const selected = mode === "hour" ? mark === hour12 : mark === minute;
              const label = mode === "hour" ? String(mark) : pad(mark);
              return (
                <button
                  key={mark}
                  type="button"
                  aria-label={label}
                  aria-pressed={selected}
                  onClick={() => {
                    if (mode === "hour") {
                      const slot = mark === 12 ? 0 : mark;
                      setHour(isPm ? (slot === 0 ? 12 : slot + 12) : slot);
                      setMode("minute");
                    } else {
                      setMinute(mark);
                    }
                  }}
                  style={{ left: pt.x, top: pt.y }}
                  className={
                    "absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-xs font-medium tabular-nums cursor-pointer " +
                    (selected
                      ? "text-[var(--bm-on-accent)]"
                      : "text-[var(--bm-text)] hover:bg-[var(--bm-accent-soft)] hover:text-[var(--bm-accent)]")
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--bm-border)] pt-1.5">
            <button
              type="button"
              className="bm-back"
              onClick={() => {
                const now = new Date();
                onValueChange(formatTime(now.getHours(), now.getMinutes()));
                setOpen(false);
              }}
            >
              Now
            </button>
            <button
              type="button"
              className="bm-back font-semibold text-[var(--bm-accent)]"
              onClick={() => setOpen(false)}
            >
              Done
            </button>
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
