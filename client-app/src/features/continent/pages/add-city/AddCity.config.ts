import { InputFieldProps } from "../../../../shared/ui/forms/InputField";
import { useState } from "react";
import { searchRegion } from "../../infra/ManagerApi";
import { createPlaceValidation } from "../../infra/PlaceValidationRules";
import { Validator } from "../../infra/Validator";
import {
  AddCityFormElements,
  CityFormFieldProps,
  ExtendedAutocompleteFieldProps
} from "./AddCity.types";

export const useCityFormField = (): CityFormFieldProps => {
  const initialTouched = {
    cityName: false,
    regionId: false
  };
  const initialValues: AddCityFormElements = {
    cityName: "",
    regionId: undefined
  };
  const validator = new Validator(createPlaceValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const cityNameField: InputFieldProps = {
    name: "name",
    label: "City name",
    value: values.cityName,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, cityName: true });
      setValues({ ...values, cityName: value ?? "" });
    },
    validate: (_value: string) =>
      touched.cityName ? errorMessage?.cityNameError : undefined,
    validateOnBlur: true,
    required: true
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

  return {
    formFields: {
      cityName: cityNameField,
      regionId: regionIdField
    },
    isFormValid: isValid
  };
};

export const useCityDetailsFormField = (): CityFormFieldProps<"cityName"> => {
  const initialTouched = {
    cityName: false
  };
  const initialValues: Pick<AddCityFormElements, "cityName"> = {
    cityName: ""
  };
  const validator = new Validator(createPlaceValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const cityNameField: InputFieldProps = {
    name: "name",
    label: "City name",
    value: values.cityName,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, cityName: true });
      setValues({ ...values, cityName: value ?? "" });
    },
    validate: (_value: string) =>
      touched.cityName ? errorMessage?.cityNameError : undefined,
    validateOnBlur: true,
    required: true
  };

  return {
    formFields: {
      cityName: cityNameField
    },
    isFormValid: isValid
  };
};

export const useCityRegionFormField = (): CityFormFieldProps<"regionId"> => {
  const initialTouched = {
    regionId: false
  };
  const initialValues: Pick<AddCityFormElements, "regionId"> = {
    regionId: undefined
  };
  const validator = new Validator(createPlaceValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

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

  return {
    formFields: {
      regionId: regionIdField
    },
    isFormValid: isValid
  };
};
