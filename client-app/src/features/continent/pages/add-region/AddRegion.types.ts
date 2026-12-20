import { InputFieldProps } from "../../../../shared/ui/forms/InputField";
import { AutocompleteFieldProps } from "../../../../shared/autocomplete-field/AutocompleteField.types";
import { FormFieldProps } from "../../domain/Validation.types";

// Extended interface
export interface ExtendedAutocompleteFieldProps extends AutocompleteFieldProps {
  value: number | undefined;
}

export type AddRegionFormElements = {
  regionName: string;
  countryId: number | undefined;
};

type FormFields = {
  regionName: InputFieldProps;
  countryId: ExtendedAutocompleteFieldProps;
};

export type RegionFormFieldProps<
  Key extends keyof AddRegionFormElements = keyof AddRegionFormElements
> = FormFieldProps<FormFields, Key>;
