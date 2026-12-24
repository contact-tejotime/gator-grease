import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

type AvatarProps = {
  /** green is the default. dark is the signed-in user. amber marks "nobody yet". */
  tone?: "green" | "blue" | "amber" | "dark";
  /** Initials, two letters. */
  children: ReactNode;
};

export function Avatar({ tone = "green", children }: AvatarProps) {
  return (
    <span className={cx("avatar", tone !== "green" && `avatar--${tone}`)}>
      {children}
    </span>
  );
}
