import type {
  OpeningPeriodDto,
  WorkingHoursDto
} from "../../../clients/manager";

export function dailyWorkingHours(
  ...periods: OpeningPeriodDto[]
): WorkingHoursDto {
  const day = { periods };
  return {
    week: {
      MONDAY: day,
      TUESDAY: day,
      WEDNESDAY: day,
      THURSDAY: day,
      FRIDAY: day,
      SATURDAY: day,
      SUNDAY: day
    },
    season: null,
    exceptions: {}
  };
}

export const nightMuseumWorkingHours: WorkingHoursDto = {
  week: {
    MONDAY: { state: "CLOSED" },
    TUESDAY: {
      periods: [
        { opens: "09:00", closes: "12:00", lastAdmission: "11:30" },
        { opens: "14:00", closes: "18:00", lastAdmission: "17:00" }
      ]
    },
    WEDNESDAY: { state: "UNKNOWN" },
    THURSDAY: { periods: [{ opens: "09:00", closes: "18:00" }] },
    FRIDAY: {
      periods: [{ opens: "20:00", closes: "02:00", lastAdmission: "01:00" }]
    },
    SATURDAY: { state: "CLOSED" },
    SUNDAY: { periods: [{ span: "00-24" }] }
  },
  season: {
    coveredFrom: "2027-06-24",
    coveredThrough: "2027-07-06",
    effectiveFrom: "2027-07-01",
    weekdays: {
      MONDAY: {
        periods: [{ opens: "10:00", closes: "18:00", lastAdmission: "17:00" }]
      }
    }
  },
  exceptions: { "2027-07-02": { state: "CLOSED" } }
};
