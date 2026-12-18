import {
  interpretAttractionTime,
  rankWorkingHours,
  type AttractionTimeField
} from "../AttractionTimes";

test.each([
  {
    input: "09",
    ranges: ["09:00\u201319:00", "09:00\u201317:00", "09:00\u201318:00"]
  },
  {
    input: "09-2",
    ranges: ["09:00\u201320:00", "09:00\u201322:00", "09:00\u201323:00"]
  },
  { input: "22-2", ranges: ["22:00\u201323:00"] },
  { input: "open", ranges: ["Open 24 hours"] }
])("offers choices but no ready value for '$input'", ({ input, ranges }) => {
  const ranked = rankWorkingHours([
    "09:00-17:00",
    "9.00 \u2013 19.00",
    "9 am to 7 pm",
    "08:00-20:00",
    "09:00-16:00 except Mondays"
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
  expect(interpretAttractionTime("working-hours", input, [])).toEqual({
    kind: "ready",
    value: workingHours
  });
});

test.each([
  "09:00-17:00 except Mondays",
  "24/7 except Mondays",
  "Tue-Sun 09-17",
  "Closed Mondays"
])("keeps the complete legacy wording '%s' as written", (input) => {
  expect(interpretAttractionTime("working-hours", input, [])).toEqual({
    kind: "as-written",
    value: input
  });
});

test.each([
  ["45", "45m"],
  ["45m", "45m"],
  ["45 min", "45m"],
  ["90 min", "1h 30m"],
  ["1:30", "1h 30m"],
  ["1.5h", "1h 30m"],
  ["1 sat 30 min", "1h 30m"],
  ["30\u201345 min", "30m-45m"],
  ["2-3h", "2h-3h"],
  ["1h 30m-2h", "1h 30m-2h"],
  ["2.05h", "2h 3m"],
  ["24h 45m", "24h 45m"],
  ["0m", "0m"]
])("interprets '%s' as visit duration '%s'", (input, visitTime) => {
  expect(interpretAttractionTime("visit-time", input, [])).toEqual({
    kind: "ready",
    value: visitTime
  });
});

test.each([
  "75-30 min",
  "-5m",
  "0.01h",
  "Ask at the desk",
  "09-12 \u00b7 13-17"
])("does not infer a visit duration from '%s'", (input) => {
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
  "Tue-Sun 09-"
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
