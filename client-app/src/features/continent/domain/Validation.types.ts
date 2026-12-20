export interface FormFieldProps<
  Fields,
  Key extends keyof Fields = keyof Fields
> {
  formFields: Pick<Fields, Key>;
  isFormValid: boolean;
}

export type ErrorMessages<T> = Partial<
  Record<`${keyof T & string}Error`, string>
>;

export interface ValidationResponse<Fields> {
  readonly isValid: boolean;
  readonly errorMessage?: ErrorMessages<Fields>;
}
