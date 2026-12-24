"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Button } from "./Button";

/** The address of this page with some of its settings changed. */
export function useAddress() {
  const pathname = usePathname();
  const current = useSearchParams();
  return (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(current);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };
}

type FilterProps = {
  /** Name in the address, for example "county". */
  name: string;
  /** Shown before the choice, for example "County". */
  label: string;
  /** Value to words. The first one is used when the address has none. */
  options: [value: string, label: string][];
};

/** A filter above a list. It lives in the address, so a view can be shared. */
export function Filter({ name, label, options }: FilterProps) {
  const router = useRouter();
  const address = useAddress();
  const value = useSearchParams().get(name) ?? options[0]?.[0] ?? "";
  const [pending, start] = useTransition();
  return (
    <label className={cx("chip chip--select", pending && "is-pending")}>
      <span>{label}:</span>
      <select
        value={value}
        onChange={(event) => {
          const chosen = event.target.value;
          start(() =>
            router.replace(
              address({
                [name]: chosen === options[0]?.[0] ? null : chosen,
                page: null,
              }),
              { scroll: false },
            ),
          );
        }}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

type PagerProps = {
  page: number;
  pageSize: number;
  total: number;
  /** "customers" */
  noun: string;
};

/** "Showing 1 to 25 of 64 customers", with Previous and Next. */
export function Pager({ page, pageSize, total, noun }: PagerProps) {
  const address = useAddress();
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const link = (target: number, label: string, exists: boolean) => (
    <Button
      variant="secondary"
      href={
        exists ? address({ page: target > 1 ? `${target}` : null }) : undefined
      }
      disabled={!exists}
    >
      {label}
    </Button>
  );
  return (
    <div className="card__footer">
      <span className="muted">
        {total <= pageSize
          ? `${total} ${noun}`
          : `Showing ${from} to ${to} of ${total} ${noun}`}
      </span>
      {total > pageSize && (
        <div className="row">
          {link(page - 1, "Previous", page > 1)}
          {link(page + 1, "Next", to < total)}
        </div>
      )}
    </div>
  );
}

/** Shown instead of a list that has nothing in it. */
export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <b>{title}</b>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}
