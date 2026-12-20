import {
  Field,
  Input,
  InputProps,
  Textarea,
  TextareaProps
} from "@fluentui/react-components";
import React, { useImperativeHandle, useRef, useState } from "react";

export interface InputFieldHandle {
  focus(): void;
}

type TextControl = HTMLInputElement | HTMLTextAreaElement;

export type InputFieldProps = Omit<
  InputProps & TextareaProps,
  "onChange" | "onBlur"
> & {
  label?: string;
  errorMessage?: string;
  validate?: (value: string) => string | undefined;
  validateOnBlur?: boolean;
  showRequiredIndicator?: boolean;
  multiline?: boolean;
  onBlur?: React.FocusEventHandler<TextControl>;
  onChange?: (event: React.FormEvent<TextControl>, value: string) => void;
  icon?: InputProps["contentBefore"];
  prefix?: string;
};

export type MaskedInputFieldProps = InputFieldProps;

export const InputField = React.forwardRef<InputFieldHandle, InputFieldProps>(
  (
    {
      label,
      required,
      showRequiredIndicator,
      value,
      defaultValue,
      multiline,
      rows,
      errorMessage,
      validate,
      validateOnBlur,
      onChange,
      onBlur,
      icon,
      prefix,
      id,
      className,
      style,
      ...restProps
    },
    ref
  ) => {
    const inputRef = useRef<TextControl>(null);
    const setInputRef = (control: TextControl | null): void => {
      inputRef.current = control;
    };
    const generatedId = React.useId();
    const controlId = id ?? generatedId;
    const [hasBlurred, setHasBlurred] = useState(false);

    useImperativeHandle(ref, () => ({
      focus: () => inputRef.current?.focus()
    }));

    const currentValue = value ?? defaultValue ?? "";
    const usesDefaultValue = value === undefined && defaultValue !== undefined;
    const validationMessage =
      errorMessage ??
      (!validateOnBlur || hasBlurred ? validate?.(currentValue) : undefined);

    const handleBlur: React.FocusEventHandler<TextControl> = (event) => {
      setHasBlurred(true);
      onBlur?.(event);
    };

    const commonProps = {
      ...restProps,
      id: controlId,
      required,
      value: usesDefaultValue ? undefined : (value ?? ""),
      defaultValue: usesDefaultValue ? defaultValue : undefined,
      onBlur: handleBlur,
      onChange: (event: React.ChangeEvent<TextControl>) =>
        onChange?.(event, event.currentTarget.value),
      className,
      style,
      "aria-invalid": !!validationMessage
    };

    return (
      <Field
        label={label ? { children: label, htmlFor: controlId } : undefined}
        required={required && showRequiredIndicator}
        validationState={validationMessage ? "error" : "none"}
        validationMessage={validationMessage}
      >
        {multiline ? (
          <Textarea
            {...commonProps}
            ref={setInputRef}
            rows={rows}
            resize="vertical"
          />
        ) : (
          <Input
            {...commonProps}
            ref={setInputRef}
            type={restProps.type ?? "text"}
            contentBefore={prefix ?? icon}
          />
        )}
      </Field>
    );
  }
);

InputField.displayName = "InputField";
