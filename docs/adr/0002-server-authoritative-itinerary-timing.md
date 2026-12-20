# The server owns itinerary timing and consequences

The client validates input format, but the server resolves clocks and zones,
calculates elapsed timing, and determines the effects of itinerary changes.

Every new attraction starts at the chosen local clock in the zone inherited
at its position in the route. The initial `timeZone` applies until an eligible
journey explicitly chooses a destination zone. The client opens an unsaved
draft with the start field focused.
It suggests the last entry's end only if it falls on the selected date.
Leaving a complete draft's start field saves its displayed value; cancelling
does not save. The server never substitutes the last entry's end.

If a chosen clock repeats, use its first occurrence, including an unchanged
suggestion. Scheduling requests use `date` for the day and `startTime` for the
local clock (`HH:mm` or `HH:mm:ss`), with no UTC offset; the server rejects
nonexistent clocks in the named zone. A repeated end-clock suggestion can
therefore resolve to an earlier instant than the previous entry's end;
ordinary overlap validation still applies.
The entry's `(trip_id, date)` identifies its itinerary day. Store the local clock
in `start_time` without repeating the date. Combine `date` and `start_time` in
the entry's named zone, keeping the planned elapsed minutes and, for a repeated
clock, the resolved occurrence. Resolve the local start with the server's
current rules and add the elapsed minutes to derive the end. Existing saved
entries can retain a second occurrence. An updated time-zone
database is not a planning edit: there is no historical offset snapshot, warning
or approval.

Timing is an immutable value object validated at construction. Hibernate loads
the stored fields through the same validating constructor. Only values mapped
to database columns are fields on the object. The zoned start is derived from
them when needed, not cached in a separate field.

The itinerary response exposes the zone and the resolved `start` and `end`
with their UTC offsets, not the stored minutes. A brief stop starts and ends
at the same instant. Each day's `entries` array is in visit order; clients
preserve that order even when two entries start at the same instant.

Scheduling one attraction on a day (ticket 07) is one write request after the
start is chosen. A free earlier proposed interval is inserted chronologically
without changing saved clocks. An ordinary overlap is rejected, not moved.
An overlapping main-path start for an If passing by attraction proposes a
new alternative at that clock; it only applies after approval of the path
and any transfer removals. The server either saves the result in one
transaction and returns `204 No Content`, or
returns an error without saving. A successful response includes a `Location`
header pointing to `/trips/{id}/itinerary`. The client reads the updated itinerary
with GET.
If the server cannot resolve a usable visit duration, it requests only
`VISIT_DURATION`. Once the duration is usable, it reports whichever of `START`
and `TIME_ZONE` are missing. The client keeps the draft, collects the requested
details and submits the same action again. An ordinary addition needs no
preview or confirmation token. If two route positions fit the clock after a
date-line crossing, the user selects one before saving. An addition that
disconnects a zone-changing transfer needs the same review as any other
journey zone change.

Each timing field is saved independently. Under
`/trips/{id}/itinerary/entries/{entryId}`, the client sends one `PUT` per edit:

| Route | Complete request body | What stays fixed |
| --- | --- | --- |
| `/start` | `{"startTime":"09:00"}` | Planned length |
| `/end` | `{"endDate":"2027-03-30","endTime":"01:00"}` | Start |
| `/planned-length` | `{"plannedMinutes":45}` | Start |

These are absolute replacements, not increments. Repeating a successful PUT
without intervening edits does not push following entries again or add a new
notice. A changed start or planned length stays marked until the next manual
check, including on an entry pushed by another edit. Returning to the original
value is still a change; no previous clock or length is stored.
A clock-only end edit uses the displayed end date; changing the end date
requires typing it explicitly or changing the planned length. Manual clocks
use the first occurrence in a repeat. Propagation uses elapsed time and
preserves the calculated instant, including the second occurrence. The
edited entry keeps its lock. Main-path propagation stays within its day
and may not overlap an entry on another main-path day.
On an alternative, propagation can reach a later date on that path without
changing any entry's local start date. Success returns `204` with a `Location`
for GET; rejection leaves all timings unchanged.

A manual start edit can change path order. Otherwise a free morning would
be rejected just because the entry was added after an afternoon flight.
The server resolves the requested clock in the zone at the earlier position
on the same local date and path. The whole interval must fit without pushing
another entry. The start, order and any confirmed transfer removals are one
write, not a position edit followed by a clock edit. Other timing edits
preserve order, including later starts that push unlocked entries.

Scheduling by dragging into a gap keeps the same focused draft and
chosen-clock contract. Position-based recalculation for moving an existing
entry is a different operation. During propagation, add each retained
transfer's elapsed minutes to the preceding end before checking the next
start. Only push unlocked starts as needed. If a retained transfer cannot
fit around fixed starts or bounds, reject the action.

Internal transfers belong to ordered pairs of neighbouring entries.
Main-path neighbours must be on the same day; neighbours on one alternative
can span dates. Alternative boundary transfers belong to the alternative
rather than to an ordered pair.
Losing that relationship requires confirming those specific removals within
the composition change. This also applies to `/start`: resubmit the same
clock with `transfersToRemove` after review, or use the combined zone
proposal when a journey's zone choice changes. A pool addition that
disconnects a transfer without a zone choice keeps the submitted clock
and the saved clocks of existing entries.

When shifting the whole itinerary, map each day and its entries by the
calendar difference between trip starts. Resolve saved local starts in their
inherited zones on the mapped dates, including unlocked starts. Confirm
repeated-clock occurrences explicitly and reject nonexistent clocks.
Recalculate ends by elapsed length, in the arrival zone for a journey.
Use free time before pushing unlocked starts. A conflict with a lock, a
mapped date or the trip bounds blocks the entire change.

Journey zone changes extend the original single-zone decision without letting
clients choose a private zone for a day or attraction. The server maps the
affected timings from their saved local starts and elapsed lengths and returns
a read-only proposal. Confirmation saves it in one transaction only while
its effects still match; a blocker or cancellation saves nothing.
Moving or swapping an itinerary day's contents maps their timings from saved
local starts in the new journey order without changing the trip dates.
`POST /trips/{id}/itinerary/days/{date}/move` applies an unambiguous move or swap
and returns `204` with a `Location` for GET. A move that needs a decision
returns a conflict with the day move proposal. Use `reviewOnly` to resolve the
preview with selected repeated-clock offsets without writing; confirm with
those offsets and the current confirmation token. The token covers the saved
timings, notes, path relationships and resulting effects. A blocked or stale
proposal writes nothing. An unchanged overnight entry can push unlocked
starts arriving on its next day, but an overnight entry being moved cannot
push another day's plans.

If a save is unconfirmed, load and inspect the itinerary before deliberately
submitting again, as in
[the single-editor decision](./0001-trip-planning-actions.md). Do not
automatically repeat the day move: repeating a swap would reverse it.
