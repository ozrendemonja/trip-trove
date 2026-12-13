# The Itinerary document is the only itinerary export

MVP1 first chose a read-only HTML itinerary copy for offline reading on the
phone and left marking entries done for a later effort. While following a
trip, the user ticks off each entry, and a Word tick box can be ticked offline
in Word for Android and stays in the file. The Word **Itinerary document**
therefore permanently replaces the HTML copy as the only itinerary export.

## Consequences

- There is no HTML, PDF or other export and no format choice: **Download
  itinerary** always produces the Itinerary document.
- The browser builds the file from `GET /trips/{id}/itinerary` and the trip
  details the page already has. Exporting adds no backend endpoint or read,
  and writes nothing.
- Ticks stay in the file. Ticking is neither a visit nor an itinerary check;
  bringing ticks back into Trip Trove is a later effort.
- The document is a snapshot that shows when it was made, without check
  state, change notices or warnings.
