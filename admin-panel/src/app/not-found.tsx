import type { Metadata } from "next";
import { Button } from "@/components/ui";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="portal">
      <main className="page portal__main">
        <h1>This page does not exist</h1>
        <p className="muted">
          The address is wrong, or your login does not open this page.
        </p>
        <div className="row">
          <Button href="/">Go to the start page</Button>
        </div>
      </main>
    </div>
  );
}
