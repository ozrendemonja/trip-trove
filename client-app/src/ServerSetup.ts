import {
  createServer,
  Model,
  Request as MirageRequest,
  Response as MirageResponse
} from "miragejs";
import {
  GetAttractionResponse,
  GetAttractionVisitHistoryResponse,
  GetCityResponse,
  GetContinentResponse,
  GetCountryResponse,
  GetRegionResponse,
  GetSearchAttractionResponse,
  GetTripResponse,
  GetVisitHistoryRequest,
  SaveTripRequest,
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
  UpdateCountryDetailsRequest,
  UpdateCountryIsoCodeRequest,
  UpdateRegionCountryRequest,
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

const attractionVisitStatuses: Record<
  number,
  GetSearchAttractionResponse["visitStatus"]
> = {
  0: "VISITED_WANT_RETURN",
  2: "VISITED_DONE"
};

type AttractionResponseWithClosure = Omit<
  GetAttractionResponse,
  "permanentlyClosedAt"
> & {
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

const afterAttraction = (
  items: GetAttractionResponse[],
  request: MirageRequest
): GetAttractionResponse[] => {
  const { attractionId } = request.queryParams;
  if (!attractionId) return items;
  const index = items.findIndex(
    (item) => item.attractionId === Number(attractionId)
  );
  return items.slice(index + 1);
};

const withVisitStatus = (
  item: GetAttractionResponse
): GetSearchAttractionResponse => {
  if (item.attractionId == null) throw new Error("Missing attraction ID");
  return {
    ...item,
    visitStatus: attractionVisitStatuses[item.attractionId] ?? "NOT_VISITED"
  };
};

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
    // Without an explicit empty factory registry Mirage loses the model keys.
    factories: {},
    models: {
      continent: Model.extend<GetContinentResponse>({}),
      country: Model.extend<GetCountryResponse>({}),
      region: Model.extend<GetRegionResponse>({}),
      city: Model.extend<GetCityResponse>({}),
      attraction: Model.extend<AttractionResponseWithClosure>({}),
      bucketListItem: Model.extend<Omit<BucketListItem, "id">>({
        name: "",
        completedOn: null,
        wouldRepeat: null,
        cityId: null,
        cityName: null,
        regionId: null,
        regionName: null,
        description: null,
        tripId: null,
        tripName: null,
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
        id: "1",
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
        id: "2",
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
        const attraction = server.schema.findBy("attraction", {
          attractionId: options.permanentlyClosedAttractionId
        });
        attraction?.update({ permanentlyClosedAt: "2026-07-31T00:00:00.000Z" });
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
          const trip = schema.findBy("trip", {
            tripId: Number(request.params.id)
          });
          return trip?.attrs ?? new MirageResponse(404);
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

          const body: SaveTripRequest = JSON.parse(request.requestBody);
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
          return new MirageResponse(201);
        },
        { timing: 400 }
      );

      this.delete(
        "/trips/:id",
        (schema, request) => {
          const trip = schema.findBy("trip", {
            tripId: Number(request.params.id)
          });
          trip?.destroy();
          return new MirageResponse(204);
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

          const body: UpdateTripNameRequest = JSON.parse(request.requestBody);
          const trip = schema.findBy("trip", {
            tripId: Number(request.params.id)
          });
          if (!trip) return new MirageResponse(404);
          trip.update({ tripName: body.tripName });
          return new MirageResponse(204);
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

          const body: UpdateTripRangeRequest = JSON.parse(request.requestBody);
          const trip = schema.findBy("trip", {
            tripId: Number(request.params.id)
          });
          if (!trip) return new MirageResponse(404);
          trip.update({ fromDate: body.fromDate, toDate: body.toDate });
          return new MirageResponse(204);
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
          const continent = schema.findBy("continent", {
            continentName: request.params.name
          });
          if (!continent) return new MirageResponse(404);
          continent.destroy();
          return new MirageResponse(204);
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

          const { continentName }: UpdateContinentRequest = JSON.parse(
            request.requestBody
          );
          const continent = schema.findBy("continent", {
            continentName: request.params.name
          });
          if (!continent) return new MirageResponse(404);
          continent.update({ continentName });
          return new MirageResponse(204);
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
                (country) => country.countryId === Number(countryId)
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
          const country = schema.findBy("country", {
            countryId: Number(request.params.id)
          });
          return country?.attrs ?? new MirageResponse(404);
        },
        { timing: 400 }
      );

      this.delete(
        "/countries/:id",
        (schema, request) => {
          const country = schema.findBy("country", {
            countryId: Number(request.params.id)
          });
          if (!country) return new MirageResponse(404);
          country.destroy();
          return new MirageResponse(204);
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

          const { countryName }: UpdateCountryDetailsRequest = JSON.parse(
            request.requestBody
          );
          const country = schema.findBy("country", {
            countryId: Number(request.params.id)
          });
          if (!country) return new MirageResponse(404);
          country.update({ countryName });
          return new MirageResponse(204);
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

          const { continentName }: UpdateCountryContinentRequest = JSON.parse(
            request.requestBody
          );
          const country = schema.findBy("country", {
            countryId: Number(request.params.id)
          });
          if (!country) return new MirageResponse(404);
          country.update({ continentName });
          return new MirageResponse(204);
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

          const { isoCode }: UpdateCountryIsoCodeRequest = JSON.parse(
            request.requestBody
          );
          const country = schema.findBy("country", {
            countryId: Number(request.params.id)
          });
          if (!country) return new MirageResponse(404);
          country.update({ isoCode });
          return new MirageResponse(204);
        },
        { timing: 600 }
      );

      this.get("/search", (schema, request) => {
        const query = request.queryParams.q;
        const inElement = request.queryParams.i;
        const countryId = request.queryParams.cid;
        if (typeof query !== "string") return new MirageResponse(400);
        const underCountry =
          typeof countryId === "string"
            ? schema.findBy("country", { countryId: Number(countryId) })
            : null;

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
          const terms = query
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
              schema.findBy("attraction", {
                mainAttractionName: attraction.attractionName
              })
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
        return new MirageResponse(400);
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
                (region) => region.regionId === Number(regionId)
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
          const region = schema.findBy("region", {
            regionId: Number(request.params.id)
          });
          if (!region) return new MirageResponse(404);
          region.destroy();
          return new MirageResponse(204);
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

          const { regionName }: UpdateRegionDetailsRequest = JSON.parse(
            request.requestBody
          );
          const region = schema.findBy("region", {
            regionId: Number(request.params.id)
          });
          if (!region) return new MirageResponse(404);
          region.update({ regionName });
          return new MirageResponse(204);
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

          const { countryId }: UpdateRegionCountryRequest = JSON.parse(
            request.requestBody
          );
          const country = schema.findBy("country", { countryId });
          const region = schema.findBy("region", {
            regionId: Number(request.params.id)
          });
          if (!country || !region) return new MirageResponse(404);
          region.update({ countryName: country.countryName });
          return new MirageResponse(204);
        },
        { timing: 600 }
      );

      this.get(
        "/regions/:id",
        (schema, request) => {
          const region = schema.findBy("region", {
            regionId: Number(request.params.id)
          });
          return region?.attrs ?? new MirageResponse(404);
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
              result.findIndex((city) => city.cityId === Number(cityId)) + 1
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
          const city = schema.findBy("city", {
            cityId: Number(request.params.id)
          });
          if (!city) return new MirageResponse(404);
          city.destroy();
          return new MirageResponse(204);
        },
        { timing: 600 }
      );

      this.get(
        "/cities/:id",
        (schema, request) => {
          const city = schema.findBy("city", {
            cityId: Number(request.params.id)
          });
          return city?.attrs ?? new MirageResponse(404);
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

          const { cityName }: UpdateCityDetailsRequest = JSON.parse(
            request.requestBody
          );
          const city = schema.findBy("city", {
            cityId: Number(request.params.id)
          });
          if (!city) return new MirageResponse(404);
          city.update({ cityName });
          return new MirageResponse(204);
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

          const { regionId }: UpdateCityRegionRequest = JSON.parse(
            request.requestBody
          );
          const region = schema.findBy("region", { regionId });
          const city = schema.findBy("city", {
            cityId: Number(request.params.id)
          });
          if (!city || !region) return new MirageResponse(404);
          city.update({ regionName: region.regionName });
          return new MirageResponse(204);
        },
        { timing: 600 }
      );

      this.get(
        "/attractions",
        (schema, request) => {
          const sortDirection = request.queryParams.sd;
          let result: GetAttractionResponse[] = schema.db.attractions.sort();
          if (sortDirection != "ASC") {
            result = result.toReversed();
          }
          return afterAttraction(result, request).slice(0, 2);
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
          const attraction = schema.findBy("attraction", {
            attractionId: Number(request.params.id)
          });
          if (!attraction) return new MirageResponse(404);
          attraction.destroy();
          return new MirageResponse(204);
        },
        { timing: 600 }
      );

      this.get(
        "/attractions/:id",
        (schema, request) => {
          const attraction = schema.findBy("attraction", {
            attractionId: Number(request.params.id)
          });
          return attraction?.attrs ?? new MirageResponse(404);
        },
        { timing: 400 }
      );

      this.put(
        "/attractions/:id/permanently-closed",
        (schema, request) => {
          const attraction = schema.findBy("attraction", {
            attractionId: Number(request.params.id)
          });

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

          attraction.update({ permanentlyClosedAt });

          return new MirageResponse(204);
        },
        { timing: 100 }
      );

      const updateAttraction = (
        id: string,
        changes: Partial<GetAttractionResponse>
      ): MirageResponse => {
        const attraction = this.schema.findBy("attraction", {
          attractionId: Number(id)
        });
        if (!attraction) return new MirageResponse(404);
        attraction.update(changes);
        return new MirageResponse(204);
      };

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

          const {
            attractionName,
            mainAttractionId
          }: UpdateAttractionDetailRequest = JSON.parse(request.requestBody);
          const mainAttraction =
            mainAttractionId == null
              ? null
              : schema.findBy("attraction", { attractionId: mainAttractionId });
          if (mainAttractionId != null && !mainAttraction)
            return new MirageResponse(404);

          return updateAttraction(request.params.id, {
            attractionName,
            mainAttractionName: mainAttraction?.attractionName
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

          const {
            isCountrywide,
            regionId,
            cityId
          }: UpdateAttractionDestinationRequest = JSON.parse(
            request.requestBody
          );
          const city =
            regionId == null && cityId != null
              ? schema.findBy("city", { cityId })
              : null;
          const destination =
            regionId == null ? city : schema.findBy("region", { regionId });
          if (!destination) return new MirageResponse(404);

          return updateAttraction(request.params.id, {
            isCountrywide,
            countryName: destination.countryName,
            regionName: destination.regionName,
            cityName: city?.cityName ?? ""
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/location",
        (_schema, request) => {
          const {
            attractionAddress,
            attractionLocation
          }: UpdateAttractionLocationRequest = JSON.parse(request.requestBody);
          return updateAttraction(request.params.id, {
            attractionAddress,
            attractionLocation
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/visit",
        (_schema, request) => {
          const { mustVisit }: UpdateAttractionVisitRequest = JSON.parse(
            request.requestBody
          );
          return updateAttraction(request.params.id, { mustVisit });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/traditional",
        (_schema, request) => {
          const { isTraditional }: UpdateAttractionTraditionalRequest =
            JSON.parse(request.requestBody);
          return updateAttraction(request.params.id, { isTraditional });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/informationProvider",
        (_schema, request) => {
          const {
            infoFrom,
            infoRecorded
          }: UpdateAttractionInformationProviderRequest = JSON.parse(
            request.requestBody
          );
          return updateAttraction(request.params.id, {
            infoFrom,
            infoRecorded: infoRecorded.substring(0, 10)
          });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/visitPeriod",
        (_schema, request) => {
          const { optimalVisitPeriod }: UpdateAttractionVisitPeriodRequest =
            JSON.parse(request.requestBody);
          return updateAttraction(request.params.id, { optimalVisitPeriod });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/category",
        (_schema, request) => {
          const { attractionCategory }: UpdateAttractionCategoryRequest =
            JSON.parse(request.requestBody);
          return updateAttraction(request.params.id, { attractionCategory });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/type",
        (_schema, request) => {
          const { attractionType }: UpdateAttractionTypeRequest = JSON.parse(
            request.requestBody
          );
          return updateAttraction(request.params.id, { attractionType });
        },
        { timing: 600 }
      );

      this.put(
        "/attractions/:id/tip",
        (_schema, request) => {
          const { tip }: UpdateAttractionTipRequest = JSON.parse(
            request.requestBody
          );
          return updateAttraction(request.params.id, { tip });
        },
        { timing: 600 }
      );

      this.get(
        "/search/continent/:continentName/attractions",
        (schema, request) => {
          const continentName = request.params.continentName;
          const countryNames = schema.db.countries
            .filter((data) => data.continentName == continentName)
            .map((data) => data.countryName);

          const result = schema.db.attractions
            .filter((attraction) =>
              countryNames.includes(attraction.countryName)
            )
            .sort();
          return afterAttraction(result, request)
            .slice(0, 2)
            .map(withVisitStatus);
        },
        { timing: 400 }
      );

      this.get(
        "/search/country/:countryId/attractions",
        (schema, request) => {
          const countryId = Number(request.params.countryId);
          const country = schema.findBy("country", { countryId });
          const result = schema.db.attractions
            .filter((a) => !!country && a.countryName === country.countryName)
            .sort(compareAttractionLocations);
          return afterAttraction(result, request).map(withVisitStatus);
        },
        { timing: 100 }
      );

      this.get(
        "/search/region/:regionId/attractions",
        (schema, request) => {
          const regionId = Number(request.params.regionId);
          const region = schema.findBy("region", { regionId });
          const result = schema.db.attractions
            .filter((a) => !!region && a.regionName === region.regionName)
            .sort(compareAttractionsByCity);
          return afterAttraction(result, request).map(withVisitStatus);
        },
        { timing: 100 }
      );

      this.get(
        "/search/city/:cityId/attractions",
        (schema, request) => {
          const cityId = Number(request.params.cityId);
          const city = schema.findBy("city", { cityId });
          const result = schema.db.attractions
            .filter((a) => !!city && a.cityName === city.cityName)
            .sort();
          return afterAttraction(result, request).map(withVisitStatus);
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
