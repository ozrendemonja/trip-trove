import type {
  AttractionEntry,
  GetItineraryResponse,
  GroupedAttraction,
  UnscheduledAttraction
} from "../../clients/manager";

export type ItineraryEntry =
  GetItineraryResponse["days"][number]["entries"][number];
export type ItineraryAttraction =
  UnscheduledAttraction | AttractionEntry | GroupedAttraction;

export const isAttractionEntry = (
  entry: ItineraryEntry
): entry is AttractionEntry => "attractionId" in entry;

export function locateAttraction(
  itinerary: GetItineraryResponse | undefined,
  attractionId: number
): { attraction: ItineraryAttraction; date?: string } | undefined {
  if (!itinerary) return;
  for (const day of itinerary.days) {
    for (const entry of day.entries) {
      if (!isAttractionEntry(entry)) continue;
      if (entry.attractionId === attractionId)
        return { attraction: entry, date: day.date };
      const member = entry.groupedAttractions?.find(
        (item) => item.attractionId === attractionId
      );
      if (member) return { attraction: member, date: day.date };
    }
  }
  const attraction = itinerary.unscheduledAttractions.find(
    (item) => item.attractionId === attractionId
  );
  if (attraction) return { attraction };
}
