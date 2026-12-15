# Plan: connect LifeVault to Claude

Status: **planned, branch `feat/claude-connector`** · 15/12/2026
Builds on [claude-duet.md](claude-duet.md) (11/12/2026), which covered Duet only. This plan widens it to every Claude surface and adds an optional "Claude inside LifeVault" phase.

## Two directions

| Direction | What it means | How |
|---|---|---|
| **A. Claude reads LifeVault** (main goal) | Ask Claude on claude.ai, the iPhone app, Claude Desktop, Claude Code or Duet "what's due this week?", "how much did I spend on fuel in November?", "add a to-do to renew the licence" | LifeVault serves a **remote MCP server** at `/api/mcp`. You add it once as a *custom connector* on your Claude account; every Claude app on that account then sees it. |
| **B. Claude inside LifeVault** (optional, later) | Snap a receipt or invoice → fields prefilled; type "paid 4,500 for electricity yesterday" → a payment entry | LifeVault calls the **Claude API** server-side with an `ANTHROPIC_API_KEY`. |

A comes first and doesn't need B. B costs API usage and sends the chosen file to Anthropic, so it's opt-in per action.

## A. MCP connector

### Shape

```
claude.ai / iPhone app / Desktop / Duet / Claude Code
        │  Authorization: Bearer lv_mcp_…   (key from LifeVault Settings)
        ▼
POST https://<app>/api/mcp      Streamable HTTP, stateless, one Vercel function
        ▼
src/server/mcp/  tools → existing services (reminders, payments, purchases, memos, tasks, spending, search)
        ▼
output allow-list filter → JSON (titles, dates, amounts, open_url; never secrets)
```

### Decisions (same as the Duet plan unless noted)

| Topic | Choice |
|---|---|
| SDK | `@modelcontextprotocol/sdk` (check the current version when installing), stateless Streamable HTTP transport in a Next 16 route handler. Read `node_modules/next/dist/docs/` on route handlers first (see AGENTS.md). |
| Auth v1 | Static bearer key, created in Settings, shown once, stored as a hash — same pattern as `ics_token_hash` and `tokenMatches` in `src/server/notifications/ics.ts`. Constant-time compare, rotate/revoke any time. |
| Auth v2 (only if needed) | OAuth 2.1 + dynamic client registration, login through the existing Google sign-in. Needed only if a Claude surface refuses header-based keys, or you want expiring tokens. |
| Access | Read-only by default. Write tools only when **Allow Claude to make changes** is on. |
| Never returned | Secure field values, secure memo bodies, PINs, attachment contents/names, full card numbers, keys, session data. Enforced by a per-tool output allow-list, not by trusting each tool. |
| Minimal mode | Reuse `minimal_notifications`: amounts are dropped from tool output. |
| Proxy | Add `/api/mcp` to `PUBLIC_API` in `src/proxy.ts` (no session/PIN/Origin check); the route checks the bearer key itself, like `/api/ics/`. |
| Limits | ~60 calls/min per key, 10 s budget per call, failed auth audited (`mcp.auth.failed`). |

### Tools

Read (always on): `get_today`, `list_upcoming(days ≤ 90, kinds?)`, `list_expiring(days ≤ 180)`, `get_item(id)`, `search(query)`, `spending_summary(month)`, `list_todos(status?)`.

Write (switch-gated, audit-logged, reuse the service methods the buttons use): `mark_done(id)`, `mark_paid(id, amount?, paid_on?)`, `snooze(id, until)`, `add_todo(title, date?, time?)`, `add_memo(title, body, remind_on?)`.

Every item carries `open_url` (e.g. `/due/<id>`) so Claude can link you straight into the app. Tool descriptions are written for the model: what each returns, date format (ISO, Asia/Colombo), currency (LKR).

### Files

| File | Purpose |
|---|---|
| `src/server/mcp/server.ts` | Builds the `McpServer`, registers tools |
| `src/server/mcp/tools/*.ts` | One file per tool group (timeline, spending, todos, memos), zod schemas |
| `src/server/mcp/filter.ts` | Output allow-list + minimal-mode stripping |
| `src/server/mcp/key.ts` | Create / hash / verify / revoke key, `mcp_last_used_at` |
| `src/app/api/mcp/route.ts` | `POST` (and `GET`/`DELETE` → 405) handler, bearer check, rate limit |
| `src/app/api/settings/claude/route.ts` | Create/rotate/revoke key, toggle writes (session-authenticated) |
| `src/app/(app)/settings/…` | **Connect Claude** card: key shown once, copy button, last used, allow-changes switch, prefilled "Add to Claude" link |
| `src/server/settings.ts` | New keys: `mcp_key_hash`, `mcp_key_created_at`, `mcp_last_used_at`, `mcp_allow_writes` |
| `docs/CLAUDE.md` (user doc) | How to add the connector on claude.ai / Desktop / Claude Code (`claude mcp add --transport http lifevault <url> --header "Authorization: Bearer …"`), what Claude can see, how to revoke |

### Steps

1. **Spike (½ day).** `/api/mcp` with a hard-coded env key and only `get_today`. Deploy a preview, add it as a custom connector on claude.ai, ask on the iPhone and in Claude Desktop "what's due in LifeVault?". Also try `claude mcp add` from Claude Code. **Go/no-go:** if header auth isn't accepted where you need it, plan OAuth (step 8) before going further.
2. **Key management + Settings card** (½ day). Replace the env key with the hashed setting; audit `mcp.key.created|rotated|revoked`.
3. **Read tools + output filter** (1 day). Thin wrappers over the existing services; snapshot tests that no secret field can appear in any tool's output.
4. **Write tools** (½–1 day), gated by `mcp_allow_writes`; idempotent where the app already is.
5. **Tests.** Unit (filter, key check, writes refused when off, minimal mode); integration (`initialize` → `tools/list` → `tools/call` against `memory-store`); e2e for the Settings card on desktop and iPhone viewport. `npm run check` green.
6. **Docs + security checklist** entry in `docs/security-checklist.md`.
7. **Ship** to production, add the connector on your Claude account, try Duet's morning brief with it.
8. *(Only if step 1 says so)* OAuth: `/.well-known/oauth-protected-resource`, authorization server metadata, DCR, consent page behind Google login, short-lived access tokens.

Estimate: read-only usable in ~2 days, writes +1 day, OAuth +1½ days if needed.

## B. Claude inside LifeVault (optional, after A)

| Feature | Flow | Model |
|---|---|---|
| **Receipt / invoice scan** | Purchase or payment form → "Fill from photo" → image sent to `/api/ai/extract` → Claude returns store, date, total, warranty months as structured JSON → form prefilled, you confirm | `claude-sonnet-5-5` (vision, tool-schema output) |
| **Quick add** | One text box: "paid 4,500 electricity yesterday" → parsed into a payment/to-do draft, you confirm | `claude-haiku-5-5` |

Rules: off unless `ANTHROPIC_API_KEY` is set and **AI features** is switched on in Settings; nothing is saved without your confirmation; vault secure fields are never sent; per-day call cap; audit `ai.extract`. Install `@anthropic-ai/sdk`, code in `src/server/ai/`. Estimate ~1½ days.

## Risks

- Metadata (titles, dates, providers, amounts) goes to Anthropic whenever Claude calls a tool; minimal mode removes amounts.
- Anyone with access to your Claude account can read that metadata until you revoke the key.
- Custom connectors show as "Unverified" in Claude — expected for a private one.
- Prompt injection via text you typed into LifeVault: tool output is data, writes stay off by default, and Claude asks before acting.
- Vercel cold starts + Sheets reads: keep tools on cached reads to stay inside the 10 s budget.

## Open questions for you

1. Which Claude apps matter most — iPhone app, Duet, Desktop, Claude Code? (Decides whether the spike must prove OAuth.)
2. Should write tools be in v1 or wait?
3. Is part B wanted at all, given it needs a paid API key?
