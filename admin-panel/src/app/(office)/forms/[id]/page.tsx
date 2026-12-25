import type { Metadata } from "next";
import { Suspense } from "react";
import { FormBuilder } from "@/components/forms/FormBuilder";
import { PageSkeleton } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import type { FormView } from "@/lib/forms";

export const metadata: Metadata = { title: "Form" };

/** Office 9. Forms builder: the owner changes it, the office reads it. */
export default function FormPage(props: PageProps<"/forms/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FormContent {...props} />
    </Suspense>
  );
}

async function FormContent({ params }: PageProps<"/forms/[id]">) {
  const { id } = await params;
  const [user, form] = await Promise.all([
    getCurrentUser(),
    apiGet<FormView>(`/forms/${encodeURIComponent(id)}`),
  ]);
  return (
    <FormBuilder
      key={form.id}
      form={form}
      canEdit={user.roles.includes("owner") && !form.archived}
    />
  );
}
