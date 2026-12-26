"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button, Grid, Notice, SelectField, TextField } from "@/components/ui";
import { send, type ApiFailure } from "@/lib/send";
import { STAFF_ROLES, type StaffMember } from "@/lib/staff";
import { phoneLabel, roleLabel } from "@/lib/user";

export type StaffSaved = { member: StaffMember; inviteUrl: string | null };

type StaffFormProps = {
  /** The person to change. Leave it out to invite someone new. */
  member?: StaffMember;
  submitLabel: string;
  onSaved: (saved: StaffSaved) => void;
  /** Buttons next to the save button. */
  children?: ReactNode;
};

/** Name, mobile, email and role: for a new invite and for a change. */
export function StaffForm({
  member,
  submitLabel,
  onSaved,
  children,
}: StaffFormProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    setError(null);
    const result = await send<StaffSaved>(
      member ? "PATCH" : "POST",
      member ? `/staff/${member.id}` : "/staff",
      {
        name: form.get("name"),
        mobile: form.get("mobile"),
        email: form.get("email"),
        roles: [form.get("role")],
      },
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!member) element.reset();
    onSaved(result.data);
  }

  return (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      {error && !Object.keys(error.fields).length && (
        <Notice tone="error">{error.message}</Notice>
      )}
      <Grid min={180} gap={10}>
        <TextField
          label="Name"
          name="name"
          autoComplete="off"
          defaultValue={member?.name}
          required
          error={error?.fields.name}
        />
        <TextField
          label="Mobile"
          name="mobile"
          type="tel"
          autoComplete="off"
          placeholder="Mobile number"
          defaultValue={member?.mobile ? phoneLabel(member.mobile) : ""}
          error={error?.fields.mobile}
        />
      </Grid>
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="off"
        autoCapitalize="none"
        placeholder="name@example.com"
        defaultValue={member?.email}
        required
        error={error?.fields.email}
      />
      <SelectField
        label="Role"
        name="role"
        defaultValue={member?.roles[0]}
        hint={
          <>
            Technician: sees only their own jobs, on the technician site.
            <br />
            Admin: does everything, on this site and the technician site.
          </>
        }
        error={error?.fields.roles}
      >
        {STAFF_ROLES.map((role) => (
          <option key={role} value={role}>
            {roleLabel([role])}
          </option>
        ))}
      </SelectField>
      <div className="row">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving" : submitLabel}
        </Button>
        {children}
      </div>
    </form>
  );
}
