import "server-only";
import { getStore } from "@/server/store";

export type AuditAction =
  | "login.success"
  | "login.denied"
  | "login.dev"
  | "logout"
  | "logout.everywhere"
  | "pin.set"
  | "pin.changed"
  | "pin.unlock"
  | "pin.failed"
  | "pin.lockout"
  | "passkey.add"
  | "passkey.remove"
  | "passkey.unlock"
  | "passkey.failed"
  | "vault.create"
  | "vault.update"
  | "vault.delete"
  | "field.create"
  | "field.update"
  | "field.delete"
  | "secret.reveal"
  | "secret.copy"
  | "secret.reveal_denied"
  | "attachment.upload"
  | "attachment.view"
  | "attachment.delete"
  | "attachment.link"
  | "obligation.create"
  | "obligation.update"
  | "obligation.delete"
  | "due.pay"
  | "due.done"
  | "due.skip"
  | "due.snooze"
  | "due.reopen"
  | "invoice.create"
  | "invoice.update"
  | "invoice.delete"
  | "item.claim"
  | "item.unclaim"
  | "memo.create"
  | "memo.update"
  | "memo.delete"
  | "push.subscribe"
  | "push.unsubscribe"
  | "push.test"
  | "notifications.settings"
  | "settings.lock"
  | "fx.refresh"
  | "fx.column"
  | "fx.manual"
  | "data.export"
  | "ics.rotate"
  | "ics.revoke"
  | "cron.daily"
  | "cron.denied"
  | "backup.weekly"
  | "backup.failed"
  | "task.create"
  | "task.update"
  | "task.delete"
  | "mcp.call"
  | "mcp.masked"
  | "mcp.denied"
  | "mcp.key.created"
  | "mcp.key.rotated"
  | "mcp.key.revoked"
  | "mcp.key.expired"
  | "mcp.limited"
  | "mcp.failed"
  | "mcp.categories"
  | "mcp.enabled"
  | "mcp.disabled";

export interface AuditContext {
  ip?: string;
  userAgent?: string;
}

export function auditContextFrom(req: Request): AuditContext {
  const fwd = req.headers.get("x-forwarded-for");
  return {
    ip: fwd ? fwd.split(",")[0].trim() : (req.headers.get("x-real-ip") ?? ""),
    userAgent: (req.headers.get("user-agent") ?? "").slice(0, 200),
  };
}

/**
 * Appends an audit entry. `detail` must never contain secret values.
 * Failures are swallowed (and reported without details) so auditing can't break sign-in.
 */
export async function audit(
  action: AuditAction,
  ctx: AuditContext,
  extra: { entityType?: string; entityId?: string; detail?: string } = {},
): Promise<void> {
  try {
    const store = await getStore();
    await store.insert("audit_log", [
      {
        action,
        entity_type: extra.entityType ?? "",
        entity_id: extra.entityId ?? "",
        ip: ctx.ip ?? "",
        user_agent: ctx.userAgent ?? "",
        detail: (extra.detail ?? "").slice(0, 300),
      },
    ]);
  } catch {
    console.error(`audit write failed for ${action}`);
  }
}
