import { Input } from "@/components/ui/input";

type Props = Omit<
  React.ComponentProps<"input">,
  "type" | "value" | "onChange" | "inputMode" | "pattern" | "min" | "max" | "step"
> & {
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Longest number the field accepts (default 6 digits). */
  maxDigits?: number;
};

/**
 * Whole-number field that is a plain text box on purpose: unlike
 * `<input type="number">` it never changes value on mouse-wheel scroll or
 * arrow keys, and it silently drops anything that is not a digit.
 * Calls `onChange` with `{ target: { name, value } }` like a normal input.
 */
export default function WholeNumberInput({ name, value, onChange, maxDigits = 6, ...rest }: Props) {
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const digits = e.target.value.replace(/\D/g, "").slice(0, maxDigits).replace(/^0+(?=\d)/, "");

    onChange({ target: { name, value: digits } } as React.ChangeEvent<HTMLInputElement>);
  }

  return (
    <Input
      {...rest}
      name={name}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      value={value}
      onChange={handleChange}
    />
  );
}
