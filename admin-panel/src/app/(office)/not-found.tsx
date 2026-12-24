import { Button } from "@/components/ui";

/** Inside the office frame: a record that is not there, or not for you. */
export default function OfficeNotFound() {
  return (
    <>
      <h1>This page does not exist</h1>
      <p className="muted">
        The address is wrong, or your login does not open this page.
      </p>
      <div className="row">
        <Button href="/">Go to the start page</Button>
      </div>
    </>
  );
}
