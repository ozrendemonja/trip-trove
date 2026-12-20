import { InputFieldProps } from "../../../../shared/ui/forms/InputField";
import { AutocompleteFieldProps } from "../../../../shared/autocomplete-field/AutocompleteField.types";
import { FormFieldProps } from "../../domain/Validation.types";

// Extended interface
export interface ExtendedAutocompleteFieldProps extends AutocompleteFieldProps {
  value: number | undefined;
}

export type AddCityFormElements = {
  cityName: string;
  regionId: number | undefined;
};

type FormFields = {
  cityName: InputFieldProps;
  regionId: ExtendedAutocompleteFieldProps;
};

export type CityFormFieldProps<
  Key extends keyof AddCityFormElements = keyof AddCityFormElements
> = FormFieldProps<FormFields, Key>;
