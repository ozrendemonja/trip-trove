import { createServer, Model, Response as MirageResponse } from "miragejs";
import {
  GetAttractionResponse,
  GetAttractionVisitHistoryResponse,
  GetCityResponse,
  GetContinentResponse,
  GetCountryResponse,
  GetRegionResponse,
  GetTripResponse,
  GetVisitHistoryRequest,
  TripRangeImpactResponse,
  UpdateAttractionCategoryRequest,
  UpdateAttractionDestinationRequest,
  UpdateAttractionDetailRequest,
  UpdateAttractionInformationProviderRequest,
  UpdateAttractionLocationRequest,
  UpdateAttractionPermanentlyClosedRequest,
  UpdateAttractionTipRequest,
  UpdateAttractionTraditionalRequest,
  UpdateAttractionTypeRequest,
  UpdateAttractionVisitPeriodRequest,
  UpdateAttractionVisitRequest,
  UpdateCityDetailsRequest,
  UpdateCityRegionRequest,
  UpdateContinentRequest,
  UpdateCountryContinentRequest,
  UpdateRegionCountryRequest,
  UpdateRegionDetailResponse,
  UpdateRegionDetailsRequest,
  UpdateTripNameRequest,
  UpdateTripRangeRequest
} from "./clients/manager";
import {
  BucketListItem,
  SaveBucketListItem,
  UpdateBucketListItemCompletion,
  UpdateBucketListItemDescription,
  UpdateBucketListItemLocation,
  UpdateBucketListItemName
} from "./features/bucket-list/BucketList.types";

const attractionVisitStatuses: Record<number, string> = {
  0: "VISITED_WANT_RETURN",
  2: "VISITED_DONE"
};

type AttractionResponseWithClosure = GetAttractionResponse & {
  permanentlyClosedAt?: string | null;
};

type TripDateOverride = Pick<GetTripResponse, "tripId" | "fromDate" | "toDate">;

const compareAttractionsByCity = (
  first: GetAttractionResponse,
  second: GetAttractionResponse
): number =>
  (first.cityName ?? "").localeCompare(second.cityName ?? "") ||
  (second.changedOn ?? "").localeCompare(first.changedOn ?? "") ||
  (second.attractionId ?? 0) - (first.attractionId ?? 0);

const compareAttractionLocations = (
  first: GetAttractionResponse,
  second: GetAttractionResponse
): number =>
  (first.regionName ?? "").localeCompare(second.regionName ?? "") ||
  compareAttractionsByCity(first, second);

export default function makeServer(options?: {
  saveTripStatus?: number;
  updateTripStatus?: number;
  saveAttractionStatus?: number;
  saveContinentStatus?: number;
  updateContinentStatus?: number;
  saveCountryStatus?: number;
  saveCountryErrorCode?: "NAME_CONFLICT" | "ISO_CODE_CONFLICT";
  updateCountryStatus?: number;
  saveRegionStatus?: number;
  updateRegionStatus?: number;
  saveCityStatus?: number;
  updateCityStatus?: number;
  updateAttractionStatus?: number;
  permanentlyClosedAttractionId?: number;
  listAttractionTiming?: number;
  tripDateOverrides?: TripDateOverride[];
}): ReturnType<typeof createServer> {
  const server = createServer({
    models: {
      continent: Model.extend<GetContinentResponse>({}),
      country: Model.extend<GetCountryResponse>({}),
      region: Model.extend<GetRegionResponse>({}),
      city: Model.extend<GetCityResponse>({}),
      attraction: Model.extend<AttractionResponseWithClosure>({}),
      bucketListItem: Model.extend({
        name: "",
        completedOn: null as string | null,
        wouldRepeat: null as boolean | null,
        cityId: null as number | null,
        cityName: null as string | null,
        regionId: null as number | null,
        regionName: null as string | null,
        description: null as string | null,
        tripId: null as number | null,
        tripName: null as string | null,
        changedOn: ""
      }),
      trip: Model.extend<GetTripResponse>({}),
      visitHistory: Model.extend<GetAttractionVisitHistoryResponse>({})
    },

    seeds(server) {
      server.create("continent", { continentName: "Australia" });
      server.create("continent", { continentName: "Europe" });
      server.create("continent", { continentName: "Asia" });

      server.create("country", {
        countryId: 0,
        continentName: "Europe",
        countryName: "Monaco",
        changedOn: "2024-12-23T08:01:02.0000000"
      });
      server.create("country", {
        countryId: 1,
        continentName: "Europe",
        countryName: "San Marino",
        changedOn: "2024-12-22T08:01:02.0000000"
      });
      server.create("country", {
        countryId: 2,
        continentName: "Europe",
        countryName: "Liechtenstein",
        changedOn: "2024-12-21T08:01:02.0000000"
      });
      server.create("country", {
        countryId: 3,
        continentName: "Europe",
        countryName: "Lithuania",
        changedOn: "2024-12-26T08:01:02.0000000"
      });

      server.create("region", {
        regionId: 0,
        regionName: "Monaco",
        countryName: "Monaco",
        changedOn: "2024-12-23T08:01:02.0000000"
      });
      server.create("region", {
        regionId: 1,
        regionName: "Samogitia",
        countryName: "Lithuania",
        changedOn: "2024-12-22T08:01:02.0000000"
      });
      server.create("region", {
        regionId: 2,
        regionName: "Aukštaitija",
        countryName: "Lithuania",
        changedOn: "2024-12-21T08:01:02.0000000"
      });
      server.create("region", {
        regionId: 3,
        regionName: "Dzūkija",
        countryName: "Lithuania",
        changedOn: "2024-12-26T08:01:02.0000000"
      });

      server.create("city", {
        cityId: 0,
        cityName: "Monaco",
        regionName: "Monaco",
        countryName: "Monaco",
        changedOn: "2024-12-23T08:01:02.0000000"
      });
      server.create("city", {
        cityId: 1,
        cityName: "Šiauliai",
        regionName: "Samogitia",
        countryName: "Lithuania",
        changedOn: "2024-12-23T08:01:02.0000000"
      });
      server.create("city", {
        cityId: 2,
        cityName: "Kaunas",
        regionName: "Aukštaitija",
        countryName: "Lithuania",
        changedOn: "2024-12-21T08:01:02.0000000"
      });
      server.create("city", {
        cityId: 3,
        cityName: "Vilnius ",
        regionName: "Dzūkija",
        countryName: "Lithuania",
        changedOn: "2024-12-26T08:01:02.0000000"
      });

      server.create("bucketListItem", {
        id: 1,
        name: "Paragliding",
        completedOn: null,
        wouldRepeat: null,
        cityId: null,
        cityName: null,
        regionId: 3,
        regionName: "Dzūkija",
        description: "Fly above the hills on a clear summer morning.",
        changedOn: "2026-08-20T10:00:00.0000000"
      });
      server.create("bucketListItem", {
        id: 2,
        name: "Zorbing",
        completedOn: "2026-06-14",
        wouldRepeat: null,
        cityId: 2,
        cityName: "Kaunas",
        regionId: null,
        regionName: "Aukštaitija",
        description: "Chaotic, funny, and much faster than expected.",
        tripId: 1,
        tripName: "Italy",
        changedOn: "2026-06-14T18:30:00.0000000"
      });

      server.create("attraction", {
        attractionId: 0,
        cityName: "Monaco",
        regionName: "Monaco",
        countryName: "Monaco",
        isCountrywide: false,
        attractionName: "Casino of Monte-Carlo",
        mainAttractionName: "Casino Square",
        attractionAddress: "Pl. du Casino, 98000 Monaco",
        attractionLocation: { latitude: 43.7392869, longitude: 7.427225 },
        attractionCategory: "POINT_OF_INTEREST_AND_LANDMARK",
        attractionType: "STABLE",
        mustVisit: true,
        isTraditional: false,
        infoFrom: "Lonely Planet",
        infoRecorded: "2023-01-05",
        changedOn: "2024-12-23T08:01:02.0000000"
      });
      server.create("attraction", {
        attractionId: 1,
        attractionName: "Casino Square",
        regionName: "Monaco",
        countryName: "Monaco",
        isCountrywide: false,
        attractionAddress: "Pl. du Casino, 98000 Monaco",
        attractionCategory: "POINT_OF_INTEREST_AND_LANDMARK",
        attractionType: "STABLE",
        mustVisit: true,
        isTraditional: false,
        infoFrom: "Lonely Planet",
        infoRecorded: "2023-01-05",
        changedOn: "2024-12-23T08:01:02.0000000"
      });
      server.create("attraction", {
        attractionId: 2,
        regionName: "Monaco",
        countryName: "Monaco",
        isCountrywide: true,
        attractionName: "Larvotto Beach",
        attractionLocation: { latitude: 43.7461529, longitude: 7.4320442 },
        attractionCategory: "OTHER_NATURE_AND_PARK",
        attractionType: "POTENTIAL_CHANGE",
        mustVisit: false,
        isTraditional: false,
        infoFrom: "Tripadvisor",
        infoRecorded: "2024-06-15",
        optimalVisitPeriod: {
          fromDate: "2024-04-01",
          toDate: "2024-11-01"
        },
        changedOn: "2024-12-21T08:01:02.0000000"
      });
      server.create("attraction", {
        attractionId: 3,
        cityName: "Vilnius",
        regionName: "Dzūkija",
        countryName: "Lithuania",
        isCountrywide: false,
        attractionName: "Vilnius Old Town",
        attractionCategory: "HISTORIC_SITE",
        attractionType: "STABLE",
        mustVisit: true,
        isTraditional: true,
        tip: "There are no hard rules for tipping at bars or coffee shops, but if you notice a tip jar, adding a tip is a thoughtful way to express your satisfaction.",
        infoFrom: "Google reviews",
        infoRecorded: "2024-08-04",
        changedOn: "2024-12-26T08:01:02.0000000"
      });

      const tripDateOverrides = new Map(
        (options?.tripDateOverrides ?? []).map(
          ({ tripId, ...dates }) => [tripId, dates] as const
        )
      );

      server.create("trip", {
        tripId: 1,
        tripName: "Italy",
        fromDate: "2026-06-10",
        toDate: "2026-06-24",
        changedOn: "2026-03-01T10:00:00.0000000",
        ...tripDateOverrides.get(1)
      });
      server.create("trip", {
        tripId: 2,
        tripName: "Japan 2026",
        fromDate: "2026-10-01",
        toDate: "2026-10-14",
        changedOn: "2026-04-05T08:30:00.0000000",
        ...tripDateOverrides.get(2)
      });
      server.create("trip", {
        tripId: 3,
        tripName: "Road Trip USA",
        fromDate: "2025-07-04",
        toDate: "2025-07-20",
        changedOn: "2025-08-10T14:00:00.0000000",
        ...tripDateOverrides.get(3)
      });

      server.create("visitHistory", {
        attractionId: 0,
        visits: [
          {
            tripId: 2,
            tripName: "Riviera 2025",
            tripFromDate: "2025-05-10",
            tripToDate: "2025-05-20",
            rating: "VERY_GOOD",
            reviewNote: "Loved it, coming back",
            wouldVisitAgain: true
          }
        ]
      });
      server.create("visitHistory", {
        attractionId: 2,
        visits: [
          {
            tripId: 2,
            tripName: "Riviera 2025",
            tripFromDate: "2025-05-10",
            tripToDate: "2025-05-20",
            rating: "AVERAGE",
            reviewNote: "Seen it once, that's enough",
            wouldVisitAgain: false
          }
        ]
      });

      if (options?.permanentlyClosedAttractionId !== undefined) {
        const attraction = server.db.attractions.findBy(
          (item) => item.attractionId === options.permanentlyClosedAttractionId
        );
        if (attraction) {
          server.db.attractions.update(attraction.id, {
            permanentlyClosedAt: "2026-07-31T00:00:00.000Z"
          });
        }
      }
    },

    routes() {
      this.urlPrefix = "http://localhost:8080";

      this.get(
        "/bucket-list/items",
        (schema, request) => {
          const itemId = Number(request.queryParams.itemId);
          const updatedOn = request.queryParams.updatedOn;
          const statusParameter = request.queryParams.status;
          const sortDirectionParameter = request.queryParams.sd;
          const status = Array.isArray(statusParameter)
            ? statusParameter[0]
            : (statusParameter ?? "ALL");
          const sortDirection = Array.isArray(sortDirectionParameter)
            ? sortDirectionParameter[0]
            : (sortDirectionParameter ?? "DESC");
          if (
            !["ALL", "TODO", "COMPLETED"].includes(status) ||
            !["ASC", "DESC"].includes(sortDirection)
          ) {
            return new MirageResponse(400);
          }
          const ascending = sortDirection === "ASC";
          return (schema.db.bucketListItems as BucketListItem[])
            .toSorted((left: BucketListItem, right: BucketListItem) => {
              const changedOnComparison = left.changedOn.localeCompare(
                right.changedOn
              );
              const comparison =
                changedOnComparison || Number(left.id) - Number(right.id);
              return ascending ? comparison : -comparison;
            })
            .filter((item: BucketListItem) => {
              if (status === "TODO") return !item.completedOn;
              if (status === "COMPLETED") return !!item.completedOn;
              return true;
            })
            .filter(
              (item: BucketListItem) =>
                !updatedOn ||
                (ascending
                  ? item.changedOn > updatedOn ||
                    (item.changedOn === updatedOn && Number(item.id) > itemId)
                  : item.changedOn < updatedOn ||
                    (item.changedOn === updatedOn && Number(item.id) < itemId))
            )
            .slice(0, 20)
            .map((item: BucketListItem) => ({
              ...item,
              id: Number(item.id)
            }));
        },
        { timing: 200 }
      );

      this.get(
        "/bucket-list/items/counts",
        (schema) => {
          const items = schema.db.bucketListItems as BucketListItem[];
          const todo = items.filter(
            (item: BucketListItem) => !item.completedOn
          ).length;
          return {
            all: items.length,
            todo,
            completed: items.length - todo
          };
        },
        { timing: 200 }
      );

      this.get(
        "/bucket-list/items/:id",
        (schema, request) => {
          const item = schema.db.bucketListItems.findBy(
            (candidate: BucketListItem) =>
              Number(candidate.id) === Number(request.params.id)
          );
          if (!item) {
            return new MirageResponse(404);
          }

          return { ...item, id: Number(item.id) };
        },
        { timing: 200 }
      );

      this.post(
        "/bucket-list/items",
        (schema, request) => {
          const body = JSON.parse(request.requestBody) as SaveBucketListItem;
          const city = body.cityId
            ? schema.db.cities.findBy(
                (item: GetCityResponse) => item.cityId === body.cityId
              )
            : undefined;
          const region = body.regionId
            ? schema.db.regions.findBy(
                (item: GetRegionResponse) => item.regionId === body.regionId
              )
            : undefined;
          const trip = body.tripId
            ? schema.db.trips.findBy(
                (item: GetTripResponse) => item.tripId === body.tripId
              )
            : undefined;
          const existingIds = (
            schema.db.bucketListItems as BucketListItem[]
          ).map((item: BucketListItem) => Number(item.id));
          const id = existingIds.length ? Math.max(...existingIds) + 1 : 1;

          schema.db.bucketListItems.insert({
            id,
            ...body,
            completedOn: body.completedOn ?? null,
            wouldRepeat: null,
            cityId: body.cityId ?? null,
            cityName: city?.cityName ?? null,
            regionId: body.regionId ?? null,
            regionName: city?.regionName ?? region?.regionName ?? null,
            description: body.description ?? null,
            tripId: body.tripId ?? null,
            tripName: trip?.tripName ?? null,
            changedOn: new Date().toISOString()
          });
          return new MirageResponse(201, {
            Location: `/bucket-list/items/${id}`
          });
        },
        { timing: 200 }
      );

      this.put(
        "/bucket-list/items/:id/name",
        (schema, request) => {
          const item = schema.db.bucketListItems.findBy(
            (candidate: BucketListItem) =>
              Number(candidate.id) === Number(request.params.id)
          );
          if (!item) {
            return new MirageResponse(404);
          }

          const body = JSON.parse(
            request.requestBody
          ) as UpdateBucketListItemName;
          schema.db.bucketListItems.update(item.id, {
            name: body.name,
            changedOn: new Date().toISOString()
          });
          return new MirageResponse(204);
        },
        { timing: 200 }
      );

      this.put(
        "/bucket-list/items/:id/location",
        (schema, request) => {
          const item = schema.db.bucketListItems.findBy(
            (candidate: BucketListItem) =>
              Number(candidate.id) === Number(request.params.id)
          );
          if (!item) {
            return new MirageResponse(404);
          }

          const body = JSON.parse(
            request.requestBody
          ) as UpdateBucketListItemLocation;
          const city =
            body.cityId !== undefined
              ? schema.db.cities.findBy(
                  (candidate: GetCityResponse) =>
                    candidate.cityId === body.cityId
                )
              : undefined;
          const region =
            body.regionId !== undefined
              ? schema.db.regions.findBy(
                  (candidate: GetRegionResponse) =>
                    candidate.regionId === body.regionId
                )
              : undefined;

          schema.db.bucketListItems.update(item.id, {
            cityId: body.cityId ?? null,
            cityName: city?.cityName ?? null,
            regionId: body.regionId ?? null,
            regionName: city?.regionName ?? region?.regionName ?? null,
            changedOn: new Date().toISOString()
          });
          return new MirageResponse(204);
        },
        { timing: 200 }
      );

      this.put(
        "/bucket-list/items/:id/description",
        (schema, request) => {
          const item = schema.db.bucketListItems.findBy(
            (candidate: BucketListItem) =>
              Number(candidate.id) === Number(request.params.id)
          );
          if (!item) {
            return new MirageResponse(404);
          }

          const body = JSON.parse(
            request.requestBody
          ) as UpdateBucketListItemDescription;
          schema.db.bucketListItems.update(item.id, {
            description: body.description ?? null,
            changedOn: new Date().toISOString()
          });
          return new MirageResponse(204);
        },
        { timing: 200 }
      );

      this.put(
        "/bucket-list/items/:id/completion",
        (schema, request) => {
          const item = schema.db.bucketListItems.findBy(
            (candidate: BucketListItem) =>
              Number(candidate.id) === Number(request.params.id)
          );
          if (!item) {
            return new MirageResponse(404);
          }

          const body = JSON.parse(
            request.requestBody
          ) as UpdateBucketListItemCompletion;
          if (body.completedOn && typeof body.wouldRepeat !== "boolean") {
            return new MirageResponse(
              400,
              {},
              {
                errorCode: "BAD_REQUEST",
                errorMessage:
                  "A completed bucket list item must have a repeat preference"
              }
            );
          }
          const trip =
            body.tripId !== undefined
              ? schema.db.trips.findBy(
                  (candidate: GetTripResponse) =>
                    candidate.tripId === body.tripId
                )
              : undefined;
          schema.db.bucketListItems.update(item.id, {
            completedOn: body.completedOn ?? null,
            wouldRepeat: body.completedOn ? (body.wouldRepeat ?? null) : null,
            tripId: body.tripId ?? null,
            tripName: trip?.tripName ?? null,
            changedOn: new Date().toISOString()
          });
          return new MirageResponse(204);
        },
        { timing: 200 }
      );

      this.delete(
        "/bucket-list/items/:id",
        (schema, request) => {
          const item = schema.db.bucketListItems.findBy(
            (candidate: BucketListItem) =>
              Number(candidate.id) === Number(request.params.id)
          );
          if (item) {
            schema.db.bucketListItems.remove(item);
          }
          return new MirageResponse(204);
        },
        { timing: 200 }
      );

      this.get(
        "/trips",
        (schema, request) => {
          const sortDirection = request.queryParams.sd;
          let result = schema.db.trips.sort() as GetTripResponse[];
          const date = request.queryParams.date;
          if (date) {
            result = result.filter(
              (trip) =>
                trip.fromDate !== undefined &&
                trip.toDate !== undefined &&
                trip.fromDate <= date &&
                date <= trip.toDate
            );
          }
          if (sortDirection !== "ASC") {
            result = result.toReversed();
          }
          return result;
        },
        { timing: 600 }
      );

      this.get(
        "/trips/:id",
        (schema, request) => {
          const id = Number(request.params.id);
          const trip = schema.db.trips.findBy((t) => t.tripId === id);
          return trip ?? new MirageResponse(404);
        },
        { timing: 400 }
      );

      this.post(
        "/trips",
        (schema, request) => {
          const status = options?.saveTripStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while saving the trip"
              }
            );
          }

          const body = JSON.parse(request.requestBody);
          const existingIds = (schema.db.trips as GetTripResponse[]).map(
            (t) => t.tripId ?? 0
          );
          const newId =
            existingIds.length > 0 ? Math.max(...existingIds) + 1 : 1;
          schema.db.trips.insert({
            tripId: newId,
            tripName: body.tripName,
            fromDate: body.fromDate,
            toDate: body.toDate,
            changedOn: new Date().toISOString()
          });
        },
        { timing: 400 }
      );

      this.delete(
        "/trips/:id",
        (schema, request) => {
          const id = Number(request.params.id);
          const element = schema.db.trips.findBy((t) => t.tripId === id);
          if (element) schema.db.trips.remove(element);
        },
        { timing: 400 }
      );

      this.put(
        "/trips/:id/name",
        (schema, request) => {
          const status = options?.updateTripStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the trip"
              }
            );
          }

          const id = Number(request.params.id);
          const body = JSON.parse(request.requestBody) as UpdateTripNameRequest;
          const element = schema.db.trips.findBy((t) => t.tripId === id);
          if (element) {
            schema.db.trips.update(element.id, {
              tripName: body.tripName
            });
          }
        },
        { timing: 400 }
      );

      this.get(
        "/trips/:id/range/impact",
        (schema, request) => {
          const id = Number(request.params.id);
          const trip = schema.db.trips.findBy(
            (item: GetTripResponse) => item.tripId === id
          );
          const currentFromDate: string | undefined = trip?.fromDate;
          const currentToDate: string | undefined = trip?.toDate;
          const proposedFromDate = request.queryParams.fromDate;
          const proposedToDate = request.queryParams.toDate;
          if (!currentFromDate || !currentToDate) {
            return new MirageResponse(404);
          }
          if (
            typeof proposedFromDate !== "string" ||
            typeof proposedToDate !== "string" ||
            proposedFromDate > proposedToDate
          ) {
            return new MirageResponse(400);
          }
          return {
            currentFromDate,
            currentToDate,
            intent: "KEEP_DATES",
            intentRequired: false,
            movedDays: [],
            blockers: []
          } satisfies TripRangeImpactResponse;
        },
        { timing: 0 }
      );

      this.put(
        "/trips/:id/range",
        (schema, request) => {
          const status = options?.updateTripStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the trip"
              }
            );
          }

          const id = Number(request.params.id);
          const body = JSON.parse(
            request.requestBody
          ) as UpdateTripRangeRequest;
          const element = schema.db.trips.findBy((t) => t.tripId === id);
          if (element) {
            schema.db.trips.update(element.id, {
              fromDate: body.fromDate,
              toDate: body.toDate
            });
            return new MirageResponse(204);
          }
        },
        { timing: 400 }
      );

      // MyTrip loads a trip's saved attractions on mount. An empty list keeps a
      // freshly opened trip empty so the Board lands in "prepare" mode.
      this.get("/trips/:id/attractions", () => [], { timing: 200 });

      this.post("/trips/:id/attractions", () => new MirageResponse(204), {
        timing: 200
      });

      for (const path of [
        "/trips/:id/board",
        "/trips/:id/board/attractions/:attractionId",
        "/trips/:id/attractions/:attractionId/group",
        "/trips/:id/attractions/:attractionId/must-visit",
        "/trips/:id/attractions/:attractionId/working-hours",
        "/trips/:id/attractions/:attractionId/visit-time",
        "/trips/:id/attractions/:attractionId/note"
      ]) {
        this.put(path, () => new MirageResponse(204), { timing: 200 });
      }

      // Visit history for the given attraction ids across other trips.
      this.post(
        "/trips/:id/attractions/visit-history",
        (schema, request) => {
          const { attractionIds } = JSON.parse(
            request.requestBody
          ) as GetVisitHistoryRequest;
          return schema.db.visitHistories.filter((visit) =>
            attractionIds.includes(visit.attractionId)
          );
        },
        { timing: 100 }
      );

      this.post(
        "/trips/:id/attractions/:attractionId",
        () => new MirageResponse(204),
        { timing: 300 }
      );

      this.post(
        "/trips/:id/attractions/:attractionId/review",
        () => new MirageResponse(204),
        { timing: 300 }
      );

      this.delete(
        "/trips/:id/attractions/:attractionId/review",
        () => new MirageResponse(204),
        { timing: 300 }
      );

      this.put(
        "/trips/:id/attractions/:attractionId/would-visit-again",
        () => new MirageResponse(204),
        { timing: 300 }
      );

      this.delete(
        "/trips/:id/attractions/:attractionId",
        () => new MirageResponse(204),
        { timing: 300 }
      );

      this.get(
        "/continents",
        (schema, request) => {
          const sortDirection = request.queryParams.sd;
          const result = schema.db.continents.sort();
          if (sortDirection == "ASC") {
            return result;
          }
          return result.reverse();
        },
        { timing: 600 }
      );

      this.post(
        "/continents",
        () => {
          const status = options?.saveContinentStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while saving the continent"
              }
            );
          }
          return new MirageResponse(201);
        },
        { timing: 400 }
      );

      this.delete(
        "/continents/:name",
        (schema, request) => {
          const name = request.params.name;

          const element = schema.db.continents.findBy(
            (data) => data.continentName === name
          );
          schema.db.continents.remove(element);
        },
        { timing: 600 }
      );

      this.put(
        "/continents/:name",
        (schema, request) => {
          const status = options?.updateContinentStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the continent"
              }
            );
          }

          const oldName = request.params.name;
          const newName = (
            JSON.parse(request.requestBody) as UpdateContinentRequest
          ).continentName;

          const element = schema.db.continents.findBy(
            (data) => data.continentName === oldName
          );
          schema.db.continents.update(element.id, { continentName: newName });
        },
        { timing: 600 }
      );

      this.get(
        "/countries",
        (schema, request) => {
          const sortDirection = request.queryParams.sd;
          const countryId = request.queryParams.countryId;
          let result = schema.db.countries.sort() as GetCountryResponse[];
          if (sortDirection != "ASC") {
            result = result.toReversed();
          }

          if (countryId) {
            result = result.slice(
              result.findIndex(
                (country) =>
                  country.countryId == (countryId as unknown as number)
              ) + 1
            );
          }
          return result.slice(0, 2);
        },
        { timing: 600 }
      );

      this.post(
        "/countries",
        () => {
          const status = options?.saveCountryStatus;
          if (status && status >= 400) {
            const errorCode =
              options?.saveCountryErrorCode ??
              (status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR");
            return new MirageResponse(
              status,
              {},
              {
                errorCode,
                errorMessage:
                  errorCode === "ISO_CODE_CONFLICT"
                    ? "The given ISO code is not valid as it already exists"
                    : status === 409
                      ? "The given name is not valid as it already exists"
                      : "Something went wrong while saving the country"
              }
            );
          }
          return new MirageResponse(201);
        },
        { timing: 400 }
      );

      this.get(
        "/countries/:id",
        (schema, request) => {
          const id = request.params.id;

          return schema.db.countries.findBy((data) => data.countryId == id);
        },
        { timing: 400 }
      );

      this.delete(
        "/countries/:id",
        (schema, request) => {
          const id = request.params.id;

          const element = schema.db.countries.findBy(
            (data) => data.countryId == id
          );

          schema.db.countries.remove(element);
        },
        { timing: 600 }
      );

      this.put(
        "/countries/:id/details",
        (schema, request) => {
          const status = options?.updateCountryStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the country"
              }
            );
          }

          const id = request.params.id;
          const newName = (
            JSON.parse(request.requestBody) as UpdateRegionDetailResponse
          ).countryName;

          const element = schema.db.countries.findBy((data) => {
            return data.countryId == id;
          });
          schema.db.countries.update(element.id, { countryName: newName });
        },
        { timing: 600 }
      );

      this.put(
        "/countries/:id/continent",
        (schema, request) => {
          const status = options?.updateCountryStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the country"
              }
            );
          }

          const id = request.params.id;
          const newName = (
            JSON.parse(request.requestBody) as UpdateCountryContinentRequest
          ).continentName;

          const element = schema.db.countries.findBy((data) => {
            return data.countryId == id;
          });
          schema.db.countries.update(element.id, { continentName: newName });
        },
        { timing: 600 }
      );

      this.put(
        "/countries/:id/iso-code",
        (schema, request) => {
          const status = options?.updateCountryStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409
                    ? "ISO_CODE_CONFLICT"
                    : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given ISO code is not valid as it already exists"
                    : "Something went wrong while updating the country ISO code"
              }
            );
          }

          const id = request.params.id;
          const newIsoCode = (
            JSON.parse(request.requestBody) as { isoCode: string }
          ).isoCode;

          const element = schema.db.countries.findBy((data) => {
            return data.countryId == id;
          });
          if (element) {
            schema.db.countries.update(element.id, { isoCode: newIsoCode });
          }
        },
        { timing: 600 }
      );

      this.get("/search", (schema, request) => {
        const query = request.queryParams.q;
        const inElement = request.queryParams.i;
        const countryId = request.queryParams.cid;
        const underCountry = schema.db.countries.findBy((data) => {
          return data.countryId == countryId;
        });

        if (inElement == "CONTINENT") {
          const result = schema.db.continents
            .sort()
            .filter((data) => data.continentName.includes(query))
            .map((continent) => {
              return {
                value: continent.continentName,
                id: continent.continentName,
                strategyType: "RANK"
              };
            });

          return { prefix: query, suggestions: result };
        } else if (inElement == "COUNTRY") {
          const result = schema.db.countries
            .sort()
            .filter((data) => data.countryName.includes(query))
            .map((country) => {
              return {
                value: country.countryName,
                id: country.countryId,
                strategyType: "RANK"
              };
            });

          return { prefix: query, suggestions: result };
        } else if (inElement == "REGION") {
          const terms = String(query ?? "")
            .toLowerCase()
            .split(/[\s,]+/)
            .filter(Boolean);
          const matchesTerms = (searchText: string): boolean => {
            let position = 0;
            return terms.every((term) => {
              const matchPosition = searchText.indexOf(term, position);
              position = matchPosition + term.length;
              return matchPosition !== -1;
            });
          };
          const result = schema.db.regions
            .sort()
            .filter((region) => {
              const regionName = region.regionName.toLowerCase();
              if (!terms.length || !regionName.includes(terms[0])) {
                return false;
              }
              const countryName = region.countryName.toLowerCase();
              return (
                matchesTerms(regionName) ||
                (!matchesTerms(countryName) &&
                  matchesTerms(`${regionName} ${countryName}`))
              );
            })
            .filter(
              (region) =>
                underCountry == undefined ||
                region.countryName == underCountry.countryName
            )
            .map((region) => {
              return {
                value: region.regionName,
                id: region.regionId,
                strategyType: "RANK"
              };
            });

          return { prefix: query, suggestions: result };
        } else if (inElement == "CITY") {
          const result = schema.db.cities
            .sort()
            .filter((city) => city.cityName.includes(query))
            .filter(
              (city) =>
                underCountry == undefined ||
                city.countryName == underCountry.countryName
            )
            .map((city) => {
              return {
                value:
                  city.cityName +
                  ", " +
                  city.regionName +
                  ", " +
                  city.countryName,
                id: city.cityId,
                strategyType: "RANK"
              };
            });

          return { prefix: query, suggestions: result };
        } else if (inElement == "ATTRACTION") {
          const result = schema.db.attractions
            .sort()
            .filter((attraction) => attraction.attractionName.includes(query))
            .map((attraction) => {
              return {
                value: attraction.attractionName,
                id: attraction.attractionId,
                strategyType: "RANK"
              };
            });

          return { prefix: query, suggestions: result };
        } else if (inElement == "INFORMATION_PROVIDER") {
          const seen = new Set<string>();
          const result = (schema.db.attractions as { infoFrom?: string }[])
            .filter((attraction) => {
              if (!attraction.infoFrom) return false;
              if (!attraction.infoFrom.includes(query)) return false;
              if (seen.has(attraction.infoFrom)) return false;
              seen.add(attraction.infoFrom);
              return true;
            })
            .map((attraction, index) => {
              return {
                value: attraction.infoFrom as string,
                id: index + 1,
                strategyType: "RANK"
              };
            });

          return { prefix: query, suggestions: result };
        } else if (inElement == "MAIN_ATTRACTION") {
          const result = schema.db.attractions
            .sort()
            .filter((attraction) => attraction.attractionName.includes(query))
            .filter((attraction) =>
              schema.db.attractions.findBy(
                (child) => child.mainAttractionName == attraction.attractionName
              )
            )
            .map((attraction) => {
              return {
                value: attraction.attractionName,
                id: attraction.attractionId,
                strategyType: "RANK"
              };
            });

          return { prefix: query, suggestions: result };
        }
      });

      this.get(
        "/regions",
        (schema, request) => {
          const sortDirection = request.queryParams.sd;
          const regionId = request.queryParams.regionId;
          let result = schema.db.regions.sort() as GetRegionResponse[];
          if (sortDirection != "ASC") {
            result = result.toReversed();
          }

          if (regionId) {
            result = result.slice(
              result.findIndex(
                (region) => region.regionId == (regionId as unknown as number)
              ) + 1
            );
          }
          return result.slice(0, 2);
        },
        { timing: 600 }
      );

      this.post(
        "/regions",
        () => {
          const status = options?.saveRegionStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while saving the region"
              }
            );
          }
          return new MirageResponse(201);
        },
        { timing: 400 }
      );

      this.delete(
        "/regions/:id",
        (schema, request) => {
          const id = request.params.id;

          const element = schema.db.regions.findBy(
            (data) => data.regionId == id
          );

          schema.db.regions.remove(element);
        },
        { timing: 600 }
      );

      this.put(
        "/regions/:id/details",
        (schema, request) => {
          const status = options?.updateRegionStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the region"
              }
            );
          }

          const id = request.params.id;
          const newName = (
            JSON.parse(request.requestBody) as UpdateRegionDetailsRequest
          ).regionName;

          const element = schema.db.regions.findBy((data) => {
            return data.regionId == id;
          });
          schema.db.regions.update(element.id, { regionName: newName });
        },
        { timing: 600 }
      );

      this.put(
        "/regions/:id/country",
        (schema, request) => {
          const status = options?.updateRegionStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the region"
              }
            );
          }

          const id = request.params.id;
          const countryId = (
            JSON.parse(request.requestBody) as UpdateRegionCountryRequest
          ).countryId;
          const newName = schema.db.countries.findBy(
            (data) => data.countryId == countryId
          ).countryName;

          const element = schema.db.regions.findBy((data) => {
            return data.regionId == id;
          });
          schema.db.regions.update(element.id, { countryName: newName });
        },
        { timing: 600 }
      );

      this.get(
        "/regions/:id",
        (schema, request) => {
          const id = request.params.id;

          return schema.db.regions.findBy((data) => data.regionId == id);
        },
        { timing: 400 }
      );

      this.get(
        "/cities",
        (schema, request) => {
          const sortDirection = request.queryParams.sd;
          const cityId = request.queryParams.cityId;
          let result = schema.db.cities.sort() as GetCityResponse[];
          if (sortDirection != "ASC") {
            result = result.toReversed();
          }

          if (cityId) {
            result = result.slice(
              result.findIndex(
                (city) => city.cityId == (cityId as unknown as number)
              ) + 1
            );
          }
          return result.slice(0, 2);
        },
        { timing: 600 }
      );

      this.post(
        "/cities",
        () => {
          const status = options?.saveCityStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while saving the city"
              }
            );
          }
          return new MirageResponse(201);
        },
        { timing: 400 }
      );

      this.delete(
        "/cities/:id",
        (schema, request) => {
          const id = request.params.id;

          const element = schema.db.cities.findBy((data) => data.cityId == id);
          schema.db.cities.remove(element);
        },
        { timing: 600 }
      );

      this.get(
        "/cities/:id",
        (schema, request) => {
          const id = request.params.id;

          return schema.db.cities.findBy((data) => data.cityId == id);
        },
        { timing: 400 }
      );

      this.put(
        "/cities/:id/details",
        (schema, request) => {
          const status = options?.updateCityStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the city"
              }
            );
          }

          const id = request.params.id;
          const newName = (
            JSON.parse(request.requestBody) as UpdateCityDetailsRequest
          ).cityName;

          const element = schema.db.cities.findBy((data) => data.cityId == id);
          schema.db.cities.update(element.id, { cityName: newName });
        },
        { timing: 600 }
      );

      this.put(
        "/cities/:id/region",
        (schema, request) => {
          const status = options?.updateCityStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the city"
              }
            );
          }

          const id = request.params.id;
          const regionId = (
            JSON.parse(request.requestBody) as UpdateCityRegionRequest
          ).regionId;
          const newName = schema.db.regions.findBy(
            (data) => data.regionId == regionId
          ).regionName;

          const element = schema.db.cities.findBy((data) => {
            return data.cityId == id;
          });
          schema.db.cities.update(element.id, { regionName: newName });
        },
        { timing: 600 }
      );

      this.get(
        "/attractions",
        (schema, request) => {
          const sortDirection = request.queryParams.sd;
          const attractionId = request.queryParams.attractionId;
          let result = schema.db.attractions.sort() as GetAttractionResponse[];
          if (sortDirection != "ASC") {
            result = result.toReversed();
          }

          if (attractionId) {
            result = result.slice(
              result.findIndex(
                (attraction) =>
                  attraction.attractionId == (attractionId as unknown as number)
              ) + 1
            );
          }
          return result.slice(0, 2);
        },
        { timing: options?.listAttractionTiming ?? 600 }
      );

      this.post(
        "/attractions",
        () => {
          const status = options?.saveAttractionStatus;
          if (status && status >= 400) {
            const body =
              status === 409
                ? {
                    errorCode: "NAME_CONFLICT",
                    errorMessage:
                      "The given name is not valid as it already exists"
                  }
                : {
                    errorCode: "INTERNAL_SERVER_ERROR",
                    errorMessage:
                      "Something went wrong while saving the attraction"
                  };
            return new MirageResponse(status, {}, body);
          }
          return new MirageResponse(204);
        },
        { timing: 400 }
      );

      this.delete(
        "/attractions/:id",
        (schema, request) => {
          const id = request.params.id;

          const element = schema.db.attractions.findBy(
            (attraction) => attraction.attractionId == id
          );
          schema.db.attractions.remove(element);
        },
        { timing: 600 }
      );

      this.get(
        "/attractions/:id",
        (schema, request) => {
          const id = request.params.id;

          return schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
        },
        { timing: 400 }
      );

      this.put(
        "/attractions/:id/permanently-closed",
        (schema, request) => {
          const id = request.params.id;
          const attraction = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );

          if (!attraction) {
            return new MirageResponse(
              404,
              {},
              {
                errorCode: "OBJECT_NOT_FOUND",
                errorMessage: "Attraction not found"
              }
            );
          }

          const { isPermanentlyClosed } = JSON.parse(
            request.requestBody
          ) as UpdateAttractionPermanentlyClosedRequest;
          const permanentlyClosedAt = isPermanentlyClosed
            ? (attraction.permanentlyClosedAt ?? new Date().toISOString())
            : null;

          schema.db.attractions.update(attraction.id, {
            permanentlyClosedAt
          });

          return new MirageResponse(204);
        },
        { timing: 100 }
      );

      this.put(
        "/attractions/:id/detail",
        (schema, request) => {
          const status = options?.updateAttractionStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the attraction"
              }
            );
          }

          const id = request.params.id;
          const newName = (
            JSON.parse(request.requestBody) as UpdateAttractionDetailRequest
          ).attractionName;
          const newMainAttractionId = (
            JSON.parse(request.requestBody) as UpdateAttractionDetailRequest
          ).mainAttractionId;

          const newMainAttraction =
            newMainAttractionId != undefined
              ? schema.db.attractions.findBy(
                  (data) => data.attractionId == newMainAttractionId
                ).attractionName
              : undefined;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            attractionName: newName,
            mainAttractionName: newMainAttraction
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/destination",
        (schema, request) => {
          const status = options?.updateAttractionStatus;
          if (status && status >= 400) {
            return new MirageResponse(
              status,
              {},
              {
                errorCode:
                  status === 409 ? "NAME_CONFLICT" : "INTERNAL_SERVER_ERROR",
                errorMessage:
                  status === 409
                    ? "The given name is not valid as it already exists"
                    : "Something went wrong while updating the attraction"
              }
            );
          }

          const id = request.params.id;
          const isCountrywide = (
            JSON.parse(
              request.requestBody
            ) as UpdateAttractionDestinationRequest
          ).isCountrywide;
          const newRegionId = (
            JSON.parse(
              request.requestBody
            ) as UpdateAttractionDestinationRequest
          ).regionId;
          const newCityId = (
            JSON.parse(
              request.requestBody
            ) as UpdateAttractionDestinationRequest
          ).cityId;

          let city;
          let region;
          if (newRegionId != undefined) {
            region = schema.db.regions.findBy((data) => {
              return data.regionId == newRegionId;
            });
          } else {
            city = schema.db.cities.findBy((data) => {
              return data.cityId == newCityId;
            });
          }

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            isCountrywide: isCountrywide,
            countryName: region?.countryName ?? city.countryName,
            regionName: region?.regionName ?? city.regionName,
            cityName: city?.cityName ?? ""
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/location",
        (schema, request) => {
          const id = request.params.id;
          const newAddress = (
            JSON.parse(request.requestBody) as UpdateAttractionLocationRequest
          ).attractionAddress;
          const newLocation = (
            JSON.parse(request.requestBody) as UpdateAttractionLocationRequest
          ).attractionLocation;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            attractionAddress: newAddress,
            attractionLocation: newLocation
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/visit",
        (schema, request) => {
          const id = request.params.id;
          const newMustVisit = (
            JSON.parse(request.requestBody) as UpdateAttractionVisitRequest
          ).mustVisit;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            mustVisit: newMustVisit
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/traditional",
        (schema, request) => {
          const id = request.params.id;
          const isTraditional = (
            JSON.parse(
              request.requestBody
            ) as UpdateAttractionTraditionalRequest
          ).isTraditional;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            isTraditional: isTraditional
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/informationProvider",
        (schema, request) => {
          const id = request.params.id;
          const info = JSON.parse(
            request.requestBody
          ) as UpdateAttractionInformationProviderRequest;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            infoFrom: info.infoFrom,
            infoRecorded: info.infoRecorded.substring(0, 10)
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/visitPeriod",
        (schema, request) => {
          const id = request.params.id;
          const visitPeriod = (
            JSON.parse(
              request.requestBody
            ) as UpdateAttractionVisitPeriodRequest
          ).optimalVisitPeriod;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            optimalVisitPeriod: visitPeriod
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/category",
        (schema, request) => {
          const id = request.params.id;
          const category = (
            JSON.parse(request.requestBody) as UpdateAttractionCategoryRequest
          ).attractionCategory;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            attractionCategory: category
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/type",
        (schema, request) => {
          const id = request.params.id;
          const type = (
            JSON.parse(request.requestBody) as UpdateAttractionTypeRequest
          ).attractionType;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            attractionType: type
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/tip",
        (schema, request) => {
          const id = request.params.id;
          const tip = (
            JSON.parse(request.requestBody) as UpdateAttractionTipRequest
          ).tip;

          const element = schema.db.attractions.findBy(
            (data) => data.attractionId == id
          );
          schema.db.attractions.update(element.id, {
            tip: tip
          });
        },
        { timing: 600 }
      );

      this.get(
        "/search/continent/:continentName/attractions",
        (schema, request) => {
          const continentName = request.params.continentName;
          const attractionId = request.queryParams.attractionId;

          const countryNames = schema.db.countries
            .filter((data) => data.continentName == continentName)
            .map((data) => data.countryName);

          let result = schema.db.attractions
            .filter((attraction) =>
              countryNames.includes(attraction.countryName)
            )
            .sort() as GetAttractionResponse[];
          if (attractionId) {
            result = result.slice(
              result.findIndex(
                (attraction) =>
                  attraction.attractionId == (attractionId as unknown as number)
              ) + 1
            );
          }
          return result.slice(0, 2).map((attraction) => ({
            ...attraction,
            visitStatus:
              attractionVisitStatuses[attraction.attractionId!] ?? "NOT_VISITED"
          })) as GetAttractionResponse[];
        },
        { timing: 400 }
      );

      this.get(
        "/search/country/:countryId/attractions",
        (schema, request) => {
          const countryId = Number(request.params.countryId);
          const country = schema.db.countries.findBy(
            (c) => c.countryId === countryId
          );
          const attractionId = request.queryParams.attractionId;
          let result = schema.db.attractions
            .filter((a) => !!country && a.countryName === country.countryName)
            .sort(compareAttractionLocations) as GetAttractionResponse[];
          if (attractionId) {
            result = result.slice(
              result.findIndex(
                (a) => a.attractionId == (attractionId as unknown as number)
              ) + 1
            );
          }
          return result.map((attraction) => ({
            ...attraction,
            visitStatus:
              attractionVisitStatuses[attraction.attractionId!] ?? "NOT_VISITED"
          })) as GetAttractionResponse[];
        },
        { timing: 100 }
      );

      this.get(
        "/search/region/:regionId/attractions",
        (schema, request) => {
          const regionId = Number(request.params.regionId);
          const region = schema.db.regions.findBy(
            (r) => r.regionId === regionId
          );
          const attractionId = request.queryParams.attractionId;
          let result = schema.db.attractions
            .filter((a) => !!region && a.regionName === region.regionName)
            .sort(compareAttractionsByCity) as GetAttractionResponse[];
          if (attractionId) {
            result = result.slice(
              result.findIndex(
                (a) => a.attractionId == (attractionId as unknown as number)
              ) + 1
            );
          }
          return result.map((attraction) => ({
            ...attraction,
            visitStatus:
              attractionVisitStatuses[attraction.attractionId!] ?? "NOT_VISITED"
          })) as GetAttractionResponse[];
        },
        { timing: 100 }
      );

      this.get(
        "/search/city/:cityId/attractions",
        (schema, request) => {
          const cityId = Number(request.params.cityId);
          const city = schema.db.cities.findBy((c) => c.cityId === cityId);
          const attractionId = request.queryParams.attractionId;
          let result = schema.db.attractions
            .filter((a) => !!city && a.cityName === city.cityName)
            .sort() as GetAttractionResponse[];
          if (attractionId) {
            result = result.slice(
              result.findIndex(
                (a) => a.attractionId == (attractionId as unknown as number)
              ) + 1
            );
          }
          return result.map((attraction) => ({
            ...attraction,
            visitStatus:
              attractionVisitStatuses[attraction.attractionId!] ?? "NOT_VISITED"
          })) as GetAttractionResponse[];
        },
        { timing: 100 }
      );

      this.get(
        "/trips/countries/summary",
        () => {
          return { visitedCount: 15, totalCount: 256 };
        },
        { timing: 300 }
      );

      this.get(
        "/trips/countries/visit-summary",
        () => {
          return [
            {
              countryName: "France",
              isoCode: "fr",
              visitedMustVisit: 5,
              unvisitedMustVisit: 0,
              visitedOther: 8,
              unvisitedOther: 4
            },
            {
              countryName: "Germany",
              isoCode: "de",
              visitedMustVisit: 2,
              unvisitedMustVisit: 4,
              visitedOther: 1,
              unvisitedOther: 6
            },
            {
              countryName: "Italy",
              isoCode: "it",
              visitedMustVisit: 0,
              unvisitedMustVisit: 7,
              visitedOther: 0,
              unvisitedOther: 3
            },
            {
              countryName: "Spain",
              isoCode: "es",
              visitedMustVisit: 3,
              unvisitedMustVisit: 1,
              visitedOther: 2,
              unvisitedOther: 5
            },
            {
              countryName: "Portugal",
              isoCode: "pt",
              visitedMustVisit: 0,
              unvisitedMustVisit: 4,
              visitedOther: 0,
              unvisitedOther: 2
            },
            {
              countryName: "Netherlands",
              isoCode: "nl",
              visitedMustVisit: 4,
              unvisitedMustVisit: 0,
              visitedOther: 3,
              unvisitedOther: 1
            },
            {
              countryName: "Belgium",
              isoCode: "be",
              visitedMustVisit: 1,
              unvisitedMustVisit: 2,
              visitedOther: 0,
              unvisitedOther: 4
            },
            {
              countryName: "Greece",
              isoCode: "gr",
              visitedMustVisit: 0,
              unvisitedMustVisit: 6,
              visitedOther: 0,
              unvisitedOther: 1
            },
            {
              countryName: "Norway",
              isoCode: "no",
              visitedMustVisit: 2,
              unvisitedMustVisit: 1,
              visitedOther: 1,
              unvisitedOther: 0
            },
            {
              countryName: "Sweden",
              isoCode: "se",
              visitedMustVisit: 3,
              unvisitedMustVisit: 0,
              visitedOther: 2,
              unvisitedOther: 2
            },
            {
              countryName: "Japan",
              isoCode: "jp",
              visitedMustVisit: 0,
              unvisitedMustVisit: 9,
              visitedOther: 0,
              unvisitedOther: 5
            },
            {
              countryName: "United States",
              isoCode: "us",
              visitedMustVisit: 6,
              unvisitedMustVisit: 8,
              visitedOther: 4,
              unvisitedOther: 12
            },
            {
              countryName: "Brazil",
              isoCode: "br",
              visitedMustVisit: 0,
              unvisitedMustVisit: 5,
              visitedOther: 0,
              unvisitedOther: 3
            },
            {
              countryName: "Australia",
              isoCode: "au",
              visitedMustVisit: 1,
              unvisitedMustVisit: 4,
              visitedOther: 0,
              unvisitedOther: 6
            },
            {
              countryName: "Egypt",
              isoCode: "eg",
              visitedMustVisit: 2,
              unvisitedMustVisit: 0,
              visitedOther: 1,
              unvisitedOther: 1
            }
          ];
        },
        { timing: 300 }
      );
    }
  });

  server.logging = false;
  return server;
}
