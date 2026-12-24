import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { PhotoCapture } from "@/components/photos/PhotoCapture";
import type { PickedPhoto } from "@/components/photos/photoFiles";
import { Button, ProgressBar } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Before photos" };

type Props = PageProps<"/tech/jobs/[jobId]/photos">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Sample content from the design: replace with the photos of the job. */
const beforePhotos: PickedPhoto[] = [
  {
    id: "photo-1",
    placeholder: "Photo 1",
    caption: "Trap 1, lid on",
    status: "uploaded",
  },
  {
    id: "photo-2",
    placeholder: "Photo 2",
    caption: "Trap 2, lid on",
    status: "uploaded",
  },
  {
    id: "photo-3",
    placeholder: "Photo 3",
    caption: "Floor by trap 1",
    status: "uploading",
    progress: 60,
  },
];

/**
 * Technician 2a. Before photos.
 *
 * The design shows the "before" question. The "after" and "completed work
 * area" questions of the report use the same screen without the damage
 * question.
 */
export default function TechPhotosPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechPhotosContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TechPhotosContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.job(jobId)}>Back to job</Link>
        <h1>Before photos</h1>
        <span className="muted">Question 5 of 23. Palm Diner, job 17.</span>
      </header>
      <main className="mobile__body gap-8">
        <ProgressBar value={22} />
        <p>
          Photograph each trap and the area around it before you open anything.
          The photos are your proof if damage is reported later.
        </p>
        <PhotoCapture
          initialPhotos={beforePhotos}
          initialDamage={{
            damageSeen: true,
            description: "Cracked floor tile left of trap 1. See photo 3.",
          }}
        />
        <p className="muted" style={{ fontSize: 13 }}>
          Each photo is saved with the time, the place and your name. If the
          signal drops, photos wait on this phone and upload by themselves.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          href={routes.tech.job(jobId)}
          variant="secondary"
          style={{ flex: 1, minHeight: 54 }}
        >
          Previous
        </Button>
        <Button
          href={routes.tech.report(jobId)}
          style={{ flex: 2, minHeight: 54, fontSize: 16 }}
        >
          Next
        </Button>
      </footer>
    </>
  );
}
