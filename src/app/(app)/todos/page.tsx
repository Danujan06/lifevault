import type { Metadata } from "next";
import { Suspense } from "react";
import { TaskList } from "@/features/tasks/task-list";

export const metadata: Metadata = { title: "To-dos" };

export default function TodosPage() {
  return (
    <Suspense>
      <TaskList />
    </Suspense>
  );
}
