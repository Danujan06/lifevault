import { AlarmClock, CalendarClock, CreditCard, FileText, Pin, ShoppingBag, StickyNote } from "lucide-react";
import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
        <DashCard title="Overdue & due in 14 days" icon={AlarmClock} className="lg:col-span-2">
          Nothing due. Bills, renewals and card payments will show here with urgency colours (Phase 3).
        </DashCard>
        <DashCard title="Expiring in 60 days" icon={CalendarClock}>
          Documents and warranties close to expiry (Phases 2–4).
        </DashCard>
        <DashCard title="Pinned numbers" icon={Pin}>
          Pin your TIN or NIC for one-tap copy (Phase 2).
        </DashCard>
      </div>

      <section aria-labelledby="quick-add">
        <h2 id="quick-add" className="text-muted-foreground mb-3 text-sm font-medium">
          Quick add
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Document", icon: FileText },
            { label: "Payment", icon: CreditCard },
            { label: "Purchase", icon: ShoppingBag },
            { label: "Memo", icon: StickyNote },
          ].map(({ label, icon: Icon }) => (
            <div key={label} className="bg-card text-muted-foreground flex items-center gap-2 rounded-xl border p-3 text-sm opacity-70">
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
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="text-primary size-4" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-muted-foreground text-sm">{children}</CardContent>
    </Card>
  );
}
