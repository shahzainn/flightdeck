"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export type Option = {
  value: string;
  label: string;
  /** Secondary line — aircraft type, instructor ratings, and so on. */
  hint?: string;
  group?: string;
};

/**
 * Multi-select with an "any" default.
 *
 * Selecting nothing means "I don't mind" rather than "nothing matches", which
 * is the distinction that makes the slot search useful: a student who is happy
 * to fly with either instructor simply leaves the field alone.
 */
export function MultiSelect({
  options,
  selected,
  onChange,
  placeholder = "Any",
  searchPlaceholder = "Search…",
  emptyText = "No matches",
  className,
  maxDisplay = 2,
  disabled,
  id,
}: {
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  maxDisplay?: number;
  disabled?: boolean;
  id?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.hint?.toLowerCase().includes(q) ||
        o.group?.toLowerCase().includes(q),
    );
  }, [options, query]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, Option[]>();
    for (const o of filtered) {
      const key = o.group ?? "";
      const list = map.get(key) ?? [];
      list.push(o);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [filtered]);

  const toggle = (value: string) => {
    onChange(
      selected.includes(value)
        ? selected.filter((v) => v !== value)
        : [...selected, value],
    );
  };

  const labelFor = (value: string) =>
    options.find((o) => o.value === value)?.label ?? value;

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          className={cn(
            "flex h-8 w-full items-center justify-between gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-raised)] px-2.5 text-sm transition-colors",
            "hover:bg-[var(--surface)]",
            "focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-1 truncate text-left">
            {selected.length === 0 ? (
              <span className="text-[var(--muted-foreground)]">
                {placeholder}
              </span>
            ) : selected.length <= maxDisplay ? (
              <span className="truncate">
                {selected.map(labelFor).join(", ")}
              </span>
            ) : (
              <span className="truncate">
                {selected.slice(0, maxDisplay).map(labelFor).join(", ")}
                <span className="text-[var(--muted-foreground)]">
                  {" "}
                  +{selected.length - maxDisplay}
                </span>
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            {selected.length > 0 ? (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear selection"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange([]);
                }}
                className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
              >
                <X className="size-3" />
              </span>
            ) : null}
            <ChevronDown className="size-3.5 text-[var(--muted-foreground)]" />
          </span>
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-[220px] overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface-raised)] shadow-md data-[state=open]:animate-slide-up"
        >
          <div className="border-b border-[var(--border)] p-1.5">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-7 w-full rounded-[4px] bg-transparent px-1.5 text-sm outline-none placeholder:text-[var(--muted-foreground)]"
            />
          </div>

          <div className="max-h-56 overflow-y-auto scrollbar-thin p-1">
            {filtered.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-[var(--muted-foreground)]">
                {emptyText}
              </p>
            ) : (
              grouped.map(([group, items]) => (
                <div key={group}>
                  {group ? (
                    <p className="px-2 pt-1.5 pb-1 text-2xs font-medium tracking-wide text-[var(--muted-foreground)] uppercase">
                      {group}
                    </p>
                  ) : null}
                  {items.map((option) => {
                    const isSelected = selected.includes(option.value);
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => toggle(option.value)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-[4px] px-2 py-1.5 text-left text-sm transition-colors",
                          "hover:bg-[var(--muted)]",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                            isSelected
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]"
                              : "border-[var(--border-strong)]",
                          )}
                        >
                          {isSelected ? (
                            <Check className="size-3" strokeWidth={3} />
                          ) : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{option.label}</span>
                          {option.hint ? (
                            <span className="block truncate text-2xs text-[var(--muted-foreground)]">
                              {option.hint}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] p-1.5">
            <span className="pl-1 text-2xs text-[var(--muted-foreground)]">
              {selected.length === 0
                ? "Any"
                : `${selected.length} selected`}
            </span>
            <div className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange([])}
                disabled={selected.length === 0}
              >
                Clear
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange(filtered.map((o) => o.value))}
              >
                Select all
              </Button>
            </div>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** Compact segmented control for picking days of the week. */
export function DayOfWeekPicker({
  selected,
  onChange,
  className,
}: {
  selected: number[];
  onChange: (days: number[]) => void;
  className?: string;
}) {
  const days = [
    { value: 1, label: "M", full: "Monday" },
    { value: 2, label: "T", full: "Tuesday" },
    { value: 3, label: "W", full: "Wednesday" },
    { value: 4, label: "T", full: "Thursday" },
    { value: 5, label: "F", full: "Friday" },
    { value: 6, label: "S", full: "Saturday" },
    { value: 0, label: "S", full: "Sunday" },
  ];

  return (
    <div className={cn("flex gap-1", className)}>
      {days.map((day) => {
        const isSelected = selected.includes(day.value);
        return (
          <button
            key={day.value}
            type="button"
            title={day.full}
            aria-label={day.full}
            aria-pressed={isSelected}
            onClick={() =>
              onChange(
                isSelected
                  ? selected.filter((d) => d !== day.value)
                  : [...selected, day.value],
              )
            }
            className={cn(
              "h-8 flex-1 rounded-md border text-xs font-medium transition-colors",
              isSelected
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]"
                : "border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]",
            )}
          >
            {day.label}
          </button>
        );
      })}
    </div>
  );
}
