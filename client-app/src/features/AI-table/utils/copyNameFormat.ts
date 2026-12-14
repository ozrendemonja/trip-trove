import type { AttractionEntry } from "../../../clients/manager";

export function copyNameFormat(
  group: AttractionEntry["attractionGroup"],
  mustVisit: boolean
): { star: boolean; bold: boolean; italics: boolean } {
  const bold = group === "PRIMARY";
  return {
    star: bold && mustVisit,
    bold,
    italics: group === "SECONDARY" && !mustVisit
  };
}
