const dateLabel = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC"
});

export const formatItineraryDate = (date: string): string =>
  dateLabel.format(new Date(date));

const shortDateLabel = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC"
});

export const formatShortItineraryDate = (date: string): string =>
  shortDateLabel.format(new Date(date)).replace(",", "");

const weekdayLabel = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  timeZone: "UTC"
});

export const formatItineraryWeekday = (date: string): string =>
  weekdayLabel.format(new Date(date));
