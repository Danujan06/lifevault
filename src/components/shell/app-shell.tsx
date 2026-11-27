"use client";

import { Lock, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand, BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { IdleLock, lockNow } from "./idle-lock";
import { InstallHint } from "./install-hint";
import { BOTTOM_NAV_LEFT, BOTTOM_NAV_RIGHT, isActive, SIDEBAR_FOOTER, SIDEBAR_NAV, type NavItem } from "./nav";
import { QuickCapture } from "./quick-capture";

const COLLAPSE_KEY = "lv.sidebar.collapsed";

export function AppShell({ children, idleMinutes }: { children: React.ReactNode; idleMinutes: number }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);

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
      <IdleLock idleMinutes={idleMinutes} />

      {/* Desktop sidebar */}
      <aside
        className={cn(
          "bg-sidebar text-sidebar-foreground sticky top-0 hidden h-dvh shrink-0 flex-col border-r transition-[width] duration-200 md:flex",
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
        <div className="p-3">
          <Button className={cn("w-full", collapsed && "px-0")} onClick={() => setCaptureOpen(true)} aria-label="Quick capture">
            <Plus />
            {!collapsed && "New"}
          </Button>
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
        {/* Phone top bar */}
        <header className="bg-background/90 pt-safe sticky top-0 z-30 border-b backdrop-blur md:hidden">
          <div className="flex h-12 items-center justify-between pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))]">
            <Brand />
            <Button variant="ghost" size="icon" onClick={() => lockNow(pathname)} aria-label="Lock now">
              <Lock />
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-8 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pt-8 md:pb-10">
          <InstallHint />
          {children}
        </main>
      </div>

      {/* Phone bottom nav */}
      <nav
        className="bg-background/95 pb-safe pl-safe pr-safe fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur md:hidden"
        aria-label="Main navigation"
      >
        <div className="grid h-16 grid-cols-6 items-stretch">
          {BOTTOM_NAV_LEFT.map((item) => (
            <BottomLink key={item.href} item={item} active={isActive(pathname, item.href)} />
          ))}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              className="bg-primary text-primary-foreground flex size-12 -translate-y-3 items-center justify-center rounded-full shadow-lg active:scale-95"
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
        active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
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
      className={cn("flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-primary" : "text-muted-foreground")}
    >
      <Icon className="size-5" />
      {item.label}
    </Link>
  );
}
