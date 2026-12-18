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
