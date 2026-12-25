import Link from "next/link";
import { Grid, Photo, Pill, ProgressBar } from "@/components/ui";
import { date, number } from "@/lib/format";
import { MANIFEST_STATUS, type Load } from "@/lib/loads";
import { routes } from "@/lib/routes";

/* Parts of a truck load shown on the loads page and on the load itself. */

/** "640 of 1,000 gallons. 360 gallons of room left." */
export function LoadFill({ load }: { load: Load }) {
  const { capacityGallons } = load.truck;
  const room = capacityGallons - load.collectedGallons;
  return (
    <>
      <ProgressBar
        value={
          capacityGallons ? (load.collectedGallons / capacityGallons) * 100 : 0
        }
      />
      <p>
        <b>
          {number(load.collectedGallons)} of {number(capacityGallons)} gallons.
        </b>{" "}
        {room >= 0
          ? `${number(room)} gallons of room left.`
          : `${number(-room)} gallons over the truck's size.`}
      </p>
    </>
  );
}

/** The jobs whose gallons went on the load, with their manifests. */
export function PickupTable({ load }: { load: Load }) {
  if (load.pickups.length === 0) {
    return <p className="muted">Nothing collected yet.</p>;
  }
  return (
    <table className="table table--cards">
      <thead>
        <tr>
          <th scope="col">Job</th>
          <th scope="col">Location</th>
          <th scope="col">Manifest</th>
          <th className="num" scope="col">
            Gallons
          </th>
        </tr>
      </thead>
      <tbody>
        {load.pickups.map((pickup) => (
          <tr key={pickup.id}>
            <td>
              {pickup.jobId ? (
                <Link href={routes.job(pickup.jobId)}>
                  <span className="cards-only">Job </span>
                  {pickup.jobNumber}
                </Link>
              ) : (
                "Already on the truck"
              )}
            </td>
            <td data-label="Location">
              {pickup.place ?? pickup.note ?? "On the truck"}
            </td>
            <td data-label="Manifest">
              {pickup.manifest ? (
                <Link
                  href={routes.manifest(pickup.manifest.id)}
                  title={MANIFEST_STATUS[pickup.manifest.status].label}
                >
                  {pickup.manifest.label}
                </Link>
              ) : (
                <span className="muted">None</span>
              )}
            </td>
            <td className="num" data-label="Gallons">
              {number(pickup.gallons)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3}>Total</td>
          <td className="num">{number(load.collectedGallons)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/** The gap pill: matching volumes, or the difference that needs a note. */
export function GapPill({ load }: { load: Load }) {
  if (load.gapGallons === null) return null;
  return load.gapGallons === 0 ? (
    <Pill tone="green">Volumes match</Pill>
  ) : (
    <Pill tone="amber">Difference found</Pill>
  );
}

/** What the facility received, who took the load, and the ticket. */
export function DisposalFacts({
  load,
  facilityCertified,
}: {
  load: Load;
  facilityCertified?: boolean;
}) {
  const disposal = load.disposal;
  if (!disposal?.recordedAt) {
    return (
      <p className="muted">
        Not emptied yet. The technician records the disposal run on their phone,
        with the ticket and both signatures.
      </p>
    );
  }
  return (
    <>
      <Grid columns={2}>
        <Fact label="Disposal facility">{disposal.facility ?? "Not set"}</Fact>
        <Fact label="Date of disposal">
          {disposal.disposedOn ? date(disposal.disposedOn) : "Not set"}
        </Fact>
        <Fact label="Gallons collected">{number(load.collectedGallons)}</Fact>
        <Fact label="Gallons received">
          {disposal.gallonsReceived === null
            ? "Not set"
            : number(disposal.gallonsReceived)}
        </Fact>
        <Fact label="Ticket number">{disposal.ticketNumber ?? "Not set"}</Fact>
        {facilityCertified !== undefined && (
          <Fact label="Facility permitted">
            {facilityCertified ? "Yes" : "No"}
          </Fact>
        )}
        <Fact label="Taken by">
          {disposal.takenBy ?? "Not set"}, {load.truck.name}
        </Fact>
        <Fact label="Facility operator">
          {disposal.operatorName ?? "Not set"}
        </Fact>
      </Grid>
      <div className="row">
        {disposal.ticketPhotoFileId ? (
          <Photo
            fileId={disposal.ticketPhotoFileId}
            alt={`Ticket of load ${load.label}`}
            width={140}
            height={105}
          />
        ) : (
          <span className="muted">No ticket photo.</span>
        )}
        <p style={{ flex: "1 1 160px" }}>
          {load.signed
            ? "Signed by the hauler and the facility operator."
            : "Not signed yet: the hauler and the facility operator sign on the technician's phone."}
          {load.gapText &&
            (load.status === "closed"
              ? ` ${capital(load.gapText)}.`
              : ` ${capital(load.gapText)}: add a note before closing.`)}
        </p>
      </div>
      {disposal.note && (
        <p className="muted pre-line">Note from the run: {disposal.note}</p>
      )}
    </>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <p>
      <span className="label">{label}</span>
      <br />
      {children}
    </p>
  );
}
