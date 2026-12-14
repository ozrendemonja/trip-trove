import { strFromU8, unzipSync } from "fflate";
import type {
  AttractionEntry,
  GetItineraryResponse,
  ItineraryDayStatisticsResponse,
  TypedItineraryEntryResponse
} from "../../../clients/manager";
import { buildItineraryDocument } from "../itineraryDocument";

const trip = { name: "Portugal" };
const exportedAt = new Date(2026, 11, 1, 10, 15);

const emptyDayStatistics: ItineraryDayStatisticsResponse = {
  sightseeingMinutes: 0,
  walkingMinutes: 0,
  walkingDistanceKm: 0,
  walkingDistanceEstimated: false,
  rideMinutes: 0,
  mealMinutes: 0,
  freeMinutes: 0,
  attractionTypes: [],
  meals: []
};

const square: AttractionEntry = {
  entryId: 1,
  attractionId: 10,
  name: "Glavni trg",
  attractionGroup: "PRIMARY",
  mustVisit: false,
  category: "OTHER_LANDMARK",
  infoFrom: "Marko",
  fixedStart: true,
  timing: {
    start: "2027-05-13T09:30:00+01:00",
    end: "2027-05-13T10:00:00+01:00",
    zone: "Europe/Lisbon"
  },
  warnings: ["PERMANENTLY_CLOSED"],
  workingHours: "09:00-18:30",
  visitDuration: "45-60 min",
  tripNote: "Kod fontane\nDrugi red",
  outgoingTransfer: {
    fromEntryId: 1,
    toEntryId: 2,
    mode: "CAR",
    minutes: 20,
    note: "Taksi"
  },
  groupedAttractions: [
    {
      attractionId: 11,
      name: "Narodni muzej",
      attractionGroup: "PRIMARY",
      mustVisit: true,
      category: "HISTORY_MUSEUM",
      infoFrom: "Turistička organizacija",
      contributionMinutes: 20,
      tripNote: "Pogled sa trga",
      warnings: []
    },
    {
      attractionId: 12,
      name: "Narodno pozorište",
      attractionGroup: "SECONDARY",
      mustVisit: true,
      category: "THEATRE_EVENT",
      infoFrom: "Jelena",
      contributionMinutes: 10,
      tripNote: "Glavni ulaz",
      warnings: []
    },
    {
      attractionId: 13,
      name: "Sat",
      attractionGroup: "SECONDARY",
      mustVisit: false,
      category: "OTHER_LANDMARK",
      infoFrom: "Jelena",
      contributionMinutes: 0,
      tripNote: "Iznad prolaza",
      warnings: []
    }
  ]
};

const meal: TypedItineraryEntryResponse = {
  entryId: 2,
  kind: "MEAL",
  name: "Ručak",
  fixedStart: false,
  timing: {
    start: "2027-05-13T12:30:00+01:00",
    end: "2027-05-13T13:15:00+01:00",
    zone: "Europe/Lisbon"
  },
  note: "Terasa",
  warnings: []
};

const itinerary: GetItineraryResponse = {
  tripId: 1,
  timeZone: "Europe/Lisbon",
  checkState: "CHANGED_SINCE_LAST_CHECK",
  lastCheckedAt: "2026-11-30T09:00:00Z",
  checkContext: "opaque-context",
  changeNotices: [
    {
      date: "2027-05-13",
      subject: "Prethodni naziv",
      reasons: ["ENTRY_REMOVED"]
    }
  ],
  days: [
    {
      id: 2,
      date: "2027-05-14",
      entries: [],
      statistics: emptyDayStatistics
    },
    {
      id: 1,
      date: "2027-05-13",
      note: "Dogovor ujutru",
      entries: [square, meal],
      statistics: emptyDayStatistics
    }
  ],
  unscheduledAttractions: [
    {
      attractionId: 20,
      name: "Livraria Lello",
      category: "HISTORIC_SITE",
      infoFrom: "Ana",
      place: "Porto",
      attractionGroup: "PRIMARY",
      mustVisit: false
    },
    {
      attractionId: 21,
      name: "Bom Jesus do Monte",
      category: "RELIGIOUS_SITE",
      infoFrom: "Lonely Planet",
      place: "Braga",
      attractionGroup: "PRIMARY",
      mustVisit: false
    }
  ]
};

const readDocument = async (
  savedItinerary = itinerary
): Promise<{ filename: string; xml: string; styles: string }> => {
  const { filename, blob } = await buildItineraryDocument(
    savedItinerary,
    trip,
    exportedAt
  );
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  return {
    filename,
    xml: strFromU8(files["word/document.xml"]),
    styles: strFromU8(files["word/styles.xml"])
  };
};

const paragraphs = (xml: string): string[] =>
  Array.from(xml.matchAll(/<w:p>[\s\S]*?<\/w:p>/g), ([p]) => p);

const paragraphWith = (xml: string, text: string): string => {
  const found = paragraphs(xml).find((p) => p.includes(text));
  if (!found) throw new Error(`No paragraph contains ${text}`);
  return found;
};

test("gives each itinerary entry and grouped attraction its own unticked Word control", async () => {
  const { xml } = await readDocument();
  const boxes = Array.from(xml.matchAll(/<w:sdt>[\s\S]*?<\/w:sdt>/g));
  expect(boxes).toHaveLength(5);
  const ids = boxes.map(([control]) => {
    expect(control).toMatch(/<w14:checked w14:val="0"\s*\/>/);
    expect(control).toMatch(
      /<w14:checkedState w14:val="2714" w14:font="Segoe UI Symbol"\s*\/>/
    );
    expect(control).toMatch(
      /<w14:uncheckedState w14:val="2610" w14:font="Segoe UI Symbol"\s*\/>/
    );
    expect(control).toMatch(/<w:rFonts [^>]*w:ascii="Segoe UI Symbol"/);
    expect(control).toMatch(/<w:sz w:val="30"\s*\/>/);
    expect(control).toMatch(/<w:t[^>]*>☐<\/w:t>/);
    expect(control).not.toContain("<w:sym");
    const id = /<w:id w:val="(\d+)"/.exec(control);
    expect(id).not.toBeNull();
    return id?.[1];
  });
  expect(new Set(ids).size).toBe(5);
  expect(xml).toMatch(/mc:Ignorable="[^"]*\bw14\b/);
  const tickingLines = paragraphs(xml)
    .filter((p) => p.includes("<w:sdt>"))
    .join("");
  expect(tickingLines).toMatch(
    /09:30[\s\S]*Narodni muzej[\s\S]*Narodno pozorište[\s\S]*Sat[\s\S]*12:30/
  );
  expect(tickingLines).not.toMatch(/Taksi|Livraria Lello|Bom Jesus do Monte/);
});

test("prints the day pages and the optional page in board order", async () => {
  const { filename, xml } = await readDocument();
  expect(filename).toBe("Portugal 2026-12-01 1015.docx");
  expect(xml).toContain("13–14. maj 2027. · Napravljeno 1. 12. 2026. u 10:15");
  const lines = paragraphs(xml);
  const headings = lines.filter((p) => p.includes("<w:pageBreakBefore/>"));
  expect(headings).toHaveLength(2);
  expect(headings[0]).toContain("Petak");
  expect(headings[1]).toContain("Ako stignem");
  expect(xml).toMatch(
    /Četvrtak[\s\S]*13\. maj · Portugal[\s\S]*Dogovor ujutru[\s\S]*Glavni trg[\s\S]*Petak[\s\S]*14\. maj · Portugal[\s\S]*Ovog dana ne počinje nijedna stavka/
  );
  expect(xml).toMatch(
    /Ako stignem[\s\S]*Livraria Lello[\s\S]* · Porto[\s\S]*Bom Jesus do Monte[\s\S]* · Braga/
  );
});

test("includes only the entry details useful on the trip, keeping notes and group order", async () => {
  const { xml } = await readDocument();
  expect(xml).toMatch(
    /Glavni trg[\s\S]*Radno vreme 09:00-18:30[\s\S]*Kod fontane[\s\S]*<w:br\/>[\s\S]*Drugi red/
  );
  expect(xml).toMatch(
    /Drugi red[\s\S]*Narodni muzej[\s\S]*20 min[\s\S]*Pogled sa trga[\s\S]*Narodno pozorište[\s\S]*10 min[\s\S]*Glavni ulaz[\s\S]*Sat[\s\S]*kratko[\s\S]*Iznad prolaza[\s\S]*↓ auto 20 min · Taksi/
  );
  expect(xml).toMatch(/Ručak[\s\S]*Terasa/);
  expect(xml).not.toMatch(
    /45-60 min|PERMANENTLY_CLOSED|CHANGED_SINCE_LAST_CHECK|Prethodni naziv|opaque-context|Europe\/Lisbon|\+01:00|OTHER_LANDMARK|<w:strike/
  );
});

test("formats each attraction name like the board's copy action", async () => {
  const { xml } = await readDocument();
  const runs = xml.match(/<w:r>[\s\S]*?<\/w:r>/g);
  const nameRun = (name: string): string | undefined =>
    runs?.find((r) => r.includes(`>${name}<`));
  expect(nameRun("Glavni trg")).toContain("<w:b/>");
  expect(nameRun("Narodni muzej")).toContain("<w:b/>");
  expect(nameRun("Narodno pozorište")).not.toMatch(/<w:[bi]\/>/);
  expect(nameRun("Sat")).toContain("<w:i/>");
  const starred = paragraphs(xml).filter((p) => p.includes("★ "));
  expect(starred).toHaveLength(1);
  expect(starred[0]).toContain("Narodni muzej");
});

test("puts an entry's source on its time line's right edge and its type after its name", async () => {
  const { xml } = await readDocument();
  const entry = paragraphWith(xml, ">09:30<");
  expect(entry).toMatch(
    /<\/w:sdt>[\s\S]*<w:tab\/>[\s\S]*>09:30<[\s\S]*<w:tab\/>[\s\S]*>Marko<[\s\S]*<w:br\/>[\s\S]*>Glavni trg<[\s\S]*> {2}znamenitost<[\s\S]*<w:br\/>[\s\S]*>Radno vreme 09:00-18:30</
  );
  const meal = paragraphWith(xml, ">12:30<");
  expect(meal).toContain(">Ručak<");
  expect(meal.match(/<w:tab\/>/g)).toHaveLength(1);
});

test.each([
  {
    line: "a grouped attraction",
    name: ">Sat<",
    facts: ">  znamenitost · kratko<",
    source: ">Jelena<",
    breaks: 0
  },
  {
    line: "a grouped attraction too long for its line",
    name: ">Narodni muzej<",
    facts: ">  muzej · 20 min<",
    source: ">Turistička organizacija<",
    breaks: 1
  },
  {
    line: "an unscheduled attraction",
    name: ">Livraria Lello<",
    facts: ">  istorijsko mesto · Porto<",
    source: ">Ana<",
    breaks: 0
  }
])(
  "ends $line with its type and puts its source on a right edge",
  async ({ name, facts, source, breaks }) => {
    const { xml } = await readDocument();
    const line = paragraphWith(xml, name);
    expect(line.indexOf(name)).toBeLessThan(line.indexOf(facts));
    const toSource = line.slice(line.indexOf(facts), line.indexOf(source));
    expect(toSource.match(/<w:tab\/>/g)).toHaveLength(1);
    expect(toSource.match(/<w:br\/>/g) ?? []).toHaveLength(breaks);
  }
);

test("lets the user mark an entry done by applying the Obiđeno style", async () => {
  const { xml, styles } = await readDocument();
  const style = (id: string): string =>
    new RegExp(`<w:style [^>]*w:styleId="${id}"[\\s\\S]*?</w:style>`).exec(
      styles
    )?.[0] ?? "";
  const done = style("Obidjeno");
  expect(done).toContain('<w:name w:val="Obiđeno"/>');
  expect(done).toContain('<w:uiPriority w:val="1"/>');
  expect(done).toContain("<w:qFormat/>");
  expect(done).toMatch(/<w:color w:val="616161"\/><w:sz w:val="19"\/>/);
  expect(style("Stavka")).toContain("<w:qFormat/>");
  expect(style("Clan")).toContain('<w:name w:val="Član"/>');

  const entry = paragraphWith(xml, ">09:30<");
  expect(entry).toContain('<w:pStyle w:val="Stavka"/>');
  expect(paragraphWith(xml, ">Sat<")).toContain('<w:pStyle w:val="Clan"/>');
  expect(xml).not.toContain('<w:pStyle w:val="Obidjeno"/>');
  // Only the box sets its own size, so the style resizes and greys the rest.
  expect(entry.replace(/<w:sdt>[\s\S]*<\/w:sdt>/, "")).not.toMatch(
    /<w:sz |<w:color /
  );
});

test.each([
  {
    arrival: "2027-05-14T01:10:00+01:00",
    dateOffset: "+1"
  },
  {
    arrival: "2027-05-15T01:10:00+01:00",
    dateOffset: "+2"
  }
])(
  "shows a brief stop and a transport arriving $dateOffset dates later",
  async ({ arrival, dateOffset }) => {
    const other: TypedItineraryEntryResponse = {
      entryId: 3,
      kind: "OTHER",
      name: "Ostavljanje stvari",
      fixedStart: false,
      timing: {
        start: "2027-05-13T14:00:00+01:00",
        end: "2027-05-13T14:00:00+01:00",
        zone: "Europe/Lisbon"
      },
      note: "Ormar kod perona",
      warnings: []
    };
    const transport: TypedItineraryEntryResponse = {
      entryId: 4,
      kind: "TRANSPORT",
      name: "Braga → Porto Campanhã",
      fixedStart: false,
      timing: {
        start: "2027-05-13T23:40:00+01:00",
        end: arrival,
        zone: "Europe/Lisbon"
      },
      transport: {
        mode: "TRAIN",
        origin: "Braga",
        destination: "Porto Campanhã"
      },
      note: "Sačuvaj kartu",
      warnings: []
    };
    const { xml } = await readDocument({
      ...itinerary,
      days: [
        {
          id: 1,
          date: "2027-05-13",
          entries: [other, transport],
          statistics: emptyDayStatistics
        },
        {
          id: 2,
          date: "2027-05-14",
          entries: [],
          statistics: emptyDayStatistics
        },
        {
          id: 3,
          date: "2027-05-15",
          entries: [],
          statistics: emptyDayStatistics
        }
      ]
    });
    const lines = paragraphs(xml);
    const brief = lines.find((p) => p.includes(">14:00<"));
    expect(brief).toContain("kratko");
    expect(brief).not.toContain("– 14:00");
    expect(xml).toMatch(/Ostavljanje stvari[\s\S]*Ormar kod perona/);
    const journey = lines.find((p) => p.includes(">23:40<"));
    expect(journey).toContain("– 01:10");
    expect(journey).toContain(
      `<w:vertAlign w:val="superscript"/></w:rPr><w:t xml:space="preserve">${dateOffset}</w:t>`
    );
    expect(xml).toMatch(/voz Braga → Porto Campanhã[\s\S]*Sačuvaj kartu/);
  }
);

test.each([
  {
    dates: ["2027-05-13"],
    heading: "13. maj 2027."
  },
  {
    dates: [
      "2027-05-13",
      "2027-05-14",
      "2027-05-15",
      "2027-05-16",
      "2027-05-17"
    ],
    heading: "13–17. maj 2027."
  },
  {
    dates: [
      "2027-05-29",
      "2027-05-30",
      "2027-05-31",
      "2027-06-01",
      "2027-06-02"
    ],
    heading: "29. maj – 2. jun 2027."
  },
  {
    dates: ["2027-12-30", "2027-12-31", "2028-01-01", "2028-01-02"],
    heading: "30. decembar 2027. – 2. januar 2028."
  }
])(
  "formats $heading without an optional page when nothing is unscheduled",
  async ({ dates, heading }) => {
    const { xml } = await readDocument({
      ...itinerary,
      days: dates.map((date, index) => ({
        id: index + 1,
        date,
        entries: [],
        statistics: emptyDayStatistics
      })),
      unscheduledAttractions: []
    });
    expect(xml).toContain(`${heading} · Napravljeno`);
    expect(xml).not.toContain("Ako stignem");
    expect(xml.match(/<w:pageBreakBefore\/>/g) ?? []).toHaveLength(
      dates.length - 1
    );
  }
);
