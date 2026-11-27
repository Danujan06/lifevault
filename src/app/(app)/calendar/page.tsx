import type { Metadata } from "next";
import { CalendarView } from "@/features/payments/calendar";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return <CalendarView />;
}
