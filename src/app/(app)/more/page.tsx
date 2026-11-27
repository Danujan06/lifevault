import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { MORE_NAV } from "@/components/shell/nav";

export const metadata: Metadata = { title: "More" };

export default function MorePage() {
  return (
    <>
      <PageHeader title="More" />
      <ul className="bg-card divide-y overflow-hidden rounded-xl border">
        {MORE_NAV.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="active:bg-muted flex h-14 items-center gap-3 px-4">
              <Icon className="text-primary size-5" aria-hidden />
              <span className="flex-1 font-medium">{label}</span>
              <ChevronRight className="text-muted-foreground size-4" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
