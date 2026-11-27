import {
  CalendarDays,
  CreditCard,
  Home,
  KeyRound,
  MoreHorizontal,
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
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
];

export const SIDEBAR_FOOTER: NavItem[] = [{ href: "/settings", label: "Settings", icon: Settings }];

/** iPhone bottom bar: Home · Vault · [+] · Payments · Purchases · More */
export const BOTTOM_NAV_LEFT: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/vault", label: "Vault", icon: KeyRound },
];
export const BOTTOM_NAV_RIGHT: NavItem[] = [
  { href: "/payments", label: "Payments", icon: CreditCard },
  { href: "/purchases", label: "Purchases", icon: ShoppingBag },
  { href: "/more", label: "More", icon: MoreHorizontal },
];

/** Items under "More" on the phone. */
export const MORE_NAV: NavItem[] = [
  { href: "/memos", label: "Memos", icon: StickyNote },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/more") return ["/more", ...MORE_NAV.map((m) => m.href)].some((p) => pathname.startsWith(p));
  return pathname === href || pathname.startsWith(`${href}/`);
}
