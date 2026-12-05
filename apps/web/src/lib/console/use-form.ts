// A small form helper for the console's sheets: field values, validation messages and submit.
import { useState, type ChangeEvent, type FormEvent } from "react";

/** An error message per field; a field without an entry is valid. */
export type FormErrors<Values> = Partial<Record<keyof Values, string>>;

/**
 * Controlled form state with inline validation. A field reports its error once it has been left
 * or a submit was attempted, and clears as soon as the value becomes valid.
 */
export function useForm<Values extends Record<string, unknown>>(
  initial: Values,
  validate: (values: Values) => FormErrors<Values>,
) {
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof Values, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  // Every error is worked out on each render; only the ones the person should see are shown.
  const live = validate(values);
  const visibleError = (key: keyof Values) => (attempted || touched[key] ? live[key] : undefined);

  const set = <Key extends keyof Values>(key: Key, value: Values[Key]) =>
    setValues((current) => ({ ...current, [key]: value }));

  return {
    values,
    set,
    errors: Object.fromEntries(
      (Object.keys(live) as (keyof Values)[]).map((key) => [key, visibleError(key)]),
    ) as FormErrors<Values>,
    isValid: Object.keys(live).length === 0,
    /** Props for a text-like control bound to a string field. */
    text: (key: keyof Values & string) => ({
      name: key,
      value: values[key] as string,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        set(key, event.target.value as Values[typeof key]),
      onBlur: () => setTouched((current) => ({ ...current, [key]: true })),
    }),
    /** A form onSubmit handler: shows every error, and runs the action only when all are valid. */
    submit: (action: (values: Values) => void) => (event: FormEvent) => {
      event.preventDefault();
      setAttempted(true);
      if (Object.keys(live).length === 0) action(values);
    },
  };
}
