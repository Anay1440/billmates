import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface ComboboxOption {
  readonly value: string;
  readonly label: string;
  readonly searchText?: string;
  readonly icon?: ReactNode;
  readonly section?: string;
  readonly keepOpen?: boolean;
  readonly selected?: boolean;
}

interface ComboboxBaseProps {
  id?: string;
  "aria-label"?: string;
  options: readonly ComboboxOption[];
  placeholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  displayValue?: string;
  leadingIcon?: ReactNode;
  footer?: ReactNode;
  showDoneFooter?: boolean;
}

export type ComboboxProps =
  | (ComboboxBaseProps & {
      mode: "single";
      value: string;
      onValueChange: (value: string) => void;
    })
  | (ComboboxBaseProps & {
      mode: "multi";
      values: readonly string[];
      onToggle: (value: string) => void;
    });

export function Combobox(props: ComboboxProps) {
  const {
    id,
    "aria-label": ariaLabel,
    options,
    placeholder = "Search…",
    emptyMessage = "No matches found.",
    disabled = false,
    className = "",
    displayValue,
    leadingIcon,
    footer,
    showDoneFooter,
  } = props;

  const generatedId = useId();
  const inputId = id ?? `${generatedId}-input`;
  const listboxId = `${generatedId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const trimmed = query.trim();
  const filtered = useMemo(() => {
    const terms = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return options;
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.searchText ?? ""}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [options, trimmed]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, open, filtered.length]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (target && containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, []);

  function isSelected(option: ComboboxOption) {
    if (option.selected !== undefined) return option.selected;
    return props.mode === "single"
      ? props.value === option.value
      : props.values.includes(option.value);
  }

  function handleSelect(option: ComboboxOption) {
    if (disabled) return;
    if (props.mode === "single") {
      props.onValueChange(option.value);
      setQuery("");
      if (option.keepOpen) {
        inputRef.current?.focus();
      } else {
        setOpen(false);
        inputRef.current?.blur();
      }
    } else {
      props.onToggle(option.value);
      setQuery("");
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (filtered.length > 0) setActiveIndex((prev) => (prev + 1) % filtered.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (event.key === "Enter") {
      if (open && filtered[activeIndex]) {
        event.preventDefault();
        handleSelect(filtered[activeIndex]);
      } else if (!open) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  const summary = useMemo(() => {
    if (displayValue) return displayValue;
    if (props.mode === "single") {
      return options.find((opt) => opt.value === props.value)?.label ?? "";
    }
    return options
      .filter((opt) => props.values.includes(opt.value))
      .map((opt) => opt.label)
      .join(", ");
  }, [displayValue, options, props]);

  const inputValue = open ? query : summary;
  const inputPlaceholder = open && summary ? summary : placeholder;
  const activeOptionId =
    open && filtered[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <div ref={containerRef} className={"relative " + className}>
      <div className="bm-combobox flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 has-[:disabled]:opacity-55">
        {leadingIcon ? (
          <span aria-hidden="true" className="shrink-0 text-[var(--bm-text-muted)]">
            {leadingIcon}
          </span>
        ) : null}
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          role="combobox"
          autoComplete="off"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          disabled={disabled}
          value={inputValue}
          placeholder={inputPlaceholder}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 bg-transparent py-2 text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)]"
        />
        {open && query ? (
          <button
            type="button"
            aria-label="Clear search"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-text)] cursor-pointer"
          >
            <X size={14} />
          </button>
        ) : (
          <button
            type="button"
            tabIndex={-1}
            aria-label={open ? "Close options" : "Show options"}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (open) {
                setOpen(false);
              } else {
                inputRef.current?.focus();
                setOpen(true);
              }
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-text)] cursor-pointer disabled:opacity-50"
          >
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      {open ? (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          aria-multiselectable={props.mode === "multi" || undefined}
          className="bm-popup absolute left-0 right-0 z-50 mt-1.5 max-h-64 overflow-y-auto overscroll-contain p-1"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[var(--bm-text-muted)]">{emptyMessage}</p>
          ) : (
            filtered.map((opt, index) => {
              const selected = isSelected(opt);
              const highlighted = index === activeIndex;
              const prevSection = index > 0 ? filtered[index - 1]?.section : undefined;
              const showSection = opt.section && opt.section !== prevSection;
              return (
                <div key={opt.value}>
                  {showSection ? (
                    <div
                      aria-hidden="true"
                      className={
                        "px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--bm-text-muted)] " +
                        (index > 0 ? "mt-1 border-t border-[var(--bm-border)]" : "")
                      }
                    >
                      {opt.section}
                    </div>
                  ) : null}
                  <button
                    id={`${listboxId}-opt-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-highlighted={highlighted ? "" : undefined}
                    data-state={selected ? "checked" : "unchecked"}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => handleSelect(opt)}
                    className="bm-option w-full min-h-[44px] justify-between text-left cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-2 truncate">
                      {opt.icon}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {selected ? <Check size={16} aria-hidden="true" /> : null}
                  </button>
                </div>
              );
            })
          )}

          {footer}
          {props.mode === "multi" || showDoneFooter ? (
            <div className="mt-1 flex items-center justify-between border-t border-[var(--bm-border)] px-3 py-1.5 text-xs">
              <span className="text-[var(--bm-text-muted)]">
                {props.mode === "multi" ? `${props.values.length} selected` : ""}
              </span>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  inputRef.current?.blur();
                }}
                className="font-semibold text-[var(--bm-accent)] cursor-pointer hover:underline"
              >
                Done
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
