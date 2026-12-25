"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  CheckField,
  Dialog,
  EmptyState,
  Grid,
  Notice,
  Pill,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import {
  CATEGORIES,
  durationLabel,
  DURATIONS,
  type JobTemplate,
  type PriceItem,
} from "@/lib/jobs";
import type { FormSummary } from "@/lib/forms";
import { useAction } from "@/lib/useAction";

type TemplateSettingsProps = {
  templates: JobTemplate[];
  prices: PriceItem[];
  forms: FormSummary[];
  canEdit: boolean;
};

export function TemplateSettings({
  templates,
  prices,
  forms,
  canEdit,
}: TemplateSettingsProps) {
  const [open, setOpen] = useState<Partial<JobTemplate> | null>(null);
  return (
    <div className="card card--flush">
      <div className="card__header">
        <h2>Job templates</h2>
        {canEdit && (
          <Button variant="secondary" onClick={() => setOpen({})}>
            Add template
          </Button>
        )}
      </div>
      {templates.length === 0 && (
        <EmptyState title="No templates yet">
          A job needs a template. Add the first one.
        </EmptyState>
      )}
      {templates.map((template) => (
        <div className="list-row" key={template.id}>
          <div style={{ flex: "1 1 200px" }}>
            <b>{template.name}</b>
            <span className="subline">
              {CATEGORIES[template.category]},{" "}
              {durationLabel(template.durationMinutes)} on site.{" "}
              {template.addsCleaningPrice
                ? "Price by trap size."
                : "Price by hand."}{" "}
              Report: {formName(forms, template.formId)}.
            </span>
          </div>
          {template.createsManifest && <Pill tone="green">Manifest</Pill>}
          {canEdit && (
            <Button
              variant="secondary"
              aria-label={`Edit ${template.name}`}
              onClick={() => setOpen(template)}
            >
              Edit
            </Button>
          )}
        </div>
      ))}
      {open && (
        <TemplateDialog
          template={open}
          prices={prices}
          forms={forms}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** The form a template's jobs use: its own, or else the first one. */
function formName(forms: FormSummary[], formId: string | null): string {
  const form = forms.find((item) => item.id === formId) ?? forms[0];
  return form?.name ?? "the standard service report";
}

function TemplateDialog({
  template,
  prices,
  forms,
  onClose,
}: {
  template: Partial<JobTemplate>;
  prices: PriceItem[];
  forms: FormSummary[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const quantities = new Map(
    template.lines?.map((line) => [line.priceItemId, line.quantity]),
  );
  // Prices by trap size come with the box below, not one by one.
  const extras = prices.filter((item) => item.capacityFrom === null);
  return (
    <Dialog
      title={template.id ? "Edit template" : "Add template"}
      wide
      onClose={onClose}
    >
      {error && <Notice tone="error">{error.message}</Notice>}
      <ApiForm
        method={template.id ? "PATCH" : "POST"}
        path={template.id ? `/job-templates/${template.id}` : "/job-templates"}
        submitLabel="Save"
        body={(form) => ({
          name: form.text("name"),
          description: form.text("description"),
          instructions: form.text("instructions"),
          category: form.text("category"),
          durationMinutes: form.number("durationMinutes"),
          addsCleaningPrice: form.checked("addsCleaningPrice"),
          createsManifest: form.checked("createsManifest"),
          formId: form.text("formId") || null,
          lines: form.all("items").map((priceItemId) => ({
            priceItemId,
            quantity: quantities.get(priceItemId) ?? 1,
          })),
        })}
        actions={
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            {template.id && (
              <Button
                variant="quiet"
                disabled={busy}
                onClick={() =>
                  void run(
                    "PATCH",
                    `/job-templates/${template.id}`,
                    { archived: true },
                    onClose,
                  )
                }
              >
                Remove
              </Button>
            )}
          </>
        }
        onSaved={() => {
          onClose();
          router.refresh();
        }}
      >
        {(errors) => (
          <>
            <Grid min={200} gap={12}>
              <TextField
                label="Name"
                name="name"
                defaultValue={template.name}
                autoComplete="off"
                error={errors.name}
              />
              <TextField
                label="Description on the quote"
                name="description"
                defaultValue={template.description}
                autoComplete="off"
                error={errors.description}
              />
              <SelectField
                label="Job category"
                name="category"
                defaultValue={template.category ?? "standard"}
              >
                {Object.entries(CATEGORIES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Time on site"
                name="durationMinutes"
                defaultValue={template.durationMinutes ?? 60}
              >
                {DURATIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {durationLabel(minutes)}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Service report form"
                name="formId"
                defaultValue={template.formId ?? ""}
                error={errors.formId}
              >
                <option value="">
                  {forms[0]
                    ? `The first form: ${forms[0].name}`
                    : "The standard service report"}
                </option>
                {forms.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
            </Grid>
            <TextAreaField
              label="Instructions for the technician"
              name="instructions"
              defaultValue={template.instructions ?? ""}
              error={errors.instructions}
            />
            <CheckField
              name="addsCleaningPrice"
              defaultChecked={template.addsCleaningPrice ?? true}
            >
              Add the cleaning price by trap size
            </CheckField>
            <CheckField
              name="createsManifest"
              defaultChecked={template.createsManifest ?? true}
            >
              Create a grease waste manifest
            </CheckField>
            {extras.length > 0 && (
              <fieldset className="stack gap-8 plain-fieldset">
                <legend className="label">Always add these items</legend>
                {extras.map((item) => (
                  <CheckField
                    key={item.id}
                    name="items"
                    value={item.id}
                    defaultChecked={quantities.has(item.id)}
                  >
                    {item.description}
                  </CheckField>
                ))}
              </fieldset>
            )}
          </>
        )}
      </ApiForm>
    </Dialog>
  );
}
