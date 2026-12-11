import { Rating } from "../../my-trip/domain/Trip.types";

export interface RatingOption {
  value: Rating;
  label: string;
  meaning: string;
  emoji: string;
}

export const RATING_OPTIONS: RatingOption[] = [
  {
    value: "DISLIKED",
    label: "Disliked",
    meaning: "I didn't like it. Skip it.",
    emoji: "😞"
  },
  {
    value: "BELOW_AVERAGE",
    label: "Below Average",
    meaning: "It fell short. Not worth the time.",
    emoji: "😕"
  },
  {
    value: "AVERAGE",
    label: "Average",
    meaning: "It was fine. Worth it if passing by.",
    emoji: "😐"
  },
  {
    value: "VERY_GOOD",
    label: "Very Good",
    meaning: "I really enjoyed it. Worth seeing.",
    emoji: "😊"
  },
  {
    value: "EXCELLENT",
    label: "Excellent",
    meaning: "A highlight of the trip. A must see.",
    emoji: "🤩"
  }
];

export const UNRATED_HINT = "If you went, how was it?";

export function ratingOptionForScore(score: number): RatingOption {
  const option = RATING_OPTIONS[score - 1];
  if (!option) throw new RangeError(`Invalid rating score: ${score}`);
  return option;
}

export interface RatingInfo {
  label: string;
  meaning: string;
  emoji: string;
  score: number;
}

export const RATING_OPTION_BY_VALUE: Record<Rating, RatingInfo> =
  RATING_OPTIONS.reduce(
    (acc, opt, idx) => {
      acc[opt.value] = {
        label: opt.label,
        meaning: opt.meaning,
        emoji: opt.emoji,
        score: idx + 1
      };
      return acc;
    },
    {} as Record<Rating, RatingInfo>
  );
