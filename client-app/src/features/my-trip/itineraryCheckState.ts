import type { GetItineraryResponse } from "../../clients/manager";
import { warningCountLabel } from "./ItineraryWarning";

type CheckState = GetItineraryResponse["checkState"];

export const checkStateLabels: Record<CheckState, string> = {
  NOT_YET_CHECKED: "Not yet checked",
  MANUALLY_CHECKED: "Manually checked",
  CHANGED_SINCE_LAST_CHECK: "Changed since last check"
};

export type CheckSignTone =
  "loading" | "unknown" | "changes" | "clear" | "accepted" | "open";

// The header shows the check state as a small sign; its words live in the
// sign's tooltip and accessible name.
export interface CheckSign {
  tone: CheckSignTone;
  changes: number;
  title: string;
  details: string[];
}

interface CheckInput {
  saved?: GetItineraryResponse;
  failed: boolean;
  warnings: number;
}

const countLabel = (count: number, noun: string): string =>
  `${count} ${count === 1 ? noun : `${noun}s`}`;

export const remainingWarningsLabel = (count: number): string =>
  `${warningCountLabel(count)} ${count === 1 ? "remains" : "remain"}`;

const exactFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit"
});

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric"
});

export const lastCheckedLabel = (lastCheckedAt: string): string =>
  `Last checked ${exactFormat.format(new Date(lastCheckedAt))}`;

const dayStart = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

// "today", "yesterday" or "on Nov 26, 2026", in the reader's time zone.
export const checkedWhen = (
  lastCheckedAt: string,
  now = new Date()
): string => {
  const date = new Date(lastCheckedAt);
  const days = Math.round((dayStart(now) - dayStart(date)) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `on ${dateFormat.format(date)}`;
};

const lastChecked = (saved: GetItineraryResponse): string | undefined =>
  saved.checkState === "NOT_YET_CHECKED" ? undefined : saved.lastCheckedAt;

export const checkSign = ({
  saved,
  failed,
  warnings
}: CheckInput): CheckSign => {
  if (!saved)
    return failed
      ? {
          tone: "unknown",
          changes: 0,
          title: "Check state unavailable",
          details: ["The itinerary couldn't be loaded."]
        }
      : {
          tone: "loading",
          changes: 0,
          title: "Loading check state...",
          details: []
        };
  const changes = saved.changeNotices.length;
  const checked = saved.checkState === "MANUALLY_CHECKED";
  const checkedAt = lastChecked(saved);
  const details = [
    checkedAt && lastCheckedLabel(checkedAt),
    changes > 0 && `${countLabel(changes, "change")} to check`,
    checked && "Nothing has changed since",
    checked && warnings > 0 && remainingWarningsLabel(warnings),
    failed && "Refresh failed, so this may be out of date"
  ].filter((line): line is string => !!line);
  return {
    tone:
      changes > 0 || saved.checkState === "CHANGED_SINCE_LAST_CHECK"
        ? "changes"
        : checked
          ? warnings > 0
            ? "accepted"
            : "clear"
          : "open",
    changes,
    title: checkStateLabels[saved.checkState],
    details
  };
};

export interface CheckSummary {
  heading: string;
  sentence: string;
  lastChecked?: string;
}

// What the details dialog says first, because the header shows only a sign.
export const checkSummary = ({
  saved,
  failed,
  warnings
}: CheckInput): CheckSummary => {
  if (!saved)
    return failed
      ? {
          heading: "Check state unavailable",
          sentence:
            "The itinerary couldn't be loaded, so its check state is unknown."
        }
      : {
          heading: "Loading check state...",
          sentence: "Loading the saved itinerary."
        };
  const checkedAt = lastChecked(saved);
  const when = checkedAt && checkedWhen(checkedAt);
  const since = when ? ` ${when}` : "";
  const changes = saved.changeNotices.length;
  const heading = `${checkStateLabels[saved.checkState]}${since}`;
  const lastCheckedLine = checkedAt && lastCheckedLabel(checkedAt);
  switch (saved.checkState) {
    case "CHANGED_SINCE_LAST_CHECK":
      return {
        heading,
        sentence:
          changes > 0
            ? `${countLabel(changes, "change")} since you checked it${since}. Review ${changes === 1 ? "it" : "them"}, then check the itinerary again.`
            : `It changed since you checked it${since}. Check the itinerary again.`,
        lastChecked: lastCheckedLine
      };
    case "NOT_YET_CHECKED":
      return {
        heading,
        sentence:
          changes > 0
            ? `You haven't checked it yet, and ${countLabel(changes, "scheduled attraction")} changed since you added ${changes === 1 ? "it" : "them"}.`
            : saved.days.every((day) => day.entries.length === 0)
              ? "Nothing is scheduled yet."
              : "You haven't checked this itinerary yet. Check it when the days are arranged."
      };
    case "MANUALLY_CHECKED":
      return {
        heading,
        sentence:
          warnings > 0
            ? `You checked it${since} and accepted ${warningCountLabel(warnings)}. ${warnings === 1 ? "It remains until it is" : "They remain until they are"} fixed.`
            : `You checked it${since}. Nothing has changed since.`,
        lastChecked: lastCheckedLine
      };
  }
};
