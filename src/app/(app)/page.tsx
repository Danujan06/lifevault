import { CalendarClock, CalendarCheck, Pin } from "@/components/icons";
import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ComingUpList, TodayList } from "@/features/payments/home-timeline";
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashCard title="Today" icon={CalendarCheck} className="lg:col-span-2" plain>
          <TodayList />
        </DashCard>
        <DashCard title="Coming up" icon={CalendarClock} plain>
          <ComingUpList />
        </DashCard>
        <DashCard title="Pinned numbers" icon={Pin}>
          <PinnedChips />
        </DashCard>
      </div>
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
