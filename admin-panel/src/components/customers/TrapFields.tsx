import { CheckField, Grid, SelectField, TextField } from "@/components/ui";
import type { Trap } from "@/lib/customers";

type TrapFieldsProps = {
  /** Put before the names, when a form has more than one trap. */
  prefix?: string;
  trap?: Trap;
  errors: Partial<Record<"kind" | "capacityGallons" | "position", string>>;
};

/** Kind, size and position of one trap. */
export function TrapFields({ prefix = "", trap, errors }: TrapFieldsProps) {
  return (
    <>
      <Grid min={160} gap={10}>
        <SelectField
          label="Kind"
          name={`${prefix}kind`}
          defaultValue={trap?.kind}
          error={errors.kind}
        >
          <option value="inside_trap">Inside trap</option>
          <option value="outside_interceptor">Outside interceptor</option>
        </SelectField>
        <TextField
          label="Size in gallons"
          name={`${prefix}capacityGallons`}
          inputMode="numeric"
          defaultValue={trap?.capacityGallons}
          autoComplete="off"
          error={errors.capacityGallons}
        />
        <TextField
          label="Where it is"
          name={`${prefix}position`}
          placeholder="Under the dish sink"
          defaultValue={trap?.position ?? ""}
          autoComplete="off"
          error={errors.position}
        />
      </Grid>
      <CheckField
        name={`${prefix}capacityEstimated`}
        defaultChecked={trap?.capacityEstimated ?? false}
      >
        The size is an estimate. The technician checks it.
      </CheckField>
    </>
  );
}
