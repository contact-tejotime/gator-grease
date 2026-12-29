import type { Metadata } from "next";
import { MobileShell } from "@/components/mobile/MobileShell";
import { Button } from "@/components/ui";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <MobileShell>
      <main className="mobile__body mobile__body--slim">
        <h1>This page does not exist</h1>
        <p className="muted">
          The address is wrong, or your login does not open this page.
        </p>
        <Button href="/" block>
          Go to the start page
        </Button>
      </main>
    </MobileShell>
  );
}
