import { AlarmClock, CalendarClock, CreditCard, FileText, Pin, ShoppingBag, StickyNote } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AttentionList } from "@/features/payments/attention-list";
import { ExpiringSoon } from "@/features/vault/expiring-soon";
import { PinnedChips } from "@/features/vault/pinned-chips";
import { formatDate, formatLongDay, greeting } from "@/lib/format";

export const metadata: Metadata = { title: "Home" };

export default function DashboardPage() {
  const now = new Date();
  return (
    <div className="space-y-6">
      <div>
        <p className="text-muted-foreground text-sm">
          {formatLongDay(now)} · {formatDate(now)}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{greeting(now)}</h1>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DashCard title="Overdue & due in 14 days" icon={AlarmClock} className="lg:col-span-2" plain>
          <AttentionList />
        </DashCard>
        <DashCard title="Expiring in 60 days" icon={CalendarClock}>
          <ExpiringSoon />
        </DashCard>
        <DashCard title="Pinned numbers" icon={Pin}>
          <PinnedChips />
        </DashCard>
      </div>

      <section aria-labelledby="quick-add">
        <h2 id="quick-add" className="text-muted-foreground mb-3 text-sm font-medium">
          Quick add
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Link href="/vault/new" className="bg-card hover:border-primary/40 flex items-center gap-2 rounded-xl border p-3 text-sm font-medium">
            <FileText className="text-primary size-4" aria-hidden />
            Document
          </Link>
          <Link href="/payments/new" className="bg-card hover:border-primary/40 flex items-center gap-2 rounded-xl border p-3 text-sm font-medium">
            <CreditCard className="text-primary size-4" aria-hidden />
            Payment
          </Link>
          {[
            { label: "Purchase", icon: ShoppingBag, phase: 4 },
            { label: "Memo", icon: StickyNote, phase: 4 },
          ].map(({ label, icon: Icon, phase }) => (
            <div key={label} className="bg-card text-muted-foreground flex items-center gap-2 rounded-xl border p-3 text-sm opacity-70" title={`Arrives in Phase ${phase}`}>
              <Icon className="text-primary size-4" aria-hidden />
              {label}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function DashCard({
  title,
  icon: Icon,
  children,
  className,
  plain,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  className?: string;
  /** Don't mute the text (for lists with their own styling). */
  plain?: boolean;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="text-primary size-4" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className={plain ? "text-sm" : "text-muted-foreground text-sm"}>{children}</CardContent>
    </Card>
  );
}
