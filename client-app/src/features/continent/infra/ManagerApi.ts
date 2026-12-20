import {
  client,
  DateSpanDto,
  deleteAttraction,
  deleteCity,
  deleteContinent,
  deleteCountry,
  deleteRegion,
  getAllCities,
  getAllContinents,
  getAllCountries,
  getAllRegions,
  getAttraction,
  getAttractions1,
  getCity,
  getCityAttractions,
  GetCityResponse,
  getContinentAttractions,
  getCountry,
  getCountryAttractions,
  GetCountryResponse,
  GetAttractionResponse,
  getMainAttractionAttractions,
  getRegion,
  getRegionAttractions,
  getCountriesSummary,
  getCountryVisitSummaries as getCountryVisitSummariesApi,
  GetSearchAttractionResponse,
  GetSearchedElementsData,
  GetSearchedElementsResponses,
  saveAttraction,
  saveCity,
  saveContinent,
  saveCountry,
  saveRegion,
  updateAttractionCategory,
  UpdateAttractionCategoryRequest,
  updateAttractionDestination,
  updateAttractionDetail,
  updateAttractionInformationProvider,
  updateAttractionLocation,
  updateAttractionPermanentlyClosed,
  updateAttractionTip,
  updateAttractionTraditional,
  updateAttractionType,
  UpdateAttractionTypeRequest,
  updateAttractionVisit,
  updateAttractionVisitPeriod,
  updateCityDetail,
  updateCityRegion,
  updateContinent,
  updateCountryContinent,
  updateCountryDetail,
  updateCountryIsoCode,
  updateRegionCountry,
  updateRegionDetail
} from "../../../clients/manager";
import {
  Attraction,
  AttractionAddress,
  AttractionFilter,
  AttractionType,
  CategoryType,
  LastReadAttraction,
  mapCategory,
  mapType,
  SaveAttraction,
  toAttractionVisitStatus
} from "../domain/Attraction.types";
import { City, LastReadCity } from "../domain/City.types";
import { Continent, OrderOptions } from "../domain/Continent.types";
import { Country, LastReadCountry } from "../domain/Country.types.";
import { LastReadRegion, Region } from "../domain/Region.types";
import { Suggestion } from "../domain/Suggestion.types.";

export const getContinents = async (
  orderBy?: OrderOptions
): Promise<Continent[]> => {
  const { data, error } = await getAllContinents({
    headers: {
      "x-api-version": "1"
    },
    query: {
      sd: orderBy
    }
  });

  if (error) {
    throw new Error("Error while getting data", error);
  }
  if (!data || data?.find((continent) => !continent.continentName)) {
    throw new Error("Invalid continent name");
  }

  return data.map((continent) => {
    return { name: continent.continentName! };
  });
};

export const deleteContinentWithName = async (name: string): Promise<void> => {
  const { error } = await deleteContinent({
    path: {
      name: name
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while deleting continent", error);
  }
};

export const saveNewContinent = async (name: string): Promise<void> => {
  const { error } = await saveContinent({
    body: {
      continentName: name
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while saving continent", { cause: error });
  }
};

export const changeContinentName = async (
  oldName: string,
  newName: string
): Promise<void> => {
  const { error } = await updateContinent({
    body: {
      continentName: newName
    },
    path: {
      name: oldName
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating continent", { cause: error });
  }
};

export const saveNewCountry = async (
  name: string,
  continentName: string,
  isoCode: string
): Promise<void> => {
  const { error } = await saveCountry({
    body: {
      countryName: name,
      continentName: continentName,
      isoCode: isoCode
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while saving country", { cause: error });
  }
};

export const getCountries = async (
  lastReadCountry?: LastReadCountry,
  orderBy?: OrderOptions
): Promise<Country[]> => {
  const { data, error } = await getAllCountries({
    headers: {
      "x-api-version": "1"
    },
    query: {
      sd: orderBy,
      countryId: lastReadCountry?.id,
      updatedOn: lastReadCountry?.updatedOn
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  if (!data) {
    throw new Error("Invalid countries data");
  }

  return data.map((country) => toCountry(country, "Invalid countries data"));
};

export const getCountryById = async (id: number): Promise<Country> => {
  const { data, error } = await getCountry({
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while getting country", error);
  }

  return toCountry(data, "Invalid country data");
};

const toCountry = (
  data: GetCountryResponse | undefined,
  errorMessage: string
): Country => {
  if (
    !data ||
    data.countryId == null ||
    !data.continentName ||
    !data.countryName ||
    !data.changedOn
  ) {
    throw new Error(errorMessage);
  }

  return {
    id: data.countryId,
    name: data.countryName,
    isoCode: data.isoCode ?? "",
    inContinent: data.continentName,
    updatedOn: data.changedOn
  };
};

export const deleteCountryWithId = async (id: number): Promise<void> => {
  const { error } = await deleteCountry({
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while deleting country", error);
  }
};

export const changeCountryDetails = async (
  id: string,
  newName: string
): Promise<void> => {
  const { error } = await updateCountryDetail({
    body: {
      countryName: newName
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating country details", { cause: error });
  }
};

export const changeCountryContinent = async (
  id: string,
  newContinentName: string
): Promise<void> => {
  const { error } = await updateCountryContinent({
    body: {
      continentName: newContinentName
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating country countinent", {
      cause: error
    });
  }
};

export const changeCountryIsoCode = async (
  id: string,
  newIsoCode: string
): Promise<void> => {
  const { error } = await updateCountryIsoCode({
    body: {
      isoCode: newIsoCode
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating country ISO code", { cause: error });
  }
};

type SearchQuery = GetSearchedElementsData["query"];

// Spring binds the query parameter by enum name, not by its JSON spelling.
const search = async (
  query: Omit<SearchQuery, "i"> & { i: Uppercase<SearchQuery["i"]> },
  errorMessage: string
): Promise<Suggestion[]> => {
  const { data, error } = await client.get<GetSearchedElementsResponses>({
    url: "/search",
    query,
    headers: { "x-api-version": "1" }
  });

  if (error || !data) {
    throw new Error(errorMessage, { cause: error });
  }

  return (data.suggestions ?? []).map(({ value, id }) => {
    if (value == null || id == null) {
      throw new Error("Invalid search suggestion");
    }
    return { value, id };
  });
};

export const searchCountry = (query: string): Promise<Suggestion[]> =>
  search({ q: query, i: "COUNTRY" }, "Error while searching for country");

export const getRegions = async (
  lastReadRegion?: LastReadRegion,
  orderBy?: OrderOptions
): Promise<Region[]> => {
  const { data, error } = await getAllRegions({
    headers: {
      "x-api-version": "1"
    },
    query: {
      sd: orderBy,
      regionId: lastReadRegion?.id,
      updatedOn: lastReadRegion?.updatedOn
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  if (
    !data ||
    data?.find((region) => !region.regionName || !region.countryName)
  ) {
    throw new Error("Invalid regions data");
  }

  return data.map((region) => {
    return {
      id: region.regionId!,
      name: region.regionName!,
      inCountry: region.countryName!,
      updatedOn: region.changedOn!
    };
  });
};

export const deleteRegionWithId = async (id: number): Promise<void> => {
  const { error } = await deleteRegion({
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while deleting region", error);
  }
};

export const saveNewRegion = async (
  name: string,
  countryId: number
): Promise<void> => {
  const { error } = await saveRegion({
    body: {
      countryId: countryId,
      regionName: name
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while saving region", { cause: error });
  }
};

export const changeRegionDetails = async (
  id: string,
  newName: string
): Promise<void> => {
  const { error } = await updateRegionDetail({
    body: {
      regionName: newName
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating region details", { cause: error });
  }
};

export const changeRegionCountry = async (
  id: string,
  countryId: number
): Promise<void> => {
  const { error } = await updateRegionCountry({
    body: {
      countryId: countryId
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating region country", { cause: error });
  }
};

export const searchRegion = (
  query: string,
  countryId?: number
): Promise<Suggestion[]> =>
  search(
    { q: query, i: "REGION", cid: countryId },
    "Error while searching for region"
  );

export const getRegionById = async (id: number): Promise<Region> => {
  const { data, error } = await getRegion({
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while getting region", error);
  }

  if (
    !data ||
    data.regionId == undefined ||
    !data.regionName ||
    !data.countryName ||
    !data.changedOn
  ) {
    throw new Error("Invalid region data");
  }

  return {
    id: data.regionId,
    name: data.regionName!,
    inCountry: data.countryName!,
    updatedOn: data.changedOn
  };
};

export const getCities = async (
  lastReadCity?: LastReadCity,
  orderBy?: OrderOptions
): Promise<City[]> => {
  const { data, error } = await getAllCities({
    headers: {
      "x-api-version": "1"
    },
    query: {
      sd: orderBy,
      cityId: lastReadCity?.id,
      updatedOn: lastReadCity?.updatedOn
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  if (!data) {
    throw new Error("Invalid city data");
  }

  return data.map(toCity);
};

export const deleteCityWithId = async (id: number): Promise<void> => {
  const { error } = await deleteCity({
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while deleting city", error);
  }
};

export const saveNewCity = async (
  name: string,
  regionId: number
): Promise<void> => {
  const { error } = await saveCity({
    body: {
      regionId: regionId,
      cityName: name
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while saving city", { cause: error });
  }
};

export const getCityById = async (id: number): Promise<City> => {
  const { data, error } = await getCity({
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while getting city", error);
  }

  return toCity(data);
};

const toCity = (data: GetCityResponse | undefined): City => {
  if (
    !data ||
    data.cityId == undefined ||
    !data.cityName ||
    !data.regionName ||
    !data.countryName ||
    !data.changedOn
  ) {
    throw new Error("Invalid city data");
  }

  return {
    id: data.cityId,
    name: data.cityName,
    inRegion: data.regionName,
    inCountry: data.countryName,
    updatedOn: data.changedOn
  };
};

export const searchCity = (
  query: string,
  countryId?: number
): Promise<Suggestion[]> =>
  search(
    { q: query, i: "CITY", cid: countryId },
    "Error while searching for city"
  );

export const changeCityDetails = async (
  id: string,
  newName: string
): Promise<void> => {
  const { error } = await updateCityDetail({
    body: {
      cityName: newName
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating city details", { cause: error });
  }
};

export const changeCityRegion = async (
  id: string,
  regionId: number
): Promise<void> => {
  const { error } = await updateCityRegion({
    body: {
      regionId: regionId
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating city region", { cause: error });
  }
};

export const getPagedAttractions = async (
  lastReadAttraction?: LastReadAttraction,
  orderBy?: OrderOptions
): Promise<Attraction[]> => {
  const { data, error } = await getAttractions1({
    headers: {
      "x-api-version": "1"
    },
    query: {
      sd: orderBy,
      attractionId: lastReadAttraction?.id,
      updatedOn: lastReadAttraction?.updatedOn
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  return toAttractionPage(data);
};

const toAttractionPage = (
  data: GetSearchAttractionResponse[] | undefined
): Attraction[] => {
  if (!data) {
    throw new Error("Invalid attraction data");
  }

  return data.map((item) => {
    if (
      item.isCountrywide == null ||
      item.mustVisit == null ||
      item.isTraditional == null
    ) {
      throw new Error("Invalid attraction data");
    }
    const attraction = toAttraction(item);
    if ("visitStatus" in item) {
      attraction.visitStatus = toAttractionVisitStatus(item.visitStatus);
    }
    return attraction;
  });
};

export const setAttractionPermanentlyClosed = async (
  id: number,
  isPermanentlyClosed: boolean
): Promise<void> => {
  const { error } = await updateAttractionPermanentlyClosed({
    body: { isPermanentlyClosed },
    headers: {
      "x-api-version": "1"
    },
    path: {
      id: id.toString()
    }
  });

  if (error) {
    throw new Error("Error while updating attraction closure status", error);
  }
};

export const deleteAttractionWithId = async (id: number): Promise<void> => {
  const { error } = await deleteAttraction({
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while deleting attraction", error);
  }
};

export const saveNewAttraction = async (
  attraction: SaveAttraction
): Promise<void> => {
  const optimalVisitPeriod = attraction.optimalVisitPeriod
    ? { ...attraction.optimalVisitPeriod }
    : undefined;
  const attractionLocation = attraction.attractionLocation
    ? { ...attraction.attractionLocation }
    : undefined;

  const { error } = await saveAttraction({
    body: {
      ...attraction,
      attractionCategory: mapCategory[attraction.attractionCategory],
      attractionType: mapType[attraction.attractionType],
      attractionLocation,
      optimalVisitPeriod
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while saving attraction", { cause: error });
  }
};

export const searchAttraction = (query: string): Promise<Suggestion[]> =>
  search({ q: query, i: "ATTRACTION" }, "Error while searching for attraction");

export const searchInformationProvider = (
  query: string
): Promise<Suggestion[]> =>
  search(
    { q: query, i: "INFORMATION_PROVIDER" },
    "Error while searching for information provider"
  );

export const getAttractionById = async (
  id: number,
  signal?: AbortSignal
): Promise<Attraction> => {
  const { data, error } = await getAttraction({
    path: {
      id: id
    },
    signal,
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while getting attraction", error);
  }
  return toAttraction(data);
};

const toAttraction = (data: GetAttractionResponse | undefined): Attraction => {
  if (
    !data ||
    data.attractionId == undefined ||
    !data.countryName ||
    !data.attractionName ||
    !data.regionName ||
    !data.attractionCategory ||
    !data.attractionType ||
    !data.infoFrom ||
    !data.infoRecorded ||
    !data.changedOn
  ) {
    throw new Error("Invalid attraction data");
  }

  let location: AttractionAddress["location"];
  if (data.attractionLocation) {
    const { latitude, longitude } = data.attractionLocation;
    if (latitude == null || longitude == null) {
      throw new Error("Invalid attraction data");
    }
    location = { latitude, longitude };
  }

  let optimalVisitPeriod: Attraction["optimalVisitPeriod"];
  if (data.optimalVisitPeriod) {
    const { fromDate, toDate } = data.optimalVisitPeriod;
    if (!fromDate || !toDate) {
      throw new Error("Invalid attraction data");
    }
    optimalVisitPeriod = { fromDate, toDate };
  }

  return {
    id: data.attractionId,
    name: {
      name: data.attractionName,
      mainAttractionName: data.mainAttractionName
    },
    destination: {
      countryName: data.countryName,
      isCountrywide: data.isCountrywide || false,
      regionName: data.regionName,
      cityName: data.cityName
    },
    address: {
      streetAddress: data.attractionAddress,
      location
    },
    category: CategoryType[data.attractionCategory],
    type: AttractionType[data.attractionType],
    mustVisit: data.mustVisit || false,
    isTraditional: data.isTraditional || false,
    tip: data.tip,
    infoFrom: {
      source: data.infoFrom,
      recorded: data.infoRecorded
    },
    optimalVisitPeriod,
    permanentlyClosedAt: data.permanentlyClosedAt ?? undefined,
    updatedOn: data.changedOn
  };
};

export const changeAttractionDetails = async (
  id: string,
  attractionName: string,
  mainAttractionId: number | undefined
): Promise<void> => {
  const { error } = await updateAttractionDetail({
    body: {
      attractionName: attractionName,
      mainAttractionId: mainAttractionId
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction details", {
      cause: error
    });
  }
};

export const changeAttractionDestination = async (
  id: string,
  isCountrywide: boolean,
  regionId?: number,
  cityId?: number
): Promise<void> => {
  const { error } = await updateAttractionDestination({
    body: {
      isCountrywide: isCountrywide,
      regionId: regionId,
      cityId: cityId
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction details", {
      cause: error
    });
  }
};

export const changeAttractionAddress = async (
  id: string,
  attractionAddress: AttractionAddress
): Promise<void> => {
  const { error } = await updateAttractionLocation({
    body: {
      attractionAddress: attractionAddress?.streetAddress,
      attractionLocation: attractionAddress?.location
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction address", error);
  }
};

export const changeAttractionMustVisit = async (
  id: string,
  mustVisit: boolean
): Promise<void> => {
  const { error } = await updateAttractionVisit({
    body: {
      mustVisit: mustVisit
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction must visit", error);
  }
};

export const changeAttractionTraditional = async (
  id: string,
  isTraditional: boolean
): Promise<void> => {
  const { error } = await updateAttractionTraditional({
    body: {
      isTraditional: isTraditional
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction is traditional", error);
  }
};

export const changeAttractionInfoFrom = async (
  id: string,
  infoFrom: string,
  infoRecorded: string
): Promise<void> => {
  const { error } = await updateAttractionInformationProvider({
    body: {
      infoFrom: infoFrom,
      infoRecorded: infoRecorded
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction is traditional", error);
  }
};

export const changeAttractionVisitPeriod = async (
  id: string,
  visitPeriod?: DateSpanDto
): Promise<void> => {
  const { error } = await updateAttractionVisitPeriod({
    body: {
      optimalVisitPeriod: visitPeriod
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction visit period", error);
  }
};

export const changeAttractionTip = async (
  id: string,
  tip?: string
): Promise<void> => {
  const { error } = await updateAttractionTip({
    body: {
      tip: tip
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction tip", error);
  }
};

export const changeAttractionCategory = async (
  id: string,
  category: UpdateAttractionCategoryRequest["attractionCategory"]
): Promise<void> => {
  const { error } = await updateAttractionCategory({
    body: {
      attractionCategory: category
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error(
      error.errorMessage ?? "The attraction category wasn't saved.",
      {
        cause: error
      }
    );
  }
};

export const changeAttractionType = async (
  id: string,
  type: UpdateAttractionTypeRequest["attractionType"]
): Promise<void> => {
  const { error } = await updateAttractionType({
    body: {
      attractionType: type
    },
    path: {
      id: id
    },
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while updating attraction type", error);
  }
};

export const searchMainAttraction = (query: string): Promise<Suggestion[]> =>
  search(
    { q: query, i: "MAIN_ATTRACTION" },
    "Error while searching for attraction"
  );

export const searchContinent = (query: string): Promise<Suggestion[]> =>
  search({ q: query, i: "CONTINENT" }, "Error while searching for continent");

export const getPagedAttractionsByContinentName = async (
  name: string,
  lastReadAttraction?: LastReadAttraction,
  filters?: AttractionFilter
): Promise<Attraction[]> => {
  const { data, error } = await getContinentAttractions({
    headers: {
      "x-api-version": "1"
    },
    path: {
      name: name
    },
    query: {
      attractionId: lastReadAttraction?.id,
      updatedOn: lastReadAttraction?.updatedOn,
      category: filters?.category,
      isCountrywide: filters?.isCountrywide,
      isTraditional: filters?.isTraditional,
      mustVisit: filters?.mustVisit,
      q: filters?.q,
      type: filters?.type
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  return toAttractionPage(data);
};

export const getPagedAttractionsByCountryId = async (
  id: number,
  lastReadAttraction?: LastReadAttraction,
  filters?: AttractionFilter
): Promise<Attraction[]> => {
  const { data, error } = await getCountryAttractions({
    headers: {
      "x-api-version": "1"
    },
    path: {
      countryId: id
    },
    query: {
      attractionId: lastReadAttraction?.id,
      updatedOn: lastReadAttraction?.updatedOn,
      regionName: lastReadAttraction?.regionName,
      cityName: lastReadAttraction?.cityName,
      category: filters?.category,
      isCountrywide: filters?.isCountrywide,
      isTraditional: filters?.isTraditional,
      mustVisit: filters?.mustVisit,
      q: filters?.q,
      type: filters?.type
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  return toAttractionPage(data);
};

export const getPagedAttractionsByRegionId = async (
  id: number,
  lastReadAttraction?: LastReadAttraction,
  filters?: AttractionFilter
): Promise<Attraction[]> => {
  const { data, error } = await getRegionAttractions({
    headers: {
      "x-api-version": "1"
    },
    path: {
      regionId: id
    },
    query: {
      attractionId: lastReadAttraction?.id,
      updatedOn: lastReadAttraction?.updatedOn,
      cityName: lastReadAttraction?.cityName,
      category: filters?.category,
      isCountrywide: filters?.isCountrywide,
      isTraditional: filters?.isTraditional,
      mustVisit: filters?.mustVisit,
      q: filters?.q,
      type: filters?.type
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  return toAttractionPage(data);
};

export const getPagedAttractionsByCityId = async (
  id: number,
  lastReadAttraction?: LastReadAttraction,
  filters?: AttractionFilter
): Promise<Attraction[]> => {
  const { data, error } = await getCityAttractions({
    headers: {
      "x-api-version": "1"
    },
    path: {
      cityId: id
    },
    query: {
      attractionId: lastReadAttraction?.id,
      updatedOn: lastReadAttraction?.updatedOn,
      category: filters?.category,
      isCountrywide: filters?.isCountrywide,
      isTraditional: filters?.isTraditional,
      mustVisit: filters?.mustVisit,
      q: filters?.q,
      type: filters?.type
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  return toAttractionPage(data);
};

export const getPagedAttractionsByMainAttractionId = async (
  id: number,
  lastReadAttraction?: LastReadAttraction,
  filters?: AttractionFilter
): Promise<Attraction[]> => {
  const { data, error } = await getMainAttractionAttractions({
    headers: {
      "x-api-version": "1"
    },
    path: {
      mainAttractionId: id
    },
    query: {
      attractionId: lastReadAttraction?.id,
      updatedOn: lastReadAttraction?.updatedOn,
      category: filters?.category,
      isCountrywide: filters?.isCountrywide,
      isTraditional: filters?.isTraditional,
      mustVisit: filters?.mustVisit,
      q: filters?.q,
      type: filters?.type
    }
  });

  if (error) {
    throw new Error("Error while getting data", { cause: error });
  }
  return toAttractionPage(data);
};

export interface CountriesSummary {
  visitedCount: number;
  totalCount: number;
}

export const getCountriesVisitedSummary =
  async (): Promise<CountriesSummary> => {
    const { data, error } = await getCountriesSummary({
      headers: {
        "x-api-version": "1"
      }
    });

    if (error) {
      throw new Error("Error while getting countries summary", error);
    }

    return {
      visitedCount: data?.visitedCount ?? 0,
      totalCount: data?.totalCount ?? 0
    };
  };

export interface CountryVisitSummary {
  countryName: string;
  isoCode: string;
  visitedMustVisit: number;
  unvisitedMustVisit: number;
  visitedOther: number;
  unvisitedOther: number;
}

export const getCountryVisitSummaries = async (): Promise<
  CountryVisitSummary[]
> => {
  const { data, error } = await getCountryVisitSummariesApi({
    headers: {
      "x-api-version": "1"
    }
  });

  if (error) {
    throw new Error("Error while getting country visit summaries");
  }

  return (data ?? []).map((row) => ({
    countryName: row.countryName ?? "",
    isoCode: row.isoCode ?? "",
    visitedMustVisit: row.visitedMustVisit ?? 0,
    unvisitedMustVisit: row.unvisitedMustVisit ?? 0,
    visitedOther: row.visitedOther ?? 0,
    unvisitedOther: row.unvisitedOther ?? 0
  }));
};
