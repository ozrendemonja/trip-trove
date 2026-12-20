import * as yup from "yup";
import { ErrorMessages, ValidationResponse } from "../domain/Validation.types";

export class Validator {
  constructor(private readonly validator: yup.ObjectSchema<object>) {}

  public validate<Fields extends object>(
    input: Fields
  ): ValidationResponse<Fields> {
    try {
      this.validator.validateSync(input, { abortEarly: false });
      return { isValid: true };
    } catch (error) {
      if (!yup.ValidationError.isError(error)) throw error;

      // Edit dialogs validate only the fields they share with the add form.
      const isField = (path?: string): path is keyof Fields & string =>
        path !== undefined && Object.hasOwn(input, path);
      const errorMessage: ErrorMessages<Fields> = {};
      for (const { path, errors } of error.inner) {
        if (isField(path)) {
          const key = `${path}Error` as const;
          errorMessage[key] = errors[0];
        }
      }
      return { isValid: Object.keys(errorMessage).length === 0, errorMessage };
    }
  }
}
