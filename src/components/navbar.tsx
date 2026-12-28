"use client";
import {
  OrganizationSwitcher,
  Show,
  SignInButton,
  SignOutButton,
  SignUpButton,
  UNSAFE_PortalProvider,
  UserButton,
  useAuth,
} from "@clerk/nextjs";
import { dark } from "@clerk/themes";
import { Menu, ReceiptText } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const navItems = [
  { title: "Home", href: "/" },
  { title: "Customers", href: "/customers" },
  { title: "Products", href: "/products" },
  { title: "Quotes", href: "/quotes" },
  { title: "Invoices", href: "/invoices" },
  { title: "Stats", href: "/stats" },
  { title: "Plans", href: "/plans" },
];

function NavLinkItems({
  items,
  variant,
  pathname,
  onNavigate,
}: {
  items: readonly { title: string; href: string }[];
  variant: "desktop" | "mobile";
  pathname: string | null;
  onNavigate?: () => void;
}) {
  return (
    <>
      {items.map((item) => {
        const active =
          pathname !== null &&
          (item.href === "/"
            ? pathname === "/"
            : pathname === item.href || pathname.startsWith(`${item.href}/`));
        return (
          <Link
            key={item.title}
            href={item.href as Route}
            aria-current={active ? "page" : undefined}
            className={
              variant === "desktop"
                ? cn(
                    "px-3 py-2 text-sm font-medium rounded-md transition-colors",
                    active
                      ? "bg-sidebar-accent text-sidebar-foreground font-semibold"
                      : "text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent",
                  )
                : cn(
                    "text-lg font-medium transition-colors",
                    active
                      ? "text-primary font-semibold"
                      : "hover:text-primary",
                  )
            }
            onClick={onNavigate}
          >
            {item.title}
          </Link>
        );
      })}
    </>
  );
}

// Where the organization switcher's "Manage" goes: a full page, which reads
// better than a modal on a phone and in the installed app.
const ORGANIZATION_PROFILE_URL = "/organization";

// Closes the mobile menu when the route changes, including navigations Clerk
// starts itself (such as the organization switcher's "Manage").
function CloseOnRouteChange({ onRouteChange }: { onRouteChange: () => void }) {
  const pathname = usePathname();
  const lastPathname = React.useRef(pathname);
  React.useEffect(() => {
    if (pathname === lastPathname.current) return;
    lastPathname.current = pathname;
    onRouteChange();
  }, [pathname, onRouteChange]);
  return null;
}

function ActiveNavLinkItems(props: {
  items: readonly { title: string; href: string }[];
  variant: "desktop" | "mobile";
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return <NavLinkItems {...props} pathname={pathname} />;
}

export function Navbar() {
  const [isOpen, setIsOpen] = React.useState(false);
  // A ref, not state: Clerk asks for the container once, when it mounts the
  // switcher. State is still null at that point, so Clerk fell back to
  // document.body, where the modal sheet's pointer blocking made taps on its
  // dropdown fall through to the menu links underneath.
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const getPortalContainer = React.useCallback(() => sheetRef.current, []);

  const { has } = useAuth();

  const hasStats = has ? has({ feature: "stats" }) : false;
  const filteredNavItems = navItems.filter((item) => {
    if (item.title === "Stats" && !hasStats) return false;
    return true;
  });
  const closeMobileMenu = React.useCallback(() => setIsOpen(false), []);

  return (
    <header className="sticky top-0 z-50 w-full bg-sidebar text-sidebar-foreground shadow-md">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <Link href="/" className="flex items-center space-x-2">
            <ReceiptText className="h-6 w-6 text-sidebar-primary" />
            <span className="inline-block font-serif text-xl tracking-tight">
              InvoicePro
            </span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <div className="hidden md:flex md:items-center md:gap-6">
          <nav className="flex items-center gap-1" aria-label="Main navigation">
            <React.Suspense
              fallback={
                <NavLinkItems
                  items={filteredNavItems}
                  variant="desktop"
                  pathname={null}
                />
              }
            >
              <ActiveNavLinkItems items={filteredNavItems} variant="desktop" />
            </React.Suspense>
          </nav>

          <Show when={"signed-out"}>
            <SignInButton>
              <Button className="bg-sidebar-primary hover:bg-sidebar-primary/90 text-sidebar-primary-foreground">
                Sign in
              </Button>
            </SignInButton>
            <SignUpButton />
          </Show>
          <Show when={"signed-in"}>
            <div className="flex items-center gap-4">
              <UserButton appearance={{ theme: dark }} />
              <OrganizationSwitcher
                appearance={{ theme: dark }}
                afterCreateOrganizationUrl="/invoices"
                organizationProfileMode="navigation"
                organizationProfileUrl={ORGANIZATION_PROFILE_URL}
              />
            </div>
          </Show>
        </div>

        {/* Mobile Navigation */}
        <div className="flex items-center md:hidden">
          <React.Suspense fallback={null}>
            <CloseOnRouteChange onRouteChange={closeMobileMenu} />
          </React.Suspense>
          {/*
           * The menu is a non-modal sheet that only closes on purpose: its X,
           * Escape, a menu link, a route change, or a tap on the dimmed page
           * behind it. Clerk's organization switcher draws its dropdown and
           * dialogs from its own React root. With a modal sheet, its
           * "click outside" handling, focus trap and pointer blocking kept
           * taps on phones from reaching Clerk: the menu closed instead of
           * switching the organization, opening Manage or Create.
           */}
          {isOpen ? (
            <div
              aria-hidden="true"
              data-testid="mobile-menu-backdrop"
              className="fixed inset-0 z-50 bg-black/50 animate-in fade-in-0"
              onClick={closeMobileMenu}
            />
          ) : null}
          <Sheet open={isOpen} onOpenChange={setIsOpen} modal={false}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                className="p-0 text-sidebar-foreground hover:bg-sidebar-accent"
              >
                <Menu size={24} />
                <span className="sr-only">Toggle menu</span>
              </Button>
            </SheetTrigger>
            <SheetContent
              ref={sheetRef}
              className="pl-4"
              onInteractOutside={(event) => event.preventDefault()}
              onEscapeKeyDown={(event) => {
                if (
                  sheetRef.current?.querySelector(
                    ".cl-popoverBox, .cl-modalBackdrop",
                  )
                ) {
                  event.preventDefault();
                }
              }}
            >
              <UNSAFE_PortalProvider getContainer={getPortalContainer}>
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <ReceiptText className="h-5 w-5" />
                    InvoicePro
                  </SheetTitle>
                  <SheetDescription className="sr-only">
                    Navigation menu
                  </SheetDescription>
                </SheetHeader>
                <nav
                  className="flex flex-col gap-4"
                  aria-label="Mobile navigation"
                >
                  <Show when={"signed-in"}>
                    <OrganizationSwitcher
                      afterCreateOrganizationUrl="/invoices"
                      organizationProfileMode="navigation"
                      organizationProfileUrl={ORGANIZATION_PROFILE_URL}
                    />
                  </Show>
                  <React.Suspense
                    fallback={
                      <NavLinkItems
                        items={filteredNavItems}
                        variant="mobile"
                        pathname={null}
                        onNavigate={closeMobileMenu}
                      />
                    }
                  >
                    <ActiveNavLinkItems
                      items={filteredNavItems}
                      variant="mobile"
                      onNavigate={closeMobileMenu}
                    />
                  </React.Suspense>
                  <hr className="my-2" />
                  <Show when={"signed-out"}>
                    <SignInButton>
                      <Button>Sign in</Button>
                    </SignInButton>
                    <SignUpButton />
                  </Show>
                  <Show when={"signed-in"}>
                    <div className="flex items-center gap-4">
                      <SignOutButton />
                    </div>
                  </Show>
                </nav>
              </UNSAFE_PortalProvider>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
