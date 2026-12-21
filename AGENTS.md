<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- SUISENG reminders use the pure calculator in src/lib/farm/suiseng.ts and the same card on home and vaccination map; derive dates from active reproductive cycles and recorded doses, never infer priming from parity or automatically write vaccine records.
- Farm data access is gated by RLS `public.is_member()`; the first two signups get the `member` role via the `handle_new_user` trigger — shared farm, no per-user ownership.
- Litter counters (deaths, transfers, weight, weaning) are updated only by inserting `litter_events`; a DB trigger applies them so the event log stays the source of truth.
- App pages live under `src/routes/_authenticated/` (client-only shell with nav); queries are shared `queryOptions` in `src/lib/farm.ts`.
- Indicators must come from recorded data only — never show invented numbers or comparisons.
- No 3D scenes: the owner asked to remove them; keep the UI flat and readable.
- Reproductive cycles live on `breedings` (cycle_status/heat_check); diagnoses, gestation losses and farrowings (litters.breeding_id, unique) close cycles via DB triggers; alerts are derived from dates in `src/lib/farm/gestation.ts` (one per cycle stage, never stored) so they can't duplicate.

- Keep the farm shell category navigation and shared light/dark surface tokens in the existing shell and global stylesheet; this keeps all modules consistent without changing data access.
- Dashboard recording shortcuts open the existing guided flows or general-death dialog; reuse their validations and permissions instead of creating separate write paths.
- Regional forecasts use a fixed-location cached server function and pure ambience rules; never label model output as indoor sensor readings or actuate curtains from it.
- Automatic care dates are reminders; vaccine/medication shortcuts require a matching validated active protocol and confirmation of actual application, so reference dates cannot fabricate health records.
- Edge-function AI goes through `supabase/functions/_shared/ai.ts` (Gemini, then OpenAI); keys live only in Cloud secrets, and each feature must still work with a clear message when no key is set.
- Calendar subscription links (`calendar_feeds`) store only the SHA-256 of the secret token; `calendar-feed` checks hash, farm and that the creator is still active, and only publishes reminders, never records.
- Optional calendar migration uses a narrow typed extension of the existing authenticated client until generated database types include its table; preserve RLS and surface missing-table errors without applying unrelated migrations.

- Keep reviewed but unapplied SQL in docs/sql, outside migration history; apply only through the official migrator to avoid silently changing pending migrations.
- Keep report download readiness in src/lib/export.ts and test it; failed sources must not generate an apparently complete export.
- General piglet deaths (no sow) are `monitoring_records` rows (type sanitario, indicator mortalidade, phase Maternidade, cause as "Motivo: …" first note line), so they need no migration; weaning fewer piglets than the sow's count first inserts the gap as a litter `morte` event noted "Faltaram no desmame", which stays in litter losses but is excluded from period death totals. Migration 0036 and its docs/sql version are superseded: do not apply.
- PDFs are real files built in the browser by src/lib/pdf.ts (jsPDF loaded lazily, never in the server bundle); the period report is the pure src/lib/farm/general-report.ts over paginated loads from general-report-data.ts, with recorded data only.
- Productivity (DFA tree, weekly production map, parity, exits/LPV) is the pure src/lib/farm/productivity.ts over loads from productivity-data.ts; per-year numbers need at least 91 days of recorded farrowings/weanings in the period, and goals are the user's own, saved only in localStorage (never external benchmarks).
- Vaccine doses keep the dose in the first notes line ("Dose: 1ª dose · próxima: 2ª dose", helpers in supabase/functions/_shared/vaccine-series.ts); forms use NextDose/useDosePlanner and the home and vaccine map share dueDoses as the single pending list. The farm usually has no insemination dates, so the next date must work from the applied dose alone (validated protocol gap, SUISENG 21-day label gap, or the interval the farm typed last time); cycle dates only refine it.
- Visual style: flat green-on-white tokens in src/styles.css (Inter, `eyebrow`/`tile`/`panel` utilities), right-side menu drawer and white bottom bar in the shell; new screens reuse these tokens instead of their own colors.
- Lists read from the database go through `readAll`/`readAllOrEmpty` (src/lib/pages.ts, the same code as supabase/functions/_shared/pages.ts for edge functions): the server returns at most 1000 rows per request even with `.limit(5000)`, so unpaged reads silently drop records and skew indicators. End the ordering with a unique column (`.order("id")`) so pages never overlap. A screen may list only the most recent rows, but any count, total or "latest per animal/pen" must come from the paged read, never from a `.limit(N)` list (use `count: "exact", head: true` for plain totals).
- Each React Query `queryKey` names one query shape: screens that need the same data share the `queryOptions` in src/lib/farm.ts, and a narrower select or a `.limit(N)` list gets its own key (e.g. `["production_batches", "nomes"]`); otherwise one screen silently shows the other's rows. src/lib/query-keys.test.ts enforces this.
- Screens never show an empty list, "nenhum registro" or zeros without data: when an essential read failed (or is paused offline) and the device has no copy, render `LoadProblem` (src/components/farm/LoadProblem.tsx) using `loadFailed` from src/lib/load-state.ts, and show "…" while loading; when only the refresh failed, keep the cached data on screen. The offline copy (src/lib/offline/persist.ts) keeps queries whose refresh failed, so query keys must not contain today's date (the copy must still match the next day). React Query does not retry network errors because the Supabase client already retries reads.
- The `_authenticated` guard must never strand the user offline: it opens with the stored session (src/lib/stored-session.ts, read straight from auth storage, valid even after the ~1 h access token expires) when the device is offline, on network errors or after 5 s without a server answer, and route preloads use only the stored session; it sends to /auth only when there is no stored session or the server rejected it. Signing out always erases the stored session with `forgetStoredSession` (the server sign-out waits at most 5 s and is skipped offline), so the next person on a shared phone never inherits the account. Data access stays enforced by RLS on every request.
- The offline warm step (src/components/farm/OfflineData.tsx) loads every route's code with `router.loadRouteChunk` (not only menu routes), so pages opened by QR, like the sow page, work offline; screens whose per-item queries were never opened online show LoadProblem or "—", never zeros or "nenhum registro".
- Screens used in the barn and the agenda must open offline even if never visited: their reads are shared `queryOptions` in src/lib/farm.ts and listed in the warm list of OfflineData.tsx. Never hide saved data because a refresh failed: show errors only when `data` is undefined (`blockedLoad`), never from `isError`/`error` alone (the access gate in the `_authenticated` shell included).
