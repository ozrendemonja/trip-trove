import { interpretAttractionTime, rankWorkingHours } from "../AttractionTimes";

test.each([
  {
    input: "09",
    ranges: ["09:00\u201319:00", "09:00\u201317:00", "09:00\u201318:00"],
    value: undefined
  },
  {
    input: "09-2",
    ranges: ["09:00\u201320:00", "09:00\u201322:00", "09:00\u201323:00"],
    value: undefined
  },
  {
    input: "09-23",
    ranges: ["09:00\u201323:00"],
    value: { workingHours: "09:00\u201323:00" }
  },
  { input: "20-1", ranges: [], value: undefined },
  {
    input: "22-2",
    ranges: ["22:00\u201323:00"],
    value: { workingHours: "22:00\u201323:00" }
  },
  {
    input: "open",
    ranges: ["Open 24 hours"],
    value: { workingHours: "Open 24 hours" }
  },
  { input: "09-87", ranges: [], value: undefined }
])("offers matching working hours for '$input'", ({ input, ranges, value }) => {
  const ranked = rankWorkingHours([
    "09:00-17:00",
    "9.00 \u2013 19.00",
    "9 am to 7 pm",
    "08:00-20:00",
    "09:00-16:00 except Mondays"
  ]);
  const result = interpretAttractionTime("working-hours", input, ranked);

  expect(result.suggestions.map((suggestion) => suggestion.value)).toEqual(
    ranges
  );
  expect(result.value).toEqual(value);
});

test.each([
  ["10.00 \u2013 17.00", "10:00\u201317:00"],
  ["8\u00a0am\u22126:30\u202fpm", "08:00\u201318:30"],
  ["24/7", "Open 24 hours"],
  ["09:00-17:00 except Mondays", "09:00-17:00 except Mondays"]
])("interprets '%s' as working hours '%s'", (input, workingHours) => {
  expect(interpretAttractionTime("working-hours", input, []).value).toEqual({
    workingHours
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
  ["0m", "0m"]
])("interprets '%s' as visit duration '%s'", (input, visitTime) => {
  expect(interpretAttractionTime("visit-time", input, []).value).toEqual({
    visitTime
  });
});

test.each(["", "75-30 min", "-5m", "0.01h", "Ask at the desk"])(
  "does not infer a visit duration from '%s'",
  (input) => {
    expect(
      interpretAttractionTime("visit-time", input, []).value
    ).toBeUndefined();
  }
);

test.each([
  "45 min \u00b7 8\u202fam\u20136:30\u202fpm",
  "8 am-6:30 pm; 45 min"
])("interprets both values in '%s'", (input) => {
  expect(interpretAttractionTime("visit-time", input, []).value).toEqual({
    workingHours: "08:00\u201318:30",
    visitTime: "45m"
  });
});

test("keeps two opening ranges as written, not as a pair of different facts", () => {
  const workingHours = "09-12 \u00b7 13-17";
  expect(
    interpretAttractionTime("working-hours", workingHours, []).value
  ).toEqual({ workingHours });
  expect(
    interpretAttractionTime("visit-time", workingHours, []).value
  ).toBeUndefined();
});
