import Link from "next/link";
import type { ReactNode } from "react";

type PageHeadProps = {
  title: ReactNode;
  /** The pages above this one, from the top down. */
  trail?: { label: string; href: string }[];
  /** One line under the title. */
  detail?: ReactNode;
  /** Buttons on the right. */
  children?: ReactNode;
};

/** Top of a page: where it is, what it is, and its main actions. */
export function PageHead({ title, trail, detail, children }: PageHeadProps) {
  return (
    <div className="spread">
      <div>
        {trail && (
          <p className="muted">
            {trail.map((step) => (
              <span key={step.href}>
                <Link href={step.href}>{step.label}</Link> /{" "}
              </span>
            ))}
          </p>
        )}
        <h1>{title}</h1>
        {detail && <div className="muted">{detail}</div>}
      </div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}
