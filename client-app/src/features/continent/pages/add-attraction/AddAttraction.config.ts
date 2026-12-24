import {
  addMonths,
  addYears,
  defaultDatePickerStrings,
  DateInputProps
} from "../../../../shared/ui/forms/DateInput";
import { SelectChoice } from "../../../../shared/ui/forms/SelectField";
import { InputFieldProps } from "../../../../shared/ui/forms/InputField";
import { Location24Filled } from "@fluentui/react-icons";
import React, { useState } from "react";
import { DateRangePickerProps } from "../../../../shared/list-element/ui/date-picker/DateRangePicker.types";
import {
  AttractionType,
  toAttractionCategory,
  toAttractionType
} from "../../domain/Attraction.types";
import { createAttractionValidation } from "../../infra/AttractionValidationRules";
import {
  searchAttraction,
  searchCity,
  searchCountry,
  searchInformationProvider,
  searchRegion
} from "../../infra/ManagerApi";
import { Validator } from "../../infra/Validator";
import {
  AddAttractionFormElements,
  AttractionEditFields,
  AttractionFormFieldProps,
  ExtendedAutocompleteFieldProps,
  GoogleMapsImportData,
  ValueAutocompleteFieldProps
} from "./AddAttraction.types";

const useRecordingDateField = (
  value: Date | undefined,
  onChange: (date: Date | undefined) => void
): { field: DateInputProps; clearError: () => void } => {
  const [today, setToday] = useState(() => new Date());
  const [outOfBounds, setOutOfBounds] = useState(false);
  const refreshToday = (): void => {
    const now = new Date();
    if (now.toDateString() !== today.toDateString()) {
      setToday(now);
    }
  };
  const field: DateInputProps = {
    placeholder: "Select recorded date...",
    "aria-label": "Select recorded date...",
    label: "Date of information recording",
    value,
    onChange: (date) => onChange(date ?? undefined),
    onValidationResult: ({ error }) =>
      setOutOfBounds(error === "out-of-bounds"),
    errorMessage: outOfBounds ? "Date must be today or earlier" : undefined,
    required: true,
    strings: defaultDatePickerStrings,
    onOpenChange: refreshToday,
    onInput: refreshToday,
    initialPickerDate: today,
    maxDate: today,
    allowTextInput: true
  };
  return { field, clearError: () => setOutOfBounds(false) };
};

export const useAttractionFormField = (): AttractionFormFieldProps => {
  const initialTouched = {
    countryId: false,
    regionId: false,
    cityId: false,
    name: false,
    mainAttractionId: false,
    address: false,
    geoLocation: false,
    category: false,
    type: false,
    tip: false,
    source: false,
    optimalVisitPeriod: false
  };
  const initialValues: AddAttractionFormElements = {
    countryId: undefined,
    regionId: undefined,
    cityId: undefined,
    name: undefined,
    mainAttractionId: undefined,
    address: "",
    geoLocation: undefined,
    category: undefined,
    type: AttractionType.STABLE,
    tip: "",
    source: undefined,
    sourceFrom: undefined,
    optimalVisitPeriod: undefined
  };
  const validator = new Validator(createAttractionValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const [today] = useState(() => new Date());
  const { isValid, errorMessage } = validator.validate(values);

  const countryIdField: ExtendedAutocompleteFieldProps = {
    label: "Select a country",
    placeholder: "Search",
    required: true,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, countryId: true });
      setValues({ ...values, countryId: id });
    },
    validate: (_value: string) =>
      touched.countryId ? errorMessage?.countryIdError : undefined,
    getSuggestions: searchCountry,
    value: values.countryId
  };

  const regionIdField: ExtendedAutocompleteFieldProps = {
    label: "Select a region",
    placeholder: "Search",
    required: true,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, regionId: true });
      setValues({ ...values, regionId: id });
    },
    validate: (_value: string) =>
      touched.regionId ? errorMessage?.regionIdError : undefined,
    getSuggestions: (query: string) => searchRegion(query, values.countryId),
    value: values.regionId
  };

  const cityIdField: ExtendedAutocompleteFieldProps = {
    label: "Select a city",
    placeholder: "Search",
    required: true,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, cityId: true });
      setValues({ ...values, cityId: id });
    },
    validate: (_value: string) =>
      touched.cityId ? errorMessage?.cityIdError : undefined,
    getSuggestions: (query: string) => searchCity(query, values.countryId),
    value: values.cityId
  };

  const attractionNameField: InputFieldProps = {
    name: "name",
    label: "Attraction name",
    value: values.name,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, name: true });
      setValues({ ...values, name: value ?? "" });
    },
    validate: (_value: string) =>
      touched.name ? errorMessage?.nameError : undefined,
    validateOnBlur: true,
    required: true
  };

  const mainAttractionIdField: ExtendedAutocompleteFieldProps = {
    label: "Select main attraction name",
    placeholder: "Search",
    required: false,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, mainAttractionId: true });
      setValues({ ...values, mainAttractionId: id });
    },
    validate: (_value: string) =>
      touched.mainAttractionId
        ? errorMessage?.mainAttractionIdError
        : undefined,
    getSuggestions: searchAttraction,
    value: values.mainAttractionId
  };

  const attractionAddressField: InputFieldProps = {
    name: "name",
    label: "Attraction address",
    placeholder: "Attraction address",
    value: values.address,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, address: true });
      setValues({ ...values, address: value ?? "" });
    },
    validate: (_value: string) =>
      touched.address ? errorMessage?.addressError : undefined,
    validateOnBlur: true,
    required: false
  };

  const geoLocationField: InputFieldProps = {
    label: "Geo location",
    icon: React.createElement(Location24Filled),
    placeholder: "Latitude, Longitude",
    name: "geoLocation",
    value: values.geoLocation,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, geoLocation: true });
      setValues({
        ...values,
        geoLocation: value ?? ""
      });
    },
    validate: (_value: string) =>
      touched.geoLocation ? errorMessage?.geoLocationError : undefined,
    validateOnBlur: true,
    required: false
  };

  const categoryDropdown = {
    placeholder: "Attraction category",
    label: "Attraction category",
    required: true,
    selectedValue: values.category,
    onOptionSelect: (
      _event: React.FormEvent<HTMLElement>,
      _choice?: SelectChoice,
      inputValue?: string
    ) => {
      setTouched({ ...touched, category: true });
      setValues({
        ...values,
        category: toAttractionCategory(inputValue)
      });
    },
    value: values.category
  };

  const typeDropdown = {
    placeholder: "Attraction type",
    label: "Attraction type",
    required: true,
    selectedValue: values.type,
    onOptionSelect: (
      _event: React.FormEvent<HTMLElement>,
      choice?: SelectChoice
    ) => {
      setTouched({ ...touched, type: true });
      setValues({
        ...values,
        type: toAttractionType(choice?.value)
      });
    },
    value: values.type
  };

  const tipField: InputFieldProps = {
    name: "name",
    label: "Tip",
    value: values.tip,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, tip: true });
      setValues({ ...values, tip: value ?? "" });
    },
    validate: (_value: string) =>
      touched.tip ? errorMessage?.tipError : undefined,
    validateOnBlur: true,
    multiline: true
  };

  const sourceField: ValueAutocompleteFieldProps = {
    label: "Where information comes from",
    placeholder: "Search or type a new source",
    required: true,
    multiline: true,
    onSelectItem: (_id: number | undefined) => {
      // Free-text field: the value IS the displayed string;
      // selecting a suggestion fills it via onSelectValue below.
    },
    onSelectValue: (value: string) => {
      setTouched({ ...touched, source: true });
      setValues({ ...values, source: value });
    },
    validate: (_value: string) =>
      touched.source ? errorMessage?.sourceError : undefined,
    getSuggestions: searchInformationProvider,
    value: values.source
  };

  const { field: sourceFromField } = useRecordingDateField(
    values.sourceFrom,
    (sourceFrom) => setValues((current) => ({ ...current, sourceFrom }))
  );

  const minDate = addMonths(today, -1);
  const maxDate = addYears(today, 1);
  const optimalVisitPeriodField: DateRangePickerProps = {
    placeholder: "Select a date...",
    "aria-label": "Select a date",
    onStartDateChange: (date: Date | null | undefined): void => {
      setTouched({ ...touched, optimalVisitPeriod: true });
      setValues((currentValues) => ({
        ...currentValues,
        optimalVisitPeriod: {
          from: date?.toISOString() ?? "",
          to: currentValues.optimalVisitPeriod?.to ?? ""
        }
      }));
    },
    onEndDateChange: (date: Date | null | undefined): void => {
      setTouched({ ...touched, optimalVisitPeriod: true });
      setValues((currentValues) => ({
        ...currentValues,
        optimalVisitPeriod: {
          from: currentValues.optimalVisitPeriod?.from ?? "",
          to: date?.toISOString() ?? ""
        }
      }));
    },
    value: values.optimalVisitPeriod,
    minDate: minDate,
    maxDate: maxDate,
    allowTextInput: false
  };

  const prepareForNextSubimssion = (): void => {
    setTouched({
      ...touched,
      name: false,
      mainAttractionId: false,
      address: false,
      geoLocation: false,
      category: false,
      type: false,
      tip: false,
      optimalVisitPeriod: false
    });
    setValues({
      ...values,
      name: "",
      mainAttractionId: undefined,
      address: "",
      geoLocation: "",
      category: undefined,
      type: AttractionType.STABLE,
      tip: "",
      optimalVisitPeriod: undefined
    });
  };

  const applyGoogleMapsData = (data: GoogleMapsImportData): void => {
    setTouched({
      ...touched,
      ...(data.name !== undefined ? { name: true } : {}),
      ...(data.address !== undefined ? { address: true } : {}),
      geoLocation: true
    });
    setValues({
      ...values,
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.address !== undefined ? { address: data.address } : {}),
      geoLocation: data.geoLocation
    });
  };

  return {
    formFields: {
      countryId: countryIdField,
      regionId: regionIdField,
      cityId: cityIdField,
      name: attractionNameField,
      mainAttractionId: mainAttractionIdField,
      address: attractionAddressField,
      geoLocation: geoLocationField,
      category: categoryDropdown,
      type: typeDropdown,
      tip: tipField,
      source: sourceField,
      sourceFrom: sourceFromField,
      optimalVisitPeriod: optimalVisitPeriodField
    },
    isFormValid: isValid && !sourceFromField.errorMessage,
    prepareForNextSubimssion: prepareForNextSubimssion,
    applyGoogleMapsData: applyGoogleMapsData
  };
};

export const useAttractionDetailsFormField = (): AttractionEditFields<
  "name" | "mainAttractionId"
> => {
  const initialTouched = {
    name: false,
    mainAttractionId: false
  };
  const initialValues: Pick<
    AddAttractionFormElements,
    "name" | "mainAttractionId"
  > = {
    name: undefined,
    mainAttractionId: undefined
  };
  const validator = new Validator(createAttractionValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const attractionNameField: InputFieldProps = {
    name: "name",
    label: "Attraction name",
    value: values.name,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, name: true });
      setValues({ ...values, name: value ?? "" });
    },
    validate: (_value: string) =>
      touched.name ? errorMessage?.nameError : undefined,
    validateOnBlur: true,
    required: true
  };

  const mainAttractionIdField: ExtendedAutocompleteFieldProps = {
    label: "Select main attraction name",
    placeholder: "Search",
    required: false,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, mainAttractionId: true });
      setValues({ ...values, mainAttractionId: id });
    },
    validate: (_value: string) =>
      touched.mainAttractionId
        ? errorMessage?.mainAttractionIdError
        : undefined,
    getSuggestions: searchAttraction,
    value: values.mainAttractionId
  };

  return {
    formFields: {
      name: attractionNameField,
      mainAttractionId: mainAttractionIdField
    },
    isFormValid: isValid
  };
};

export const useAttractionDestinationFormField = (): AttractionEditFields<
  "countryId" | "regionId" | "cityId"
> => {
  const initialTouched = {
    countryId: false,
    regionId: false,
    cityId: false
  };
  const initialValues: Pick<
    AddAttractionFormElements,
    "countryId" | "regionId" | "cityId"
  > = {
    countryId: undefined,
    regionId: undefined,
    cityId: undefined
  };
  const validator = new Validator(createAttractionValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const countryIdField: ExtendedAutocompleteFieldProps = {
    label: "Select a country",
    placeholder: "Search",
    required: true,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, countryId: true });
      setValues({ ...values, countryId: id });
    },
    validate: (_value: string) =>
      touched.countryId ? errorMessage?.countryIdError : undefined,
    getSuggestions: searchCountry,
    value: values.countryId
  };

  const regionIdField: ExtendedAutocompleteFieldProps = {
    label: "Select a region",
    placeholder: "Search",
    required: true,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, regionId: true });
      setValues({ ...values, regionId: id });
    },
    validate: (_value: string) =>
      touched.regionId ? errorMessage?.regionIdError : undefined,
    getSuggestions: searchRegion,
    value: values.regionId
  };

  const cityIdField: ExtendedAutocompleteFieldProps = {
    label: "Select a city",
    placeholder: "Search",
    required: true,
    onSelectItem: (id: number | undefined) => {
      setTouched({ ...touched, cityId: true });
      setValues({ ...values, cityId: id });
    },
    validate: (_value: string) =>
      touched.cityId ? errorMessage?.cityIdError : undefined,
    getSuggestions: searchCity,
    value: values.cityId
  };

  return {
    formFields: {
      countryId: countryIdField,
      regionId: regionIdField,
      cityId: cityIdField
    },
    isFormValid: isValid
  };
};

export const useAttractionAddressFormField = (): AttractionEditFields<
  "address" | "geoLocation"
> => {
  const initialTouched = {
    address: false,
    geoLocation: false
  };
  const initialValues: Pick<
    AddAttractionFormElements,
    "address" | "geoLocation"
  > = {
    address: undefined,
    geoLocation: undefined
  };
  const validator = new Validator(createAttractionValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const attractionAddressField: InputFieldProps = {
    name: "name",
    label: "Attraction address",
    value: values.address,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, address: true });
      setValues({ ...values, address: value ?? "" });
    },
    validate: (_value: string) =>
      touched.address ? errorMessage?.addressError : undefined,
    validateOnBlur: true,
    required: false
  };

  const geoLocationField: InputFieldProps = {
    label: "Geo location",
    icon: React.createElement(Location24Filled),
    placeholder: "Latitude, Longitude",
    name: "geoLocation",
    value: values.geoLocation,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, geoLocation: true });
      setValues({
        ...values,
        geoLocation: value ?? ""
      });
    },
    validate: (_value: string) =>
      touched.geoLocation ? errorMessage?.geoLocationError : undefined,
    validateOnBlur: true,
    required: false
  };

  return {
    formFields: {
      address: attractionAddressField,
      geoLocation: geoLocationField
    },
    isFormValid: isValid
  };
};

export const useAttractionInfoFromFormField = (): AttractionEditFields<
  "source" | "sourceFrom"
> & { clearDateError: () => void } => {
  const initialTouched = {
    source: false
  };
  const initialValues: Pick<
    AddAttractionFormElements,
    "source" | "sourceFrom"
  > = {
    source: undefined,
    sourceFrom: undefined
  };
  const validator = new Validator(createAttractionValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const sourceField: ValueAutocompleteFieldProps = {
    label: "Where information comes from",
    placeholder: "Search or type a new source",
    required: true,
    multiline: true,
    onSelectItem: (_id: number | undefined) => {
      // Free-text field: the value IS the displayed string;
      // selecting a suggestion fills it via onSelectValue below.
    },
    onSelectValue: (value: string) => {
      setTouched({ ...touched, source: true });
      setValues({ ...values, source: value });
    },
    validate: (_value: string) =>
      touched.source ? errorMessage?.sourceError : undefined,
    getSuggestions: searchInformationProvider,
    value: values.source
  };

  const { field: sourceFromField, clearError: clearDateError } =
    useRecordingDateField(values.sourceFrom, (sourceFrom) =>
      setValues((current) => ({ ...current, sourceFrom }))
    );

  return {
    formFields: {
      source: sourceField,
      sourceFrom: sourceFromField
    },
    isFormValid: isValid && !sourceFromField.errorMessage,
    clearDateError
  };
};

export const useAttractionVisitPeriodFormField =
  (): AttractionEditFields<"optimalVisitPeriod"> => {
    const initialTouched = {
      optimalVisitPeriod: false
    };
    const initialValues: Pick<AddAttractionFormElements, "optimalVisitPeriod"> =
      {
        optimalVisitPeriod: undefined
      };
    const validator = new Validator(createAttractionValidation());

    const [touched, setTouched] = useState(initialTouched);
    const [values, setValues] = useState(initialValues);
    const [today] = useState(() => new Date());
    const { isValid } = validator.validate(values);

    const minDate = addMonths(today, -1);
    const maxDate = addYears(today, 1);
    const optimalVisitPeriodField: DateRangePickerProps = {
      placeholder: "Select a date...",
      "aria-label": "Select a visit period date",
      onStartDateChange: (date: Date | null | undefined): void => {
        setTouched({ ...touched, optimalVisitPeriod: true });
        setValues((currentValues) => ({
          ...currentValues,
          optimalVisitPeriod: {
            from: date?.toISOString() ?? "",
            to: currentValues.optimalVisitPeriod?.to ?? ""
          }
        }));
      },
      onEndDateChange: (date: Date | null | undefined): void => {
        setTouched({ ...touched, optimalVisitPeriod: true });
        setValues((currentValues) => ({
          ...currentValues,
          optimalVisitPeriod: {
            from: currentValues.optimalVisitPeriod?.from ?? "",
            to: date?.toISOString() ?? ""
          }
        }));
      },
      value: values.optimalVisitPeriod,
      minDate: minDate,
      maxDate: maxDate,
      allowTextInput: false
    };

    return {
      formFields: {
        optimalVisitPeriod: optimalVisitPeriodField
      },
      isFormValid: isValid
    };
  };

export const useAttractionTipFormField = (): AttractionEditFields<"tip"> => {
  const initialTouched = {
    tip: false
  };
  const initialValues: Pick<AddAttractionFormElements, "tip"> = {
    tip: undefined
  };
  const validator = new Validator(createAttractionValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const tipField: InputFieldProps = {
    name: "name",
    label: "Tip",
    value: values.tip,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, tip: true });
      setValues({ ...values, tip: value ?? "" });
    },
    validate: (_value: string) =>
      touched.tip ? errorMessage?.tipError : undefined,
    validateOnBlur: true,
    multiline: true
  };

  return {
    formFields: {
      tip: tipField
    },
    isFormValid: isValid
  };
};

export const useAttractionCategoryFormField =
  (): AttractionEditFields<"category"> => {
    const initialTouched = {
      category: false
    };
    const initialValues: Pick<AddAttractionFormElements, "category"> = {
      category: undefined
    };
    const validator = new Validator(createAttractionValidation());

    const [touched, setTouched] = useState(initialTouched);
    const [values, setValues] = useState(initialValues);
    const { isValid } = validator.validate(values);

    const categoryDropdown = {
      placeholder: "Attraction category",
      label: "Attraction category",
      required: true,
      selectedValue: values.category,
      onOptionSelect: (
        _event: React.FormEvent<HTMLElement>,
        choice?: SelectChoice
      ) => {
        setTouched({ ...touched, category: true });
        setValues({
          ...values,
          category: toAttractionCategory(choice?.value)
        });
      },
      value: values.category
    };

    return {
      formFields: {
        category: categoryDropdown
      },
      isFormValid: isValid
    };
  };

export const useAttractionTypeFormField = (): AttractionEditFields<"type"> => {
  const initialTouched = {
    type: false
  };
  const initialValues: Pick<AddAttractionFormElements, "type"> = {
    type: undefined
  };
  const validator = new Validator(createAttractionValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid } = validator.validate(values);

  const typeDropdown = {
    placeholder: "Attraction type",
    label: "Attraction type",
    required: true,
    selectedValue: values.type,
    onOptionSelect: (
      _event: React.FormEvent<HTMLElement>,
      choice?: SelectChoice
    ) => {
      setTouched({ ...touched, type: true });
      setValues({
        ...values,
        type: toAttractionType(choice?.value)
      });
    },
    value: values.type
  };

  return {
    formFields: {
      type: typeDropdown
    },
    isFormValid: isValid
  };
};
