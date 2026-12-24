import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

type NoticeProps = {
  /** error: something failed. success: it worked. info: good to know. */
  tone?: "error" | "success" | "info";
  children: ReactNode;
};

/** A message about what just happened. Screen readers read it out. */
export function Notice({ tone = "info", children }: NoticeProps) {
  return (
    <div
      className={cx("notice", `notice--${tone}`)}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
