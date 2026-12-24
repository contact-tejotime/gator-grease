import type { Metadata } from "next";
import { Suspense } from "react";
import { ChooseTime } from "@/components/customer/ChooseTime";
import { DeadLink } from "@/components/mobile/DeadLink";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { apiFind } from "@/lib/api";
import { plural } from "@/lib/format";
import { timesPath, type Offers } from "@/lib/scheduling";
import { phoneLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Choose a time" };

type Props = PageProps<"/times/[token]">;

/** Customer B0. Choose a time for the visit. */
export default function TimesPage({ params }: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TimesContent params={params} />
    </Suspense>
  );
}

async function TimesContent({ params }: Pick<Props, "params">) {
  const { token } = await params;
  const offers = await apiFind<Offers>(timesPath(token));
  if (!offers) return <DeadLink what="choose a time" />;
  const { company } = offers;
  return (
    <>
      <header className="mobile__header">
        <span className="muted">{company.name}</span>
        <h1>
          {offers.state === "chosen"
            ? "Your visit is booked"
            : offers.state === "closed"
              ? "These times are no longer open"
              : "Choose a time for your visit"}
        </h1>
        <span className="muted">
          {offers.place}. {offers.description}, about{" "}
          {plural(offers.durationMinutes, "minute")}.
        </span>
      </header>
      {offers.state === "open" ? (
        <ChooseTime token={token} offers={offers} />
      ) : (
        <main className="mobile__body">
          <div className="card stack gap-6">
            {offers.state === "chosen" && offers.chosen ? (
              <>
                <b className="text-xl">{offers.chosen.label}</b>
                <span className="muted">
                  You get a reminder the day before, and a text when the
                  technician is on the way.
                </span>
              </>
            ) : (
              <>
                <b>This visit was booked another way, or the times passed.</b>
                <span className="muted">
                  {company.phone
                    ? `Call us at ${phoneLabel(company.phone)}, and we will find a time.`
                    : "Contact us, and we will find a time."}
                </span>
              </>
            )}
          </div>
        </main>
      )}
    </>
  );
}
