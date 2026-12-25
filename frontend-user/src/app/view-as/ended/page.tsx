import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { one } from "@/lib/query";

export const metadata: Metadata = { title: "Customer portal closed" };

type Props = PageProps<"/view-as/ended">;

/** Where the office's look at a customer's portal ends, or a used link. */
export default function ViewAsEndedPage(props: Props) {
  return (
    <AuthShell>
      <Ended {...props} />
    </AuthShell>
  );
}

async function Ended({ searchParams }: Props) {
  const left = one((await searchParams).left) === "1";
  return (
    <div className="card stack">
      <h1>{left ? "You left the customer's portal" : "This link has ended"}</h1>
      <p>
        {left
          ? "You can close this tab."
          : "A link to a customer's portal works once, for 10 minutes."}{" "}
        To look again, open the customer on the office site and choose View
        portal.
      </p>
    </div>
  );
}
