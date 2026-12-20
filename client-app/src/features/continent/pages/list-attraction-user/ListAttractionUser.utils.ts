import { SetURLSearchParams } from "react-router";
import {
  Attraction,
  AttractionFilter,
  AttractionVisitStatus,
  LastReadAttraction
} from "../../domain/Attraction.types";
import {
  getAttractionById,
  getCityById,
  getCountryById,
  getPagedAttractionsByCityId,
  getPagedAttractionsByContinentName,
  getPagedAttractionsByCountryId,
  getPagedAttractionsByMainAttractionId,
  getPagedAttractionsByRegionId,
  getRegionById
} from "../../infra/ManagerApi";
import {
  AttractionRow,
  ListAttractionPageInfo
} from "../list-attraction/ListAttraction.types";

const visitStatusRank = (row: AttractionRow | null): number => {
  if (!row) {
    return 4;
  }
  if (row.permanentlyClosedAt) {
    return 3;
  }
  switch (row.visitStatus) {
    case AttractionVisitStatus.VISITED_WANT_RETURN:
      return 1;
    case AttractionVisitStatus.VISITED_DONE:
      return 2;
    default:
      return 0;
  }
};

// Stable sorting preserves the backend's location order within each status.
export const sortAttractionRows = (items: AttractionRow[]): AttractionRow[] =>
  [...items].sort((a, b) => visitStatusRank(a) - visitStatusRank(b));

export const stringToBoolean = (str: string | null): boolean | undefined => {
  return str !== null ? str.toLowerCase() === "true" : undefined;
};

export const toggleQueryParam = (
  parameter: string,
  value: string,
  searchParams: URLSearchParams,
  setSearchParams: SetURLSearchParams
) => {
  if (searchParams.has(parameter) && searchParams.get(parameter) === value) {
    searchParams.delete(parameter);
  } else {
    searchParams.set(parameter, value);
  }
  setSearchParams(searchParams);
};

const numericId = (value: string | number): number => {
  const id = Number(value);
  if (!String(value).trim() || !Number.isSafeInteger(id) || id < 0) {
    throw new Error("Invalid attraction search identifier");
  }
  return id;
};

const searchesById = {
  country: { page: getPagedAttractionsByCountryId, details: getCountryById },
  region: { page: getPagedAttractionsByRegionId, details: getRegionById },
  city: { page: getPagedAttractionsByCityId, details: getCityById },
  attraction: {
    page: getPagedAttractionsByMainAttractionId,
    details: getAttractionById
  }
};

const searchScope = (
  scope?: string
): keyof typeof searchesById | "continent" => {
  switch (scope) {
    case "continent":
    case "country":
    case "region":
    case "city":
      return scope;
    default:
      return "attraction";
  }
};

export const createGetPagedAttractions =
  (whereToSearch?: string) =>
  (
    id: string | number,
    after?: LastReadAttraction,
    filters?: AttractionFilter
  ): Promise<Attraction[]> => {
    const scope = searchScope(whereToSearch);
    return scope === "continent"
      ? getPagedAttractionsByContinentName(String(id), after, filters)
      : searchesById[scope].page(numericId(id), after, filters);
  };

export const createGetPageInfoById =
  (whereToSearch?: string) =>
  async (id: number | string): Promise<ListAttractionPageInfo> => {
    const scope = searchScope(whereToSearch);
    if (scope === "continent") return { name: String(id), under: "" };

    const item = await searchesById[scope].details(numericId(id));
    if ("destination" in item) {
      return { name: item.name.name, under: item.destination.countryName };
    }
    return {
      name: item.name,
      under: "inCountry" in item ? item.inCountry : ""
    };
  };
