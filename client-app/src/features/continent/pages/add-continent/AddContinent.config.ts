import { useState } from "react";
import { InputFieldProps } from "../../../../shared/ui/forms/InputField";
import {
  AddContinentFormElements,
  ContinentFormFieldProps
} from "./AddContinent.types";
import { Validator } from "../../infra/Validator";
import { createPlaceValidation } from "../../infra/PlaceValidationRules";

export const useContinentFormField = (): ContinentFormFieldProps => {
  const initialTouched = {
    continentName: false
  };
  const initialValues: AddContinentFormElements = {
    continentName: ""
  };
  const validator = new Validator(createPlaceValidation());

  const [touched, setTouched] = useState(initialTouched);
  const [values, setValues] = useState(initialValues);
  const { isValid, errorMessage } = validator.validate(values);

  const continentNameField: InputFieldProps = {
    name: "name",
    label: "Continent name",
    value: values.continentName,
    onChange: (_, value) => {
      setTouched({ ...touched, continentName: true });
      setValues({ ...values, continentName: value });
    },
    validate: (_value: string) =>
      touched.continentName ? errorMessage?.continentNameError : undefined,
    validateOnBlur: true,
    required: true
  };

  return {
    formFields: {
      continentName: continentNameField
    },
    isFormValid: isValid
  };
};
