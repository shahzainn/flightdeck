import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function fullName(u: { firstName: string; lastName: string }) {
  return `${u.firstName} ${u.lastName}`;
}

/** "Sarah Whitfield" -> "Sarah W." — used when hiding identities from students. */
export function shortName(u: { firstName: string; lastName: string }) {
  return `${u.firstName} ${u.lastName.charAt(0)}.`;
}

export function formatMoney(value: string | number, currency = "GBP") {
  const n = typeof value === "string" ? Number.parseFloat(value) : value;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

export function formatHours(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "—";
  const n = typeof value === "string" ? Number.parseFloat(value) : value;
  if (!Number.isFinite(n)) return "—";
  return `${n.toFixed(1)}h`;
}

export function num(value: string | number | null | undefined, fallback = 0) {
  if (value === null || value === undefined) return fallback;
  const n = typeof value === "string" ? Number.parseFloat(value) : value;
  return Number.isFinite(n) ? n : fallback;
}
