"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  CheckField,
  FileButton,
  Grid,
  Notice,
  Photo,
  Pill,
  TextAreaField,
  TextField,
  type Tone,
} from "@/components/ui";
import { upload } from "@/lib/upload";

export type CompanyDetails = {
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  county: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  licenseNumber: string | null;
  contactName: string | null;
  contactEmail: string | null;
  logoFileId: string | null;
  taxRateBasisPoints: number;
  paymentInstructions: string | null;
  laborCentsPerHour: number;
  fuelCentsPerJob: number;
  disposalCentsPer100Gallons: number;
  holdReportUntilPaid: boolean;
  remindCustomers: boolean;
  sendInvoiceOnCompletion: boolean;
  textTechnicianOnBooking: boolean;
  technicianSeesPrices: boolean;
  chargeSavedCards: boolean;
  emailOn: boolean;
  textsOn: boolean;
  onlinePayments: keyof typeof ONLINE;
};

/** Paying on the invoice link, through Stripe. */
const ONLINE = {
  off: {
    label: "Off",
    tone: "neutral",
    text: "Customers cannot pay on the invoice link. It is switched on with a key from Stripe on the server.",
  },
  test: {
    label: "Test mode",
    tone: "amber",
    text: "The invoice link takes only test cards. No real money moves.",
  },
  on: {
    label: "On",
    tone: "green",
    text: "Customers pay on the invoice link, by card or from a bank account.",
  },
  refused: {
    label: "Not working",
    tone: "red",
    text: "Stripe refuses the key on the server, so nobody can pay online. Put a new key from Stripe there.",
  },
} as const satisfies Record<
  string,
  { label: string; tone: Tone; text: string }
>;

const DETAILS = [
  ["name", "Company name"],
  ["phone", "Phone"],
  ["email", "Email"],
  ["website", "Website"],
  ["address", "Address"],
  ["city", "City"],
  ["state", "State"],
  ["zip", "Zip code"],
  ["county", "County"],
  ["licenseNumber", "Hauler license number"],
  ["contactName", "Contact on manifests"],
  ["contactEmail", "Contact email on manifests"],
] as const;

const RULES = [
  [
    "holdReportUntilPaid",
    "Hold the service report until the invoice is paid in full",
  ],
  ["sendInvoiceOnCompletion", "Send the invoice when the job is completed"],
  ["remindCustomers", "Remind customers the day before a visit"],
  ["textTechnicianOnBooking", "Text the technician about a new booking"],
  ["technicianSeesPrices", "Technicians see prices on the job"],
] as const;

export function CompanySettings({ company }: { company: CompanyDetails }) {
  return (
    <div className="split">
      <div className="stack split__main">
        <Section title="Company details">
          {(errors) => (
            <>
              <p className="muted">
                Printed on quotes, invoices, reports and the state manifest.
              </p>
              <Grid min={200} gap={12}>
                {DETAILS.map(([name, label]) => (
                  <TextField
                    key={name}
                    label={label}
                    name={name}
                    maxLength={name === "state" ? 2 : undefined}
                    defaultValue={company[name] ?? ""}
                    error={errors[name]}
                  />
                ))}
              </Grid>
            </>
          )}
        </Section>
        <Section
          title="Billing"
          body={(form) => ({
            paymentInstructions: form.text("paymentInstructions"),
            taxRateBasisPoints: form.cents("taxRateBasisPoints"),
          })}
        >
          {(errors) => (
            <>
              <TextField
                label="Sales tax, percent"
                name="taxRateBasisPoints"
                inputMode="decimal"
                defaultValue={company.taxRateBasisPoints / 100}
                hint="Used for new jobs. Jobs that exist already keep their tax."
                error={errors.taxRateBasisPoints}
              />
              <TextAreaField
                label="How customers pay"
                name="paymentInstructions"
                defaultValue={company.paymentInstructions ?? ""}
                hint="Shown on every invoice and on its payment page."
                error={errors.paymentInstructions}
              />
            </>
          )}
        </Section>
        <Section
          title="What a job costs you"
          body={(form) => ({
            laborCentsPerHour: form.cents("laborCentsPerHour"),
            fuelCentsPerJob: form.cents("fuelCentsPerJob"),
            disposalCentsPer100Gallons: form.cents(
              "disposalCentsPer100Gallons",
            ),
          })}
        >
          {(errors) => (
            <>
              <p className="muted">
                Used to estimate the profit of a job. Only admins see it.
              </p>
              <Grid min={150} gap={12}>
                {(
                  [
                    ["laborCentsPerHour", "Labor, dollars per hour"],
                    ["fuelCentsPerJob", "Fuel, dollars per job"],
                    [
                      "disposalCentsPer100Gallons",
                      "Disposal, dollars per 100 gal",
                    ],
                  ] as const
                ).map(([name, label]) => (
                  <TextField
                    key={name}
                    label={label}
                    name={name}
                    inputMode="decimal"
                    defaultValue={(company[name] / 100).toFixed(2)}
                    error={errors[name]}
                  />
                ))}
              </Grid>
            </>
          )}
        </Section>
      </div>
      <div className="stack split__side">
        <Logo company={company} />
        <Section
          title="Rules"
          body={(form) =>
            Object.fromEntries(
              RULES.map(([name]) => [name, form.checked(name)]),
            )
          }
        >
          {() =>
            RULES.map(([name, label]) => (
              <CheckField key={name} name={name} defaultChecked={company[name]}>
                {label}
              </CheckField>
            ))
          }
        </Section>
        <OnlinePayments company={company} />
        <div className="card stack">
          <h2>Email and text</h2>
          <Channel name="Email" on={company.emailOn} />
          <Channel name="Text messages" on={company.textsOn} />
          <p className="muted">
            While a channel is off nothing is sent. The job diary shows what was
            not sent, and you can copy every link by hand.
          </p>
        </div>
      </div>
    </div>
  );
}

function OnlinePayments({ company }: { company: CompanyDetails }) {
  const { label, tone, text } = ONLINE[company.onlinePayments];
  const status = (
    <>
      <div className="spread">
        <span>Card and bank account</span>
        <Pill tone={tone}>{label}</Pill>
      </div>
      <p className="muted">{text}</p>
    </>
  );
  if (company.onlinePayments === "off") {
    return (
      <div className="card stack">
        <h2>Online payments</h2>
        {status}
      </div>
    );
  }
  return (
    <Section
      title="Online payments"
      body={(form) => ({ chargeSavedCards: form.checked("chargeSavedCards") })}
    >
      {() => (
        <>
          {status}
          <CheckField
            name="chargeSavedCards"
            defaultChecked={company.chargeSavedCards}
          >
            Charge the saved card when a job is completed
            <span className="subline">
              Only for customers who saved one. It takes the place of sending
              the invoice, so &quot;Send the invoice when the job is
              completed&quot; must be on too.
            </span>
          </CheckField>
        </>
      )}
    </Section>
  );
}

function Channel({ name, on }: { name: string; on: boolean }) {
  return (
    <div className="spread">
      <span>{name}</span>
      <Pill tone={on ? "green" : "neutral"}>{on ? "On" : "Off"}</Pill>
    </div>
  );
}

type SectionProps = {
  title: string;
  body?: Parameters<typeof ApiForm>[0]["body"];
  children: (errors: Record<string, string>) => React.ReactNode;
};

/** One part of the company settings, saved on its own. */
function Section({ title, body, children }: SectionProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  return (
    <section className="card stack" onChange={() => setSaved(false)}>
      <h2>{title}</h2>
      <ApiForm
        method="PATCH"
        path="/company"
        submitLabel="Save"
        body={
          body ??
          ((form) =>
            Object.fromEntries(
              DETAILS.map(([name]) => [name, form.text(name)]),
            ))
        }
        actions={
          <span className="muted" role="status">
            {saved && "Saved"}
          </span>
        }
        onSaved={() => {
          setSaved(true);
          router.refresh();
        }}
      >
        {children}
      </ApiForm>
    </section>
  );
}

function Logo({ company }: { company: CompanyDetails }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const result = await upload("PUT", "/company/logo", file);
    setBusy(false);
    if (result.ok) router.refresh();
    else setError(result.error.message);
  }

  return (
    <div className="card stack">
      <h2>Logo</h2>
      {error && <Notice tone="error">{error}</Notice>}
      {company.logoFileId ? (
        <Photo fileId={company.logoFileId} alt={`Logo of ${company.name}`} />
      ) : (
        <p className="muted">
          No logo yet. Documents show the company name instead.
        </p>
      )}
      <FileButton
        accept="image/png,image/jpeg"
        disabled={busy}
        onFiles={([file]) => void save(file)}
      >
        {busy ? "Saving" : "Upload logo"}
      </FileButton>
    </div>
  );
}
