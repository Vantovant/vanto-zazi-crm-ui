# Level One Relationship Manager — read-only first version

## Proposed result
Add a dedicated **Level One Relationship Manager** workspace for neutral member support, not sales, campaigns or recruitment. It will present existing authorized records without duplicating contacts, Call Sheets or membership storage.

Implementation starts only after approval of this plan.

## Workspace design
- Add a **Relationship Manager** navigation entry near Call Sheets, opening `/relationship-manager`.
- Use the existing dark theme and semantic tokens. Desktop: searchable Level One member list beside the selected member’s service details. Mobile: list first, then a full-width detail view with a back control.
- Use existing `call_sheet_cards` rows filtered to the signed-in owner and Level One. This preserves current export freshness, settings, eligibility and deduplication. Do not expand eligibility to stale contacts or change existing filters. Counts come from authorized live results, never the historical count of 42 or the audit’s count of 43.
- Show name, recorded membership-related labels, phone/email, town/province, last recorded interaction, call outcomes/notes, activity history, recorded next actions and follow-up dates. Keep membership labels separate from communication status, marketing unsubscribe and opt-out indicators; do not infer membership expiry from Unsubscribed.
- Show existing Waiting Room issues as recorded support issues; show service requests only where present in existing notes/history. Do not invent requests, cases, due dates or completion states.
- Include a read-only communication-history tab where authorized. Preserve the current admin-only WhatsApp access boundary. Non-admins see an explicit restricted state rather than a misleading empty history. Distinguish genuinely empty results, restricted access and retrieval errors.
- Flag every authorized Level One record marked Unsubscribed as **Manual review needed: membership and communication status are separate**. Explain that historical misclassification may be involved, without declaring any individual label incorrect. No correction, override or removal of protection is offered. The brief’s three-record discrepancy is not hardcoded.
- State unknown communication preference/consent as **Not recorded here**. Display explicit recorded preferences and restrictions without treating absence of opt-out as consent. Do not join a stale global contact mirror into owner records or present it as current consent truth.
- No edit/save, call-launch, message, campaign, sync, import, resolve, read/unread or AI-generation controls. Search, selection, tabs, refresh and pagination affect only local display state.
- Request only necessary fields; show town-level structured location and mask recognizable sensitive identifiers/bank/address content in free-text previews. Do not add raw payload, media-download or full-address displays.

## Isolation and affected components
### Existing files changed, additively
- `src/App.tsx`: register a protected sibling route **outside the existing operational Layout**.
- `src/components/Sidebar.tsx`: add one navigation item; preserve all existing entries and access rules.
- Root `AGENTS.md` and `roadmap.md`: record the isolated read-only architecture and acceptance tasks after approval.

### New files to create after approval
- `src/pages/RelationshipManager.tsx`: workspace and local display state.
- `src/components/relationship-manager/RelationshipManagerLayout.tsx`: isolated shell with existing sidebar navigation and a minimal non-operational header.
- Focused member-list/detail/history display components in that new directory as needed.
- `src/lib/relationshipManager.ts`: owner-filtered SELECT-only retrieval, display projection and pure status/privacy helpers.
- Tests adjacent to the new module/components.

The existing `Layout` runs page-view inserts through `useActivityTracker`; the existing Topbar exposes operational actions; Call Sheets initializes settings and its WhatsApp drawer writes read receipts. **None of these will be mounted by the new route.** Do not reuse the operational ContactDrawer, CRM provider, activity-writing hooks, WhatsApp drawers, Copilot or sync controls. Reuse only safe visual primitives and pure formatting helpers, without modifying their existing behavior.

Existing Call Sheets, helper rules, settings, RPCs, contact categories, records, campaign code, telemetry behavior on other routes, sending safeguards and integration contracts remain untouched.

## Technical data and permissions
- Existing relations read: `call_sheet_cards`, `contacts` (only additional owner-scoped fields if needed), `contact_activities`, `contact_waiting_room`, `follow_up_states`, `maytapi_messages`, and the caller’s existing `user_roles` access information.
- Auth: reuse the existing AuthProvider/ProtectedRoute and generated browser client. Every member/history query includes the authenticated `user_id`; related rows must also match the selected authorized member ID. No caller-supplied owner or privileged client.
- Clear member data and selection immediately when the authenticated identity changes. Guard against late responses from a previous selection/session and scope any local query cache to the owner.
- Preserve existing RLS and the security-invoker view. Do not rely on RLS alone to validate activity-to-contact association; restrict displayed history to the same authenticated owner and authorized selected contact.
- Page history explicitly rather than reusing the 200-activity global window. “Last interaction” means the latest available authorized recorded activity/message, not proof of an actual delivered message or completed call. Keep activity records and provider messages distinguishable.
- Preserve differences between next-action text, meeting time, dated call follow-ups and communication follow-up states. Display these sources separately; do not invent a unified completion lifecycle or silently change the latest-call due-date rule.
- Parse date-only values as local dates and use Africa/Johannesburg for date comparisons.
- No table/function/migration/index/trigger changes; **no RLS or grant changes**; no MCP additions or manifest changes; no new credentials, connectors or backend functions.
- The module exposes read operations only: no mutation RPCs, functions.invoke, INSERT/UPDATE/DELETE/UPSERT, external integrations or automatic realtime side effects. Existing sign-in infrastructure remains unchanged.

## Regression risks and controls
| Category | Risk | Control |
|---|---|---|
| UI/backend | Existing layout writes page-view telemetry | Separate protected shell; prove opening and navigating within it causes no application-record writes |
| Backend | Existing drawers create settings, read receipts or outbound events | Do not mount/import operational drawers and hooks |
| Permissions/RLS | Another owner’s member/history or late response appears | Explicit owner/member filters, identity resets and synthetic cross-owner tests |
| Privacy/consent | Unsubscribed is mistaken for expiry or absence of opt-out for consent | Separate indicators, unknown states and manual-review flag; no corrections |
| Backend | Follow-up/history truncation produces misleading service needs | Paginate and retain source labels; distinguish restricted/error/empty states |
| UI | New navigation or mobile layout disrupts Call Sheets | One additive item; test existing routes and narrow-screen navigation |
| Integration | Existing sync defects leak into member service | No sync hooks, mirror merging, outbound notifications or sending engine |

The audit’s cross-owner activity links, sync-contract mismatches, Google bulk sync behavior and messaging safeguards are **out of scope for correction**. No changes to those workflows are bundled into this feature.

## Testing and acceptance evidence
Use synthetic fixtures only; never insert test members, notes, messages, settings or consent values.
1. Unit tests: only authorized Level One rows; duplicate display prevention; owner/member history isolation; unknown versus explicit preference; Unsubscribed manual-review flags with and without Expired; opt-out protection; local dates; sensitive-text masking; pagination and failed reads.
2. Mocked-client tests: assert concrete owner/member filters and fail immediately on any database mutation, mutation RPC or edge-function invocation. Test absent settings without inserting defaults, two owners, restricted WhatsApp, empty history and retrieval errors.
3. Browser tests with synthetic authorized sessions/data: desktop and mobile selection/search/history, direct route entry and navigation from Call Sheets. Intercept network traffic; fail closed on any application write, message/send/sync/import endpoint, read-receipt RPC or unexpected external request. Do not obtain a real session or create a test user through a backend write.
4. Use synthetic regression coverage for Call Sheets and existing navigation; run existing pure Call Sheets tests. Check that entering the new workspace does not mount telemetry, settings initialization or read-marking behaviors, while existing operational routes retain their prior behavior.
5. Inspect the final diff: no database changes, no contact creation or record mutation, no changes to existing Call Sheets, messaging, consent, integrations or permissions. Check preview health after edits.

Report tests and limits accurately. Synthetic browser evidence does not establish live multi-user RLS execution or provider delivery; those remain unverified unless separately authorized for safe read-only checks.

## Rollback
Remove the new route, navigation item and isolated new files. There is no database rollback or record cleanup because this version creates no application data and changes no schema or permissions.