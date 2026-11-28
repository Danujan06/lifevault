import {
  CalendarDays,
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
];

export const SIDEBAR_FOOTER: NavItem[] = [{ href: "/settings", label: "Settings", icon: Settings }];

/** iPhone bottom bar, 5 slots: Home · Vault · [+] · Payments · Purchases */
export const BOTTOM_NAV_LEFT: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/vault", label: "Vault", icon: KeyRound },
];
export const BOTTOM_NAV_RIGHT: NavItem[] = [
  { href: "/payments", label: "Payments", icon: CreditCard },
  { href: "/purchases", label: "Purchases", icon: ShoppingBag },
];

/** iPhone top-bar menu (☰). */
export const MENU_NAV: NavItem[] = [
  { href: "/memos", label: "Memos", icon: StickyNote },
  { href: "/todos", label: "To-dos", icon: ListTodo },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

const SECTION_LABELS: Record<string, string> = Object.fromEntries(
  [...SIDEBAR_NAV, ...SIDEBAR_FOOTER].map((n) => [n.href.slice(1), n.label]),
);

/**
 * Where the iPhone back button goes: one level up, named after the destination.
 *   /vault/new        -> Vault
 *   /vault/<id>       -> Vault
 *   /vault/<id>/edit  -> Back (to the record)
 * Top-level pages have no back button (they're reachable from the bottom bar or menu).
 */
export function backTarget(pathname: string): { href: string; label: string } | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const parent = `/${parts.slice(0, -1).join("/")}`;
  const label = parts.length === 2 ? (SECTION_LABELS[parts[0]] ?? "Back") : "Back";
  return { href: parent, label };
}
