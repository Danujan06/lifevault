"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Copy, Eye, EyeOff, Lock, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorMessage, vaultKeys, type SecureFieldDTO } from "./api";
import { PinDialog } from "./dialogs";
import { EditFieldForm } from "./edit-field-form";
import { pinError, useSecret } from "./use-secret";

export function SecureFieldRow({ field }: { field: SecureFieldDTO }) {
  const qc = useQueryClient();
  const s = useSecret(field);
  const [menu, setMenu] = useState(false);
  const [unprotect, setUnprotect] = useState(false);
  const [editing, setEditing] = useState(false);

  async function update(body: Record<string, unknown>, done: string) {
    try {
      await api(`/api/fields/${field.id}`, { method: "PUT", body });
      await qc.invalidateQueries({ queryKey: vaultKeys.all });
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function togglePin() {
    setMenu(false);
    // Turning protection off needs the PIN (the server enforces this too).
    if (field.requirePin) setUnprotect(true);
    else void update({ requirePin: true }, "PIN now required");
  }

  async function remove() {
    if (!confirm(`Delete "${field.label}"? This can't be undone from the app.`)) return;
    try {
      await api(`/api/fields/${field.id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: vaultKeys.all });
      toast.success("Field deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (editing) {
    return (
      <li className="py-3" data-testid="secure-field">
        <EditFieldForm field={field} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className="flex items-center gap-2 py-3" data-testid="secure-field">
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
          {field.label}
          {field.requirePin && <Lock className="size-3" aria-label="PIN required" />}
          {field.pinned && <Pin className="size-3" aria-label="Pinned" />}
        </p>
        <p className={cn("truncate font-mono text-base", s.value ? "text-foreground select-all" : "text-muted-foreground")} aria-live="polite">
          {s.value ?? field.masked}
        </p>
        {s.value && <p className="text-muted-foreground text-xs">Hides in {s.secondsLeft}s</p>}
      </div>
      <Button variant="ghost" size="icon" className="size-11" onClick={s.reveal} aria-label={s.value ? `Hide ${field.label}` : `Show ${field.label}`}>
        {s.value ? <EyeOff /> : <Eye />}
      </Button>
      <Button variant="ghost" size="icon" className="size-11" onClick={s.copy} aria-label={`Copy ${field.label}`}>
        <Copy />
      </Button>
      <Button variant="ghost" size="icon" className="size-11" onClick={() => setMenu(true)} aria-label={`More actions for ${field.label}`}>
        <MoreHorizontal />
      </Button>
      {s.dialog}
      <PinDialog
        open={unprotect}
        title={`Stop asking for PIN on ${field.label}`}
        description="Enter your PIN to turn this protection off."
        onOpenChange={setUnprotect}
        onSubmit={async (pin) => {
          try {
            await api(`/api/fields/${field.id}`, { method: "PUT", body: { requirePin: false, pin } });
            await qc.invalidateQueries({ queryKey: vaultKeys.all });
            setUnprotect(false);
            toast.success("PIN no longer required");
            return null;
          } catch (err) {
            return pinError(err);
          }
        }}
      />
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="bottom" className="pb-safe mx-auto max-w-md rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>{field.label}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-2 px-4 pb-6">
            {/* Hides a revealed value first, so the old one can't reappear after saving. */}
            <Button variant="outline" className="h-11 justify-start" onClick={() => (setMenu(false), s.hide(), setEditing(true))}>
              <Pencil />
              Edit label or value
            </Button>
            <Button variant="outline" className="h-11 justify-start" onClick={() => (setMenu(false), update({ pinned: !field.pinned }, field.pinned ? "Unpinned" : "Pinned to Home"))}>
              {field.pinned ? <PinOff /> : <Pin />}
              {field.pinned ? "Unpin from Home" : "Pin to Home for quick copy"}
            </Button>
            <Button
              variant="outline"
              className="h-11 justify-start"
              onClick={togglePin}
            >
              <Lock />
              {field.requirePin ? "Don't ask for PIN" : "Always ask for PIN"}
            </Button>
            <Button variant="outline" className="text-destructive h-11 justify-start" onClick={() => (setMenu(false), remove())}>
              <Trash2 />
              Delete field
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </li>
  );
}
