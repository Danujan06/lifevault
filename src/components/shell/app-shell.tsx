"use client";

import { ChevronLeft, ChevronRight, Lock, Menu, PanelLeftClose, PanelLeftOpen, Plus, Search } from "@/components/icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Brand, BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { CommandPalette, usePaletteShortcut } from "./command-palette";
import { IdleLock, lockNow } from "./idle-lock";
import { InstallHint } from "./install-hint";
import { PushSync } from "@/features/notifications/push-sync";
import { backTarget, historyBack, BOTTOM_NAV_LEFT, BOTTOM_NAV_RIGHT, isActive, MENU_NAV, SIDEBAR_FOOTER, SIDEBAR_NAV, type NavItem } from "./nav";
import { QuickCapture } from "./quick-capture";

const COLLAPSE_KEY = "lv.sidebar.collapsed";

export function AppShell({ children, idleMinutes, awaySeconds }: { children: React.ReactNode; idleMinutes: number; awaySeconds: number }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const router = useRouter();
  // The page the user was on before this one (in-app navigations only), for the back button.
  const [previous, setPrevious] = useState<string | null>(null);
  const lastPath = useRef<string | null>(null);
  useEffect(() => {
    // Tracks client-side navigation history; not derivable during render.
    if (lastPath.current !== null && lastPath.current !== pathname) setPrevious(lastPath.current);
    lastPath.current = pathname;
  }, [pathname]);
  const up = backTarget(pathname);
  const viaHistory = up ? historyBack(pathname, previous) : null;
  const back = up && viaHistory ? { ...up, label: viaHistory.label } : up;
  usePaletteShortcut(setSearchOpen);

  useEffect(() => {
    // Restores a UI preference from localStorage after hydration (not server-known).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);

  function toggleCollapsed() {
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      return !c;
    });
  }

  return (
    <div className="flex min-h-dvh">
      <IdleLock idleMinutes={idleMinutes} awaySeconds={awaySeconds} />
      <PushSync />

      {/* Desktop sidebar */}
      <aside
        className={cn(
          "bg-sidebar text-sidebar-foreground sticky top-0 hidden h-dvh shrink-0 flex-col border-r backdrop-blur-2xl backdrop-saturate-150 transition-[width] duration-200 md:flex",
          collapsed ? "w-16" : "w-60",
        )}
        aria-label="Main navigation"
      >
        <div className={cn("flex h-14 items-center border-b px-3", collapsed ? "justify-center" : "justify-between")}>
          {collapsed ? <BrandMark className="size-7" /> : <Brand />}
          {!collapsed && (
            <Button variant="ghost" size="icon" onClick={toggleCollapsed} aria-label="Collapse sidebar">
              <PanelLeftClose />
            </Button>
          )}
        </div>
        <div className="space-y-2 p-3">
          <Button className={cn("w-full", collapsed && "px-0")} onClick={() => setCaptureOpen(true)} aria-label="Quick capture">
            <Plus />
            {!collapsed && "New"}
          </Button>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            title="Search (Ctrl+K)"
            className={cn(
              "text-muted-foreground hover:bg-sidebar-accent flex h-9 w-full items-center gap-2 rounded-md border px-2.5 text-sm",
              collapsed && "justify-center px-0",
            )}
          >
            <Search className="size-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 text-left">Search</span>
                <kbd className="bg-muted rounded px-1.5 text-[10px] font-medium">Ctrl K</kbd>
              </>
            )}
          </button>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {SIDEBAR_NAV.map((item) => (
            <SidebarLink key={item.href} item={item} active={isActive(pathname, item.href)} collapsed={collapsed} />
          ))}
        </nav>
        <div className="space-y-1 border-t p-3">
          {SIDEBAR_FOOTER.map((item) => (
            <SidebarLink key={item.href} item={item} active={isActive(pathname, item.href)} collapsed={collapsed} />
          ))}
          <button
            type="button"
            onClick={() => lockNow(pathname)}
            className="text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm"
            title="Lock now"
          >
            <Lock className="size-4 shrink-0" />
            {!collapsed && "Lock now"}
          </button>
          {collapsed && (
            <Button variant="ghost" size="icon" className="w-full" onClick={toggleCollapsed} aria-label="Expand sidebar">
              <PanelLeftOpen />
            </Button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone top bar: back button on inner pages; brand + menu on top-level pages */}
        <header className="glass pt-safe sticky top-0 z-30 border-b !border-border before:hidden md:hidden">
          <div className="flex h-12 items-center justify-between gap-2 pr-[max(0.25rem,env(safe-area-inset-right))] pl-[max(0.25rem,env(safe-area-inset-left))]">
            {back ? (
              <Link
                href={back.href}
                onClick={(e) => {
                  if (!viaHistory) return;
                  e.preventDefault();
                  router.back();
                }}
                className="text-primary flex h-11 min-w-11 items-center pr-3 text-base font-medium"
                aria-label={`Back to ${back.label}`}
              >
                <ChevronLeft className="size-6" />
                {back.label}
              </Link>
            ) : (
              <Brand className="pl-3" />
            )}
            <div className="flex items-center">
              <Button variant="ghost" size="icon" className="size-11" onClick={() => setSearchOpen(true)} aria-label="Search">
                <Search />
              </Button>
              <Button variant="ghost" size="icon" className="size-11" onClick={() => lockNow(pathname)} aria-label="Lock now">
                <Lock />
              </Button>
              {!back && (
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn("size-11", MENU_NAV.some((m) => isActive(pathname, m.href)) && "text-primary")}
                  onClick={() => setMenuOpen(true)}
                  aria-label="Menu"
                >
                  <Menu />
                </Button>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-8 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pt-8 md:pb-10">
          <InstallHint />
          {children}
        </main>
      </div>

      {/* Phone bottom nav: a floating glass tab bar, like iOS */}
      <nav
        className="glass fixed inset-x-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 rounded-[1.75rem] border md:hidden"
        aria-label="Main navigation"
      >
        <div className="grid h-16 grid-cols-5 items-stretch">
          {BOTTOM_NAV_LEFT.map((item) => (
            <BottomLink key={item.href} item={item} active={isActive(pathname, item.href)} />
          ))}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              className="bg-brand text-brand-foreground glow flex size-12 items-center justify-center rounded-full transition-transform active:scale-95"
              aria-label="Quick capture"
            >
              <Plus className="size-6" />
            </button>
          </div>
          {BOTTOM_NAV_RIGHT.map((item) => (
            <BottomLink key={item.href} item={item} active={isActive(pathname, item.href)} />
          ))}
        </div>
      </nav>

      <QuickCapture open={captureOpen} onOpenChange={setCaptureOpen} />
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />

      {/* Phone menu: the pages that don't fit in the bottom bar */}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="bottom" className="pb-safe mx-auto max-w-lg rounded-t-[1.75rem]">
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>
          <ul className="divide-y px-4 pb-6">
            {MENU_NAV.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  onClick={() => setMenuOpen(false)}
                  aria-current={isActive(pathname, href) ? "page" : undefined}
                  className={cn("flex h-14 items-center gap-3", isActive(pathname, href) && "text-primary")}
                >
                  <Icon className="text-primary size-5" aria-hidden />
                  <span className="flex-1 font-medium">{label}</span>
                  <ChevronRight className="text-muted-foreground size-4" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function SidebarLink({ item, active, collapsed }: { item: NavItem; active: boolean; collapsed: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      title={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-3 rounded-md px-2.5 text-sm font-medium transition-colors",
        active ? "bg-sidebar-accent text-primary" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" />
      {!collapsed && item.label}
    </Link>
  );
}

function BottomLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn("flex items-center justify-center p-1 text-[11px] font-medium", active ? "text-primary" : "text-muted-foreground")}
    >
      <span className={cn("flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-[1.25rem] transition-colors", active && "bg-primary/12")}>
        <Icon className="size-5" />
        {item.label}
      </span>
    </Link>
  );
}
