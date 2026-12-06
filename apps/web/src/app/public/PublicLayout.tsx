// The header and footer around the public pages: landing, verify, staff sign-in, setup and
// invitations (through AuthLayout) and 404. On a phone the header's links move into a bottom sheet
// opened from the menu button.
import { ArrowRight, CircleHelp, Menu } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router";
import { Button, IconButton, Logo, Sheet, SheetContent, ThemeToggle, cn } from "@/design";

/** The header's page links. The phone menu adds "Staff sign in" after them. */
const headerLinks = [
  { to: "/verify", label: "Verify a pack" },
  { to: "/patient", label: "Patient app" },
  { to: "/guardian", label: "Guardians" },
];

function PublicHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-md supports-[backdrop-filter]:bg-bg/70">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link to="/" className="rounded-md" aria-label="LOTUS home">
          <Logo />
        </Link>
        <DesktopNav />
        <div className="ml-auto flex items-center gap-1.5">
          <IconButton
            label="How LOTUS works"
            icon={<CircleHelp aria-hidden />}
            onClick={() => navigate("/guide")}
          />
          <ThemeToggle />
          <Button
            asChild
            variant="secondary"
            size="md"
            className="hidden sm:inline-flex"
            trailingIcon={<ArrowRight aria-hidden />}
          >
            <Link to="/login">Staff sign in</Link>
          </Button>
          <IconButton
            className="md:hidden"
            label="Open menu"
            icon={<Menu aria-hidden />}
            onClick={() => setMenuOpen(true)}
          />
        </div>
      </div>
      <MobileMenu open={menuOpen} onOpenChange={setMenuOpen} />
    </header>
  );
}

/** The inline links, shown from the `md` width up. The current page's link is darker. */
function DesktopNav() {
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      {headerLinks.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          className={({ isActive }) =>
            cn(
              "rounded-md px-2.5 py-1.5 text-base text-fg-muted transition-colors hover:text-fg",
              isActive && "text-fg",
            )
          }
        >
          {link.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** The phone menu: a bottom sheet listing the same links plus staff sign-in. */
function MobileMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const menuLinks = [...headerLinks, { to: "/login", label: "Staff sign in" }];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="LOTUS" side="bottom">
        <nav aria-label="Main" className="grid gap-1 p-3">
          {menuLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              onClick={() => onOpenChange(false)}
              className="flex h-11 items-center rounded-md px-3 text-lg text-fg hover:bg-surface-2"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-fg-subtle sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2">
          <Logo className="[&>span:nth-child(2)]:text-sm" />
          <span>Lot-Oriented Traceability for Unlinkable Subjects</span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link className="hover:text-fg" to="/verify">
            Verify
          </Link>
          <Link className="hover:text-fg" to="/patient">
            Patient app
          </Link>
          <Link className="hover:text-fg" to="/guardian">
            Guardians
          </Link>
          <Link className="hover:text-fg" to="/login">
            Staff console
          </Link>
        </nav>
      </div>
    </footer>
  );
}

/** Header + footer frame for public pages (landing, verify, auth, 404). */
export function PublicLayout({
  children,
  footer = true,
}: {
  children: ReactNode;
  footer?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      {/* Hidden until focused: the first Tab press offers keyboard users a jump past the
          header. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <PublicHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      {footer && <PublicFooter />}
    </div>
  );
}
