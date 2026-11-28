"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TaskDTO } from "@/server/tasks/model";

export type { TaskDTO };

export const taskKeys = { all: ["tasks"] as const };

export function useTasks() {
  return useQuery({ queryKey: taskKeys.all, queryFn: () => api<{ tasks: TaskDTO[] }>("/api/tasks").then((r) => r.tasks) });
}

export const REPEAT_LABEL: Record<TaskDTO["repeat"], string> = {
  NONE: "Doesn't repeat",
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
  YEARLY: "Every year",
};

export const REMIND_CHOICES = [
  { days: 0, label: "On the day" },
  { days: 1, label: "1 day before" },
  { days: 3, label: "3 days before" },
  { days: 7, label: "1 week before" },
];
