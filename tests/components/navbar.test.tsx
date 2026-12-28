import "./helpers/dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, nav, onOrgSelect, switcherProps } = vi.hoisted(() => ({
  auth: {
    signedIn: false,
    has: undefined as undefined | ((p: { feature: string }) => boolean),
  },
  nav: {
    pathname: "/" as string | null,
  },
  onOrgSelect: vi.fn(),
  switcherProps: [] as Record<string, unknown>[],
}));

const PortalRootContext = createContext<(() => HTMLElement | null) | null>(
  null,
);

function MockOrganizationSwitcher(props: Record<string, unknown>) {
  switcherProps.push(props);
  const [open, setOpen] = useState(false);
  const getContainer = useContext(PortalRootContext);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    popoverRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Like Clerk, ask for the container when the switcher mounts, not on every
  // render.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPortalTarget(getContainer?.() ?? document.body);
  }, [getContainer]);

  return (
    <div data-testid="org-switcher">
      <button type="button" onClick={() => setOpen((prev) => !prev)}>
        Switch organization
      </button>
      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={popoverRef}
            tabIndex={-1}
            className="cl-popoverBox cl-organizationSwitcherPopoverCard"
            data-testid="org-switcher-popover"
          >
            <button
              type="button"
              onClick={() => {
                onOrgSelect("org_acme");
                setOpen(false);
              }}
            >
              Acme Corp
            </button>
          </div>,
          portalTarget,
        )}
    </div>
  );
}

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));
vi.mock("@clerk/themes", () => ({ dark: {} }));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ has: auth.has }),
  Show: ({ when, children }: { when: string; children: ReactNode }) =>
    (when === "signed-in") === auth.signedIn ? children : null,
  SignInButton: ({ children }: { children: ReactNode }) => <>{children}</>,
  SignUpButton: () => <button type="button">Sign up</button>,
  SignOutButton: () => <button type="button">Sign out</button>,
  UserButton: () => <div data-testid="user-button" />,
  OrganizationSwitcher: MockOrganizationSwitcher,
  UNSAFE_PortalProvider: ({
    children,
    getContainer,
  }: {
    children: ReactNode;
    getContainer: () => HTMLElement | null;
  }) => (
    <PortalRootContext.Provider value={getContainer}>
      {children}
    </PortalRootContext.Provider>
  ),
}));

import { Navbar } from "@/components/navbar";

const desktopNav = () => screen.getAllByRole("navigation")[0];

describe("Navbar", () => {
  beforeEach(() => {
    auth.signedIn = false;
    auth.has = undefined;
    onOrgSelect.mockReset();
    switcherProps.length = 0;
    nav.pathname = "/";
  });

  it("links home, includes Quotes, and hides Stats while auth is loading", () => {
    render(<Navbar />);
    expect(screen.getByRole("link", { name: "InvoicePro" })).toHaveAttribute(
      "href",
      "/",
    );
    const links = within(desktopNav())
      .getAllByRole("link")
      .map((l) => l.textContent);
    expect(links).toEqual([
      "Home",
      "Customers",
      "Products",
      "Quotes",
      "Invoices",
      "Plans",
    ]);
    expect(
      within(desktopNav()).getByRole("link", { name: "Home" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(desktopNav()).getByRole("link", { name: "Quotes" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("highlights nested active routes on desktop and mobile", async () => {
    nav.pathname = "/quotes/123";
    render(<Navbar />);
    expect(
      within(desktopNav()).getByRole("link", { name: "Quotes" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(desktopNav()).getByRole("link", { name: "Home" }),
    ).not.toHaveAttribute("aria-current");

    await userEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("link", { name: "Quotes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("hides Stats without the stats feature", () => {
    auth.has = () => false;
    render(<Navbar />);
    expect(
      within(desktopNav()).queryByRole("link", { name: "Stats" }),
    ).not.toBeInTheDocument();
  });

  it("shows Stats with the stats feature", () => {
    const has = vi.fn(() => true);
    auth.has = has;
    render(<Navbar />);
    expect(
      within(desktopNav()).getByRole("link", { name: "Stats" }),
    ).toHaveAttribute("href", "/stats");
    expect(has).toHaveBeenCalledWith({ feature: "stats" });
  });

  it("offers sign in and sign up when signed out", () => {
    render(<Navbar />);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign up" })).toBeInTheDocument();
    expect(screen.queryByTestId("user-button")).not.toBeInTheDocument();
  });

  it("shows the user and organization when signed in", () => {
    auth.signedIn = true;
    render(<Navbar />);
    expect(screen.getByTestId("user-button")).toBeInTheDocument();
    expect(screen.getByTestId("org-switcher")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in" }),
    ).not.toBeInTheDocument();
  });

  it("opens the mobile menu and closes it when a link is picked", async () => {
    auth.signedIn = true;
    render(<Navbar />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    const sheet = screen.getByRole("dialog");
    expect(sheet).toHaveAccessibleName("InvoicePro");
    expect(
      within(sheet).getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByTestId("org-switcher")).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("link", { name: "Plans" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("portals the mobile org switcher popover inside the menu so selecting an org does not close the menu", async () => {
    auth.signedIn = true;
    render(<Navbar />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    const sheet = screen.getByRole("dialog");

    await userEvent.click(
      within(sheet).getByRole("button", { name: "Switch organization" }),
    );

    const popover = screen.getByTestId("org-switcher-popover");
    expect(sheet).toContainElement(popover);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await userEvent.click(
      within(popover).getByRole("button", { name: "Acme Corp" }),
    );
    expect(onOrgSelect).toHaveBeenCalledWith("org_acme");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes only the Clerk org popover on first Escape and the mobile menu on second Escape", async () => {
    auth.signedIn = true;
    render(<Navbar />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    const sheet = screen.getByRole("dialog");

    await userEvent.click(
      within(sheet).getByRole("button", { name: "Switch organization" }),
    );
    expect(screen.getByTestId("org-switcher-popover")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(
      screen.queryByTestId("org-switcher-popover"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sends Manage on both org switchers to the organization page instead of a modal", async () => {
    auth.signedIn = true;
    render(<Navbar />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    expect(screen.getAllByTestId("org-switcher")).toHaveLength(2);
    expect(switcherProps.length).toBeGreaterThanOrEqual(2);
    for (const props of switcherProps) {
      expect(props).toMatchObject({
        organizationProfileMode: "navigation",
        organizationProfileUrl: "/organization",
        afterCreateOrganizationUrl: "/invoices",
      });
    }
  });

  it("closes the mobile menu when Clerk navigates away, such as to Manage", async () => {
    auth.signedIn = true;
    const { rerender } = render(<Navbar />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // A re-render on the same route leaves the menu open.
    rerender(<Navbar />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    nav.pathname = "/organization";
    rerender(<Navbar />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the mobile menu open for taps and focus in Clerk's own React root, inside or outside the menu", async () => {
    // Clerk draws its dropdown and dialogs from a separate React root, so
    // React never sees them as part of the menu. Its buttons act on click,
    // and Manage and Create remove the dropdown while they do.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    auth.signedIn = true;
    render(<Navbar />);
    await user.click(screen.getByRole("button", { name: "Toggle menu" }));
    const sheet = screen.getByRole("dialog");

    const onSwitch = vi.fn();
    const onManage = vi.fn();
    const insideHost = document.createElement("div");
    const outsideHost = document.createElement("div");
    sheet.append(insideHost);
    document.body.append(outsideHost);
    const insideRoot = createRoot(insideHost);
    const outsideRoot = createRoot(outsideHost);

    function ClerkLikeDropdown({ label }: { label: string }) {
      const [open, setOpen] = useState(true);
      if (!open) return null;
      return (
        <div className="cl-organizationSwitcherPopoverCard">
          <button type="button" onClick={() => onSwitch(label)}>
            {`Switch in ${label}`}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onManage(label);
            }}
          >
            {`Manage in ${label}`}
          </button>
        </div>
      );
    }

    await act(async () => {
      insideRoot.render(<ClerkLikeDropdown label="menu" />);
      outsideRoot.render(<ClerkLikeDropdown label="body" />);
    });

    for (const label of ["menu", "body"]) {
      const switchButton = () =>
        screen.getByRole("button", { name: `Switch in ${label}` });

      await user.pointer({ keys: "[TouchA]", target: switchButton() });
      expect(onSwitch).toHaveBeenLastCalledWith(label);
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      // A mouse click is checked on pointerdown instead of on click.
      await user.click(switchButton());
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      act(() => switchButton().focus());
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      await user.pointer({
        keys: "[TouchA]",
        target: screen.getByRole("button", { name: `Manage in ${label}` }),
      });
      expect(onManage).toHaveBeenLastCalledWith(label);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    }

    act(() => {
      insideRoot.unmount();
      outsideRoot.unmount();
    });
    outsideHost.remove();
  });

  it("closes the mobile menu when the dimmed page behind it is tapped, and only then", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(
      <>
        <Navbar />
        <div data-testid="page" />
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Toggle menu" }));

    await user.click(screen.getByTestId("page"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByTestId("mobile-menu-backdrop"),
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("mobile-menu-backdrop"),
    ).not.toBeInTheDocument();
  });

  it("leaves the page tappable while the mobile menu is open, so Clerk's own layers get taps", async () => {
    // A modal sheet sets pointer-events: none on the body, and taps on
    // anything Clerk draws outside the sheet would fall through to what's
    // underneath. user-event refuses to tap such an element.
    const user = userEvent.setup();
    const onTap = vi.fn();
    render(
      <>
        <Navbar />
        <button type="button" className="cl-modalBackdrop" onClick={onTap}>
          Clerk layer
        </button>
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Toggle menu" }));
    expect(document.body.style.pointerEvents).not.toBe("none");
    await user.click(screen.getByRole("button", { name: "Clerk layer" }));
    expect(onTap).toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("offers sign in from the mobile menu when signed out", async () => {
    render(<Navbar />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    const sheet = screen.getByRole("dialog");
    expect(
      within(sheet).getByRole("button", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(
      within(sheet).queryByRole("button", { name: "Sign out" }),
    ).not.toBeInTheDocument();
  });

  it("renders links without active state when pathname is null", () => {
    nav.pathname = null;
    render(<Navbar />);
    for (const link of within(desktopNav()).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });
});
