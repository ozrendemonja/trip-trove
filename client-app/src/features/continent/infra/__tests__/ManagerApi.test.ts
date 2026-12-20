import type {
  GetCountryResponse,
  GetSearchAttractionResponse
} from "../../../../clients/manager";
import { getCountries, getPagedAttractionsByCountryId } from "../ManagerApi";

afterEach(() => {
  jest.restoreAllMocks();
});

test("rejects a country page without the timestamp needed to continue", async () => {
  const page: GetCountryResponse[] = [
    { countryId: 3, countryName: "Lithuania", continentName: "Europe" }
  ];
  jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(page));

  await expect(getCountries()).rejects.toThrow("Invalid countries data");
});

test("rejects an attraction page with only one map coordinate", async () => {
  const page: GetSearchAttractionResponse[] = [
    {
      attractionId: 8,
      attractionName: "Casino Square",
      regionName: "Monaco",
      countryName: "Monaco",
      isCountrywide: false,
      attractionLocation: { latitude: 43.74 },
      attractionCategory: "HISTORIC_SITE",
      attractionType: "STABLE",
      mustVisit: false,
      isTraditional: false,
      infoFrom: "Guidebook",
      infoRecorded: "2026-09-28",
      changedOn: "2026-09-28T12:00:03.123456"
    }
  ];
  jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(page));

  await expect(getPagedAttractionsByCountryId(3)).rejects.toThrow(
    "Invalid attraction data"
  );
});
