import {
  BorderStyle,
  Document,
  ImportedXmlComponent,
  Packer,
  Paragraph,
  ShadingType,
  Tab,
  TabStopType,
  TextRun,
  convertMillimetersToTwip as mm,
  type IRunPropertiesOptions
} from "docx";
import type {
  AttractionEntry,
  GetItineraryResponse,
  GroupedAttraction,
  ItineraryTimingResponse,
  ItineraryTransferDto,
  UnscheduledAttraction
} from "../../clients/manager";
import { copyNameFormat } from "../AI-table/utils/copyNameFormat";
import type { Trip } from "./domain/Trip.types";
import { elapsedMinutes, localClock } from "./itineraryClocks";
import { isAttractionEntry, type ItineraryEntry } from "./itineraryEntries";

// Sizes are half-points.
const ENTRY = 26;
const MEMBER = 22;
const BODY = 22;
const SMALL = 19;
const INK = "242424";
const GREY = "616161";
const BOX_FONT = "Segoe UI Symbol";
// Millimetres from the left margin of the 91 mm text column.
const TEXT_WIDTH = 91;
const ENTRY_TEXT = 9;
const GROUP_TEXT = 18;
const LIST_TEXT = 4;
const DAY_MS = 86_400_000;

// Word for Android can't restyle text when a box is ticked. Each entry's time,
// name and facts form one paragraph, so the user can mark it done by applying
// the "Obiđeno" style once.
const ENTRY_STYLE = "Stavka";
const MEMBER_STYLE = "Clan";
const DONE_STYLE = "Obidjeno";

type Named = Pick<AttractionEntry, "name" | "attractionGroup" | "mustVisit">;

const categoryLabels: Record<AttractionEntry["category"], string> = {
  POINT_OF_INTEREST_AND_LANDMARK: "znamenitost",
  HISTORIC_SITE: "istorijsko mesto",
  RELIGIOUS_SITE: "crkva",
  ARENA_AND_STADIUM: "stadion",
  OTHER_LANDMARK: "znamenitost",
  SPECIALITY_MUSEUM: "muzej",
  ART_MUSEUM: "muzej",
  HISTORY_MUSEUM: "muzej",
  SCIENCE_MUSEUM: "muzej",
  OTHER_MUSEUM: "muzej",
  PARK: "park",
  NATURE_AND_WILDLIFE_AREA: "priroda",
  OTHER_NATURE_AND_PARK: "priroda",
  LAND_BASED_ACTIVITY: "aktivnost",
  AIR_BASED_ACTIVITY: "aktivnost",
  WATER_BASED_ACTIVITY: "aktivnost",
  OTHER_OUTDOOR_ACTIVITY: "aktivnost",
  SPORTING_EVENT: "događaj",
  CULTURAL_EVENT: "događaj",
  THEATRE_EVENT: "predstava",
  OTHER_EVENT: "događaj",
  SHOPPING: "kupovina",
  ZOO_AND_AQUARIUM: "zoo",
  NIGHTLIFE: "noćni život",
  FOOD: "hrana",
  DRINK: "piće",
  WILDLIFE_TOUR: "tura",
  EXTREME_SPORT_TOUR: "tura",
  OTHER_TOUR: "tura",
  WATER_AND_AMUSEMENT_PARK: "zabavni park",
  FILM_AND_TV_TOUR: "tura",
  CLASS_AND_WORKSHOP: "radionica",
  OTHER_FUN_AND_GAME: "zabava",
  SPA_AND_WELLNESS: "spa",
  EATERY: "restoran",
  BEVERAGE_SPOT: "kafić i bar"
};

const modes: Record<ItineraryTransferDto["mode"], string> = {
  WALKING: "hodanje",
  METRO: "metro",
  BUS: "bus",
  TRAM: "tramvaj",
  TRAIN: "voz",
  CAR: "auto",
  BOAT: "brod",
  FLIGHT: "avion"
};
const month = new Intl.DateTimeFormat("sr-Latn-RS", {
  month: "long",
  timeZone: "UTC"
});
const weekday = new Intl.DateTimeFormat("sr-Latn-RS", {
  weekday: "long",
  timeZone: "UTC"
});

const shortDate = (date: Date): string =>
  `${date.getUTCDate()}. ${month.format(date)}`;
const fullDate = (date: Date): string =>
  `${shortDate(date)} ${date.getUTCFullYear()}.`;

function tripDates(start: Date, end: Date): string {
  if (start.getTime() === end.getTime()) return fullDate(end);
  if (start.getUTCFullYear() !== end.getUTCFullYear())
    return `${fullDate(start)} – ${fullDate(end)}`;
  if (start.getUTCMonth() !== end.getUTCMonth())
    return `${shortDate(start)} – ${fullDate(end)}`;
  return `${start.getUTCDate()}–${fullDate(end)}`;
}

const padTime = (value: number): string => String(value).padStart(2, "0");

const text = (value: string, style?: IRunPropertiesOptions): TextRun[] =>
  value.split(/\r\n|\r|\n/).map(
    (line, index) =>
      new TextRun({
        ...style,
        text: line,
        break: index > 0 ? 1 : undefined
      })
  );

const grey = (value: string, size = SMALL): TextRun[] =>
  text(value, { size, color: GREY });

// Character styles keep entry facts grey whichever paragraph style the entry
// has, so an entry in "Obiđeno" stays one grey.
const entryGrey = (value: string): TextRun[] => text(value, { style: "Sivo" });
const entryFact = (value: string): TextRun[] => text(value, { style: "Sitno" });
const tab = (): TextRun => new TextRun({ children: [new Tab()] });
const lineBreak = (): TextRun => new TextRun({ break: 1 });

// Sizes come from the paragraph style, so "Obiđeno" can shrink the name.
function nameRuns(attraction: Named): TextRun[] {
  const { star, bold, italics } = copyNameFormat(
    attraction.attractionGroup,
    attraction.mustVisit
  );
  return [
    ...(star ? text("★ ", { bold: true, font: BOX_FONT }) : []),
    ...text(attraction.name, {
      bold: bold || undefined,
      italics: italics || undefined
    })
  ];
}

const nameLabel = (attraction: Named): string =>
  copyNameFormat(attraction.attractionGroup, attraction.mustVisit).star
    ? `★ ${attraction.name}`
    : attraction.name;

function entryName(entry: ItineraryEntry): TextRun[] {
  if (isAttractionEntry(entry)) return nameRuns(entry);
  if (entry.kind === "TRANSPORT") {
    if (!entry.transport)
      throw new Error("Missing route for a saved transport item.");
    return text(`${modes[entry.transport.mode]} ${entry.name}`);
  }
  return text(entry.name);
}

function timeLine({ start, end }: ItineraryTimingResponse): {
  runs: TextRun[];
  label: string;
} {
  const from = localClock(start).slice(0, 5);
  const clock = text(from, { bold: true });
  if (elapsedMinutes(start, end) === 0)
    return {
      runs: [...clock, ...entryGrey("  kratko")],
      label: `${from}  kratko`
    };
  const to = ` – ${localClock(end).slice(0, 5)}`;
  const laterDays =
    (Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) / DAY_MS;
  const later = laterDays > 0 ? `+${laterDays}` : "";
  return {
    runs: [
      ...clock,
      ...entryGrey(to),
      ...(later ? text(later, { style: "Sivo", superScript: true }) : [])
    ],
    label: from + to + later
  };
}

// The browser can't measure Word's layout, so a line is estimated at about
// 0.09 mm per half-point per character, which matched rendered Aptos.
const roughWidth = (value: string, size: number): number =>
  value.length * size * 0.09;

// Who recommended an attraction sits on its line's right edge, or on the next
// line's right edge when the line looks full.
function onRightEdge(
  source: string,
  lineStart: number,
  used: number
): TextRun[] {
  const fits = lineStart + used + 2 + roughWidth(source, SMALL) <= TEXT_WIDTH;
  return [...(fits ? [] : [lineBreak()]), tab(), ...entryFact(source)];
}

function noteBox(note: string, left: number, size = SMALL): Paragraph {
  const side = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: "E3D27A",
    space: 2
  };
  return new Paragraph({
    children: text(note, { size }),
    indent: { left: left + mm(1), right: mm(1) },
    spacing: { before: 40, after: 60 },
    shading: { type: ShadingType.CLEAR, fill: "FFF8C2", color: "auto" },
    border: { top: side, bottom: side, left: side, right: side },
    keepLines: true
  });
}

// Word needs an inline content control with a text glyph and its own ID.
const tickBox = (id: number): ImportedXmlComponent =>
  ImportedXmlComponent.fromXmlString(
    `<w:sdt><w:sdtPr><w:id w:val="${id}"/><w14:checkbox>` +
      `<w14:checked w14:val="0"/>` +
      `<w14:checkedState w14:val="2714" w14:font="${BOX_FONT}"/>` +
      `<w14:uncheckedState w14:val="2610" w14:font="${BOX_FONT}"/>` +
      `</w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:rPr>` +
      `<w:rFonts w:ascii="${BOX_FONT}" w:eastAsia="${BOX_FONT}" w:hAnsi="${BOX_FONT}" w:cs="${BOX_FONT}"/>` +
      `<w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr>` +
      `<w:t>☐</w:t></w:r></w:sdtContent></w:sdt>`
  );

function tickBoxLine(
  line: Paragraph,
  boxId: number,
  runs: TextRun[]
): Paragraph {
  line.addChildElement(tickBox(boxId));
  for (const run of runs) line.addChildElement(run);
  return line;
}

function entryLine(
  entry: ItineraryEntry,
  boxId: number,
  keepNext: boolean
): Paragraph {
  const time = timeLine(entry.timing);
  const runs = [tab(), ...time.runs];
  if (isAttractionEntry(entry))
    runs.push(
      ...onRightEdge(entry.infoFrom, ENTRY_TEXT, roughWidth(time.label, ENTRY))
    );
  runs.push(lineBreak(), ...entryName(entry));
  if (isAttractionEntry(entry)) {
    runs.push(...entryFact(`  ${categoryLabels[entry.category]}`));
    if (entry.workingHours)
      runs.push(lineBreak(), ...entryFact(`Radno vreme ${entry.workingHours}`));
  }
  return tickBoxLine(
    new Paragraph({ style: ENTRY_STYLE, keepNext }),
    boxId,
    runs
  );
}

function memberLine(member: GroupedAttraction, boxId: number): Paragraph {
  const minutes =
    member.contributionMinutes === 0
      ? "kratko"
      : `${member.contributionMinutes} min`;
  const facts = `  ${categoryLabels[member.category]} · ${minutes}`;
  // Its own indent keeps a wrapped name under the name. If Word drops it when
  // the style changes, the member falls back to the entry layout.
  return tickBoxLine(
    new Paragraph({
      style: MEMBER_STYLE,
      indent: {
        left: mm(GROUP_TEXT),
        hanging: mm(GROUP_TEXT - ENTRY_TEXT)
      },
      tabStops: [{ type: TabStopType.LEFT, position: mm(GROUP_TEXT) }],
      keepNext: !!member.tripNote
    }),
    boxId,
    [
      tab(),
      ...nameRuns(member),
      ...entryFact(facts),
      ...onRightEdge(
        member.infoFrom,
        GROUP_TEXT,
        roughWidth(nameLabel(member), MEMBER) + roughWidth(facts, SMALL)
      )
    ]
  );
}

function entryBlock(
  entry: ItineraryEntry,
  nextBoxId: () => number
): Paragraph[] {
  const attraction = isAttractionEntry(entry);
  const note = attraction ? entry.tripNote : entry.note;
  const members = attraction ? (entry.groupedAttractions ?? []) : [];
  const transfer = entry.outgoingTransfer;
  const block = [
    entryLine(entry, nextBoxId(), !!(note || members.length || transfer))
  ];
  if (note) block.push(noteBox(note, mm(ENTRY_TEXT)));
  for (const member of members) {
    block.push(memberLine(member, nextBoxId()));
    if (member.tripNote) block.push(noteBox(member.tripNote, mm(GROUP_TEXT)));
  }
  if (transfer) {
    block.push(
      new Paragraph({
        children: grey(
          `↓ ${modes[transfer.mode]} ${transfer.minutes} min${transfer.note ? ` · ${transfer.note}` : ""}`
        ),
        indent: { left: mm(ENTRY_TEXT) },
        spacing: { before: 100 },
        keepLines: true
      })
    );
  }
  return block;
}

function unscheduledLine(attraction: UnscheduledAttraction): Paragraph {
  const facts = `  ${categoryLabels[attraction.category]} · ${attraction.place}`;
  return new Paragraph({
    children: [
      ...grey("•", BODY),
      tab(),
      ...nameRuns(attraction),
      ...entryFact(facts),
      ...onRightEdge(
        attraction.infoFrom,
        LIST_TEXT,
        roughWidth(nameLabel(attraction), BODY) + roughWidth(facts, SMALL)
      )
    ],
    indent: { left: mm(LIST_TEXT), hanging: mm(LIST_TEXT) },
    tabStops: [
      { type: TabStopType.LEFT, position: mm(LIST_TEXT) },
      { type: TabStopType.RIGHT, position: mm(TEXT_WIDTH) }
    ],
    spacing: { after: 60 },
    keepLines: true
  });
}

// Entry styles share one layout, so switching an entry to "Obiđeno" and back
// never moves its box or text.
const entryLayout = {
  indent: { left: mm(ENTRY_TEXT), hanging: mm(ENTRY_TEXT) },
  leftTabStop: mm(ENTRY_TEXT),
  rightTabStop: mm(TEXT_WIDTH),
  keepLines: true
};

export async function buildItineraryDocument(
  itinerary: GetItineraryResponse,
  trip: Pick<Trip, "name">,
  exportedAt: Date
): Promise<{ filename: string; blob: Blob }> {
  const days = itinerary.days.toSorted((a, b) => a.date.localeCompare(b.date));
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) throw new Error("No saved itinerary days to export.");

  const year = exportedAt.getFullYear();
  const localMonth = exportedAt.getMonth() + 1;
  const dayOfMonth = exportedAt.getDate();
  const hour = padTime(exportedAt.getHours());
  const minute = padTime(exportedAt.getMinutes());
  const filename = `${trip.name} ${String(year).padStart(4, "0")}-${padTime(localMonth)}-${padTime(dayOfMonth)} ${hour}${minute}.docx`;
  const made = `Napravljeno ${dayOfMonth}. ${localMonth}. ${year}. u ${hour}:${minute}`;
  const dates = tripDates(new Date(first.date), new Date(last.date));

  const children = [
    new Paragraph({
      children: text(trip.name, { size: 36, bold: true }),
      spacing: { after: 20 },
      keepNext: true
    }),
    new Paragraph({
      children: grey(`${dates} · ${made}`),
      spacing: { after: 120 },
      keepNext: true
    })
  ];
  let boxId = 0;
  for (const [index, day] of days.entries()) {
    const date = new Date(day.date);
    const name = weekday.format(date);
    children.push(
      new Paragraph({
        children: text(name.charAt(0).toUpperCase() + name.slice(1), {
          size: 34,
          bold: true
        }),
        pageBreakBefore: index > 0,
        spacing: { before: index === 0 ? 200 : 0 },
        keepNext: true
      }),
      new Paragraph({
        children: grey(`${shortDate(date)} · ${trip.name}`, BODY),
        spacing: { after: 160 },
        keepNext: true
      })
    );
    if (day.note) children.push(noteBox(day.note, 0, BODY));
    if (!day.entries.length) {
      children.push(
        new Paragraph({
          children: grey("Ovog dana ne počinje nijedna stavka.", BODY)
        })
      );
    }
    for (const entry of day.entries)
      children.push(...entryBlock(entry, () => ++boxId));
  }
  if (itinerary.unscheduledAttractions.length) {
    children.push(
      new Paragraph({
        children: text("Ako stignem", { size: 34, bold: true }),
        pageBreakBefore: true,
        spacing: { after: 160 },
        keepNext: true
      })
    );
    for (const attraction of itinerary.unscheduledAttractions)
      children.push(unscheduledLine(attraction));
  }
  const document = new Document({
    creator: "Trip Trove",
    title: trip.name,
    styles: {
      default: {
        document: {
          run: { font: "Aptos", size: BODY, color: INK, noProof: true },
          paragraph: { spacing: { after: 0, line: 252 } }
        }
      },
      paragraphStyles: [
        {
          id: DONE_STYLE,
          name: "Obiđeno",
          basedOn: ENTRY_STYLE,
          next: ENTRY_STYLE,
          quickFormat: true,
          uiPriority: 1,
          run: { size: SMALL, color: GREY },
          paragraph: { ...entryLayout, spacing: { before: 80 } }
        },
        {
          id: ENTRY_STYLE,
          name: "Stavka",
          next: ENTRY_STYLE,
          quickFormat: true,
          uiPriority: 2,
          run: { size: ENTRY, color: INK },
          paragraph: { ...entryLayout, spacing: { before: 160 } }
        },
        {
          id: MEMBER_STYLE,
          name: "Član",
          basedOn: ENTRY_STYLE,
          next: MEMBER_STYLE,
          quickFormat: true,
          uiPriority: 3,
          run: { size: MEMBER },
          paragraph: { ...entryLayout, spacing: { before: 80 } }
        }
      ],
      characterStyles: [
        {
          id: "Sivo",
          name: "Sivo",
          basedOn: "DefaultParagraphFont",
          run: { color: GREY }
        },
        {
          id: "Sitno",
          name: "Sitno",
          basedOn: "DefaultParagraphFont",
          run: { size: SMALL, color: GREY }
        }
      ]
    },
    sections: [
      {
        children,
        properties: {
          page: {
            size: { width: mm(105), height: mm(210) },
            margin: {
              top: mm(9),
              bottom: mm(9),
              left: mm(7),
              right: mm(7),
              header: mm(4),
              footer: mm(4)
            }
          }
        }
      }
    ]
  });
  return { filename, blob: await Packer.toBlob(document) };
}
