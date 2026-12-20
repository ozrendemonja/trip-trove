import { DateInputProps } from "../../../../shared/ui/forms/DateInput";
import { SelectFieldProps } from "../../../../shared/ui/forms/SelectField";
import {
  MaskedInputFieldProps,
  InputFieldProps
} from "../../../../shared/ui/forms/InputField";
import { AutocompleteFieldProps } from "../../../../shared/autocomplete-field/AutocompleteField.types";
import { DateRangePickerProps } from "../../../../shared/list-element/ui/date-picker/DateRangePicker.types";
import type { Period } from "../../../../shared/list-element/ui/date-picker/DateRangePicker.types";
import { AttractionType, CategoryType } from "../../domain/Attraction.types";
import { FormFieldProps } from "../../domain/Validation.types";

// Extended interface
export interface ExtendedAutocompleteFieldProps extends AutocompleteFieldProps {
  value: number | undefined;
}

// Free-text autocomplete: the form value IS the displayed string
// (used for fields like InformationProvider.sourceName where users may
// type a brand-new value or pick an existing one from suggestions).
export interface ValueAutocompleteFieldProps extends AutocompleteFieldProps {
  value: string | undefined;
}

export type Location = {
  latitude: number;
  longitude: number;
};

export type AddAttractionFormElements = {
  countryId: number | undefined;
  regionId?: number;
  cityId?: number;
  name: string | undefined;
  mainAttractionId?: number;
  address?: string;
  geoLocation?: string;
  category: CategoryType | undefined;
  type: AttractionType | undefined;
  optimalVisitPeriod?: Period;
  tip?: string;
  source: string | undefined;
  sourceFrom: Date | undefined;
};

type FormFields = {
  countryId: ExtendedAutocompleteFieldProps;
  regionId: ExtendedAutocompleteFieldProps;
  cityId: ExtendedAutocompleteFieldProps;
  name: InputFieldProps;
  mainAttractionId: ExtendedAutocompleteFieldProps;
  address: InputFieldProps;
  geoLocation: MaskedInputFieldProps;
  category: Omit<SelectFieldProps, "choices"> & {
    value: CategoryType | undefined;
  };
  type: Omit<SelectFieldProps, "choices"> & {
    value: AttractionType | undefined;
  };
  optimalVisitPeriod: DateRangePickerProps;
  tip: InputFieldProps;
  source: ValueAutocompleteFieldProps;
  sourceFrom: DateInputProps;
};

export type AttractionEditFields<Key extends keyof AddAttractionFormElements> =
  FormFieldProps<FormFields, Key>;

export interface GoogleMapsImportData {
  name?: string;
  address?: string;
  geoLocation: string;
}

export interface AttractionFormFieldProps extends FormFieldProps<FormFields> {
  prepareForNextSubimssion: () => void;
  applyGoogleMapsData: (data: GoogleMapsImportData) => void;
}
