## Frontend development

Use Node.js 24 and Yarn Classic. Run `yarn install --frozen-lockfile`, then
`yarn start` for the app or `yarn storybook` for the component explorer.
These commands and `yarn build` generate the fetch client from
[`api-docs.json`](openapi-doc/api-docs.json). Its `servers` entry supplies the
API base URL. Run `yarn openapi-ts` before standalone type checks or tests
on a fresh checkout.

[Docker Compose](../backend/README.md#docker-compose) builds both applications
without a local toolchain. The frontend image caches Yarn installation and
OpenAPI generation separately from Vite. Local generated clients, stories
and tests do not trigger a production rebuild.

`yarn tsc --noEmit` uses the native TypeScript 7 compiler. The `typescript`
alias provides the TypeScript 6 API for tools such as typescript-eslint.
Keep `playwright` and `@playwright/test` on the same exact version so the
Storybook and end-to-end tests use the same browser and runner.

```sh
yarn playwright install chromium
yarn test-unit --ci
yarn test-storybook --run
yarn test-e2e
```

In a form or edit dialog, use **Ctrl+S** or **Cmd+S** to save the current
input. The shortcut still respects validation.

## Reading the trip board

When a city and a region share a name, the board shows separate **City** and
**Region** sections. Each has its own three columns and collapses independently.

In Prepare, Edit, Plan and Review, expand a location to see what each column
is for. Select the information button next to a heading to compare its
starred and unstarred cases, even if the column is empty. Top Attractions
take priority over Secondary Spots; a star adds priority within a column.

Use the **Star status** filter to show **Starred**, **Not starred** or **Any**.
In Edit, use **Add star** or **Remove star** on the card. The save status
appears on that card without dimming the others. If the card no longer
matches the filter, it leaves the view.

A card's working hours describe its usual week and any trip-specific rules,
not a particular visit. A seasonal closure shows its confirmed dates.
When the whole description does not fit, the card shows a summary with any
seasonal change date and the number of date exceptions. Select the hours to
see the full week, confirmed dates and exceptions.

## Editing an itinerary

To change a start or end time, click its clock on the left of the timeline
and type `HH:mm`. Press Enter or leave the field to save, or press Escape to
cancel before saving. For an overnight arrival, enter the date and clock
together (`YYYY-MM-DD HH:mm`).

To put an activity before a flight, type its earlier start directly. The
activity moves to that time on the same day and path if it fits in full,
without shifting other entries. Use the local clock at the new position.
Review any disconnected transfers or time zone changes before confirming.

Select a flight's name to edit its route, arrival or planned length, and note.
To lock an entry's start, hover over the entry or tab to **Lock** under its
clocks. A locked start shows **Fixed**; select it to unlock. On touchscreens
**Lock** stays visible. For any entry, **Actions > Edit timing...** also lets
you change its planned length.
While a timing or lock change saves and reloads, the entry's timeline marker
spins. After confirmation it shows a check for six seconds, and hovering
over it shows the previous and saved values.
New train, flight and boat items start **Fixed** so a longer visit cannot
silently push back a scheduled departure. Other modes start unlocked.
Editing an existing journey preserves its lock.

Click an attraction's name to see its facts or edit its suggested **Visit
duration** (for example, `1h 30m-2h`). Saving updates that trip's board too;
it does not change the entry's scheduled times. **Importance** includes the
trip's must-visit mark. Use **Edit trip data on board** in **Trip data**
for other changes. The catalogue shows a closure date only for a permanently
closed attraction.

The timeline shows all recorded openings for the local dates an attraction
occupies, including an overnight opening that started the night before.
Grouped attractions show their own hours in **Trip data**, using their host's
times. **Unscheduled** keeps hours in **Details** instead of on the card.
After moving or swapping a day's plans, **Recheck for** shows the hours for
the new dates. An unknown or unconfirmed date is not a closure.

Use **Download itinerary** for a Word snapshot of the saved itinerary. The
document shows the host attraction's hours for its saved dates in Serbian
Latin, including overnight openings and last admissions. Later edits and
downloads do not change an earlier file or its tick boxes.

On the main and alternative paths, an attraction's saved interval can show
**Definite conflict** for a proven closure or missed last admission, or
**Cannot verify** when the saved hours are incomplete. A single warning keeps
all the reasons and any unverified time together. These checks use the
entry's local dates and clocks and do not change its timing or block saves.

A grouped attraction is checked independently: its saved contribution must
fit somewhere inside the host entry in one uninterrupted visit with a valid
admission. Food and Drink do not need working hours, whether scheduled on
their own or grouped. Eatery and Beverage Spot hours are still checked.
**Go to entry** from **Warnings** reveals the host's start day and focuses
the affected member.

On the **Edit** board, use **+ hours**, **+ visit** or the pencil. Pick a
suggestion to save it in one step. Working-hours suggestions are shortcuts
from the trip and typical closing times, not verified opening hours. You
can also enter a range such as `8 am-6:30 pm` or a duration such as `90 min`
and use **Save** or Enter once the preview matches what you meant.
Typing, leaving the field and opening **Details** do not save. Use Escape
or **Cancel** to discard the draft. Clear the input to see suggestions
again; use **Remove working hours** or **Remove visit duration** to delete
a saved value.

For an attraction that is closed while you are travelling, choose **Closed
for this trip** and **Save closure**. This records a seasonal closure for the
current trip dates without changing the usual week or marking the attraction
permanently closed. Review any rules that will be replaced before saving.
Changing the trip dates does not extend the saved closure.

Open **Details** to check the week or start with a blank one. Select a weekday
and type its hours beside it, for example `09-12, 14-18 @17`. **Closed** means
no opening starts that day; **Unknown** means no hours were supplied. The
day's options include **Opening details** for individual clocks and **Same as
Sat** when Saturday's hours can be copied. Select the hours on the right to
edit all matching days together, or use **More options > Show all fields**.
Those rows show **Same as Sat** or **+ Hours** directly for closed or unknown
days.
**Undo day edits** restores the original line. **Save** applies the whole week.

A line containing both facts, such as `45 min · 09-17`, does not save.
Keep only the active fact in the draft, then confirm it. You can restore
or copy the original line before saving. For access conditions such as
`Grounds 24/7; interior by appointment`, use **Review for trip note** to
see the existing note, edit the addition and preview the result. **Back**
restores the line; only **Append to trip note** updates the note. After an
unconfirmed save, reload saved planning before deciding whether to retry.

Select the warning count on a date to see the affected attractions or
transfers for that day. The trip's warning count also includes days out of
view. **Go to entry** shows the entry's day and focuses the affected
attraction or transfer's starting entry. Warnings are separate from
**Changes to check** and can remain after a manual check. While a change is
being saved and the itinerary is reloading, the previous times and warnings
remain visible. If the refresh fails, use **Refresh** to retry reading the
saved itinerary.
If the save itself couldn't be confirmed, inspect the saved result before
retrying the change.

Hover over a timeline gap or tab to its **+** to add
a meal, transport or another item. On touchscreens the **+** stays visible.
For an untimed reminder, use the day's **Add item > Day note...**. Once a
note exists, select the pencil on the note (**Edit day note**) to change or
clear it.

Select **Missing transfer** between entries to open a draft. New transfers
start on **Walking**; use **Bus**, **Tram**, or **More** to change the mode.
With two usable map pins, the picker estimates whole minutes from the
straight-line distance, rounding up. It assumes 4.5 km/h for **Walking**,
15 for **Bus**, 20 for **Tram**, 30 for **Metro** and 25 for **Car**.
These are rough estimates, not route or timetable data. When no estimate
is available, any mode can suggest a positive gap as **Time between visits**.
Otherwise minutes start blank, including at an open end of an alternative
path. You can edit the minutes for each mode and switch back without losing
your changes.

**Distance (km)** starts blank and changing modes never changes it. You can
leave it blank or enter a distance, including zero. Any walking distance
estimated in day statistics stays separate.

For travel that uses more than one mode, select **Add step** between two
neighboring entries. Enter the mode, minutes and optional distance for each
step, then use the arrows to put them in order. The itinerary shows the steps
in that order and uses their total time. The note and any destination time
zone apply to the whole transfer. **Save transfer** saves all the steps
together; **Cancel** leaves them unchanged. Transfers into or out of an
alternative path still have one mode.

**Unscheduled** lists cities and regions in board order. Each shows its remaining
total and any remaining **Must see** attractions. Sections start expanded and
collapse independently; the current heading stays visible as you scroll
through its **Top Attractions** followed by its **Secondary Spots**.
Each card shows its catalogue category. Choose **Kind of stop**, then use
**Previous match** and **Next match** to step through that category without
hiding other stops or changing board order. If you schedule a highlighted
stop, continue from its place in the walk. The headings show how many
attractions match in each place. Use **Collapse all**, **Expand all**, or
**Jump to place** to move around the trip. **Back** restores your previous
scroll position and open places; **Stay here** clears the search where you are.

Drag a card onto a day or between two entries; a line marks where it will land.
To add a card without dragging, hover over it or tab to its **+** and choose a
day. The draft shows its planned length before saving: the upper bound of
the estimate, or zero for an explicit brief stop. If the estimate is missing,
enter a visit duration in the draft; it is saved only when the entry is added.
On touchscreens the **+** stays visible. After saving, focus returns to the
same heading so you can continue adding attractions there.
Within the same section and board group, drag a card above or below another
card, or use **+ > Move up/down**. The order is shared with
Edit and Plan. To take a scheduled attraction off a day without removing it
from the trip, drag it back into **Unscheduled** and confirm the removal. If
it is still eligible, its section opens and focus returns to the attraction.
The **On the entry** picker shows how much time an unscheduled attraction
will add. Enter a missing estimate when prompted; it saves only when the
attraction joins. Unless it shares the host's time, a scheduled attraction
keeps its saved allocation, even if its estimate has changed. Grouped attractions
sit on a smaller line under **In this entry**. Hover over a grouped attraction
or tab to it to reveal its actions. On touchscreens the menu button stays
visible. Removing a member that returns to the unscheduled list opens its
section and puts focus back on that attraction.
To move a scheduled entry without dragging, use **Actions > Move to day...**.

Drag a **Food** or **Drink** card directly onto a **Meal**, **Eatery** or
**Beverage Spot** to share its time. You can also use **Add food or drink**
on a meal or **On the entry** at either venue. No separate clock, duration
or Brief stop is needed. Returning the dish or drink to **Unscheduled**
does not shorten the entry. Drop into a gap instead to schedule a separate
stop. Food and Drink have no working-hours or visit-duration fields on the
Edit board; Eatery and Beverage Spot keep both.

**Plan** keeps the same board layout, filters and collapsed cities as **Edit**.
A soft green card with a **Day N** tag is in the itinerary. A permanently closed
attraction keeps its warning even if it has a day tag. Hover over the tag or
focus it with the keyboard to see the date, local start, and any host or
alternative path. Select it to jump to the saved entry, including a meal that
hosts a dish. The filter toolbar shows both trip-wide counts; excluded
attractions count towards neither.

## Test logging

CI keeps warning and error logs in the Jest and Storybook test runs. Test
results and failure details are still reported, and local logging is unchanged.
