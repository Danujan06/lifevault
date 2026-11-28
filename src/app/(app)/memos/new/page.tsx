import { ArrowLeft } from "@/components/icons";
import type { Metadata } from "next";
import Link from "next/link";
import { MemoForm } from "@/features/memos/memo-form";

export const metadata: Metadata = { title: "New memo" };

export default function NewMemoPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/memos" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Memos
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">New memo</h1>
      <MemoForm />
    </div>
  );
}
