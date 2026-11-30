import { elapsedMinutes, parseTimingEdit } from "../itineraryClocks";

describe("elapsed timing for saved timeline display", () => {
  it.each([
    ["2027-03-28T01:45+01:00", "2027-03-28T03:15+02:00", 30],
    ["2027-10-31T02:30+02:00", "2027-10-31T02:30+01:00", 60],
    ["2027-03-29T23:00+02:00", "2027-03-30T01:00+02:00", 120],
    ["1971-01-01T09:00-00:44:30", "1971-01-01T10:14:30Z", 30]
  ])("derives whole elapsed minutes from %s to %s", (start, end, minutes) => {
    expect(elapsedMinutes(start, end)).toBe(minutes);
  });
});

describe("duration and clock input", () => {
  it("accepts shorthand clocks and preserves explicit dates and seconds", () => {
    expect(parseTimingEdit("start", "935", "2027-03-29")).toEqual({
      startTime: "09:35"
    });
    expect(parseTimingEdit("end", "2027-03-30 1.15", "2027-03-29")).toEqual({
      endDate: "2027-03-30",
      endTime: "01:15"
    });
    expect(parseTimingEdit("end", "01:15:30", "2027-03-30")).toEqual({
      endDate: "2027-03-30",
      endTime: "01:15:30"
    });
  });

  it.each(["9:3", "1260", "24.00"])("rejects an invalid clock %s", (text) => {
    expect(parseTimingEdit("start", text, "2027-03-29")).toMatch(
      /Enter a start clock/
    );
  });

  it("uses the displayed end date unless the user supplies another", () => {
    expect(parseTimingEdit("end", "01:00", "2027-03-29")).toEqual({
      endTime: "01:00",
      endDate: "2027-03-29"
    });
    expect(parseTimingEdit("end", "2027-03-30 01:00", "2027-03-29")).toEqual({
      endTime: "01:00",
      endDate: "2027-03-30"
    });
  });

  it("distinguishes an explicit brief stop from an incomplete length", () => {
    expect(parseTimingEdit("length", "0", "2027-03-29")).toEqual({
      plannedMinutes: 0
    });
    expect(parseTimingEdit("length", "", "2027-03-29")).toMatch(
      /whole minutes/
    );
  });
});
