import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageHead, PageSkeleton, Pill } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Search" };

type Result = {
  kind: "job" | "customer" | "location";
  id: string;
  title: string;
  detail: string;
  customerId?: string;
};

const KINDS = {
  job: { label: "Job", href: (item: Result) => routes.job(item.id) },
  customer: {
    label: "Customer",
    href: (item: Result) => routes.customer(item.id),
  },
  location: {
    label: "Location",
    href: (item: Result) => routes.location(item.id),
  },
} as const;

/** What the search box of the top bar found. */
export default function SearchPage(props: PageProps<"/search">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Results {...props} />
    </Suspense>
  );
}

async function Results({ searchParams }: PageProps<"/search">) {
  const q = one((await searchParams).q)?.slice(0, 100) ?? "";
  const { results } = await apiGet<{ results: Result[] }>(
    `/search?q=${encodeURIComponent(q)}`,
  );
  return (
    <>
      <PageHead title={q ? `Search: ${q}` : "Search"} />
      <div className="card card--flush">
        {results.length === 0 && (
          <EmptyState title="Nothing found">
            {q.length < 2
              ? "Type at least 2 letters."
              : "Try a job number, or a part of the name, the address or the phone number."}
          </EmptyState>
        )}
        {results.map((item) => (
          <Link
            key={`${item.kind}-${item.id}`}
            href={KINDS[item.kind].href(item)}
            className="list-row list-row--link"
          >
            <span className="grow">
              <b>{item.title}</b>
              <span className="subline">{item.detail}</span>
            </span>
            <Pill>{KINDS[item.kind].label}</Pill>
          </Link>
        ))}
      </div>
    </>
  );
}
