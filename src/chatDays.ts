import { dateLocale, dateText, t } from "./language";

// On phones a chat says the day between the messages and only the time within them, as WhatsApp does.

export function timeText(at: string): string {
  const date = new Date(at);
  return [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, "0")).join(":");
}

const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export const isSameDay = (a: string, b: string) => midnight(new Date(a)) === midnight(new Date(b));

/** "Today", "Yesterday", "Monday", and the date for what is a week ago or more. */
export function dayText(at: string, now = new Date()): string {
  const date = new Date(at);
  const daysAgo = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (daysAgo <= 0) return t("Today");
  if (daysAgo === 1) return t("Yesterday");
  if (daysAgo < 7) return date.toLocaleDateString(dateLocale(), { weekday: "long" });
  return dateText(date);
}

const AWAY_MS = 1200;
let leaving = 0;

/** While somebody scrolls, `label` at the top of the chat says from which day the messages there are. */
export function showDayWhileScrolling(list: HTMLElement, label: HTMLElement | null) {
  if (!label) return;
  const top = list.getBoundingClientRect().top;
  let day = "";
  for (const line of list.querySelectorAll<HTMLElement>("[data-day]")) {
    const below = line.getBoundingClientRect().top - top;
    // The line itself is about to say it, right where the label would be.
    if (below > -24 && below < 44) return label.removeAttribute("data-shown");
    if (below >= 44) break;
    day = line.dataset.day || "";
  }
  if (!day) return label.removeAttribute("data-shown");
  if (label.textContent !== day) label.textContent = day;
  label.setAttribute("data-shown", "");
  window.clearTimeout(leaving);
  leaving = window.setTimeout(() => label.removeAttribute("data-shown"), AWAY_MS);
}
