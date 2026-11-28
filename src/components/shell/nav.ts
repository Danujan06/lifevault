import {
  CalendarDays,
  ChartColumn,
  CreditCard,
  Home,
  KeyRound,
  ListTodo,
  Settings,
  ShoppingBag,
  StickyNote,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Desktop sidebar: everything. */
export const SIDEBAR_NAV: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/vault", label: "Vault", icon: KeyRound },
  { href: "/payments", label: "Payments", icon: CreditCard },
  { href: "/purchases", label: "Purchases", icon: ShoppingBag },
  { href: "/memos", label: "Memos", icon: StickyNote },
  { href: "/todos", label: "To-dos", icon: ListTodo },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/spending", label: "Spending", icon: ChartColumn },
];

export const SIDEBAR_FOOTER: NavItem[] = [{ href: "/settings", label: "Settings", icon: Settings }];

/** iPhone bottom bar, 5 slots: Home · Vault · [+] · Payments · To-dos (the daily-use pages) */
export const BOTTOM_NAV_LEFT: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/vault", label: "Vault", icon: KeyRound },
];
export const BOTTOM_NAV_RIGHT: NavItem[] = [
  { href: "/payments", label: "Payments", icon: CreditCard },
  { href: "/todos", label: "To-dos", icon: ListTodo },
];

/** iPhone top-bar menu (☰). */
export const MENU_NAV: NavItem[] = [
  { href: "/purchases", label: "Purchases", icon: ShoppingBag },
  { href: "/memos", label: "Memos", icon: StickyNote },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/spending", label: "Spending", icon: ChartColumn },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

const SECTION_LABELS: Record<string, string> = Object.fromEntries(
  [...SIDEBAR_NAV, ...SIDEBAR_FOOTER].map((n) => [n.href.slice(1), n.label]),
);

/** Detail pages whose URL has no list page above them. */
const PARENT_OVERRIDE: Record<string, { href: string; label: string }> = {
  due: { href: "/", label: "Home" },
};

/**
 * Where the iPhone back button goes when there's no in-app history: one level up, named after
 * the destination.
 *   /vault/new        -> Vault
 *   /vault/<id>       -> Vault
 *   /vault/<id>/edit  -> Back (to the record)
 *   /due/<id>         -> Home (there is no /due list)
 * Top-level pages have no back button (they're reachable from the bottom bar or menu).
 */
export function backTarget(pathname: string): { href: string; label: string } | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  if (parts.length === 2 && PARENT_OVERRIDE[parts[0]]) return PARENT_OVERRIDE[parts[0]];
  const parent = `/${parts.slice(0, -1).join("/")}`;
  const label = parts.length === 2 ? (SECTION_LABELS[parts[0]] ?? "Back") : "Back";
  return { href: parent, label };
}

/**
 * When the previous in-app page is a good place to return to (the user came from Home, the
 * calendar, a list or a record), the back button goes there instead of one level up. Forms
 * (/new, /edit) are never returned to: after saving, Back should not reopen the form.
 */
export function historyBack(pathname: string, previous: string | null): { label: string } | null {
  if (!previous || previous === pathname) return null;
  const path = previous.split("?")[0];
  if (/\/(new|edit)$/.test(path)) return null;
  // Going back up into a child of this page (e.g. edit -> record) is fine; a child of the current page isn't.
  if (path.startsWith(`${pathname}/`)) return null;
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return { label: "Home" };
  return { label: parts.length === 1 ? (SECTION_LABELS[parts[0]] ?? "Back") : "Back" };
}
