import { strFromU8, unzipSync } from "fflate";
import type {
  AttractionEntry,
  GetItineraryResponse,
  ItineraryDayStatisticsResponse,
  TypedItineraryEntryResponse,
  WorkingHoursDto
} from "../../../clients/manager";
import {
  dailyWorkingHours,
  nightMuseumWorkingHours
} from "../../AI-table/data/workingHoursFixtures";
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
  workingHours: dailyWorkingHours({ opens: "09:00", closes: "18:30" }),
  visitDuration: { minMinutes: 45, maxMinutes: 60 },
  tripNote: "Kod fontane\nDrugi red",
  outgoingTransfer: {
    fromEntryId: 1,
    toEntryId: 2,
    steps: [{ mode: "CAR", minutes: 20 }],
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
  savedItinerary = itinerary,
  savedTrip = trip
): Promise<{
  filename: string;
  xml: string;
  styles: string;
  part: (path: string) => string;
}> => {
  const { filename, blob } = await buildItineraryDocument(
    savedItinerary,
    savedTrip,
    exportedAt
  );
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const part = (path: string): string => strFromU8(files[path]);
  return {
    filename,
    xml: part("word/document.xml"),
    styles: part("word/styles.xml"),
    part
  };
};

const paragraphs = (xml: string): string[] =>
  Array.from(xml.matchAll(/<w:p>[\s\S]*?<\/w:p>/g), ([p]) => p);

const paragraphWith = (xml: string, text: string): string => {
  const found = paragraphs(xml).find((p) => p.includes(text));
  if (!found) throw new Error(`No paragraph contains ${text}`);
  return found;
};

test("prints transfer steps in their saved order without extra tick boxes", async () => {
  const { xml } = await readDocument({
    ...itinerary,
    days: [
      {
        ...itinerary.days[1],
        entries: [
          {
            ...square,
            outgoingTransfer: {
              fromEntryId: 1,
              toEntryId: 2,
              steps: [
                { mode: "WALKING", minutes: 10 },
                { mode: "BUS", minutes: 15, distanceKm: 2.5 },
                { mode: "WALKING", minutes: 3 }
              ],
              note: "Presedanje kod stanice"
            }
          },
          meal
        ]
      }
    ]
  });
  const travel = paragraphWith(xml, "↓ hodanje 10 min");
  const rows = travel.split("<w:br/>");
  expect(rows).toHaveLength(3);
  expect(rows[1]).toContain("↓ bus 15 min · 2,5 km");
  expect(rows[2]).toContain("↓ hodanje 3 min · Presedanje kod stanice");
  expect(travel).not.toContain("<w:sdt>");
});

function pages(xml: string): string[] {
  const result = [""];
  for (const paragraph of paragraphs(xml)) {
    if (paragraph.includes("<w:pageBreakBefore/>")) result.push("");
    result[result.length - 1] += paragraph;
  }
  return result;
}

function followLink(xml: string, label: string, from = xml): string {
  const links = Array.from(
    from.matchAll(
      /<w:hyperlink\b[^>]*\bw:anchor="([^"]+)"[^>]*>[\s\S]*?<\/w:hyperlink>/g
    )
  );
  const link = links.find(([run]) => run.includes(label));
  if (!link) throw new Error(`No internal link labeled ${label}`);
  const targets = paragraphs(xml).filter((line) =>
    line.includes(`w:name="${link[1]}"`)
  );
  expect(targets).toHaveLength(1);
  return targets[0];
}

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

test("prints the saved day statistics in two rows, including zeros on an empty day", async () => {
  const { xml } = await readDocument({
    ...itinerary,
    days: [
      {
        id: 1,
        date: "2027-05-13",
        note: "Dogovor ujutru",
        entries: [square, meal],
        statistics: {
          ...emptyDayStatistics,
          sightseeingMinutes: 100,
          walkingDistanceKm: 0.75,
          walkingDistanceEstimated: true,
          mealMinutes: 25,
          freeMinutes: 20,
          meals: [{ name: "Ručak", start: meal.timing.start }]
        }
      },
      itinerary.days[0]
    ]
  });
  const lines = paragraphs(xml);
  const summaries = lines.filter((line) => line.includes(">Obilazak  <"));
  expect(summaries).toHaveLength(2);
  expect(summaries[0]).toMatch(
    /Obilazak {2}<[\s\S]*>1 h 40 min<[\s\S]*<w:tab\/>[\s\S]*Peške {2}<[\s\S]*>≈0,8 km<[\s\S]*<w:br\/>[\s\S]*Odmor {2}<[\s\S]*>45 min<[\s\S]*<w:tab\/>[\s\S]*Obroci {2}<[\s\S]*>1</
  );
  expect(summaries[0].match(/<w:br\/>/g)).toHaveLength(1);
  expect(summaries[1]).toMatch(
    /Obilazak {2}<[\s\S]*>0 min<[\s\S]*Peške {2}<[\s\S]*>0 km<[\s\S]*Odmor {2}<[\s\S]*>0 min<[\s\S]*Obroci {2}<[\s\S]*>0</
  );
  expect(lines.indexOf(summaries[0])).toBe(
    lines.indexOf(paragraphWith(xml, "Dogovor ujutru")) + 1
  );
  expect(lines.indexOf(summaries[0])).toBeLessThan(
    lines.indexOf(paragraphWith(xml, ">Glavni trg<"))
  );
});

test("keeps check-in and check-out on their own dates, with planned clocks and both kinds of note", async () => {
  const stay = {
    stayId: 7,
    arrivalDate: "2027-05-13",
    nights: 1,
    checkInFrom: "15:00:00",
    checkOutBy: "11:00",
    note: "Ulaz sa glavne ulice."
  };
  const checkIn: TypedItineraryEntryResponse = {
    entryId: 8,
    kind: "CHECK_IN",
    name: "Hotel Ocean",
    fixedStart: true,
    timing: {
      start: "2027-05-13T21:00:00+01:00",
      end: "2027-05-13T21:15:00+01:00",
      zone: "Europe/Lisbon"
    },
    stay,
    note: "Pitaj za doručak.",
    warnings: []
  };
  const checkOut: TypedItineraryEntryResponse = {
    ...checkIn,
    entryId: 9,
    kind: "CHECK_OUT",
    timing: {
      start: "2027-05-14T09:30:00+01:00",
      end: "2027-05-14T09:45:00+01:00",
      zone: "Europe/Lisbon"
    },
    note: "Ostavi kofere."
  };
  const { xml } = await readDocument({
    ...itinerary,
    days: [
      {
        id: 1,
        date: "2027-05-13",
        entries: [checkIn],
        statistics: emptyDayStatistics
      },
      {
        id: 2,
        date: "2027-05-14",
        entries: [checkOut],
        statistics: emptyDayStatistics
      }
    ],
    unscheduledAttractions: []
  });
  const [arrival, departure] = pages(xml);
  expect(arrival).toContain("13. maj · Portugal");
  expect(departure).toContain("14. maj · Portugal");
  expect(paragraphWith(arrival, "Prijava · Hotel Ocean")).toMatch(
    /<w:sdt>[\s\S]*>21:00<[\s\S]* – 21:15<[\s\S]*Prijava · Hotel Ocean[\s\S]*Prijava od 15:00 · 1 noć</
  );
  expect(paragraphWith(departure, "Odjava · Hotel Ocean")).toMatch(
    /<w:sdt>[\s\S]*>09:30<[\s\S]* – 09:45<[\s\S]*Odjava · Hotel Ocean[\s\S]*Odjava do 11:00</
  );
  expect(paragraphWith(arrival, "Smeštaj: Ulaz")).toMatch(
    /w:fill="FFF8C2"[\s\S]*Smeštaj: Ulaz sa glavne ulice\.[\s\S]*<w:br\/>[\s\S]*Pitaj za doručak\./
  );
  expect(paragraphWith(departure, "Smeštaj: Ulaz")).toMatch(
    /w:fill="FFF8C2"[\s\S]*Smeštaj: Ulaz sa glavne ulice\.[\s\S]*<w:br\/>[\s\S]*Ostavi kofere\./
  );
});

test("links a date-line arrival to its one departure and uses the saved local dates, zones and elapsed minutes", async () => {
  const flight: TypedItineraryEntryResponse = {
    entryId: 20,
    kind: "TRANSPORT",
    name: "Tokio → Los Anđeles",
    fixedStart: true,
    timing: {
      start: "2026-11-11T00:30:00+09:00",
      end: "2026-11-10T17:30:00-08:00",
      zone: "Asia/Tokyo"
    },
    transport: {
      mode: "FLIGHT",
      origin: "Tokio",
      destination: "Los Anđeles",
      destinationZone: "America/Los_Angeles"
    },
    warnings: []
  };
  const { xml } = await readDocument({
    ...itinerary,
    timeZone: "Asia/Tokyo",
    days: [
      {
        id: 1,
        date: "2026-11-10",
        entries: [],
        statistics: emptyDayStatistics
      },
      {
        id: 2,
        date: "2026-11-11",
        entries: [flight],
        statistics: emptyDayStatistics
      }
    ],
    unscheduledAttractions: []
  });
  const [arrivalPage, departurePage] = pages(xml);
  const departure = paragraphWith(departurePage, "avion Tokio → Los Anđeles");
  expect(departure).toMatch(
    /<w:sdt>[\s\S]*avion Tokio → Los Anđeles[\s\S]*<w:b\/>[\s\S]*>00:30<[\s\S]*Polazak · 11\. nov\.[\s\S]*Asia\/Tokyo · UTC\+09:00[\s\S]*<w:b\/>[\s\S]*>17:30<[\s\S]*Dolazak · 10\. nov\.[\s\S]*America\/Los_Angeles · UTC-08:00[\s\S]*10 h \(600 min\) · dolazak dan ranije/
  );
  const arrival = paragraphWith(arrivalPage, "17:30 · Dolazak u Los Anđeles");
  expect(arrival).toContain('w:fill="F1F6FA"');
  expect(arrival).toContain("dan ranije");
  expect(arrivalPage).toContain("Ovog dana ne počinje nijedna stavka.");
  expect(arrivalPage).not.toContain("<w:sdt>");
  expect(xml.match(/<w:sdt>/g)).toHaveLength(1);
  expect(followLink(xml, "Dolazak · 10. nov.")).toBe(arrival);
  expect(followLink(xml, "Polazak · Tokio · 11. nov. u 00:30")).toBe(departure);
});

test.each([
  {
    scenario: "the next stop starts after the transfer arrives",
    from: {
      start: "2026-11-14T07:00:00-08:00",
      end: "2026-11-14T07:30:00-08:00",
      zone: "America/Los_Angeles"
    },
    to: {
      start: "2026-11-14T10:40:00-07:00",
      end: "2026-11-14T11:00:00-07:00",
      zone: "America/Denver"
    },
    route: "LAX → DEN",
    departure: "07:30  America/Los_Angeles · UTC-08:00",
    arrival: "10:30  America/Denver · UTC-07:00"
  },
  {
    scenario: "the endpoints have different local dates",
    from: {
      start: "2026-11-14T23:40:00+01:00",
      end: "2026-11-15T00:40:00+01:00",
      zone: "Europe/Belgrade"
    },
    to: {
      start: "2026-11-14T18:00:00-08:00",
      end: "2026-11-14T18:20:00-08:00",
      zone: "America/Los_Angeles"
    },
    route: "BEG → LAX",
    departure: "00:40 · 15. nov.  Europe/Belgrade · UTC+01:00",
    arrival: "17:40 · 14. nov.  America/Los_Angeles · UTC-08:00"
  }
])(
  "prints the actual zone-changing transfer endpoints when $scenario",
  async ({ from, to, route, departure, arrival }) => {
    const breakfast: TypedItineraryEntryResponse = {
      entryId: 21,
      kind: "MEAL",
      name: "Doručak na aerodromu",
      fixedStart: true,
      timing: from,
      outgoingTransfer: {
        fromEntryId: 21,
        toEntryId: 22,
        steps: [{ mode: "FLIGHT", minutes: 120 }],
        destinationZone: to.zone,
        note: route
      },
      warnings: []
    };
    const connection: TypedItineraryEntryResponse = {
      entryId: 22,
      kind: "OTHER",
      name: "Presedanje u Denveru",
      fixedStart: true,
      timing: to,
      warnings: []
    };
    const { xml } = await readDocument({
      ...itinerary,
      timeZone: from.zone,
      days: [
        {
          id: 1,
          date: "2026-11-14",
          entries: [breakfast, connection],
          statistics: emptyDayStatistics
        }
      ],
      unscheduledAttractions: []
    });
    const transfer = paragraphWith(xml, `↓ avion 120 min · ${route}`);
    const rows = transfer.split("<w:br/>");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toContain(departure);
    expect(rows[2]).toContain(arrival);
    expect(transfer).not.toContain("<w:sdt>");
    expect(xml.match(/<w:sdt>/g)).toHaveLength(2);
  }
);

test.each([
  {
    scenario: "the main entry continues across midnight",
    concertEnd: "2026-11-12T00:40:00-08:00",
    nextMainBlock: "Nastavak do 00:40 · Koncert u klubu Roxy",
    backLabel: "← Glavni plan · Koncert u klubu Roxy"
  },
  {
    scenario: "only the alternative continues across midnight",
    concertEnd: "2026-11-11T23:55:00-08:00",
    nextMainBlock: "auto Holivud → Hotel Ocean",
    backLabel: "← Glavni plan · Holivud → Hotel Ocean"
  }
])(
  "follows a multi-date alternative when $scenario",
  async ({ concertEnd, nextMainBlock, backLabel }) => {
    const concert: TypedItineraryEntryResponse = {
      entryId: 31,
      kind: "OTHER",
      name: "Koncert u klubu Roxy",
      fixedStart: true,
      timing: {
        start: "2026-11-11T23:00:00-08:00",
        end: concertEnd,
        zone: "America/Los_Angeles"
      },
      warnings: []
    };
    const strip: AttractionEntry = {
      entryId: 32,
      attractionId: 10,
      name: "Sunset Strip",
      attractionGroup: "SECONDARY",
      mustVisit: false,
      category: "OTHER_LANDMARK",
      infoFrom: "Jelena",
      fixedStart: false,
      timing: {
        start: "2026-11-11T23:30:00-08:00",
        end: "2026-11-12T00:10:00-08:00",
        zone: "America/Los_Angeles"
      },
      warnings: [],
      alternativeId: 81,
      tripNote: "Nađi najbolje mesto.",
      outgoingTransfer: {
        fromEntryId: 32,
        toEntryId: 33,
        steps: [{ mode: "WALKING", minutes: 20 }],
        note: "Preko bulevara"
      }
    };
    const stop: TypedItineraryEntryResponse = {
      entryId: 33,
      kind: "MEAL",
      name: "Mel’s Drive-In",
      fixedStart: false,
      timing: {
        start: "2026-11-12T00:30:00-08:00",
        end: "2026-11-12T00:50:00-08:00",
        zone: "America/Los_Angeles"
      },
      note: "Sto pored prozora.",
      alternativeId: 81,
      warnings: []
    };
    const reunion: TypedItineraryEntryResponse = {
      entryId: 34,
      kind: "TRANSPORT",
      name: "Holivud → Hotel Ocean",
      fixedStart: false,
      timing: {
        start: "2026-11-12T01:00:00-08:00",
        end: "2026-11-12T01:20:00-08:00",
        zone: "America/Los_Angeles"
      },
      transport: { mode: "CAR", origin: "Holivud", destination: "Hotel Ocean" },
      warnings: []
    };
    const dinner: TypedItineraryEntryResponse = {
      ...meal,
      entryId: 35,
      name: "Večera na kraju dana",
      timing: {
        start: "2026-11-12T20:00:00-08:00",
        end: "2026-11-12T21:00:00-08:00",
        zone: "America/Los_Angeles"
      }
    };
    const { xml } = await readDocument({
      ...itinerary,
      timeZone: "America/Los_Angeles",
      days: [
        {
          id: 1,
          date: "2026-11-11",
          entries: [concert, strip],
          statistics: { ...emptyDayStatistics, sightseeingMinutes: 100 }
        },
        {
          id: 2,
          date: "2026-11-12",
          entries: [reunion, dinner, stop],
          statistics: emptyDayStatistics
        }
      ],
      alternatives: [
        {
          alternativeId: 81,
          periodStart: "2026-11-11T23:20:00-08:00",
          periodEnd: "2026-11-12T01:00:00-08:00",
          split: { entryId: 31, position: "DURING" },
          reunionEntryId: 34,
          incomingTransfer: { mode: "WALKING", minutes: 10 },
          outgoingTransfer: { mode: "CAR", minutes: 10 }
        }
      ],
      unscheduledAttractions: []
    });
    const result = pages(xml);
    expect(result).toHaveLength(4);
    const [mainFirst, optionFirst, mainSecond, optionSecond] = result;
    const firstStrip = paragraphWith(
      mainFirst,
      "Alternativa 1 · Sunset Strip →"
    );
    expect(firstStrip).toMatch(/w:fill="EFF9F7"[\s\S]*>od 23:20</);
    expect(firstStrip).toContain('w:color="03756C"');
    expect(firstStrip).not.toContain("<w:sdt>");
    expect(paragraphs(mainFirst).at(-2)).toContain(">Koncert u klubu Roxy<");
    const secondStrip = paragraphWith(
      mainSecond,
      "Alternativa 1 · Mel’s Drive-In →"
    );
    expect(secondStrip).toContain(">nastavak do 01:00<");
    const nextAnchor = paragraphWith(mainSecond, nextMainBlock);
    expect(paragraphs(mainSecond).indexOf(secondStrip)).toBe(
      paragraphs(mainSecond).indexOf(nextAnchor) + 1
    );
    expect(mainSecond.indexOf(secondStrip)).toBeLessThan(
      mainSecond.indexOf(">Večera na kraju dana<")
    );
    expect(mainFirst).not.toContain("Nađi najbolje mesto.");
    expect(mainSecond).not.toContain("Sto pored prozora.");
    expect(optionFirst).not.toContain("Obilazak");
    expect(optionSecond).not.toContain("Obilazak");
    expect(mainFirst).toContain(">1 h 40 min<");
    expect(mainSecond).toContain(">0 min<");
    expect(optionFirst).toMatch(
      /Sreda · 11\. novembar[\s\S]*>Alternativa 1<[\s\S]*↓ do alternative · hodanje 10 min[\s\S]*>Sunset Strip<[\s\S]*Nađi najbolje mesto\.[\s\S]*↓ hodanje 20 min · Preko bulevara/
    );
    expect(optionSecond).toMatch(
      /Četvrtak · 12\. novembar[\s\S]*>Alternativa 1<[\s\S]*Nastavak do 00:10 · Sunset Strip[\s\S]*>Mel’s Drive-In<[\s\S]*Sto pored prozora\.[\s\S]*↓ povratak · auto 10 min/
    );
    const continuation = paragraphWith(
      optionSecond,
      "Nastavak do 00:10 · Sunset Strip"
    );
    expect(continuation).toContain('w:fill="F1F6FA"');
    expect(continuation).not.toContain("<w:sdt>");
    const original = paragraphWith(optionFirst, ">Sunset Strip<");
    expect(followLink(xml, "Alternativa 1 · Sunset Strip →")).toBe(
      paragraphs(optionFirst)[0]
    );
    expect(followLink(xml, "Alternativa 1 · Mel’s Drive-In →")).toBe(
      paragraphs(optionSecond)[0]
    );
    expect(
      followLink(xml, "← Glavni plan · Koncert u klubu Roxy", optionFirst)
    ).toBe(paragraphWith(mainFirst, ">Koncert u klubu Roxy<"));
    expect(followLink(xml, backLabel, optionSecond)).toBe(nextAnchor);
    expect(followLink(xml, "Nastavak 12. nov.")).toBe(continuation);
    expect(followLink(xml, "Početak 11. nov. u 23:30")).toBe(original);
    expect(followLink(xml, "01:00 · Dalje:")).toBe(
      paragraphWith(mainSecond, "auto Holivud → Hotel Ocean")
    );
    const boxIds = [...xml.matchAll(/<w:sdtPr><w:id w:val="(\d+)"/g)];
    expect(boxIds).toHaveLength(5);
    expect(new Set(boxIds.map(([, id]) => id)).size).toBe(5);
  }
);

test("a dish sharing an eatery's time is not a separate brief stop", async () => {
  const eatery: AttractionEntry = {
    ...square,
    name: "Trattoria",
    category: "EATERY",
    groupedAttractions: [
      {
        attractionId: 23,
        name: "Ravioli",
        category: "FOOD",
        attractionGroup: "PRIMARY",
        mustVisit: false,
        infoFrom: "Ana",
        contributionMinutes: 0,
        warnings: []
      }
    ]
  };
  const { xml } = await readDocument({
    ...itinerary,
    days: [{ ...itinerary.days[1], entries: [eatery, meal] }]
  });
  expect(paragraphWith(xml, ">Ravioli<")).toContain(">  hrana<");
});

test("keeps a date occupied only by alternative travel without inventing a reunion", async () => {
  const supper: TypedItineraryEntryResponse = {
    ...meal,
    name: "Kasna večera",
    timing: {
      start: "2027-05-13T23:00:00+01:00",
      end: "2027-05-13T23:10:00+01:00",
      zone: "Europe/Lisbon"
    },
    groupedAttractions: [
      {
        attractionId: 23,
        name: "Lokalni desert",
        attractionGroup: "SECONDARY",
        mustVisit: false,
        category: "FOOD",
        infoFrom: "Ana",
        contributionMinutes: 0,
        warnings: []
      }
    ],
    alternativeId: 75
  };
  const { xml } = await readDocument({
    ...itinerary,
    days: [
      {
        id: 1,
        date: "2027-05-13",
        entries: [supper],
        statistics: emptyDayStatistics
      },
      { id: 2, date: "2027-05-14", entries: [], statistics: emptyDayStatistics }
    ],
    alternatives: [
      {
        alternativeId: 75,
        periodStart: "2027-05-13T23:00:00+01:00",
        periodEnd: "2027-05-14T00:20:00+01:00",
        outgoingTransfer: { mode: "CAR", minutes: 70, note: "Preko mosta" }
      }
    ],
    unscheduledAttractions: []
  });
  const [, firstOption, nextMain, nextOption] = pages(xml);
  expect(paragraphWith(firstOption, ">Kasna večera<")).toContain("<w:sdt>");
  expect(paragraphWith(firstOption, ">Lokalni desert<")).toContain("<w:sdt>");
  expect(firstOption).toContain("↓ iz alternative · auto 70 min · Preko mosta");
  expect(nextMain).toContain("Ovog dana ne počinje nijedna stavka.");
  expect(nextOption).toContain("nastavak do 00:20");
  expect(nextOption).not.toContain("<w:sdt>");
  expect(xml).not.toContain("Dalje:");
  expect(followLink(xml, "Nastavak 14. maj")).toBe(paragraphs(nextOption)[0]);
  expect(followLink(xml, "← Glavni plan · 14. maj")).toBe(
    paragraphWith(nextMain, ">Petak<")
  );
});

function nightMuseumEntry(
  start: string,
  end: string,
  workingHours: WorkingHoursDto
): AttractionEntry {
  return {
    ...square,
    name: "Night Museum",
    timing: {
      start: `${start}+02:00`,
      end: `${end}+02:00`,
      zone: "Europe/Rome"
    },
    workingHours,
    outgoingTransfer: undefined,
    groupedAttractions: []
  };
}

const afternoonExceptionHours: WorkingHoursDto = {
  ...nightMuseumWorkingHours,
  exceptions: {
    ...nightMuseumWorkingHours.exceptions,
    "2027-07-07": { periods: [{ opens: "11:00", closes: "15:00" }] }
  }
};

const overnightExceptionHours: WorkingHoursDto = {
  ...nightMuseumWorkingHours,
  exceptions: {
    ...nightMuseumWorkingHours.exceptions,
    "2027-07-07": nightMuseumWorkingHours.week.FRIDAY
  }
};

test.each([
  {
    scenario: "an overnight opening that began before the first trip date",
    date: "2027-06-26",
    start: "2027-06-26T00:45",
    end: "2027-06-26T01:15",
    hours: nightMuseumWorkingHours,
    line: "Radno vreme pet 20:00 - sub 02:00 (poslednji ulazak sub 01:00)"
  },
  {
    scenario: "an all-day opening at a brief stop",
    date: "2027-06-27",
    start: "2027-06-27T01:00",
    end: "2027-06-27T01:00",
    hours: nightMuseumWorkingHours,
    line: "Radno vreme 00-24"
  },
  {
    scenario: "both Tuesday openings with their individual admissions",
    date: "2027-06-29",
    start: "2027-06-29T14:30",
    end: "2027-06-29T15:00",
    hours: nightMuseumWorkingHours,
    line: "Radno vreme 09:00-12:00 (poslednji ulazak 11:30); 14:00-18:00 (poslednji ulazak 17:00)"
  },
  {
    scenario: "an explicitly unknown day",
    date: "2027-06-30",
    start: "2027-06-30T12:00",
    end: "2027-06-30T12:30",
    hours: nightMuseumWorkingHours,
    line: "Radno vreme nepoznato"
  },
  {
    scenario: "the closure after moving to the second Saturday",
    date: "2027-07-03",
    start: "2027-07-03T00:45",
    end: "2027-07-03T01:15",
    hours: nightMuseumWorkingHours,
    line: "Radno vreme: zatvoreno"
  },
  {
    scenario: "the effective seasonal Monday",
    date: "2027-07-05",
    start: "2027-07-05T12:00",
    end: "2027-07-05T12:30",
    hours: nightMuseumWorkingHours,
    line: "Radno vreme 10:00-18:00 (poslednji ulazak 17:00)"
  },
  {
    scenario: "the July 7 exception without adding July 8 at a midnight finish",
    date: "2027-07-07",
    start: "2027-07-07T23:00",
    end: "2027-07-08T00:00",
    hours: afternoonExceptionHours,
    line: "Radno vreme 11:00-15:00"
  },
  {
    scenario: "an unconfirmed date after extending the trip",
    date: "2027-07-08",
    start: "2027-07-08T09:00",
    end: "2027-07-08T09:30",
    hours: afternoonExceptionHours,
    line: "Radno vreme nije potvrđeno za ovaj datum"
  },
  {
    scenario: "a known overnight opening alongside unconfirmed openings",
    date: "2027-07-08",
    start: "2027-07-08T00:45",
    end: "2027-07-08T01:15",
    hours: overnightExceptionHours,
    line: "Radno vreme sre 20:00 - čet 02:00 (poslednji ulazak čet 01:00); ostali termini za 8. jul nisu potvrđeni"
  }
])("exports $scenario", async ({ date, start, end, hours, line }) => {
  const { xml } = await readDocument({
    ...itinerary,
    timeZone: "Europe/Rome",
    days: [
      {
        id: 1,
        date,
        entries: [nightMuseumEntry(start, end, hours)],
        statistics: emptyDayStatistics
      }
    ]
  });
  expect(paragraphWith(xml, ">Night Museum<")).toContain(`>${line}<`);
});

test("keeps all occupied dates on the host without repeating the overnight period", async () => {
  const nightMuseum: AttractionEntry = {
    ...nightMuseumEntry(
      "2027-07-07T23:30",
      "2027-07-08T00:30",
      overnightExceptionHours
    ),
    groupedAttractions: square.groupedAttractions?.map((member) => ({
      ...member,
      workingHours: nightMuseumWorkingHours
    }))
  };
  const gallery: AttractionEntry = {
    ...square,
    entryId: 3,
    name: "Gallery without a calendar",
    timing: {
      start: "2027-07-08T12:00+02:00",
      end: "2027-07-08T12:30+02:00",
      zone: "Europe/Rome"
    },
    workingHours: undefined,
    outgoingTransfer: undefined,
    groupedAttractions: []
  };
  const { xml } = await readDocument({
    ...itinerary,
    timeZone: "Europe/Rome",
    days: [
      {
        id: 1,
        date: "2027-07-07",
        entries: [nightMuseum],
        statistics: emptyDayStatistics
      },
      {
        id: 2,
        date: "2027-07-08",
        entries: [gallery],
        statistics: emptyDayStatistics
      }
    ],
    unscheduledAttractions: itinerary.unscheduledAttractions.map(
      (attraction) => ({
        ...attraction,
        workingHours: nightMuseumWorkingHours
      })
    )
  });
  const host = paragraphWith(xml, ">Night Museum<");
  expect(host).toContain(
    ">Radno vreme sre 7. jul 20:00 - čet 8. jul 02:00 (poslednji ulazak čet 01:00); ostali termini za 8. jul nisu potvrđeni<"
  );
  expect(paragraphWith(xml, ">Narodni muzej<")).not.toContain("Radno vreme");
  expect(paragraphWith(xml, ">Gallery without a calendar<")).not.toContain(
    "Radno vreme"
  );
  expect(paragraphWith(xml, ">Livraria Lello<")).not.toContain("Radno vreme");
  expect(paragraphWith(xml, "Nastavak do 00:30 · Night Museum")).not.toContain(
    "Radno vreme"
  );
  expect(xml.match(/Radno vreme/g)).toHaveLength(1);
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

test("keeps markup and field codes typed into names and notes as plain text", async () => {
  const markup =
    '</w:t></w:r><w:fldSimple w:instr="HYPERLINK https://example.com"><w:r><w:t>klik</w:t></w:r></w:fldSimple>';
  const field = '{ INCLUDETEXT "tajna.docx" } & ]]>';
  const { xml, part } = await readDocument(
    {
      ...itinerary,
      days: [
        {
          id: 1,
          date: "2027-05-13",
          note: field,
          entries: [
            { ...square, name: `Trg ${markup}`, tripNote: field },
            { ...meal, note: markup }
          ],
          statistics: emptyDayStatistics
        }
      ],
      unscheduledAttractions: [
        {
          attractionId: 20,
          name: "Livraria Lello",
          category: "HISTORIC_SITE",
          infoFrom: "Ana",
          place: markup,
          attractionGroup: "PRIMARY",
          mustVisit: false
        }
      ]
    },
    { name: 'Portugal <w:altChunk r:id="rId1"/>' }
  );

  expect(xml).toContain(
    "Trg &lt;/w:t&gt;&lt;/w:r&gt;&lt;w:fldSimple w:instr=&quot;HYPERLINK https://example.com&quot;&gt;"
  );
  expect(xml).toContain("{ INCLUDETEXT &quot;tajna.docx&quot; } &amp; ]]&gt;");
  expect(xml).not.toMatch(/<w:(fldSimple|hyperlink|instrText|altChunk)\b/);
  expect(part("docProps/core.xml")).toContain(
    "<dc:title>Portugal &lt;w:altChunk r:id=&quot;rId1&quot;/&gt;</dc:title>"
  );
  expect(part("word/_rels/document.xml.rels")).not.toContain("External");
  expect(
    Array.from(
      xml.matchAll(/<w:sdt>[\s\S]*?<w:id w:val="(\d+)"/g),
      ([, id]) => id
    )
  ).toEqual(["1", "2", "3", "4", "5"]);
});

test("drops the two characters XML cannot hold, so Word can open the file", async () => {
  const { xml, part } = await readDocument(
    {
      ...itinerary,
      days: [
        {
          id: 1,
          date: "2027-05-13",
          note: "Dogovor\uFFFE ujutru",
          entries: [{ ...meal, name: "Ručak\uFFFF", note: "Terasa\uFFFE" }],
          statistics: emptyDayStatistics
        }
      ],
      unscheduledAttractions: []
    },
    { name: "Portu\uFFFEgal" }
  );

  const core = part("docProps/core.xml");
  expect(xml + core).not.toMatch(/[\uFFFE\uFFFF]/);
  expect(xml).toMatch(
    /13\. maj · Portugal[\s\S]*Dogovor ujutru[\s\S]*Ručak[\s\S]*Terasa/
  );
  expect(core).toContain("<dc:title>Portugal</dc:title>");
});

test.each([
  {
    nameHas: "path and reserved characters",
    tripName: 'Pariz/Lion: "jug"?',
    filename: "Pariz Lion jug 2026-12-01 1015.docx"
  },
  {
    nameHas: "leading dots and invisible controls",
    tripName: "..Rim\u202E\u0007",
    filename: "Rim 2026-12-01 1015.docx"
  },
  {
    nameHas: "Cyrillic and an emoji",
    tripName: "Ђурђевдан у Београду 🧳",
    filename: "Ђурђевдан у Београду 🧳 2026-12-01 1015.docx"
  },
  {
    nameHas: "more than 80 characters",
    tripName: "A".repeat(100),
    filename: `${"A".repeat(80)} 2026-12-01 1015.docx`
  },
  {
    nameHas: "only reserved characters",
    tripName: '<>:"',
    filename: "Putovanje 2026-12-01 1015.docx"
  }
])(
  "suggests a portable file name when the trip name has $nameHas",
  async ({ tripName, filename }) => {
    const { filename: suggested } = await readDocument(itinerary, {
      name: tripName
    });
    expect(suggested).toBe(filename);
  }
);
