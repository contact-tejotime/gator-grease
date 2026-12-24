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

type TextAreaFieldProps = FieldFrameProps &
  Omit<ComponentProps<"textarea">, "id" | "className">;

/** A labelled box for more than one line. */
export function TextAreaField({
  label,
  hint,
  error,
  rows = 3,
  ...textarea
}: TextAreaFieldProps) {
  const { id, control } = useFieldIds({ label, hint, error });
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <textarea className="field" rows={rows} {...control} {...textarea} />
    </FieldFrame>
  );
}

type CheckFieldProps = Omit<ComponentProps<"input">, "type" | "className"> & {
  children: ReactNode;
};

/** A real check box or radio button that looks like the design's check row. */
export function CheckField({
  children,
  radio = false,
  ...input
}: CheckFieldProps & { radio?: boolean }) {
  return (
    <label className={cx("check-row check-field", radio && "check-row--radio")}>
      <input type={radio ? "radio" : "checkbox"} {...input} />
      <span className="check-row__mark" aria-hidden="true" />
      <span className="grow">{children}</span>
    </label>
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
