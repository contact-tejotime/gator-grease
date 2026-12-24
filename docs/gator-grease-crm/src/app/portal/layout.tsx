/**
 * Customer portal frame. The customer shown is the sample from the design:
 * read the company and the person from the portal login.
 */
export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <div className="portal">
      <header className="portal__header spread">
        <div className="brand">
          <span className="brand__logo">G</span>
          Gator Grease customer portal
        </div>
        <span>Coastal Kitchens LLC, Maria Lopez</span>
      </header>
      <main className="page portal__main">{children}</main>
    </div>
  );
}
