import { Button } from "@/components/ui";
import { routes } from "@/lib/routes";

export default function NotFound() {
  return (
    <div className="portal">
      <main className="page portal__main">
        <h1>This page does not exist</h1>
        <p className="muted">
          The design covers one sample record of each kind. Other records appear
          once the pages read real data.
        </p>
        <div className="row">
          <Button href={routes.home}>See all screens</Button>
        </div>
      </main>
    </div>
  );
}
