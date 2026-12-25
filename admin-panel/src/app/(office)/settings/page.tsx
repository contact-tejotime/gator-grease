import type { Metadata } from "next";
import { Suspense } from "react";
import {
  AuthoritySettings,
  type AuthorityList,
} from "@/components/settings/AuthoritySettings";
import {
  CompanySettings,
  type CompanyDetails,
} from "@/components/settings/CompanySettings";
import { DisposalSettings } from "@/components/settings/DisposalSettings";
import { PriceSettings } from "@/components/settings/PriceSettings";
import { SchedulingSettings } from "@/components/settings/SchedulingSettings";
import { StaffSettings } from "@/components/settings/StaffSettings";
import { TemplateSettings } from "@/components/settings/TemplateSettings";
import { TruckSettings } from "@/components/settings/TruckSettings";
import { PageHead, PageSkeleton, Tab, Tabs } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import type { FormSummary } from "@/lib/forms";
import type { JobTemplate, PriceItem } from "@/lib/jobs";
import type { Facility, ManifestRule } from "@/lib/loads";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";
import type { ClosedDay, Queue, Truck } from "@/lib/scheduling";
import type { StaffMember } from "@/lib/staff";

export const metadata: Metadata = { title: "Settings" };

const TABS = {
  staff: "Staff",
  prices: "Price list",
  templates: "Job templates",
  trucks: "Trucks",
  scheduling: "Scheduling",
  manifests: "Manifests",
  company: "Company",
} as const;
type TabName = keyof typeof TABS;

/** Office 13. Settings, one tab per subject. */
export default function SettingsPage(props: PageProps<"/settings">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings {...props} />
    </Suspense>
  );
}

async function Settings({ searchParams }: PageProps<"/settings">) {
  const chosen = one((await searchParams).tab);
  const tab: TabName = chosen && chosen in TABS ? (chosen as TabName) : "staff";
  const user = await getCurrentUser();
  const isOwner = user.roles.includes("owner");
  return (
    <>
      <PageHead
        title="Settings"
        detail={isOwner ? undefined : "Only the owner can change most of this."}
      />
      <Tabs label="Settings">
        {(Object.keys(TABS) as TabName[]).map((name) => (
          <Tab
            key={name}
            href={name === "staff" ? routes.settings : routes.settingsTab(name)}
            active={tab === name}
          >
            {TABS[name]}
          </Tab>
        ))}
      </Tabs>
      {tab === "staff" && <Staff isOwner={isOwner} ownId={user.id} />}
      {tab === "prices" && <Prices isOwner={isOwner} />}
      {tab === "templates" && <Templates isOwner={isOwner} />}
      {tab === "trucks" && <Trucks isOwner={isOwner} />}
      {tab === "scheduling" && <Scheduling isOwner={isOwner} />}
      {tab === "manifests" && <Manifests isOwner={isOwner} />}
      {tab === "company" && <CompanyTab isOwner={isOwner} />}
    </>
  );
}

async function Staff({ isOwner, ownId }: { isOwner: boolean; ownId: string }) {
  const { staff } = await apiGet<{ staff: StaffMember[] }>("/staff");
  return <StaffSettings staff={staff} canEdit={isOwner} ownId={ownId} />;
}

async function Prices({ isOwner }: { isOwner: boolean }) {
  const { items } = await apiGet<{ items: PriceItem[] }>("/price-list");
  return <PriceSettings items={items} canEdit={isOwner} />;
}

async function Templates({ isOwner }: { isOwner: boolean }) {
  const [{ templates }, { items }, { forms }] = await Promise.all([
    apiGet<{ templates: JobTemplate[] }>("/job-templates"),
    apiGet<{ items: PriceItem[] }>("/price-list"),
    apiGet<{ forms: FormSummary[] }>("/forms"),
  ]);
  return (
    <TemplateSettings
      templates={templates}
      prices={items}
      forms={forms}
      canEdit={isOwner}
    />
  );
}

async function CompanyTab({ isOwner }: { isOwner: boolean }) {
  const company = await apiGet<CompanyDetails>("/company");
  return <CompanySettings company={company} canEdit={isOwner} />;
}

async function Trucks({ isOwner }: { isOwner: boolean }) {
  const [{ trucks }, { staff }] = await Promise.all([
    apiGet<{ trucks: Truck[] }>("/trucks"),
    apiGet<{ staff: StaffMember[] }>("/staff"),
  ]);
  return (
    <TruckSettings
      trucks={trucks}
      technicians={staff.filter(
        (person) =>
          person.roles.includes("technician") && person.status !== "revoked",
      )}
      canEdit={isOwner}
    />
  );
}

async function Scheduling({ isOwner }: { isOwner: boolean }) {
  const [{ queues }, { days }] = await Promise.all([
    apiGet<{ queues: Queue[] }>("/queues"),
    apiGet<{ days: ClosedDay[] }>("/closed-days"),
  ]);
  return (
    <SchedulingSettings queues={queues} closedDays={days} canEdit={isOwner} />
  );
}

async function Manifests({ isOwner }: { isOwner: boolean }) {
  const [authorities, { facility }, { rules }] = await Promise.all([
    apiGet<AuthorityList>("/authorities"),
    apiGet<{ facility: Facility | null }>("/disposal-facility"),
    apiGet<{ rules: Required<ManifestRule>[] }>("/manifest-rules"),
  ]);
  return (
    <div className="stack">
      <DisposalSettings facility={facility} rules={rules} canEdit={isOwner} />
      <AuthoritySettings {...authorities} />
    </div>
  );
}
