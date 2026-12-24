import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  Button,
  CheckRow,
  Grid,
  PageSkeleton,
  Pill,
  TextButton,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Grease trap service report" };

type Props = PageProps<"/office/forms/[formId]">;

export function generateStaticParams() {
  return [{ formId: SAMPLE.formId }];
}

/** Office 9. Forms builder. */
export default function FormBuilderPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a form shares one prefetch.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FormBuilderContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function FormBuilderContent({ params }: Pick<Props, "params">) {
  const { formId } = await params;
  // The design shows one form. Replace this check with a data fetch.
  if (formId !== SAMPLE.formId) notFound();

  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">
            <Link href={routes.office.forms}>Forms</Link> / Grease trap service
            report
          </p>
          <h1>Grease trap service report</h1>
        </div>
        <div className="row">
          <Button variant="secondary">Export form</Button>
          <Button href={routes.tech.report(SAMPLE.jobId)} variant="secondary">
            Preview on phone
          </Button>
          <Button>Save form</Button>
        </div>
      </div>
      <Grid min={300}>
        <div className="card stack span-2">
          <div className="spread">
            <h2>Questions</h2>
            <div className="row">
              <Button variant="secondary">Add question</Button>
              <Button variant="secondary">Duplicate</Button>
              <Button variant="secondary">Move up</Button>
              <Button variant="secondary">Move down</Button>
            </div>
          </div>
          <div className="table-scroll">
            <table className="table" style={{ minWidth: 520 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "8%" }}>
                    No.
                  </th>
                  <th scope="col" style={{ width: "50%" }}>
                    Question
                  </th>
                  <th scope="col" style={{ width: "24%" }}>
                    Answer type
                  </th>
                  <th scope="col" style={{ width: "18%" }}>
                    Rule
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>1</td>
                  <td>Removal date</td>
                  <td>Date</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>2</td>
                  <td>Driver name</td>
                  <td>Text</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>3</td>
                  <td>Tank gallons, tanks 1 to 4</td>
                  <td>Number</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>4</td>
                  <td>Site access and safety checks</td>
                  <td>Multiple choice</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>5</td>
                  <td>Before cleaning</td>
                  <td>Photo</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>6</td>
                  <td>Unit condition and location by trap</td>
                  <td>Long text</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>7</td>
                  <td>Grease thickness, inches</td>
                  <td>Number</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>8</td>
                  <td>Sludge thickness, inches</td>
                  <td>Number</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>9</td>
                  <td>Trap 1 gallons removed</td>
                  <td>Number</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>10</td>
                  <td>Additional traps 2 to 8, gallons by unit</td>
                  <td>Number</td>
                  <td>
                    <Pill tone="neutral">Optional</Pill>
                  </td>
                </tr>
                <tr>
                  <td>11</td>
                  <td>Total gallons removed</td>
                  <td>Number, added up</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>12</td>
                  <td>Gray water, gallons</td>
                  <td>Number</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>13</td>
                  <td>FOG collected, gallons</td>
                  <td>Number</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>14</td>
                  <td>Pumping, cleaning and inspection</td>
                  <td>Multiple choice</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>15</td>
                  <td>After cleaning</td>
                  <td>Photo</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>16</td>
                  <td>Restoration and cleanup</td>
                  <td>Multiple choice</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>17</td>
                  <td>Completed work area</td>
                  <td>Photo</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>18</td>
                  <td>Service result</td>
                  <td>Single choice</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>19</td>
                  <td>Findings and recommendations</td>
                  <td>Long text</td>
                  <td>
                    <Pill tone="neutral">Optional</Pill>
                  </td>
                </tr>
                <tr>
                  <td>20</td>
                  <td>Hauler printed name</td>
                  <td>Text</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>21</td>
                  <td>Hauler signature</td>
                  <td>Signature</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>22</td>
                  <td>Customer name</td>
                  <td>Text</td>
                  <td>
                    <Pill tone="green">Required</Pill>
                  </td>
                </tr>
                <tr>
                  <td>23</td>
                  <td>Customer acknowledgment signature</td>
                  <td>Signature</td>
                  <td>
                    <Pill tone="neutral">Optional</Pill>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack">
          <div className="card stack">
            <h2>Form settings</h2>
            <label className="label" htmlFor="fn">
              Form name
            </label>
            <input
              className="field"
              id="fn"
              defaultValue="Grease trap service report"
            />
            <label className="label" htmlFor="bd">
              Badge shown on jobs
            </label>
            <input className="field" id="bd" defaultValue="Service report" />
            <p>
              <span className="label">PDF template</span>
              <br />
              service-report.docx <TextButton>Replace</TextButton>
            </p>
            <p className="muted">
              Company and customer details are filled in from records.
            </p>
          </div>
          <div className="card stack">
            <h2>Edit question 4</h2>
            <label className="label" htmlFor="qt">
              Question text
            </label>
            <input
              className="field"
              id="qt"
              defaultValue="Site access and safety checks"
            />
            <label className="label" htmlFor="qa">
              Answer type
            </label>
            <select className="field" id="qa">
              <option>Multiple choice</option>
              <option>Text</option>
              <option>Long text</option>
              <option>Number</option>
              <option>Photo</option>
              <option>Single choice</option>
              <option>Signature</option>
            </select>
            <label className="label" htmlFor="qh">
              Help text
            </label>
            <input
              className="field"
              id="qh"
              defaultValue="Tick every check you completed"
            />
            <label className="label" htmlFor="qs">
              Skip this question if
            </label>
            <input className="field" id="qs" placeholder="No rule set" />
            <CheckRow>
              <span>Answer is required</span>
            </CheckRow>
          </div>
        </div>
      </Grid>
    </>
  );
}
