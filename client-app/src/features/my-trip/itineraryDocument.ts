import {
  Bookmark,
  BorderStyle,
  Document,
  ImportedXmlComponent,
  InternalHyperlink,
  Packer,
  Paragraph,
  ShadingType,
  Tab,
  TabStopType,
  TextRun,
  convertMillimetersToTwip as mm,
  type IRunPropertiesOptions,
  type ParagraphChild
} from "docx";
import type {
  AttractionEntry,
  GetItineraryResponse,
  GroupedAttraction,
  ItineraryBoundaryTransferDto,
  ItineraryDayStatisticsResponse,
  ItineraryTimingResponse,
  ItineraryTransferDto,
  ItineraryTransferStepDto,
  TransportRouteDto,
  UnscheduledAttraction
} from "../../clients/manager";
import { copyNameFormat } from "../AI-table/utils/copyNameFormat";
import type { Trip } from "./domain/Trip.types";
import {
  clockDate,
  clockInstant,
  clockOffset,
  elapsedMinutes,
  localClock,
  utcOffsetLabel
} from "./itineraryClocks";
import {
  composeDocumentDays,
  savedTransport,
  type AlternativePage,
  type DocumentBlock
} from "./itineraryDocumentDays";
import {
  isAttractionEntry,
  isStayEndpoint,
  sharesEntryTime,
  transferMinutes,
  transferSteps,
  type ItineraryAlternative,
  type ItineraryEntry,
  type StayEndpoint
} from "./itineraryEntries";
import {
  formatDatedWorkingHours,
  type DatedHoursCopy
} from "./itineraryWorkingHours";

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
const FILE_STEM_LENGTH = 80;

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

const modes: Record<ItineraryTransferStepDto["mode"], string> = {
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
const abbreviatedMonth = new Intl.DateTimeFormat("sr-Latn-RS", {
  month: "short",
  timeZone: "UTC"
});
const weekday = new Intl.DateTimeFormat("sr-Latn-RS", {
  weekday: "long",
  timeZone: "UTC"
});
const shortWeekday = new Intl.DateTimeFormat("sr-Latn-RS", {
  weekday: "short",
  timeZone: "UTC"
});
const kilometres = new Intl.NumberFormat("sr-Latn-RS", {
  maximumFractionDigits: 3
});
const estimatedKilometres = new Intl.NumberFormat("sr-Latn-RS", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
});
const nightPlural = new Intl.PluralRules("sr-Latn-RS");

const shortDate = (date: Date): string =>
  `${date.getUTCDate()}. ${month.format(date)}`;
const fullDate = (date: Date): string =>
  `${shortDate(date)} ${date.getUTCFullYear()}.`;
const dayName = (date: Date): string => {
  const name = weekday.format(date);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

function dateReference(iso: string): string {
  const date = new Date(clockDate(iso));
  const label = abbreviatedMonth.format(date);
  const period = label === month.format(date) || label.endsWith(".") ? "" : ".";
  return `${date.getUTCDate()}. ${label}${period}`;
}

const workingHoursLabel = "Radno vreme";
const documentHoursCopy: DatedHoursCopy = {
  prefix: `${workingHoursLabel} `,
  dateLabel: dateReference,
  overnightDay: (date, includeDates) => {
    const day = shortWeekday.format(new Date(date));
    return includeDates ? `${day} ${dateReference(date)}` : day;
  },
  lastAdmission: "poslednji ulazak",
  closedLine: `${workingHoursLabel}: zatvoreno`,
  closedOn: (label) => `${label} zatvoreno`,
  uncertain: {
    unknown: {
      single: "nepoznato",
      dated: (label) => `${label} nepoznato`,
      otherOpenings: (label) => `ostali termini za ${label} nisu poznati`
    },
    unconfirmed: {
      single: "nije potvrđeno za ovaj datum",
      dated: (label) => `${label} nije potvrđeno`,
      otherOpenings: (label) => `ostali termini za ${label} nisu potvrđeni`
    }
  }
};

const clockLabel = (iso: string): string => localClock(iso).slice(0, 5);
const dayDifference = (start: string, end: string): number =>
  (Date.parse(clockDate(end)) - Date.parse(clockDate(start))) / DAY_MS;

function tripDates(start: Date, end: Date): string {
  if (start.getTime() === end.getTime()) return fullDate(end);
  if (start.getUTCFullYear() !== end.getUTCFullYear())
    return `${fullDate(start)} – ${fullDate(end)}`;
  if (start.getUTCMonth() !== end.getUTCMonth())
    return `${shortDate(start)} – ${fullDate(end)}`;
  return `${start.getUTCDate()}–${fullDate(end)}`;
}

const padTime = (value: number): string => String(value).padStart(2, "0");

// XML 1.0 cannot hold U+FFFE or U+FFFF, and docx keeps them, so Word could not open the file.
const xmlText = (value: string): string => value.replace(/[\uFFFE\uFFFF]/g, "");

// Drops invisible controls and direction marks, turns path and reserved
// characters into spaces, and avoids a leading dot that hides the file.
const fileStem = (tripName: string): string =>
  Array.from(
    tripName
      .replace(
        /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\uFFFE\uFFFF]/gu,
        ""
      )
      .replace(/[\\/:*?"<>|\s]+/g, " ")
      .replace(/^[ .]+/, "")
  )
    .slice(0, FILE_STEM_LENGTH)
    .join("")
    .trim() || "Putovanje";

const text = (value: string, style?: IRunPropertiesOptions): TextRun[] =>
  xmlText(value)
    .split(/\r\n|\r|\n/)
    .map(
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

const entryAnchor = (id: number): string => `Entry_${id}`;
const arrivalAnchor = (id: number): string => `Arrival_${id}`;
const dateKey = (date: string): string => date.replaceAll("-", "");
const dayAnchor = (date: string): string => `Day_${dateKey(date)}`;
const alternativeAnchor = (id: number, date: string): string =>
  `Alternative_${id}_${dateKey(date)}`;

function blockAnchor(block: DocumentBlock): string {
  const { entry } = block;
  if (block.kind === "entry") return entryAnchor(entry.entryId);
  if (block.kind === "arrival") return arrivalAnchor(entry.entryId);
  return `Continuation_${entry.entryId}_${dateKey(block.date)}`;
}

function documentLink(
  anchor: string,
  label: string,
  insideEntry = false
): InternalHyperlink {
  return new InternalHyperlink({
    anchor,
    children: text(
      label,
      insideEntry
        ? { style: "Sitno", underline: {} }
        : { size: 20, color: "0F6CBD", underline: {} }
    )
  });
}

function minutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const remaining = minutes % 60;
  return `${Math.floor(minutes / 60)} h${remaining ? ` ${remaining} min` : ""}`;
}

function dayStatistics(stats: ItineraryDayStatisticsResponse): Paragraph {
  const value = (label: string): TextRun[] =>
    text(label, { size: 20, bold: true });
  const distance = stats.walkingDistanceEstimated
    ? `≈${estimatedKilometres.format(stats.walkingDistanceKm)}`
    : kilometres.format(stats.walkingDistanceKm);
  return new Paragraph({
    children: [
      ...grey("Obilazak  "),
      ...value(minutesLabel(stats.sightseeingMinutes)),
      tab(),
      ...grey("Peške  "),
      ...value(`${distance} km`),
      lineBreak(),
      ...grey("Odmor  "),
      ...value(minutesLabel(stats.mealMinutes + stats.freeMinutes)),
      tab(),
      ...grey("Obroci  "),
      ...value(String(stats.meals.length))
    ],
    tabStops: [{ type: TabStopType.LEFT, position: mm(49) }],
    spacing: { after: 80 },
    keepLines: true,
    keepNext: true
  });
}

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
  if (isStayEndpoint(entry))
    return text(
      `${entry.kind === "CHECK_IN" ? "Prijava" : "Odjava"} · ${entry.name}`
    );
  const route = savedTransport(entry);
  return text(route ? `${modes[route.mode]} ${entry.name}` : entry.name);
}

function stayRules({ kind, stay }: StayEndpoint): string {
  if (kind === "CHECK_OUT")
    return stay.checkOutBy ? `Odjava do ${stay.checkOutBy.slice(0, 5)}` : "";
  const nights = `${stay.nights} ${nightPlural.select(stay.nights) === "one" ? "noć" : "noći"}`;
  return stay.checkInFrom
    ? `Prijava od ${stay.checkInFrom.slice(0, 5)} · ${nights}`
    : nights;
}

function timeLine({ start, end }: ItineraryTimingResponse): {
  runs: TextRun[];
  label: string;
} {
  const from = clockLabel(start);
  const clock = text(from, { bold: true });
  if (elapsedMinutes(start, end) === 0)
    return {
      runs: [...clock, ...entryGrey("  kratko")],
      label: `${from}  kratko`
    };
  const to = ` – ${clockLabel(end)}`;
  const laterDays = dayDifference(start, end);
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

function arrivalDateChange(start: string, end: string): string | undefined {
  const days = dayDifference(start, end);
  if (days === 1) return "dolazak sutradan";
  if (days === -1) return "dolazak dan ranije";
  if (days !== 0)
    return `dolazak ${Math.abs(days)} dana ${days < 0 ? "ranije" : "kasnije"}`;
}

const zoneLabel = (zone: string, iso: string): string =>
  `${zone} · ${utcOffsetLabel(clockOffset(iso))}`;

function zoneJourneyRuns(
  timing: ItineraryTimingResponse,
  route: TransportRouteDto,
  destinationZone: string,
  arrivalLink: string | undefined
): (TextRun | InternalHyperlink)[] {
  const { start, end, zone } = timing;
  const minutes = elapsedMinutes(start, end);
  const elapsed =
    minutes >= 60
      ? `${minutesLabel(minutes)} (${minutes} min)`
      : minutesLabel(minutes);
  const dateChange = arrivalDateChange(start, end);
  const arrival = `Dolazak · ${dateReference(end)}`;
  return [
    tab(),
    ...text(`${modes[route.mode]} ${route.origin} → ${route.destination}`),
    lineBreak(),
    ...text(clockLabel(start), { bold: true }),
    ...entryFact(`   Polazak · ${dateReference(start)}`),
    lineBreak(),
    ...entryFact(zoneLabel(zone, start)),
    lineBreak(),
    ...text(clockLabel(end), { bold: true }),
    ...text("   "),
    ...(arrivalLink
      ? [documentLink(arrivalLink, arrival, true)]
      : entryFact(arrival)),
    lineBreak(),
    ...entryFact(zoneLabel(destinationZone, end)),
    lineBreak(),
    ...entryFact(dateChange ? `${elapsed} · ${dateChange}` : elapsed)
  ];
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
  runs: (TextRun | InternalHyperlink)[],
  anchor?: string
): Paragraph {
  line.addChildElement(tickBox(boxId));
  const bookmark = anchor
    ? new Bookmark({ id: anchor, children: [] })
    : undefined;
  if (bookmark) line.addChildElement(bookmark.start);
  for (const run of runs) line.addChildElement(run);
  if (bookmark) line.addChildElement(bookmark.end);
  return line;
}

function entryLine(
  entry: ItineraryEntry,
  boxId: number,
  keepNext: boolean,
  arrivalLink: string | undefined
): Paragraph {
  const line = new Paragraph({ style: ENTRY_STYLE, keepNext });
  const anchor = entryAnchor(entry.entryId);
  const route = savedTransport(entry);
  const destinationZone = route?.destinationZone;
  if (route && destinationZone && destinationZone !== entry.timing.zone)
    return tickBoxLine(
      line,
      boxId,
      zoneJourneyRuns(entry.timing, route, destinationZone, arrivalLink),
      anchor
    );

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
      runs.push(
        lineBreak(),
        ...entryFact(
          formatDatedWorkingHours(
            entry.workingHours,
            entry.timing,
            documentHoursCopy
          )
        )
      );
  }
  if (isStayEndpoint(entry)) {
    const rules = stayRules(entry);
    if (rules) runs.push(lineBreak(), ...entryFact(rules));
  }
  return tickBoxLine(line, boxId, runs, anchor);
}

function memberLine(
  host: ItineraryEntry,
  member: GroupedAttraction,
  boxId: number
): Paragraph {
  const minutes =
    member.contributionMinutes === 0
      ? "kratko"
      : `${member.contributionMinutes} min`;
  const category = categoryLabels[member.category];
  const facts = sharesEntryTime(host, member)
    ? `  ${category}`
    : `  ${category} · ${minutes}`;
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

function zonedClock(instant: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset"
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find((p) => p.type === type)?.value;
    if (!value)
      throw new Error(`Missing ${type} for itinerary zone ${timeZone}.`);
    return value;
  };
  const offset = part("timeZoneName").slice(3) || "+00:00";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}${offset}`;
}

function transferLine(
  transfer: ItineraryBoundaryTransferDto | ItineraryTransferDto,
  {
    after,
    boundary,
    to
  }: {
    after?: ItineraryEntry;
    boundary?: string;
    to?: string;
  } = {}
): Paragraph {
  const steps = transferSteps(transfer);
  const runs = steps.flatMap(({ mode, minutes, distanceKm }, index) => {
    const last = index === steps.length - 1;
    const details = [
      index === 0 && boundary,
      `${modes[mode]} ${minutes} min`,
      distanceKm === undefined
        ? undefined
        : `${kilometres.format(distanceKm)} km`,
      last && transfer.note,
      last && to
    ].filter(Boolean);
    const line = grey(`↓ ${details.join(" · ")}`);
    return index === 0 ? line : [lineBreak(), ...line];
  });
  if (after && "steps" in transfer && transfer.destinationZone) {
    const { destinationZone } = transfer;
    const { end, zone } = after.timing;
    const departureZone = savedTransport(after)?.destinationZone ?? zone;
    if (departureZone !== destinationZone) {
      // The response gives the elapsed transfer, not an arrival stamp.
      // Format its arrival instant without treating the next entry as arrival.
      const arrival = zonedClock(
        clockInstant(end) + transferMinutes(transfer) * 60_000,
        destinationZone
      );
      const datesDiffer = clockDate(end) !== clockDate(arrival);
      const endpoint = (stamp: string, zone: string): string =>
        `${clockLabel(stamp)}${datesDiffer ? ` · ${dateReference(stamp)}` : ""}  ${zoneLabel(zone, stamp)}`;
      runs.push(
        lineBreak(),
        ...grey(endpoint(end, departureZone)),
        lineBreak(),
        ...grey(endpoint(arrival, destinationZone))
      );
    }
  }
  return new Paragraph({
    children: runs,
    indent: { left: mm(ENTRY_TEXT) },
    spacing: { before: 100 },
    keepLines: true
  });
}

function entryBlock(
  entry: ItineraryEntry,
  nextBoxId: () => number,
  arrivalLink: string | undefined,
  overnightTransferTo: string | undefined
): Paragraph[] {
  const entryNote = isAttractionEntry(entry) ? entry.tripNote : entry.note;
  const stayNote = isStayEndpoint(entry) ? entry.stay.note : undefined;
  const note = [stayNote && `Smeštaj: ${stayNote}`, entryNote]
    .filter(Boolean)
    .join("\n");
  const members = entry.groupedAttractions ?? [];
  const transfer = entry.outgoingTransfer;
  const block = [
    entryLine(
      entry,
      nextBoxId(),
      !!(note || members.length || transfer),
      arrivalLink
    )
  ];
  if (note) block.push(noteBox(note, mm(ENTRY_TEXT)));
  for (const member of members) {
    block.push(memberLine(entry, member, nextBoxId()));
    if (member.tripNote) block.push(noteBox(member.tripNote, mm(GROUP_TEXT)));
  }
  if (transfer)
    block.push(
      transferLine(transfer, { after: entry, to: overnightTransferTo })
    );
  return block;
}

function reminderLine(
  block: Exclude<DocumentBlock, { kind: "entry" }>
): Paragraph {
  const { entry } = block;
  const { start, end } = entry.timing;
  const reference = `${dateReference(start)} u ${clockLabel(start)}`;
  const title =
    block.kind === "arrival"
      ? `${clockLabel(end)} · Dolazak u ${block.route.destination}`
      : `Nastavak${block.endsHere ? ` do ${clockLabel(end)}` : ""} · ${entry.name}`;
  const back =
    block.kind === "arrival"
      ? `Polazak · ${block.route.origin} · ${reference}`
      : `Početak ${reference}`;
  const children: ParagraphChild[] = [
    new Bookmark({
      id: blockAnchor(block),
      children: text(title, { bold: true })
    }),
    lineBreak(),
    documentLink(entryAnchor(entry.entryId), back)
  ];
  if (block.kind === "arrival" && dayDifference(start, end) < 0)
    children.push(
      lineBreak(),
      ...grey(`Po lokalnom vremenu: ${arrivalDateChange(start, end)}.`)
    );
  return new Paragraph({
    children,
    spacing: { before: 100, after: 100 },
    shading: { type: ShadingType.CLEAR, fill: "F1F6FA", color: "auto" },
    keepLines: true
  });
}

function alternativePeriod(
  { periodStart, periodEnd }: ItineraryAlternative,
  date: string,
  compact: boolean
): string {
  const start = clockLabel(periodStart);
  const end = clockLabel(periodEnd);
  const firstDate = clockDate(periodStart);
  const lastDate = clockDate(periodEnd);
  if (firstDate === lastDate) return `${start} – ${end}`;
  if (date === lastDate) return `nastavak do ${end}`;
  const onset = date === firstDate ? `od ${start}` : "nastavak";
  return compact ? onset : `${onset} do ${dateReference(periodEnd)} u ${end}`;
}

const tealRail = {
  style: BorderStyle.SINGLE,
  color: "03756C",
  size: 18,
  space: 4
};

function alternativeStrip(page: AlternativePage): Paragraph {
  return new Paragraph({
    children: [
      documentLink(
        alternativeAnchor(page.path.alternativeId, page.date),
        `Alternativa ${page.number} · ${page.name} →`
      ),
      tab(),
      ...grey(alternativePeriod(page.path, page.date, true))
    ],
    tabStops: [{ type: TabStopType.RIGHT, position: mm(TEXT_WIDTH) }],
    spacing: { before: 160, after: 100 },
    border: { left: tealRail },
    shading: { type: ShadingType.CLEAR, fill: "EFF9F7", color: "auto" },
    keepLines: true
  });
}

function alternativeHeading(page: AlternativePage): Paragraph[] {
  const { date } = page;
  const localDate = new Date(date);
  const mainAnchor = page.mainBlock
    ? blockAnchor(page.mainBlock)
    : dayAnchor(date);
  const mainName = page.mainBlock?.entry.name ?? shortDate(localDate);
  return [
    new Paragraph({
      children: [
        new Bookmark({
          id: alternativeAnchor(page.path.alternativeId, date),
          children: grey(`${dayName(localDate)} · ${shortDate(localDate)}`)
        })
      ],
      pageBreakBefore: true,
      keepNext: true
    }),
    new Paragraph({
      children: text(`Alternativa ${page.number}`, { size: 34, bold: true }),
      keepNext: true
    }),
    new Paragraph({
      children: grey(alternativePeriod(page.path, date, false)),
      keepNext: true
    }),
    new Paragraph({
      children: [documentLink(mainAnchor, `← Glavni plan · ${mainName}`)],
      spacing: { before: 100, after: 180 },
      keepNext: !!(
        page.blocks.length ||
        page.incomingTransfer ||
        page.outgoingTransfer ||
        page.next ||
        page.path.reunionEntryId !== undefined
      )
    })
  ];
}

function onwardLink(
  { path, next }: AlternativePage,
  entries: ReadonlyMap<number, ItineraryEntry>
): Paragraph | undefined {
  if (next) {
    const anchor = next.reminder
      ? blockAnchor(next.reminder)
      : alternativeAnchor(path.alternativeId, next.date);
    return new Paragraph({
      children: [
        documentLink(anchor, `Nastavak ${dateReference(next.date)} →`)
      ],
      spacing: { before: 280 }
    });
  }
  if (path.reunionEntryId === undefined) return;
  const reunion = entries.get(path.reunionEntryId);
  if (!reunion)
    throw new Error(
      `Missing reunion for saved alternative ${path.alternativeId}.`
    );
  return new Paragraph({
    children: [
      documentLink(
        entryAnchor(reunion.entryId),
        `${clockLabel(reunion.timing.start)} · Dalje: ${reunion.name} →`
      )
    ],
    spacing: { before: 280 },
    border: {
      top: { style: BorderStyle.SINGLE, color: "CCD5DC", size: 6, space: 5 }
    }
  });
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
  const documentDays = composeDocumentDays(days, itinerary.alternatives ?? []);
  const entries = new Map(
    days.flatMap(({ entries }) =>
      entries.map((entry) => [entry.entryId, entry])
    )
  );

  const year = exportedAt.getFullYear();
  const localMonth = exportedAt.getMonth() + 1;
  const dayOfMonth = exportedAt.getDate();
  const hour = padTime(exportedAt.getHours());
  const minute = padTime(exportedAt.getMinutes());
  const filename = `${fileStem(trip.name)} ${String(year).padStart(4, "0")}-${padTime(localMonth)}-${padTime(dayOfMonth)} ${hour}${minute}.docx`;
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
  const renderBlock = (block: DocumentBlock): Paragraph[] => {
    if (block.kind !== "entry") return [reminderLine(block)];
    const { entry } = block;
    const arrivalLink = block.hasArrivalReminder
      ? arrivalAnchor(entry.entryId)
      : undefined;
    const target =
      entry.alternativeId !== undefined && entry.outgoingTransfer
        ? entries.get(entry.outgoingTransfer.toEntryId)
        : undefined;
    const overnightTransferTo =
      target && clockDate(target.timing.start) !== clockDate(entry.timing.start)
        ? `do ${target.name}`
        : undefined;
    return entryBlock(entry, () => ++boxId, arrivalLink, overnightTransferTo);
  };
  for (const [index, { day, main, alternatives }] of documentDays.entries()) {
    const date = new Date(day.date);
    children.push(
      new Paragraph({
        children: [
          new Bookmark({
            id: dayAnchor(day.date),
            children: text(dayName(date), { size: 34, bold: true })
          })
        ],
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
    children.push(dayStatistics(day.statistics));
    for (const block of main) {
      children.push(...renderBlock(block));
      for (const page of alternatives)
        if (page.mainBlock === block) children.push(alternativeStrip(page));
    }
    if (!day.entries.length) {
      children.push(
        new Paragraph({
          children: grey("Ovog dana ne počinje nijedna stavka.", BODY)
        })
      );
    }
    for (const page of alternatives)
      if (!page.mainBlock) children.push(alternativeStrip(page));
    for (const page of alternatives) {
      children.push(...alternativeHeading(page));
      const { incomingTransfer, outgoingTransfer } = page;
      if (incomingTransfer)
        children.push(
          transferLine(incomingTransfer, { boundary: "do alternative" })
        );
      for (const block of page.blocks) children.push(...renderBlock(block));
      if (outgoingTransfer)
        children.push(
          transferLine(outgoingTransfer, {
            boundary:
              page.path.reunionEntryId === undefined
                ? "iz alternative"
                : "povratak"
          })
        );
      const onward = onwardLink(page, entries);
      if (onward) children.push(onward);
    }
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
    title: xmlText(trip.name),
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
