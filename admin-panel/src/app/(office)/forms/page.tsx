import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AddForm } from "@/components/forms/AddForm";
import { EmptyState, PageHead, PageSkeleton, Pill } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import type { FormSummary } from "@/lib/forms";
import { dateTime, plural } from "@/lib/format";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Forms" };

/** The service reports technicians fill in, one per job template. */
export default function FormsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Forms />
    </Suspense>
  );
}

async function Forms() {
  const [user, { forms }] = await Promise.all([
    getCurrentUser(),
    apiGet<{ forms: FormSummary[] }>("/forms"),
  ]);
  const isOwner = user.roles.includes("owner");
  return (
    <>
      <PageHead
        title="Forms"
        detail="The service reports technicians fill in on site"
      >
        {isOwner && <AddForm />}
      </PageHead>
      <div className="card card--flush">
        {forms.length === 0 && (
          <EmptyState title="No forms yet">
            The first job a technician starts gets the standard grease trap
            service report.{isOwner ? " You can also add it now." : ""}
          </EmptyState>
        )}
        {forms.map((form, index) => (
          <div className="list-row" key={form.id}>
            <div style={{ flex: "1 1 240px" }}>
              <Link href={routes.form(form.id)}>
                <b>{form.name}</b>
              </Link>
              <span className="subline">
                {plural(form.questionCount, "question")}. Version {form.version}
                , saved {dateTime(form.updatedAt, user.company.timeZone)}.
              </span>
              <span className="subline">
                {form.templates.length > 0
                  ? `Used by ${form.templates.join(", ")}.`
                  : index === 0
                    ? "Used by templates that have no form of their own."
                    : "No template uses it yet."}
              </span>
            </div>
            <Pill tone="neutral">{form.badge}</Pill>
          </div>
        ))}
      </div>
      <p className="muted">
        Saving a form makes a new version. Reports already started keep the
        questions they began with.
      </p>
    </>
  );
}
