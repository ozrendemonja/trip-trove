import {
  ComboBoxFieldProps,
  SelectFieldProps
} from "../../../../shared/ui/forms/SelectField";
import { InputFieldProps } from "../../../../shared/ui/forms/InputField";
import { FormFieldProps } from "../../domain/Validation.types";

export type AddCountryFormElements = {
  continentName: string;
  countryName: string;
  isoCode: string;
};

type FormFields = {
  continentName: Omit<SelectFieldProps, "choices"> & { value: string };
  countryName: InputFieldProps;
  isoCode: ComboBoxFieldProps & { value: string };
};

export type CountryFormFieldProps<
  Key extends keyof AddCountryFormElements = keyof AddCountryFormElements
> = FormFieldProps<FormFields, Key>;
