"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui";
import { routes } from "@/lib/routes";

/** Search of the whole office. The "/" key jumps to it. */
export function SearchBox() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const q = useSearchParams().get("q") ?? "";

  useEffect(() => {
    function focus(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      const typing =
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (event.key !== "/" || typing || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);

  return (
    <form
      className="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const text = input.current?.value.trim() ?? "";
        if (text) router.push(`${routes.search}?q=${encodeURIComponent(text)}`);
      }}
    >
      <Icon name="search" />
      <input
        // A new key shows the text of the page that was opened.
        key={q}
        ref={input}
        type="search"
        aria-label="Search"
        placeholder="Search jobs, customers, addresses"
        defaultValue={q}
        enterKeyHint="search"
      />
      <span className="kbd">/</span>
    </form>
  );
}
