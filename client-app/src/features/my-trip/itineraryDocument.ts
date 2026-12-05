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
  type IParagraphOptions,
  type IRunPropertiesOptions
} from "docx";
import type {
  AttractionEntry,
  GetItineraryResponse,
  ItineraryTimingResponse,
  ItineraryTransferDto
} from "../../clients/manager";
import { copyNameFormat } from "../AI-table/utils/copyNameFormat";
import type { Trip } from "./domain/Trip.types";
import { elapsedMinutes, localClock } from "./itineraryClocks";
import { isAttractionEntry, type ItineraryEntry } from "./itineraryEntries";

const BODY = 22;
const SMALL = 19;
const TIME_SIZE = 24;
const GREY = "616161";
const BOX_FONT = "Segoe UI Symbol";
const ENTRY_TEXT = mm(9);
const GROUP_TEXT = mm(18);
const DAY_MS = 86_400_000;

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

function nameRuns(
  attraction: Pick<AttractionEntry, "name" | "attractionGroup" | "mustVisit">,
  size = BODY
): TextRun[] {
  const { star, bold, italics } = copyNameFormat(
    attraction.attractionGroup,
    attraction.mustVisit
  );
  return [
    ...(star ? text("★ ", { bold: true, font: BOX_FONT, size }) : []),
    ...text(attraction.name, {
      bold: bold || undefined,
      italics: italics || undefined,
      size
    })
  ];
}

function entryName(entry: ItineraryEntry): TextRun[] {
  if (isAttractionEntry(entry)) return nameRuns(entry, 25);
  if (entry.kind === "TRANSPORT") {
    if (!entry.transport)
      throw new Error("Missing route for a saved transport item.");
    return text(`${modes[entry.transport.mode]} ${entry.name}`, { size: 25 });
  }
  return text(entry.name, { size: 25 });
}

function timeRuns({ start, end }: ItineraryTimingResponse): TextRun[] {
  const clock = grey(localClock(start).slice(0, 5), TIME_SIZE);
  if (elapsedMinutes(start, end) === 0)
    return [...clock, ...grey("  kratko", BODY)];
  const laterDays =
    (Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) / DAY_MS;
  return [
    ...clock,
    ...grey(` – ${localClock(end).slice(0, 5)}`, TIME_SIZE),
    ...(laterDays > 0
      ? text(`+${laterDays}`, { size: BODY, color: GREY, superScript: true })
      : [])
  ];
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

function tickBoxLine(
  id: number,
  runs: TextRun[],
  options: IParagraphOptions
): Paragraph {
  const line = new Paragraph({ keepNext: true, keepLines: true, ...options });
  // Word needs an inline content control with a text glyph and its own ID.
  line.addChildElement(
    ImportedXmlComponent.fromXmlString(
      `<w:sdt><w:sdtPr><w:id w:val="${id}"/><w14:checkbox>` +
        `<w14:checked w14:val="0"/>` +
        `<w14:checkedState w14:val="2611" w14:font="${BOX_FONT}"/>` +
        `<w14:uncheckedState w14:val="2610" w14:font="${BOX_FONT}"/>` +
        `</w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:rPr>` +
        `<w:rFonts w:ascii="${BOX_FONT}" w:eastAsia="${BOX_FONT}" w:hAnsi="${BOX_FONT}" w:cs="${BOX_FONT}"/>` +
        `<w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr>` +
        `<w:t>☐</w:t></w:r></w:sdtContent></w:sdt>`
    )
  );
  line.addChildElement(new TextRun({ children: [new Tab()] }));
  for (const run of runs) line.addChildElement(run);
  return line;
}

function entryBlock(
  entry: ItineraryEntry,
  nextBoxId: () => number
): Paragraph[] {
  const indentedLine = (children: TextRun[], keepNext: boolean): Paragraph =>
    new Paragraph({
      children,
      indent: { left: ENTRY_TEXT },
      keepNext,
      keepLines: true
    });
  const attraction = isAttractionEntry(entry);
  const note = attraction ? entry.tripNote : entry.note;
  const hours = attraction ? entry.workingHours : undefined;
  const members = attraction ? (entry.groupedAttractions ?? []) : [];
  const transfer = entry.outgoingTransfer;
  const hasDetails = !!(note || members.length || transfer);
  const block = [
    tickBoxLine(nextBoxId(), timeRuns(entry.timing), {
      tabStops: [{ type: TabStopType.LEFT, position: ENTRY_TEXT }],
      spacing: { before: 160 }
    }),
    indentedLine(entryName(entry), !!hours || hasDetails)
  ];
  if (hours) block.push(indentedLine(grey(`Radno vreme ${hours}`), hasDetails));
  if (note) block.push(noteBox(note, ENTRY_TEXT));
  for (const member of members) {
    const minutes =
      member.contributionMinutes === 0
        ? "kratko"
        : `${member.contributionMinutes} min`;
    block.push(
      tickBoxLine(
        nextBoxId(),
        [...nameRuns(member), ...grey(` · ${minutes}`)],
        {
          indent: { left: GROUP_TEXT, hanging: GROUP_TEXT - ENTRY_TEXT },
          tabStops: [{ type: TabStopType.LEFT, position: GROUP_TEXT }],
          spacing: { before: 80 },
          keepNext: !!member.tripNote
        }
      )
    );
    if (member.tripNote) block.push(noteBox(member.tripNote, GROUP_TEXT));
  }
  if (transfer) {
    block.push(
      new Paragraph({
        children: grey(
          `↓ ${modes[transfer.mode]} ${transfer.minutes} min${transfer.note ? ` · ${transfer.note}` : ""}`
        ),
        indent: { left: ENTRY_TEXT },
        spacing: { before: 100 },
        keepLines: true
      })
    );
  }
  return block;
}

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
    for (const attraction of itinerary.unscheduledAttractions) {
      children.push(
        new Paragraph({
          children: [
            ...grey("•", BODY),
            new TextRun({ children: [new Tab()] }),
            ...nameRuns(attraction),
            ...grey(` · ${attraction.place}`)
          ],
          indent: { left: mm(4), hanging: mm(4) },
          tabStops: [{ type: TabStopType.LEFT, position: mm(4) }],
          spacing: { after: 60 },
          keepLines: true
        })
      );
    }
  }
  const document = new Document({
    creator: "Trip Trove",
    title: trip.name,
    styles: {
      default: {
        document: {
          run: { font: "Aptos", size: BODY, color: "242424", noProof: true },
          paragraph: { spacing: { after: 0, line: 252 } }
        }
      }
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
