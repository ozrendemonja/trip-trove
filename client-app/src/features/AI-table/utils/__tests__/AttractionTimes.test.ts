import {
  interpretAttractionTime,
  parseVisitDuration,
  type AttractionTimeField
} from "../AttractionTimes";
import { dailyWorkingHours } from "../../data/workingHoursFixtures";
import {
  formatWorkingWeek,
  parseWorkingWeek,
  rankWorkingHours,
  resolveWorkingWeekDraft,
  validateOpeningPeriod
} from "../WorkingHours";

test.each([
  {
    input: "09",
    ranges: ["09:00\u201319:00", "09:00\u201317:00", "09:00\u201321:30"]
  },
  {
    input: "09-2",
    ranges: ["09:00\u201321:30", "09:00\u201320:00", "09:00\u201322:00"]
  },
  { input: "22-2", ranges: ["22:00\u201323:00"] },
  { input: "open", ranges: ["Open 24 hours"] }
])("offers choices but no ready value for '$input'", ({ input, ranges }) => {
  const ranked = rankWorkingHours([
    dailyWorkingHours({ opens: "09:00", closes: "17:00" }),
    dailyWorkingHours({ opens: "09:00", closes: "19:00" }),
    dailyWorkingHours({ opens: "09:00", closes: "19:00" }),
    dailyWorkingHours({ opens: "08:00", closes: "20:00" }),
    dailyWorkingHours({ opens: "09:00", closes: "21:30" })
  ]);
  expect(interpretAttractionTime("working-hours", input, ranked)).toEqual({
    kind: "suggestions",
    suggestions: ranges.map((value) => ({ label: value, value }))
  });
});

test.each([
  ["09-23", "09:00\u201323:00"],
  ["10.00 \u2013 17.00", "10:00\u201317:00"],
  ["8\u00a0am\u22126:30\u202fpm", "08:00\u201318:30"],
  ["24/7", "Open 24 hours"],
  ["09-12 \u00b7 13-17", "09:00\u201312:00 \u00b7 13:00\u201317:00"]
])("interprets '%s' as working hours '%s'", (input, workingHours) => {
  expect(interpretAttractionTime("working-hours", input, [])).toMatchObject({
    kind: "ready",
    value: workingHours
  });
});

test("previews the complete qualified week rather than dropping the closed day", () => {
  expect(
    interpretAttractionTime(
      "working-hours",
      "Monday \u2013 closed, 9:30 a.m. \u2013 4 p.m",
      []
    )
  ).toMatchObject({
    kind: "ready",
    value: "Mon Closed; Tue-Sun 09:30\u201316:00"
  });
});

test.each<[string, [string, string][]]>([
  [
    "9h30-13h00 i 14h30- 18h00",
    [
      ["09:30", "13:00"],
      ["14:30", "18:00"]
    ]
  ],
  ["9:30 AM \u2013 6:30 PM", [["09:30", "18:30"]]],
  [
    "9:00h-13:00h, 14:00h \u2013 17:00h",
    [
      ["09:00", "13:00"],
      ["14:00", "17:00"]
    ]
  ],
  ["9:00 a.m. \u2013 18:30 p.m.", [["09:00", "18:30"]]],
  ["9.00am \u2013 4.00pm", [["09:00", "16:00"]]],
  [
    "8:00 AM \u2013 12:30 PM and 1:30 PM \u2013 6:30 PM",
    [
      ["08:00", "12:30"],
      ["13:30", "18:30"]
    ]
  ],
  ["8\u202Fam\u20136:30\u202Fpm", [["08:00", "18:30"]]],
  ["7:30 - 16:00", [["07:30", "16:00"]]],
  ["19:00 - 21:00", [["19:00", "21:00"]]],
  [
    "12h-15h / 19h-22h",
    [
      ["12:00", "15:00"],
      ["19:00", "22:00"]
    ]
  ],
  ["12:00 - 23:00", [["12:00", "23:00"]]],
  [
    "12:00 - 15:00 i 19:30 - 22:30",
    [
      ["12:00", "15:00"],
      ["19:30", "22:30"]
    ]
  ],
  ["12-15", [["12:00", "15:00"]]],
  ["12-00", [["12:00", "24:00"]]],
  ["11:30 - 14:00", [["11:30", "14:00"]]],
  ["11:00 - 21:00", [["11:00", "21:00"]]],
  ["11:00 - 17:30", [["11:00", "17:30"]]],
  ["11\u202Fam\u20133:30\u202Fpm", [["11:00", "15:30"]]],
  ["10am\u20135pm", [["10:00", "17:00"]]],
  ["10:30 - 18:00", [["10:30", "18:00"]]],
  ["10:00 - 18:00", [["10:00", "18:00"]]],
  ["10:00\u201319:45", [["10:00", "19:45"]]],
  ["10:00-20:00", [["10:00", "20:00"]]],
  ["10:00-18:00", [["10:00", "18:00"]]],
  ["10.00 \u2013 17.00", [["10:00", "17:00"]]],
  ["09h00 - 17h30", [["09:00", "17:30"]]],
  ["09:30-14:00", [["09:30", "14:00"]]],
  ["08:00 - 20:00", [["08:00", "20:00"]]],
  ["07-19", [["07:00", "19:00"]]],
  ["05:00 - 21:00", [["05:00", "21:00"]]]
])("interprets A1 sample '%s' as a complete daily week", (input, ranges) => {
  expect(parseWorkingWeek(input)).toEqual(
    dailyWorkingHours(...ranges.map(([opens, closes]) => ({ opens, closes })))
      .week
  );
});

test.each(["00-24h", "00-24", "24/7", "Open 24 hours"])(
  "interprets '%s' as whole local days",
  (input) => {
    expect(parseWorkingWeek(input)).toEqual(
      dailyWorkingHours({ span: "00-24" }).week
    );
  }
);

test("expands the two weekday-qualified A1 examples without losing their closed days", () => {
  expect(
    parseWorkingWeek("Monday to Saturday from 9:00 AM to 11:00 PM")
  ).toEqual({
    ...dailyWorkingHours({ opens: "09:00", closes: "23:00" }).week,
    SUNDAY: { state: "CLOSED" }
  });
  expect(
    parseWorkingWeek("Monday \u2013 closed, 9:30 a.m. \u2013 4 p.m")
  ).toEqual({
    ...dailyWorkingHours({ opens: "09:30", closes: "16:00" }).week,
    MONDAY: { state: "CLOSED" }
  });
});

test.each([
  ["Tue-Sun 09-17", { periods: [{ opens: "09:00", closes: "17:00" }] }],
  [
    "09:00-17:00 except Mondays",
    { periods: [{ opens: "09:00", closes: "17:00" }] }
  ],
  ["24/7 except Mondays", { periods: [{ span: "00-24" }] }],
  ["Closed Monday", { state: "UNKNOWN" }]
])("keeps the Monday qualification in '%s'", (input, otherDay) => {
  expect(parseWorkingWeek(input)).toEqual({
    MONDAY: { state: "CLOSED" },
    TUESDAY: otherDay,
    WEDNESDAY: otherDay,
    THURSDAY: otherDay,
    FRIDAY: otherDay,
    SATURDAY: otherDay,
    SUNDAY: otherDay
  });
});

test.each([
  "Daily 09-17, Mon-Fri 09-18, Fri 10-14, Sun closed",
  "Fri 10-14, Sun closed, Mon-Fri 09-18, Daily 09-17"
])("applies daily, group and weekday rules by specificity in '%s'", (input) => {
  const weekdays = { periods: [{ opens: "09:00", closes: "18:00" }] };
  expect(parseWorkingWeek(input)).toEqual({
    MONDAY: weekdays,
    TUESDAY: weekdays,
    WEDNESDAY: weekdays,
    THURSDAY: weekdays,
    FRIDAY: { periods: [{ opens: "10:00", closes: "14:00" }] },
    SATURDAY: { periods: [{ opens: "09:00", closes: "17:00" }] },
    SUNDAY: { state: "CLOSED" }
  });
});

test("reopening a split overnight week retains distinct periods and their admission clocks", () => {
  const week = {
    ...dailyWorkingHours({
      opens: "20:00",
      closes: "02:00",
      lastAdmission: "01:00"
    }).week,
    TUESDAY: {
      periods: [
        { opens: "09:00", closes: "12:00" },
        { opens: "14:00", closes: "18:00", lastAdmission: "17:00" }
      ]
    },
    SUNDAY: { state: "UNKNOWN" as const }
  };
  expect(parseWorkingWeek(formatWorkingWeek(week))).toEqual(week);
});

test.each(["20:00-00:00", "20:00-24:00", "20-00"])(
  "normalizes the midnight end in '%s'",
  (input) => {
    expect(parseWorkingWeek(input)).toEqual(
      dailyWorkingHours({ opens: "20:00", closes: "24:00" }).week
    );
  }
);

test.each([
  {
    name: "the opening minute",
    period: { opens: "09:00", closes: "18:00", lastAdmission: "09:00" }
  },
  {
    name: "the following morning in a Friday opening",
    period: { opens: "20:00", closes: "02:00", lastAdmission: "01:00" }
  },
  {
    name: "the last minute of an all-day opening",
    period: { span: "00-24" as const, lastAdmission: "23:59" }
  }
])("keeps last admission at $name", ({ period }) => {
  expect(validateOpeningPeriod(period)).toEqual({ period });
});

test.each([
  {
    name: "the closing minute",
    period: { opens: "09:00", closes: "18:00", lastAdmission: "18:00" },
    problem: { field: "lastAdmission", code: "admission-range" }
  },
  {
    name: "seconds",
    period: { opens: "09:00", closes: "18:00", lastAdmission: "17:00:30" },
    problem: { field: "lastAdmission", code: "admission-clock" }
  },
  {
    name: "an offset from closing",
    period: {
      opens: "09:00",
      closes: "18:00",
      lastAdmission: "30 min before closing"
    },
    problem: { field: "lastAdmission", code: "admission-clock" }
  },
  {
    name: "a cutoff without an opening",
    period: { lastAdmission: "17:00" },
    problem: { field: "opens", code: "opening-clock" }
  }
])("rejects $name as last admission", ({ period, problem }) => {
  expect(validateOpeningPeriod(period)).toEqual(problem);
});

test("keeps admission rules on the openings chosen in a touching or overlapping day", () => {
  const week = {
    ...dailyWorkingHours({ opens: "09:00", closes: "18:00" }).week,
    FRIDAY: {
      periods: [
        { opens: "09:00", closes: "14:00", lastAdmission: "12:00" },
        { opens: "13:00", closes: "16:00", lastAdmission: "13:30" },
        { opens: "16:00", closes: "18:00", lastAdmission: "17:00" }
      ]
    }
  };
  const result = resolveWorkingWeekDraft(week);
  expect(result.week?.FRIDAY.periods).toEqual([
    { opens: "09:00", closes: "14:00", lastAdmission: "12:00" },
    { opens: "13:00", closes: "16:00", lastAdmission: "13:30" },
    { opens: "16:00", closes: "18:00", lastAdmission: "17:00" }
  ]);
});

test.each([
  ["45", "45m", 45, 45],
  ["45m", "45m", 45, 45],
  ["45 min", "45m", 45, 45],
  ["45-45m", "45m", 45, 45],
  ["90", "1h 30m", 90, 90],
  ["90 min", "1h 30m", 90, 90],
  ["90m", "1h 30m", 90, 90],
  ["1:30", "1h 30m", 90, 90],
  ["1.5h", "1h 30m", 90, 90],
  ["1,5h", "1h 30m", 90, 90],
  ["1 sat 30 min", "1h 30m", 90, 90],
  ["1,25h", "1h 15m", 75, 75],
  ["120 min", "2h", 120, 120],
  ["30\u201345 min", "30m-45m", 30, 45],
  ["45-60 min", "45m-1h", 45, 60],
  ["1-2h", "1h-2h", 60, 120],
  ["2-3h", "2h-3h", 120, 180],
  ["1h 30m-2h", "1h 30m-2h", 90, 120],
  ["45m-1h 30m", "45m-1h 30m", 45, 90],
  ["2.05h", "2h 3m", 123, 123],
  ["24h 45m", "24h 45m", 1485, 1485],
  ["0", "0m", 0, 0],
  ["0m", "0m", 0, 0],
  ["0-5m", "0m-5m", 0, 5]
])(
  "interprets '%s' as '%s' with both inclusive bounds",
  (input, label, minMinutes, maxMinutes) => {
    expect(parseVisitDuration(input)).toEqual({ minMinutes, maxMinutes });
    expect(interpretAttractionTime("visit-time", input, [])).toMatchObject({
      kind: "ready",
      value: label
    });
  }
);

test.each([
  "75-30 min",
  "-5m",
  "0.01h",
  "0.5 min",
  "30-45",
  "00-24",
  "2147483648m",
  "Ask at the desk",
  "09-12 \u00b7 13-17"
])("does not infer a visit duration from '%s'", (input) => {
  expect(parseVisitDuration(input)).toBeUndefined();
  expect(interpretAttractionTime("visit-time", input, [])).toEqual({
    kind: "invalid"
  });
});

test.each<{
  field: AttractionTimeField;
  input: string;
  activeValue: string;
}>([
  {
    field: "working-hours",
    input: "45 min \u00b7 09-17",
    activeValue: "09:00\u201317:00"
  },
  {
    field: "working-hours",
    input: "09-17 \u00b7 45 min",
    activeValue: "09:00\u201317:00"
  },
  { field: "visit-time", input: "45 min \u00b7 09-17", activeValue: "45m" },
  { field: "visit-time", input: "09-17 \u00b7 45 min", activeValue: "45m" },
  {
    field: "visit-time",
    input: "45 min \u00b7 8\u202fam\u20136:30\u202fpm",
    activeValue: "45m"
  },
  {
    field: "working-hours",
    input: "8 am-6:30 pm; 45 min",
    activeValue: "08:00\u201318:30"
  }
])(
  "offers draft recovery rather than a save for '$input' in $field",
  ({ field, input, activeValue }) => {
    expect(interpretAttractionTime(field, input, [])).toEqual({
      kind: "mixed",
      activeValue
    });
  }
);

test.each([
  "20-1",
  "09-87",
  "09-12 \u00b7 13-87",
  "09-17 (unverified)",
  "Tue-Sun 09-",
  "Sat 09-17, Sat 10-14",
  "Sat 10-14, Sat 09-17",
  "Mon-Fri 09-17, Tue-Sun 10-14",
  "Daily 09-17; Daily 10-14",
  "24:00-02:00",
  "00:00-00:00",
  "18:30 a.m. - 21:00",
  "09-12, 14-18 @09:00",
  "-09-17",
  "09-17,"
])("does not infer working hours from an unsupported line '%s'", (input) => {
  expect(interpretAttractionTime("working-hours", input, [])).toEqual({
    kind: "invalid"
  });
});

test.each<AttractionTimeField>(["working-hours", "visit-time"])(
  "offers a trip note for conditional access in %s",
  (field) => {
    expect(
      interpretAttractionTime(
        field,
        "Grounds 24/7; interior by appointment",
        []
      )
    ).toEqual({ kind: "access-condition" });
  }
);
