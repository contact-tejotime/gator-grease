"use client";

import { useEffect, useState } from "react";
import { Avatar, Icon } from "@/components/ui";
import { dateTime, time } from "@/lib/format";
import { visitPath, type Visit } from "@/lib/scheduling";
import { load } from "@/lib/send";
import { initials, phoneLabel } from "@/lib/user";

const EVERY = 60_000;

/** The visit, with the arrival time kept fresh while the technician drives. */
export function LiveVisit({ token, first }: { token: string; first: Visit }) {
  const [visit, setVisit] = useState(first);

  useEffect(() => {
    if (!visit.live) return;
    const timer = setInterval(() => {
      void load<Visit>(visitPath(token)).then((fresh) => {
        if (fresh) setVisit(fresh);
      });
    }, EVERY);
    return () => clearInterval(timer);
  }, [token, visit.live]);

  const { company, technician } = visit;
  const tz = company.timeZone;
  const who = technician.name.split(" ")[0] ?? technician.name;
  const title =
    visit.status === "on_my_way"
      ? `${who} is on the way`
      : visit.status === "on_site"
        ? `${who} is at your door`
        : visit.status === "done"
          ? "Your visit is done"
          : visit.status === "scheduled"
            ? `${who} comes ${dateTime(visit.startsAt, tz)}`
            : "This visit was changed";

  return (
    <>
      <header className="mobile__header">
        <span className="muted">{company.name}</span>
        <h1>{title}</h1>
        <span className="muted">
          {visit.place}. {visit.description}.
        </span>
      </header>
      <main className="mobile__body gap-10">
        <div className="card stack gap-6">
          {visit.status === "on_my_way" && visit.arrivesAt ? (
            <>
              <b className="text-xl">
                Arrives about {time(visit.arrivesAt, tz)}
              </b>
              <span className="muted">
                Booked for {dateTime(visit.startsAt, tz)}. This page updates
                by itself.
              </span>
            </>
          ) : visit.status === "on_site" && visit.startedAt ? (
            <>
              <b className="text-xl">Started {time(visit.startedAt, tz)}</b>
              <span className="muted">
                You get the report after the invoice is paid.
              </span>
            </>
          ) : visit.status === "done" ? (
            <>
              <b className="text-xl">
                Finished{" "}
                {visit.finishedAt ? time(visit.finishedAt, tz) : "today"}
              </b>
              <span className="muted">Thank you for your business.</span>
            </>
          ) : (
            <>
              <b className="text-xl">{dateTime(visit.startsAt, tz)}</b>
              <span className="muted">
                {visit.status === "scheduled"
                  ? "You get a text when the technician leaves for your place."
                  : company.phone
                    ? `Call us at ${phoneLabel(company.phone)} for the new time.`
                    : "Contact us for the new time."}
              </span>
            </>
          )}
        </div>
        <div className="card row" style={{ flexWrap: "nowrap" }}>
          <Avatar>{initials(technician.name)}</Avatar>
          <div className="grow">
            <b>{technician.name}</b>
            <span className="subline" style={{ fontSize: 13 }}>
              Technician
            </span>
          </div>
          {technician.phone && (
            <a className="btn btn--secondary" href={`tel:${technician.phone}`}>
              <Icon name="phone" /> Call
            </a>
          )}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          {visit.live
            ? `Sent by text and email when ${who} tapped On my way. The time stops updating on arrival.`
            : "This link stays yours. Keep it for the next visit messages."}
        </p>
      </main>
    </>
  );
}
