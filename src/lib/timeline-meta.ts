import { FileText, ListTodo, ShieldCheck, StickyNote, Undo2, Wrench, type AppIcon } from "@/components/icons";
import { OBLIGATION_META, type ObligationType } from "./payment-meta";

type SourceKind = ObligationType | "DOCUMENT" | "PURCHASE" | "MEMO" | "TASK";

/** Icon and label for a timeline item, from what produced it. */
export function timelineMeta(item: { sourceKind: SourceKind; kind: string }): { icon: AppIcon; label: string } {
  switch (item.sourceKind) {
    case "DOCUMENT":
      return { icon: FileText, label: "Document expiry" };
    case "MEMO":
      return { icon: StickyNote, label: "Memo" };
    case "TASK":
      return { icon: ListTodo, label: "To-do" };
    case "PURCHASE":
      if (item.kind === "RETURN_CLOSE") return { icon: Undo2, label: "Return window" };
      if (item.kind === "SERVICE") return { icon: Wrench, label: "Service" };
      return { icon: ShieldCheck, label: "Warranty" };
    default:
      return OBLIGATION_META[item.sourceKind];
  }
}

/** Toast after Done, worded for what the item is. */
export function doneMessage(kind: string): string {
  if (kind === "EXPIRY" || kind === "WARRANTY_END" || kind === "RETURN_CLOSE") return "Marked as handled";
  if (kind === "SERVICE") return "Service marked done";
  return "Marked done";
}
