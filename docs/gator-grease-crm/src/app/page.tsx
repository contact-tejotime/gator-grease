import Link from "next/link";
import { Grid } from "@/components/ui";
import { type ScreenRole, screens } from "@/lib/screens";

const groups: Array<{ role: ScreenRole; title: string; note: string }> = [
  {
    role: "office",
    title: "Office portal",
    note: "Owner and office staff, on a computer.",
  },
  {
    role: "technician",
    title: "Technician portal",
    note: "On a phone, in the browser. No app to install.",
  },
  {
    role: "customer",
    title: "Customer pages",
    note: "Links sent by email or text, and the customer portal.",
  },
];

/**
 * Index of every screen. The design has no login yet, so this page stands in
 * for it. Replace it with a sign-in that sends each role to its portal.
 */
export default function ScreenIndexPage() {
  return (
    <div className="portal">
      <header className="portal__header spread">
        <div className="brand">
          <span className="brand__logo">G</span>
          Gator Grease CRM
        </div>
        <span>Design handoff, sample data</span>
      </header>
      <main className="page portal__main">
        <div>
          <h1>All screens</h1>
          <p className="muted">
            The 29 screens of the approved design, in the order of the flow:
            quote, booking, visit, truck load, invoice, payment, report.
          </p>
        </div>
        {groups.map((group) => (
          <section key={group.role} className="stack">
            <div>
              <h2>{group.title}</h2>
              <p className="muted">{group.note}</p>
            </div>
            <Grid min={240}>
              {screens
                .filter((screen) => screen.role === group.role)
                .map((screen) => (
                  <Link
                    key={screen.href}
                    href={screen.href}
                    className="card card--link stack gap-4"
                  >
                    <span className="label">{screen.design}</span>
                    <b className="text-md">{screen.name}</b>
                    <span className="muted">{screen.purpose}</span>
                  </Link>
                ))}
            </Grid>
          </section>
        ))}
      </main>
    </div>
  );
}
