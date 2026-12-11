# Plan: connect LifeVault to Claude Duet

Status: **proposal, not built** · 11/12/2026

## What Claude Duet is (as of 10 Dec 2026)

Claude Duet is Anthropic's proactive agent app (iOS, Android, claude.ai), out of research preview since 10 Dec 2026, included in Pro, Max, Ultra and Team plans. It **carries over the connected apps from your Claude account**, sends a short morning brief, checks connected apps every few hours and messages you when something needs attention. It asks before important actions (send, pay, delete) and has a classifier that blocks sharing card numbers and government IDs.

So there is no "Duet API" to integrate with. LifeVault becomes a **connected app on your Claude account**: a *custom connector*, which is a remote MCP server. Duet then reads it like any other connector.

## The shape

```
Claude Duet (iPhone) ──► your Claude account's connectors ──► https://lifevault-pearl.vercel.app/api/mcp
                                                                   │  Authorization: Bearer <LifeVault key>
                                                                   ▼
                                                    MCP tools (read-only by default)
                                                                   ▼
                                               existing services: due items, vault metadata,
                                               purchases, memos, to-dos, payments (Google Sheets)
```

## Decisions

| Topic | Choice | Why |
|---|---|---|
| Transport | MCP Streamable HTTP at `/api/mcp`, stateless, on the existing Vercel app (`@modelcontextprotocol/sdk` 1.32) | No new hosting; one Vercel function. |
| Auth (v1) | **Static bearer key** (`static_headers`): Settings → "Connect Claude" creates a random key, shown once, stored only as a SHA-256 hash; revoke or rotate any time | Supported for custom connectors on Pro/Max/Ultra. One user, so OAuth's per-user sign-in adds a lot of code for little gain. |
| Auth (later, optional) | OAuth 2.0 with DCR, sign-in through the existing Google login + a consent page, short-lived tokens | Only if you want expiring tokens or a consent screen. |
| Default access | **Read-only.** Write tools exist only when "Allow Claude to make changes" is switched on in Settings | Duet asks before acting, but scheduled tasks can run without asking. |
| Never exposed | Secure field values, secure notes, PINs, attachment contents and file names, full card numbers, the master key, session data | Same rule as push, ICS and logs: titles, dates and amounts only. |
| Minimal mode | Reuse the "Minimal notifications" setting: tools drop amounts | One privacy switch for every outbound channel. |
| PIN lock | `/api/mcp` bypasses the PIN/session cookies (it's a server-to-server call) and checks only the bearer key | Duet calls from Anthropic's cloud, not your browser. |

## Tools

Read (always on):

| Tool | Returns |
|---|---|
| `get_today` | Overdue, due today, and the next 14 days, with urgency (same as Home) |
| `list_upcoming(days ≤ 90, kinds?)` | Timeline items in a window: payments, renewals, document expiries, warranties, return windows, memos, to-dos |
| `list_expiring(days ≤ 180)` | Documents and warranties expiring soon |
| `get_item(id)` | One timeline item plus its source: provider, last 3 payments, installment progress, renewal context, and a deep link to open it in LifeVault |
| `search(query)` | Titles, tags, providers, stores, secure-field *labels* (never values) |
| `spending_summary(month)` | Monthly totals by category (already computed by the Spending page) |

Write (only when allowed in Settings, each audit-logged):

| Tool | Does |
|---|---|
| `mark_done(id)` / `mark_paid(id, amount?, paid_on?)` | Same as the buttons in the app |
| `snooze(id, until)` | Tomorrow, in 3 days, next week or a date |
| `add_todo(title, date?, time?)` | Quick to-do with an optional reminder |
| `add_memo(title, body, remind_on?)` | Plain memo (no secure body via Claude) |

Every response includes `open_url` deep links (e.g. `/due/<id>`) so Duet can send you straight into the app.

## Work items

1. **Spike (½ day): prove Duet sees a custom connector.** `/api/mcp` with a key and one tool (`get_today`). Add it at claude.ai → Customize → Connectors → Add custom connector, ask Claude on the iPhone "what's due in LifeVault?", and check Duet picks it up in its morning brief. *If Duet doesn't use custom connectors on your plan or in your country, stop here.* Everything else depends on this.
2. **Key management.** `settings`: `mcp_key_hash`, `mcp_key_created_at`, `mcp_last_used_at`, `mcp_allow_writes`. Settings card "Claude (Duet)": create/rotate/revoke, last used, allow-changes switch, a prefilled install link (`https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=LifeVault&connectorUrl=…`). Audit `mcp.key.*`.
3. **MCP endpoint.** Route handler with the SDK's stateless Streamable HTTP transport; `proxy.ts` exempts `/api/mcp` from session, PIN and Origin checks only; constant-time key check; `401` with `WWW-Authenticate` when missing or wrong; rate limit (e.g. 60 calls/min, failures audited); 10-second budget per call (Sheets reads are cached).
4. **Read tools** on top of the existing services, with zod input schemas, compact JSON output and an output filter that drops any field not on the allow-list (defence in depth against leaking secrets).
5. **Write tools**, gated by `mcp_allow_writes`, reusing the existing service methods so materialisation, audit and idempotency rules stay the same.
6. **Tests.** Unit: allow-list filter (no secret ever leaves), key checks, writes refused when off, minimal mode. Integration: MCP `initialize` → `tools/list` → `tools/call` against the memory store. e2e: Settings key flow on desktop and iPhone.
7. **Docs.** `docs/CLAUDE-DUET.md`: add the connector, what Claude can see, how to revoke, and suggested Duet instructions ("each morning tell me what's overdue or due in 3 days in LifeVault; remind me about warranty claims 30 days before expiry"). Security checklist entry.

Estimate: spike ½ day, full read-only version 1½–2 days, write tools +1 day.

## What you need

- A Claude **Pro, Max, Ultra or Team** plan, and Duet available in Sri Lanka (it launched in 150+ countries; excluded are the EEA, UK and Switzerland). Check in the Duet app.
- Add the connector once on claude.ai (web). It then shows up in the Claude and Duet apps on the iPhone.

## Risks and trade-offs

- **Your data goes to Anthropic.** Duet reads titles, dates, providers and amounts (not secrets) every few hours. Minimal mode removes amounts.
- **The key lives in your Claude account.** Anyone with access to your Claude account can read that metadata until you revoke the key in LifeVault.
- **Custom connectors are marked "Unverified"** in Claude. That's expected for a private connector; it isn't going in the public directory.
- **Duet's judgement** about what's urgent may differ from LifeVault's. Keep the LifeVault push digest as the reliable baseline; Duet is the smart layer on top.
- **Prompt injection:** a title you typed could contain instructions. Tool output is data, and write tools stay off unless you switch them on.
