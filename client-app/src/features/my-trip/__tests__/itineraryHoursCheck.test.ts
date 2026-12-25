import type {
  AttractionEntry,
  WorkingHoursDto
} from "../../../clients/manager";
import {
  dailyWorkingHours,
  nightMuseumWorkingHours
} from "../../AI-table/data/workingHoursFixtures";
import {
  checkGroupedHours,
  checkScheduledHours,
  type ScheduledHoursWarning
} from "../itineraryHoursCheck";
import { formatDatedWorkingHours } from "../itineraryWorkingHours";
import { scheduledHoursRows } from "../ItineraryWarning";

const splitDay = dailyWorkingHours(
  { opens: "09:00", closes: "12:00" },
  { opens: "14:00", closes: "17:00" }
);

const conflict = (...reasons: string[]): ScheduledHoursWarning => ({
  kind: "conflict",
  reasons,
  limits: []
});

const cannotVerify = (...limits: string[]): ScheduledHoursWarning => ({
  kind: "uncertain",
  reasons: [],
  limits
});

it.each([
  { host: "EATERY", member: "FOOD", minutes: 0, warningFor: "EATERY" },
  {
    host: "BEVERAGE_SPOT",
    member: "DRINK",
    minutes: 0,
    warningFor: "BEVERAGE_SPOT"
  },
  { host: "PARK", member: "FOOD", minutes: 10, warningFor: "PARK" },
  { host: "FOOD", member: "PARK", minutes: 15, warningFor: "PARK" },
  { host: "DRINK", member: "EATERY", minutes: 20, warningFor: "EATERY" }
] as const)(
  "checks missing hours only for the place when grouping $member on $host",
  ({ host, member, minutes, warningFor }) => {
    const entry: AttractionEntry = {
      entryId: 1,
      attractionId: 10,
      name: host,
      category: host,
      attractionGroup: "PRIMARY",
      mustVisit: false,
      infoFrom: "City guide",
      fixedStart: false,
      timing: {
        start: "2026-12-26T12:00+01:00",
        end: "2026-12-26T13:00+01:00",
        zone: "Europe/Rome"
      },
      warnings: [],
      groupedAttractions: [
        {
          attractionId: 11,
          name: member,
          category: member,
          attractionGroup: "SECONDARY",
          mustVisit: false,
          infoFrom: "City guide",
          contributionMinutes: minutes,
          warnings: []
        }
      ]
    };
    expect([...scheduledHoursRows(entry).values()]).toMatchObject([
      {
        subject: warningFor,
        result: cannotVerify("Working hours not recorded for Sat 26 Dec.")
      }
    ]);
  }
);

describe("working-hours coverage of a saved attraction entry", () => {
  it.each([
    [
      "arrival before opening",
      "08:50",
      "09:10",
      conflict("Closed on Tue 29 Jun, 08:50-09:00.")
    ],
    ["exactly from opening to closing", "09:00", "12:00", undefined],
    [
      "across the break",
      "11:45",
      "14:15",
      conflict("Closed on Tue 29 Jun, 12:00-14:00.")
    ],
    [
      "thirty seconds after closing",
      "16:30:30",
      "17:00:30",
      conflict("Closes at 17:00. Planned end 17:00:30.")
    ],
    [
      "a brief stop at closing",
      "17:00",
      "17:00",
      conflict("Closed at 17:00 on Tue 29 Jun.")
    ]
  ])("checks %s", (_name, start, end, expected) => {
    expect(
      checkScheduledHours(splitDay, {
        start: `2027-06-29T${start}+02:00`,
        end: `2027-06-29T${end}+02:00`,
        zone: "Europe/Rome"
      })
    ).toEqual(expected);
  });
});

describe("last admission at the saved arrival", () => {
  const mondayHours = dailyWorkingHours({
    opens: "10:00",
    closes: "18:00",
    lastAdmission: "17:00"
  });

  it.each([
    ["a brief stop at opening", "10:00", "10:00", undefined],
    ["within the cutoff minute", "17:00:30", "17:45:30", undefined],
    [
      "after the cutoff",
      "17:01",
      "17:45",
      conflict("Last admission 17:00. Planned start 17:01.")
    ],
    [
      "after the cutoff on a brief stop",
      "17:15",
      "17:15",
      conflict("Last admission 17:00. Planned start 17:15.")
    ],
    [
      "late arrival and late departure",
      "17:15",
      "18:15",
      conflict(
        "Last admission 17:00. Planned start 17:15.",
        "Closes at 18:00. Planned end 18:15."
      )
    ],
    [
      "arrival after closing",
      "18:15",
      "18:30",
      conflict("Closed on Mon 5 Jul, 18:15-18:30.")
    ]
  ])("checks %s", (_name, start, end, expected) => {
    expect(
      checkScheduledHours(mondayHours, {
        start: `2027-07-05T${start}+02:00`,
        end: `2027-07-05T${end}+02:00`,
        zone: "Europe/Rome"
      })
    ).toEqual(expected);
  });

  it.each([
    [
      "an overlapping period can admit even if the first period cannot",
      dailyWorkingHours(
        { opens: "09:00", closes: "14:00", lastAdmission: "12:00" },
        { opens: "13:00", closes: "18:00", lastAdmission: "17:00" }
      ),
      "13:15",
      "17:45"
    ],
    [
      "an overlapping period with no cutoff can admit",
      dailyWorkingHours(
        { opens: "09:00", closes: "14:00", lastAdmission: "12:00" },
        { opens: "13:00", closes: "18:00" }
      ),
      "13:15",
      "17:45"
    ],
    [
      "touching periods cover a stay without another admission",
      dailyWorkingHours(
        { opens: "09:00", closes: "13:00", lastAdmission: "12:30" },
        { opens: "13:00", closes: "18:00", lastAdmission: "13:00" }
      ),
      "12:30",
      "17:00"
    ]
  ])("%s", (_name, hours, start, end) => {
    expect(
      checkScheduledHours(hours, {
        start: `2027-07-05T${start}+02:00`,
        end: `2027-07-05T${end}+02:00`,
        zone: "Europe/Rome"
      })
    ).toBeUndefined();
  });

  it("reports only the shared conclusion when arrival is either closed or past last admission", () => {
    const hours = dailyWorkingHours({
      opens: "01:00",
      closes: "02:30",
      lastAdmission: "01:30"
    });

    expect(
      checkScheduledHours(hours, {
        start: "2027-10-31T02:10+01:00",
        end: "2027-10-31T02:20+01:00",
        zone: "Europe/Belgrade"
      })
    ).toEqual({
      kind: "conflict",
      reasons: ["Entry is not possible at 02:10 on Sun 31 Oct."],
      limits: ["Working hours uncertain on Sun 31 Oct, 02:10-02:20."]
    });
  });
});

describe("working hours across local dates", () => {
  const acrossMidnight = {
    start: "2027-07-07T23:30+02:00",
    end: "2027-07-08T00:30+02:00",
    zone: "Europe/Rome"
  };
  const extendedCalendar = (
    exceptions: WorkingHoursDto["exceptions"]
  ): WorkingHoursDto => ({
    ...nightMuseumWorkingHours,
    exceptions: { ...nightMuseumWorkingHours.exceptions, ...exceptions }
  });
  const afternoonOnly = { periods: [{ opens: "11:00", closes: "15:00" }] };
  const untilMidnight = { periods: [{ opens: "20:00", closes: "24:00" }] };
  const overnight = {
    periods: [{ opens: "20:00", closes: "02:00", lastAdmission: "01:00" }]
  };
  const admissionBeforeMidnight = {
    periods: [{ opens: "20:00", closes: "24:00", lastAdmission: "23:00" }]
  };
  const unconfirmed = "Working hours unconfirmed on Thu 8 Jul, 00:00-00:30.";

  it.each([
    [
      "known closure and an unconfirmed half hour",
      extendedCalendar({ "2027-07-07": afternoonOnly }),
      {
        kind: "conflict",
        reasons: ["Closed on Wed 7 Jul, 23:30-24:00."],
        limits: [unconfirmed]
      }
    ],
    [
      "only the unconfirmed half hour",
      extendedCalendar({ "2027-07-07": untilMidnight }),
      cannotVerify(unconfirmed)
    ],
    [
      "confirmed coverage over the boundary",
      extendedCalendar({
        "2027-07-07": untilMidnight,
        "2027-07-08": { periods: [{ opens: "00:00", closes: "00:30" }] }
      }),
      undefined
    ]
  ])("checks %s on a trip extension", (_name, hours, expected) => {
    expect(checkScheduledHours(hours, acrossMidnight)).toEqual(expected);
  });

  it.each([
    ["00:00", undefined],
    [
      "00:01",
      cannotVerify("Working hours unconfirmed on Thu 8 Jul, 00:00-00:01.")
    ]
  ])(
    "checks an entry ending at %s across the date boundary",
    (end, expected) => {
      expect(
        checkScheduledHours(extendedCalendar({ "2027-07-07": untilMidnight }), {
          ...acrossMidnight,
          end: `2027-07-08T${end}+02:00`
        })
      ).toEqual(expected);
    }
  );

  it.each([
    ["22:45", cannotVerify(unconfirmed)],
    [
      "23:15",
      {
        kind: "conflict",
        reasons: ["Last admission 23:00. Planned start 23:15."],
        limits: [unconfirmed]
      }
    ]
  ])(
    "checks admission at %s independently of unconfirmed coverage after midnight",
    (start, expected) => {
      expect(
        checkScheduledHours(
          extendedCalendar({ "2027-07-07": admissionBeforeMidnight }),
          { ...acrossMidnight, start: `2027-07-07T${start}+02:00` }
        )
      ).toEqual(expected);
    }
  );

  it("does not assume usual hours outside confirmed dates", () => {
    expect(
      checkScheduledHours(extendedCalendar({ "2027-07-07": afternoonOnly }), {
        ...acrossMidnight,
        start: "2027-07-08T11:00+02:00",
        end: "2027-07-08T12:00+02:00"
      })
    ).toEqual(
      cannotVerify("Working hours unconfirmed on Thu 8 Jul, 11:00-12:00.")
    );
  });

  it.each([
    [
      "the recorded night covers and admits",
      extendedCalendar({ "2027-07-07": overnight }),
      "00:45",
      undefined
    ],
    [
      "the recorded night covers and admits even if the new day is closed",
      extendedCalendar({
        "2027-07-07": overnight,
        "2027-07-08": { state: "CLOSED" }
      }),
      "00:45",
      undefined
    ],
    [
      "other openings may still admit",
      extendedCalendar({ "2027-07-07": overnight }),
      "01:15",
      cannotVerify("Last admission cannot be verified for 01:15 on Thu 8 Jul.")
    ],
    [
      "the recorded night is past last admission and no other openings exist",
      extendedCalendar({
        "2027-07-07": overnight,
        "2027-07-08": { state: "CLOSED" }
      }),
      "01:15",
      conflict("Last admission 01:00. Planned start 01:15.")
    ]
  ])("checks a continuation when %s", (_name, hours, start, expected) => {
    expect(
      checkScheduledHours(hours, {
        start: `2027-07-08T${start}+02:00`,
        end: "2027-07-08T01:45+02:00",
        zone: "Europe/Rome"
      })
    ).toEqual(expected);
  });

  it("checks Monday in the entry zone, even while still Sunday elsewhere", () => {
    expect(
      checkScheduledHours(nightMuseumWorkingHours, {
        start: "2027-06-28T09:30+09:00",
        end: "2027-06-28T10:00+09:00",
        zone: "Asia/Tokyo"
      })
    ).toEqual(conflict("Closed on Mon 28 Jun."));
  });
});

describe("working hours across local clock changes", () => {
  const zone = "Europe/Belgrade";
  const ordinaryHours = dailyWorkingHours({ opens: "01:00", closes: "04:00" });
  const skippedCutoff = {
    opens: "01:00",
    closes: "04:00",
    lastAdmission: "02:30"
  };
  const skippedHourEnd = {
    start: "2027-03-28T03:10+02:00",
    end: "2027-03-28T03:20+02:00",
    zone
  };
  const repeatedHour = {
    start: "2027-10-31T02:30+02:00",
    end: "2027-10-31T02:30+01:00",
    zone
  };
  const secondHour = {
    start: "2027-10-31T02:10+01:00",
    end: "2027-10-31T02:20+01:00",
    zone
  };
  const repeatedClosing = dailyWorkingHours({
    opens: "01:00",
    closes: "02:30"
  });
  const repeatedCutoff = dailyWorkingHours({
    opens: "01:00",
    closes: "04:00",
    lastAdmission: "02:30"
  });

  it.each([
    [
      "an elapsed half hour across the spring jump",
      ordinaryHours,
      {
        start: "2027-03-28T01:45+01:00",
        end: "2027-03-28T03:15+02:00",
        zone
      },
      undefined
    ],
    [
      "a whole local spring day",
      dailyWorkingHours({ span: "00-24" }),
      {
        start: "2027-03-28T00:00+01:00",
        end: "2027-03-29T00:00+02:00",
        zone
      },
      undefined
    ],
    [
      "a nonexistent opening",
      dailyWorkingHours({ opens: "02:30", closes: "04:00" }),
      skippedHourEnd,
      cannotVerify("Working hours uncertain on Sun 28 Mar, 03:10-03:20.")
    ],
    [
      "a nonexistent cutoff independently of certain coverage",
      dailyWorkingHours(skippedCutoff),
      skippedHourEnd,
      cannotVerify("Last admission cannot be verified for 03:10 on Sun 28 Mar.")
    ],
    [
      "an unrestricted second period despite the nonexistent cutoff",
      dailyWorkingHours(skippedCutoff, { opens: "03:00", closes: "04:00" }),
      skippedHourEnd,
      undefined
    ],
    [
      "a proven closing conflict despite the nonexistent cutoff",
      dailyWorkingHours(skippedCutoff),
      { ...skippedHourEnd, end: "2027-03-28T04:15+02:00" },
      {
        kind: "conflict",
        reasons: ["Closes at 04:00. Planned end 04:15."],
        limits: ["Last admission cannot be verified for 03:10 on Sun 28 Mar."]
      }
    ],
    [
      "an elapsed hour between identical local clocks",
      ordinaryHours,
      repeatedHour,
      undefined
    ],
    [
      "a whole local autumn day",
      dailyWorkingHours({ span: "00-24" }),
      {
        start: "2027-10-31T00:00+02:00",
        end: "2027-11-01T00:00+01:00",
        zone
      },
      undefined
    ],
    [
      "a repeated closing at a second-hour stay",
      repeatedClosing,
      secondHour,
      cannotVerify("Working hours uncertain on Sun 31 Oct, 02:10-02:20.")
    ],
    [
      "a repeated cutoff independently of certain coverage",
      repeatedCutoff,
      secondHour,
      cannotVerify("Last admission cannot be verified for 02:10 on Sun 31 Oct.")
    ],
    [
      "a start after both occurrences of a repeated cutoff",
      repeatedCutoff,
      {
        start: "2027-10-31T03:10+01:00",
        end: "2027-10-31T03:20+01:00",
        zone
      },
      conflict("Last admission 02:30. Planned start 03:10.")
    ],
    [
      "an uncertain span between two occurrences of the same clock",
      repeatedClosing,
      repeatedHour,
      cannotVerify(
        "Working hours uncertain on Sun 31 Oct, 02:30 UTC+02:00 - 02:30 UTC+01:00."
      )
    ]
  ])("checks %s", (_name, hours, timing, expected) => {
    expect(checkScheduledHours(hours, timing)).toEqual(expected);
  });
});

it.each(["24:00", "00:00"])(
  "cannot verify a stay past the first midnight when a timed period closes at %s",
  (closes) => {
    expect(
      checkScheduledHours(dailyWorkingHours({ opens: "20:00", closes }), {
        start: "2027-11-06T23:30-04:00",
        end: "2027-11-07T00:15-04:00",
        zone: "America/Havana"
      })
    ).toEqual(
      cannotVerify("Working hours uncertain on Sun 7 Nov, 00:00-00:15.")
    );
  }
);

it("shows a timed opening from the previous day when its closing midnight repeats", () => {
  const hours: WorkingHoursDto = {
    ...dailyWorkingHours({ opens: "20:00", closes: "24:00" }),
    exceptions: { "2027-11-07": { state: "CLOSED" } }
  };
  const timing = {
    start: "2027-11-07T00:05-04:00",
    end: "2027-11-07T00:15-04:00",
    zone: "America/Havana"
  };

  expect(formatDatedWorkingHours(hours, timing)).toBe("Sat 20:00 - Sun 00:00");
});

it("cannot verify a brief stop with no saved calendar", () => {
  expect(
    checkScheduledHours(undefined, {
      start: "2027-07-08T12:00+02:00",
      end: "2027-07-08T12:00+02:00",
      zone: "Europe/Rome"
    })
  ).toEqual(cannotVerify("Working hours not recorded for Thu 8 Jul."));
});

describe("possible stays for grouped attractions", () => {
  const host = {
    start: "2027-06-29T10:00+02:00",
    end: "2027-06-29T12:00+02:00",
    zone: "Europe/Rome"
  };
  const tuesday = "on Tue 29 Jun, 10:00-12:00";

  it.each([
    [
      "starts later and ends exactly at both boundaries",
      dailyWorkingHours({ opens: "11:40", closes: "12:00" }),
      undefined
    ],
    [
      "cannot add two separated ten-minute openings",
      dailyWorkingHours(
        { opens: "10:00", closes: "10:10" },
        { opens: "11:00", closes: "11:10" }
      ),
      conflict(`No uninterrupted opening for a 20-minute stay ${tuesday}.`)
    ],
    [
      "can continue through touching openings without a second admission",
      dailyWorkingHours(
        { opens: "11:40", closes: "11:50", lastAdmission: "11:40" },
        { opens: "11:50", closes: "12:00" }
      ),
      undefined
    ],
    [
      "is admitted at the cutoff",
      dailyWorkingHours({
        opens: "09:00",
        closes: "13:00",
        lastAdmission: "10:00"
      }),
      undefined
    ],
    [
      "cannot be admitted after the cutoff minute",
      dailyWorkingHours({
        opens: "09:00",
        closes: "13:00",
        lastAdmission: "09:59"
      }),
      conflict(
        `No opening admits visitors during the host interval ${tuesday}.`
      )
    ],
    [
      "cannot combine admission in one opening with time in another",
      dailyWorkingHours(
        { opens: "09:00", closes: "10:40", lastAdmission: "09:59" },
        { opens: "11:50", closes: "12:30" }
      ),
      conflict(
        `No possible start allows both admission and a 20-minute stay ${tuesday}.`
      )
    ]
  ])("%s", (_name, hours, expected) => {
    expect(checkGroupedHours(hours, host, 20)).toEqual(expected);
  });

  it("can start with seconds still inside the cutoff minute", () => {
    const hours = dailyWorkingHours({
      opens: "09:00",
      closes: "13:00",
      lastAdmission: "10:00"
    });

    expect(
      checkGroupedHours(
        hours,
        { ...host, start: "2027-06-29T10:00:30+02:00" },
        20
      )
    ).toBeUndefined();
  });

  it("needs an admitting instant before the end for an explicit zero", () => {
    const hours = dailyWorkingHours({ opens: "12:00", closes: "13:00" });

    expect(checkGroupedHours(hours, host, 0)).toEqual(
      conflict(`Closed throughout the host interval ${tuesday}.`)
    );
    expect(
      checkGroupedHours(hours, { ...host, start: host.end }, 0)
    ).toBeUndefined();
  });

  const overnightHost = {
    start: "2027-06-25T23:30+02:00",
    end: "2027-06-26T00:30+02:00",
    zone: "Europe/Rome"
  };
  const galleryHours: WorkingHoursDto = {
    ...dailyWorkingHours({ opens: "00:15", closes: "00:30" }),
    exceptions: { "2027-06-25": { state: "CLOSED" } }
  };
  const unknownSaturday: WorkingHoursDto = {
    ...galleryHours,
    exceptions: {
      ...galleryHours.exceptions,
      "2027-06-26": { state: "UNKNOWN" }
    }
  };

  it.each([
    [
      "only fifteen open minutes on Saturday",
      galleryHours,
      overnightHost.end,
      conflict(
        "No uninterrupted opening for a 20-minute stay from Fri 25 Jun 23:30 to Sat 26 Jun 00:30."
      )
    ],
    [
      "thirty unknown minutes on Saturday",
      unknownSaturday,
      overnightHost.end,
      cannotVerify(
        "An admitting opening for a 20-minute stay is unconfirmed from Fri 25 Jun 23:30 to Sat 26 Jun 00:30."
      )
    ],
    [
      "only fifteen unknown minutes left after Friday's closure",
      unknownSaturday,
      "2027-06-26T00:15+02:00",
      conflict(
        "No uninterrupted opening for a 20-minute stay from Fri 25 Jun 23:30 to Sat 26 Jun 00:15."
      )
    ],
    [
      "a confirmed fit before midnight despite unknown time on Saturday",
      {
        ...unknownSaturday,
        exceptions: {
          ...unknownSaturday.exceptions,
          "2027-06-25": { periods: [{ opens: "23:40", closes: "24:00" }] }
        }
      },
      overnightHost.end,
      undefined
    ]
  ])("checks %s", (_name, hours, end, expected) => {
    expect(checkGroupedHours(hours, { ...overnightHost, end }, 20)).toEqual(
      expected
    );
  });
});
