import type { Metadata } from "next";
import { Suspense } from "react";
import { FormBuilder } from "@/components/forms/FormBuilder";
import { PageSkeleton } from "@/components/ui";
import { apiGet } from "@/lib/api";
import type { FormView } from "@/lib/forms";

export const metadata: Metadata = { title: "Form" };

/** Office 9. Forms builder. */
export default function FormPage(props: PageProps<"/forms/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FormContent {...props} />
    </Suspense>
  );
}

async function FormContent({ params }: PageProps<"/forms/[id]">) {
  const { id } = await params;
  const form = await apiGet<FormView>(`/forms/${encodeURIComponent(id)}`);
  return <FormBuilder key={form.id} form={form} />;
}
