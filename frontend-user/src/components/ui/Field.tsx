import { useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "@/lib/cx";

type FieldFrameProps = {
  label: string;
  /** Short help under the field. */
  hint?: ReactNode;
  /** What is wrong with the value. Replaces the hint. */
  error?: string;
};

/** Label, control and message, joined for screen readers. */
function useFieldIds({ hint, error }: FieldFrameProps) {
  const id = useId();
  return {
    id,
    control: {
      id,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": error || hint ? `${id}-note` : undefined,
    },
  };
}

function FieldFrame({
  id,
  label,
  hint,
  error,
  children,
}: FieldFrameProps & { id: string; children: ReactNode }) {
  return (
    <div className="stack gap-4">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children}
      {(error || hint) && (
        <span
          id={`${id}-note`}
          className={cx("field-note", error && "field-note--error")}
        >
          {error || hint}
        </span>
      )}
    </div>
  );
}

type TextFieldProps = FieldFrameProps &
  Omit<ComponentProps<"input">, "id" | "className">;

/** A labelled text box. */
export function TextField({ label, hint, error, ...input }: TextFieldProps) {
  const { id, control } = useFieldIds({ label, hint, error });
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input className="field" {...control} {...input} />
    </FieldFrame>
  );
}

type SelectFieldProps = FieldFrameProps &
  Omit<ComponentProps<"select">, "id" | "className">;

/** A labelled list of choices. Pass <option> elements. */
export function SelectField({
  label,
  hint,
  error,
  children,
  ...select
}: SelectFieldProps) {
  const { id, control } = useFieldIds({ label, hint, error });
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <select className="field" {...control} {...select}>
        {children}
      </select>
    </FieldFrame>
  );
}
