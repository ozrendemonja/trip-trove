import { InputFieldProps } from "../../../../shared/ui/forms/InputField";
import { useState } from "react";
import { searchCountry } from "../../infra/ManagerApi";
import { Validator } from "../../infra/Validator";
import {
  AddRegionFormElements,
  ExtendedAutocompleteFieldProps,
  RegionFormFieldProps
} from "./AddRegion.types";
import { createPlaceValidation } from "../../infra/PlaceValidationRules";

export const useRegionFormField = (): RegionFormFieldProps => {
  const initialTouched = {
    regionName: false,
    countryId: false
  };
  const initialValues: AddRegionFormElements = {
    regionName: "",
    countryId: undefined
  };
  const validator = new Validator(createPlaceValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const regionNameField: InputFieldProps = {
    name: "name",
    label: "Region name",
    value: values.regionName,
    onChange: (_event, value: string | undefined): void => {
      setTouched({ ...touched, regionName: true });
      setValues({ ...values, regionName: value ?? "" });
    },
    validate: (_value: string) =>
      touched.regionName ? errorMessage?.regionNameError : undefined,
    validateOnBlur: true,
    required: true
  };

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

  return {
    formFields: {
      regionName: regionNameField,
      countryId: countryIdField
    },
    isFormValid: isValid
  };
};

export const useRegionDetailsFormField =
  (): RegionFormFieldProps<"regionName"> => {
    const initialTouched = {
      regionName: false
    };
    const initialValues: Pick<AddRegionFormElements, "regionName"> = {
      regionName: ""
    };
    const validator = new Validator(createPlaceValidation());

    const [touched, setTouched] = useState(initialTouched);
    const [values, setValues] = useState(initialValues);
    const { isValid, errorMessage } = validator.validate(values);

    const regionNameField: InputFieldProps = {
      name: "name",
      label: "Region name",
      value: values.regionName,
      onChange: (_event, value: string | undefined): void => {
        setTouched({ ...touched, regionName: true });
        setValues({ ...values, regionName: value ?? "" });
      },
      validate: (_value: string) =>
        touched.regionName ? errorMessage?.regionNameError : undefined,
      validateOnBlur: true,
      required: true
    };

    return {
      formFields: {
        regionName: regionNameField
      },
      isFormValid: isValid
    };
  };

export const useRegionCountryFormField =
  (): RegionFormFieldProps<"countryId"> => {
    const initialTouched = {
      countryId: false
    };
    const initialValues: Pick<AddRegionFormElements, "countryId"> = {
      countryId: undefined
    };
    const validator = new Validator(createPlaceValidation());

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

    return {
      formFields: {
        countryId: countryIdField
      },
      isFormValid: isValid
    };
  };
