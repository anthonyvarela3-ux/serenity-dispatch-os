# Anthony's Dispatch System (ADS) beta requirements

## Revenue

- Current operating type is livery, confirmed by Anthony on November 18, 2026.
- Populate trip revenue automatically from the published Suffolk livery schedule and estimated loaded mileage. Identify estimates and their mileage source.
- Use saved fares when present. Finish Run moves that trip into completed revenue. Cancellations, corrections and Undo update totals.
- Keep Revenue collapsed until opened.
- Before the finished build, add a vehicle/service type selector so the appropriate pricing schedule can be selected, including livery and ambulette.
- Provider-specific billing amounts require the applicable agreement, service codes and authorized loaded mileage.

## Published beta rate source

eMedNY transportation fee schedule, downloaded November 18, 2026, spreadsheet dated April 5, 2026. Unmodified Suffolk Taxi/Livery/Van entries A0100 and S0215 are $6.89 per trip and $3.87 per loaded mile, effective April 1, 2022.

https://www.emedny.org/ProviderManuals/Transportation/PDFS/Transportation_Fee_Schedule.xls

## Distance assumptions

Reuse original CV4 town centers. Prefer saved loaded mileage. Otherwise estimate between towns using great-circle distance multiplied by 1.25 for roads. Within one town use saved drive minutes at 30 mph, or a three-mile assumption when no duration is provided. Keep these planning estimates labeled in the beta.

## Customer contacts and separate-phone testing

- Import the contact roster CSV from Settings and store it in browser storage. Use a unique full-name match, a remembered name confirmed by the driver, or an existing Rider Reference. Keep the legacy roster format and ask for confirmation in Customer when the roster supplies only a first name and initial or more than one entry matches. The driver does not assign customer IDs.
- Show contact details in Customer. A saved rider note fills an empty run note; notes supplied for a specific run take precedence. A saved customer note is reused on later runs.
- Prefer the roster number when verified, preserve a saved verified number against an older or unverified roster import, and flag a differing manifest number without using it.
- Show a manifest-supplied number in Customer when a roster or per-run number is unavailable. Keep it marked unverified until the driver confirms it.
- Show an unverified roster number as unverified and disable its copy action. The driver can save a newly verified number in Customer. Linked edits persist across manifests. Legacy per-run verified numbers remain available.
- At new-manifest intake and on first opening the service day before pickups, ask for missing or unverified numbers. Group return rides linked to the same rider, ask the driver to resolve ambiguous matches, and save a confirmed number to the local contact roster when the rider can be identified by full name or an existing contact. Allow dismissal and keep the remaining count in Dispatch.
- A complete new manifest with a clear date loads in one upload and records matched phone numbers and customer notes with the local runs. Keep review for incomplete schedules, same-day replacements, and an open shift or active run. A private manifest can carry the contact sheet for first use. When that file is opened for an already loaded day, update customer details without replacing the runs or recorded progress.
- When the driver supplies a phone number missing from the saved customer record, ask whether to save it to the customer database or use it only for the selected run or grouped runs on the current manifest. Resolve uncertain identities before adding the number to the customer database.
- Store dated route records alongside saved customers. Reuse notes for the same pickup and destination. A missing destination can be filled from an unambiguous completed run with matching rider, pickup and scheduled times. A destination drawn from a previously scheduled manifest is shown for review. Preserve the completed-run history when a private manifest refreshes an already loaded service day.
- The work iPad shows or copies the verified recipient and prepares EN/ES drafts. Calls and texts are made manually on the separate phone. The test build opens no dialer, device SMS, Google Messages, or Google Voice integration.
- One-tap templates include 10m Out, Running Early, At Curb, Running Late and Confirm Pickup. Keep courtesy wording stable across clock updates, trip states, missing forecasts and completed runs.
- The Settings download contains fictional riders and reserved numbers. Testing uses fictional data. Roster data is excluded from Google routing requests and the manifest backup.

## Persistent daily controls and display

- Daily read-only information displays show calculated Wake Up, Leave Garage and estimated Arrive Home.
- All three displays appear together on Overview; the theme control stays available on every screen. They have no tap or hold actions, no diamond indicators and no manual logging. Values follow the manifest forecast and timing settings, ignoring legacy checkpoint logs.
- Leave Garage means depart the garage in the work truck: first scheduled pickup minus the saved early-arrival target and garage-to-first-pickup drive estimate. It updates with the imported schedule and timing settings, and remains information-only.
- Keep morning back-calculation and garage timing assumptions in the forecast.
- A neighboring control cycles Day, Dusk and Night. Dusk uses a muted warm palette.
- Store the display preference independently of the manifest so imports, reset and Undo preserve the chosen appearance.

## Cockpit timing alignment

- Align scheduled pickup/drop-off on one row, planned forecasts on the next, and sequential live pickup/drop-off estimates on the next.
- Wrapped labels in either timing column must expand the shared row together. Keep same-location notes below the timing rows.
- This is a presentation change; preserve forecast values, event timestamps and trip controls.

## Cockpit towns

- Show the pickup town and destination town immediately above their scheduled times in the full-day manifest and cockpit trip summary.
- Read towns from explicit imported town fields when present, otherwise from the address locality. Do not guess from street names.
- Keep both town rows and all timing rows aligned when a town name wraps.

## Available-time bars

- Insert a yellow, full-width information bar before an upcoming run when usable time is strictly greater than 45 minutes.
- Usable time ends at scheduled pickup minus the saved early-arrival buffer and travel to that pickup. It starts at the later of now and the prior stop's projected availability or recorded Finish Run.
- Show available minutes, driving minutes and leave-by time. Identify projections, rough travel assumptions and unconfirmed drop-off handoffs.
- Refresh with the forecast, status changes, corrections, cancellation, Undo and elapsed time. Same-location returns have zero connecting drive.
- Exclude cancellations and trips already en route/arrived; suppress uncertain-order gaps. Bars are information, never trips, revenue or editable status controls.

## Restored weather

- Keep the Bay Shore weather card on the right of Overview, with daily timing displays above it. Show hourly forecast temperature/conditions/wind, morning/afternoon/evening outlook and NWS alerts for the town center.
- Fetch from the National Weather Service points, hourly forecast and active alert endpoints, automatically on opening/resuming and every 30 minutes while visible, with manual Refresh.
- Weather uses the actual New York date/time independently of the route simulation clock. Forecast-based driving cautions must not claim measured road or traffic conditions.
- Cache weather separately from manifests. Label saved/stale forecasts and failed alert checks; failed weather requests must preserve trip controls, drafts, timestamps, revenue and display preferences. No passenger data or device GPS is sent.
- Source documentation: https://www.weather.gov/documentation/services-web-api

## Four-tab workspace

- Exactly four tabs in this order: Overview, Dispatch, Customer, Settings. Default to Dispatch and preserve the existing local-storage key and manifest schema.
- Overview contains daily progress, completions/cancellations, shift control, read-only checkpoints, weather, revenue (collapsed initially), selected-trip summary and schedule notes.
- Dispatch uses full width for the original-order manifest, towns, scheduled/rolling estimates, conflicts, available-time bars, filters and colored statuses. No revenue/weather sidebar. Filtered rows keep their original run numbers.
- Show the first name alongside the original run number in Dispatch rows for comparison with RoutingBox. Preserve initials when the manifest only supplies initials. Use run numbers for Dispatch reminders and Ask Dispatch results. Keep full rider names for local matching and Customer details.
- Show the saved manifest date in the top header above Dispatch and the other daily views, distinct from the device clock. Label today, tomorrow, later dates, older manifests, and undated imports. Keep the date visible above the schedule at large text sizes. Check date import, Undo, and New York midnight rollover in each release.
- Each row exposes one-step back/forward arrows and tappable/holdable status correction options. Back removes the reversed event timestamp, recalculates affected connections, can reopen completed runs, and remains undoable. Forward uses the same timing engine as Customer and intentionally starts a pending handoff. Undo restores the handoff as well as status and timestamps.
- Below the sticky Dispatch status button, show the estimated drive to the next pickup. Use the current run’s drop-off as the starting point during a run, and the route engine’s current estimate between runs. Show when pickup order needs confirmation.
- Tapping a rider opens Customer; row control taps do not navigate. Customer shows large aligned scheduled and live pickup/drop-off times, towns, recorded waits, status controls, messages and verified contact/notes tools.
- Settings contains rates, timing assumptions, JSON import/export/add/edit/reset controls, audit log and simulation tools. Keep Update Day, Undo and the theme control reachable across tabs.
- Preserve existing rolling forecast, timestamp history, cancellation outcomes, Revenue controls, fixed friendly EN/ES SMS drafts, weather cache and themes. Routing API integration is a separate task.

- Dispatch labels its live drop-off estimate “Estimated Drop-Off Time” instead of “If next”; this wording change preserves all forecast calculations.

## Sequential remaining-day estimates

- Dispatch, Overview and Customer main estimates use the same sequential pickup/drop-off forecast through every preceding uncanceled trip. Do not expose direct-to-any-run “Leave now”/“If next” alternatives as the operational ETA.
- Include a preceding trip even while it is only En Route to Pickup or Arrived at Pickup. Preserve office pickup/drop-off times and recorded actuals; live estimates refresh with elapsed time and status changes. On Board and Finish Run anchor the remaining chain.
- Same-location connecting travel remains zero; canceling/adding runs invalidates stale connection assumptions. Keep conflict alternatives clearly labeled when dispatch order is undecided.
- Imported town-estimate-v1 manifests may provide estimated loaded/connecting miles, using town centers, a 1.25 road allowance and 30 mph. Explicit drive minutes have priority; unknown legs retain clearly disclosed generic fallback assumptions. These values are never represented as live traffic, measured road mileage or confirmed billing.
- A future service-date import previews at its planning clock until that New York date arrives, then uses device time automatically. Import is undoable and can restore the replaced day. Published source must never contain a passenger manifest.
- Tomorrow's screenshot is transcribed into a private JSON file with first names and the exact shown schedule. No OCR/upload integration or external API is added.

- Deferred until the timing foundation is reliable: a question-only Ask Dispatch assistant, future shared dispatcher Q&A, and the previously requested graded daily review. These are requirements, not connected features in this release.

## Pickup-anchored start and early-arrival limits

- Anchor a future service-day preview to the first scheduled, non-advance-canceled pickup minus ten minutes, back-calculating garage departure from the saved approach time. Do not use tonight's clock or a stale imported clock as tomorrow's forecast baseline.
- Default later planned arrivals to the saved target, capped at fifteen minutes early. Preserve real lateness and recorded early arrivals; never clamp an actual timestamp. A per-trip early-arrival exception is editable in the existing trip correction form and is undoable.
- The first pickup, morning departure/wake-up calculations, remaining trip chain and gap buffers share these targets. Keep actual device time active on the service date; late starts must still produce honest delays.
- Refresh preview/device mode on a New York service-date transition even if the displayed minute is unchanged. Existing JSON imports remain compatible; no new manifest download is required for this fix.
# Runtime secret foundation — November 20, 2026

- [x] Preserve `autumn-hill-2d59` and the permanent workers.dev address.
- [x] Add an ES module Worker entry point so Cloudflare runtime secrets can be configured.
- [x] Keep the tested HTML, browser-local manifest, timing engine and status controls unchanged.
- [x] Serve existing assets through the `ASSETS` binding; run the Worker first only for `/api/*`.
- [x] Provide `/api/health` with configuration booleans only; never return secret values.
- [x] Initial foundation kept `/api/routes` disabled. The Google beta now requires an owner session, same-origin request and global usage allowance before any paid provider call.
- [x] Include runtime asset-serving, secret-leak prevention and zero-outbound-request checks in the normal Cloudflare build verification.
- [x] Director saved the private `GOOGLE_MAPS_API_KEY` in Worker runtime settings; live health check detected it.
- [x] Authenticated, usage-limited routing is connected to the forecast adapter; live Google results remain gated on the private browser probe listed below.


## Google routing beta — November 20, 2026

- [x] Runtime Google key detected on the permanent Worker; no key is copied into source, notes, application assets or exported manifests.
- [x] Owner unlock exchanges the matching runtime key for a signed, Secure, HttpOnly, SameSite session. Key input clears immediately; rotation invalidates sessions. This is an interim single-driver beta unlock, not a multi-user authentication system.
- [x] No unauthenticated or cross-origin billable routing. Fixed Google endpoint and restricted request/response fields prevent arbitrary proxy use; passenger names, phones and notes are omitted.
- [x] A SQLite-backed Durable Object atomically limits Google request attempts across Worker instances to 150 per New York day and 20 per minute. It stores only counters. Google usage elsewhere in the account is outside this application's limit.
- [x] Full ride and connecting-drive quotes are labeled Google traffic while current. Older same-route quotes remain available as rough saved estimates between explicit checks. Quotes remain in memory, not backups or durable route history.
- [x] Future legs use the projected departure time in New York. Pending arrivals retain first-minus-ten and normal maximum-fifteen-minute-early planning.
- [x] Live GPS is opt-in. An active route from GPS uses remaining duration from the observation time; actual stage timestamps remain unchanged. Location uncertainty or provider failure keeps the manual fallback.
- [x] Google traffic checks follow explicit Refresh Traffic / Unlock or forward Arrived at Pickup, Arrived at Drop-Off and Finished events. Arrival/finish events check at most two relevant legs. Accepted new/changed manifest imports also trigger a single full forecast when unlocked and enabled. Other statuses, clock, location, page resume/reload and non-import edits make no Google route calls. Weather refresh remains independent.
- [x] Settings provides Connect, Refresh Traffic, optional iPad location and garage starting address. Update Day recalculates locally without requesting Google traffic.
- [x] Existing status, Back, Undo, cancellation, handoff, scheduled drop-off, revenue, theme, SMS and weather regression checks pass with routing disconnected.
- [x] Mocked provider integration verifies sequential future ETAs, actual events, GPS remaining duration, future departure timezone conversion, private unlock, key privacy, provider errors and persistent request limits.
- [x] Driver unlocked routing on iPad; Google Routes probe and full refresh confirmed connected on Nov 20 at 5:46 AM. Runtime credentials remain private.
- [ ] Compare real Google trip and connecting-leg results with RoutingBox/Google Maps during the beta day. Existing vehicle revenue calculations have not been converted to Google billing mileage.


## Screenshot import and intraday merge — Nov 20

- Upload New Manifest and Change Existing Manifest remain available beside Update Day and Undo. Existing JSON backup restore remains available in Settings.
- Tesseract.js 6.0.1 runs image OCR in the browser with a single sequential worker; pinned CDN engine/core downloads require a connection on first use. Images are not uploaded to an OCR service. No additional API key is required.
- Supports up to four PNG/JPEG/WebP screenshots or one ADS JSON manifest; overlapping screenshots deduplicate. PDFs and HEIC are not supported.
- Review service date, each rider, scheduled pickup/drop-off, addresses, leg type and existing-run match before applying. Ambiguous matches require a selection. OCR text can be corrected and parsed again.
- Before review, fill a missing drop-off from a completed, earlier run in device time when the rider identity, pickup address, and both scheduled times match. Label the historical source in review. Keep provided addresses, require review for conflicting destinations or rider references, and recheck the evidence if the reviewed rider, times, pickup, or service date changes.
- Retain a browser-local history of up to 500 distinct completed routes as new manifests are applied. A prepared manifest can carry completed-run records from the driver's earlier backup to initialize that history. Review and cancellation leave the current manifest untouched.
- Intraday merge preserves absent runs, protected active/completed/canceled rows, actual timestamps, verified contacts, notes, selected ride, shift, settings and fares. Missing rows never imply cancellation. Pending corrections retain before/after schedule revisions. New rows receive unique IDs and join the remaining schedule.
- Save a browser-local pre-import snapshot before applying. Undo restores the complete previous day; JSON export remains available for durable user backups. A new-day import retains driver settings and starts fresh operational history.
- Recalculate the rolling forecast from current device time and preserved progress. Changed Google route plans invalidate in-flight results and reuse unaffected fresh quotes.
- Tested real OCR on a fictional browser screenshot and the supplied Nov 20 RoutingBox screenshot locally, plus matching/duplicate/history regressions. Never publish private manifests or test screenshots in source.


## Arrival / finish Google request budget control — Nov 20

- Refresh Traffic is available globally beside Update Day after browser unlock. Update Day only recalculates locally. A requested traffic refresh checks the remaining ride and connecting legs; one click may consume multiple Google requests.
- Opening or resuming the page only reads free session status. Enabling location, En Route/On Board statuses, Back/Undo and saving a garage address never trigger billable Google routes. Accepted new/changed manifest imports check the schedule once; an identical reimport reuses the current successful forecast. No timer polling or automatic retry is scheduled.
- Unlock and Test Connection remains an explicit request for a public-route test followed by the remaining plan. Resuming a paused connection alone does not request traffic.
- Preserve older Google route durations for the same route and date, flag them as rough after 30 minutes (10 minutes for GPS remaining quotes), and retain the actual last-check timestamp. Changed routes use the existing fallback unless checked by an accepted import or explicit traffic refresh.
- Keep the daily 150-attempt and per-minute 20-attempt guards. Show used, remaining, reset and estimated next-refresh attempts plus a free balance check; distinguish ADS from Google project limits. Google 429 and ADS minute-limit responses stop the cycle and prevent automatic retry, with a one-minute cooldown. Rate-limit messages direct the driver to retry manually. Pausing interrupts the rest of an in-flight refresh after its current request.
- Forward Arrived at Pickup checks the loaded leg and next connecting drive. Forward Arrived at Drop-Off / Finished checks the next pickup connection and its loaded leg. At most two routes per event (plus one probe if the session has not been verified). Recalculate the entire remaining chain from those results and saved later-leg estimates. Later legs are not all newly traffic-checked on each event.
- Status-triggered calls require routing enabled/unlocked, a visible page, device time and the current service date. Simulation and tomorrow previews do not trigger arrival/finish checks; an accepted manifest can fetch future-route forecasts. No periodic or failed-request retry. New presses during an in-flight request coalesce to the latest eligible status; corrections and imports invalidate its remainder.
- Identical routes checked less than five seconds ago may be reused across the immediate arrival/finish pair.
- Planning upper bound for N runs: 3 eligible events × 2 routes × N, plus up to 2N initial legs and 1 probe = 8N+1 (49 for 6 runs, 65 for 8, 81 for 10). This assumes one initial full refresh/session, known initial origin, and excludes additional manual refreshes, reconnections, extra runs, repeat status advances and usage already consumed that day. Server limits remain authoritative across all tabs/devices.
- Regression tests prove all six stages across six runs stay within the 49-attempt planning bound, arrival/finish events use at most two route calls, other status/clock/import/GPS/reload actions make none, rapid duplicate routes reuse quotes, pending presses coalesce, actual timestamps and chained forecasts remain intact, and failures do not auto-retry.


## Pickup ETA heads-up reminder — Nov 20

- A foreground banner appears once per current service-day run when exactly one uncanceled run is En Route to Pickup and its projected pickup is within ten minutes. It uses the rolling ETA, not the scheduled pickup clock.
- Suppress future-day previews, simulation, ambiguous en-route targets, conflicts, canceled/arrived/finished runs, and any heads-up while another passenger is still on board/in handoff.
- Review Pickup Message opens an independent friendly EN/ES draft for the correct rider without replacing the selected trip or unsaved notes. The tablet shows the number and draft for manual use on the separate phone.
- A nearby draft avoids claiming ten minutes when under five remain; an overdue estimate uses a neutral on-the-way draft. Missing verified phone numbers keep SMS disabled while allowing copy/Google Voice contact selection.
- Reviewed/dismissed reminders persist in a browser-local, service-day/run ledger. Preparing the regular 10-minute macro also handles the reminder. Neither draft opening nor copying claims delivery or marks the text sent.
- Uses existing clock/status/ETA refresh and makes zero Google traffic or messaging API calls. The page must be open; background push, unattended SMS delivery and phone-line/provider integration are not connected.
- Regression checks cover threshold timing, wrong-run suppression, persistence, recipient/language accuracy, short/overdue wording and preservation of selection, notes and actual event timestamps.

## Driver address issue reports — Nov 20

- Customer provides Report Wrong Address for the selected run, including completed runs. Pickup/drop-off selector snapshots the current manifest address without changing it. Record a proposed correct address/entrance, issue category, confirmation basis, note and optional invoice/dispatch reference.
- Each entry includes service date, trip ID, rider label, scheduled pickup, actual recorded timestamp in New York and device/simulation mode. Original addresses and saved entries are preserved. Repeated identical submissions are deduplicated.
- This is a driver issue log for office review. It does not change navigation addresses, office schedules, trip status/timestamps, fares, Google routing usage or MAS records. No report is automatically sent, submitted, marked delivered or marked approved.
- Settings > Manifest Tools > Address Reports opens the cross-day log. Filter by service date or show all dates. Share Report invokes the device share chooser when supported; Copy Report and CSV/text downloads provide explicit fallbacks. Clipboard failures expose selectable report text. Canceling share keeps entries saved and never claims delivery.
- Reports live in separate browser-local storage, retained across day replacement, reset and reload. Export JSON Backup includes the full report log; Restore JSON Backup validates and merges entries by ID, preserving existing entries. Old backups without a report log do not erase it. Conflicting IDs are rejected. A valid restore can recover an unreadable log while retaining its raw value separately.
- Store at most 500 entries without silently discarding history. Storage failures show an error and retain the existing log. Browser storage can be cleared by the browser/device; JSON backups are the portable recovery path. Automatic cloud or cross-device synchronization is not implemented.
- CSV values quote embedded commas/newlines/quotes and guard spreadsheet formula prefixes. UI values are escaped. Reports omit contact phone numbers and include only the selected issue information.
- Browser QA on fictional data confirms the Customer form, saved log, clipboard report, CSV download and persistence on reload. Regression tests cover both endpoints, duplicates, unknown corrections, no operational/network side effects, filters, share cancel/failure, clipboard fallback, new days/reset, JSON merge/legacy restore, invalid data and storage errors. Existing timing/status/Google-budget/manifest/reminder regressions pass.
- MAS public documentation describes Request Correction and address corrections. This build is an office handoff record, not a MAS API integration. References: https://www.medanswering.com/documents/Doc-MAS_Public_Site--2017-11-24-10-58-39.pdf and https://masvmwp01.medanswering.com/wp-content/uploads/2025/05/API-Endpoint-Documentation-v5.6.1-05142025.pdf

## Current GPS point on address reports — Nov 20

- Report Wrong Address includes Use Current GPS Location. A deliberate tap requests one fresh high-accuracy device position (maximumAge 0, 15-second timeout); it does not turn on continuous tracking, query Google or consume route requests.
- Capture latitude/longitude, horizontal accuracy and the device position timestamp. Reject malformed, older-than-one-minute, future-dated or worse-than-250-meter fixes. Permission denial, unavailable GPS and timeout leave the report editable and show a retry/manual-entry message.
- Review and Save Address Report persists the point; capture alone does not create a report or change the original address, manual street address, trip state or navigation destination. A GPS-only report is allowed. Switching pickup/drop-off clears the captured point. Closed-form and superseded callbacks cannot populate another report.
- Report list, text, CSV, shares and JSON backups preserve the GPS evidence. View recorded location opens an explicit Google Maps coordinate link. GPS coordinates are not represented as a confirmed street address.
- Automatic street-address lookup is not connected: Google reverse geocoding requires the separate Geocoding API and appropriate key permission. Current Routes-only credentials remain unchanged. Reference: https://developers.google.com/maps/documentation/geocoding/guides-v3/get-api-key
- Regression checks cover fresh fixes, accuracy/timestamp validation, GPS-only save, original/manual address preservation, endpoint changes, duplicate/race handling, export/backup/map links and all error fallbacks with zero network requests.


## Session-return notifications - November 21, 2026

- Customer Pickup Guidance and manifest review provide an informational reminder for dialysis, counseling, treatment/therapy, day program and other session returns. Display it in Dispatch and Customer. Save per trip with audit, Undo and JSON backup.
- Notifications only: never change direction, times, ETAs, early-arrival lead, status availability, message wording/buttons or automatic ten-minute pickup prompts. Old dialysisReturn and facilityReady data must not impose timing or messaging restrictions.
- Auto suggestions use clear terms in the pickup facility/address text regardless of trip direction, or driver notes on a Return ride (or explicitly noted return ride). Do not infer a diagnosis from a rider name, a plain street address or the outbound destination. Label inferred facility types as suggestions to verify.
- The reminder says to avoid early interruption and confirm readiness with the facility. Drivers may select a type or No reminder; manual suppression overrides Auto. No lookup, paid API call, patient message or push notification is triggered by the annotation.
- Review/import preserves a matched pending trip's reminder when the source omits it; active/completed runs keep their saved details. Legacy manifests remain compatible. Raw screenshots are reviewed before application.

## Dec 20 — overlapping scroll screenshots and contact preflight

- Interpret header-only/clipped cards without borrowing a rider name; ignore short OCR footer noise after ZIP codes or in otherwise empty address fields.
- Stitch a partial card to matching complete evidence in another screenshot, in either upload order. Keep different riders and different scheduled times separate; conflicting OCR details require review.
- Review shows the number of reconciled repeated rows, unique run count, and verified/unverified/missing/ambiguous saved-number coverage. Checkpoint pending phone entries to the local roster before replacing the old manifest. Preserve verified numbers; a single saved entered or typed number may be offered unverified, never silently promoted to verified. Multiple numbers require choosing the primary.
- Explicit Replace Unstarted Manifest is available only for a future service date with no shift or trip progress. Requires confirmation of the full reviewed manifest; preserve exact matched saved rows and existing settings, retains Undo and backup, and does not affect ordinary same-day merge semantics.
- Actual Dec 20 screenshots tested locally only; fictional equivalent is used in committed regression tests.


## Dec 20 — ADS landscape driver cockpit

- Use a compact two-row navigation/status header in landscape and split view; place occasional actions (manifest import/repair, shift, Undo, traffic refresh, text size and theme) in Tools, without removing their functionality. Keep the run and request balance visible.
- Enlarge rider names, towns, scheduled and estimated times, mileage and drive duration. Closed runs are charcoal; active runs remain distinct. Use amber within the 15-minute grace period, vivid red beyond grace, purple for late returns beyond grace, and neutral for unknown/unresolved timing. Color supplements text rather than replacing it.
- Tap Cancel Run to review the context-appropriate outcome; long press or keyboard activation opens cancellation options. No Show requires arrival at pickup. Previous audit corrections and paired-return confirmation remain available, with Undo.
- Straight-through ETA is an on-demand button for eligible runs. Opening it compares the planned itinerary with saved alternatives, including the device-origin option when available, without changing the schedule or spending route requests.
- Display school/federal holiday and exceptional weather notices prominently at the top of Overview, preserving calendar scope, alert source and freshness labels.
- Preserve existing production storage, manifest format, contacts, routing and payroll. Test fictional data first; visually verify the iPad landscape release before routine use.

## Dec 20 — aligned run facts and cropped-header recognition

- On iPad dispatch, use a single aligned facts panel beneath each rider name. Scheduled pickup, leave-by, mileage and travel duration use consistent surfaces and numeric alignment; pickup/drop-off forecasts have two aligned columns, without the empty variance column. Keep labels, estimate quality, status and long-press/straight-through actions.
- Compact driving outlook into a headline and short event summary. Full affected towns, upcoming events, coverage and sources remain expandable; 511NY remains accessible. Compact the pickup delay cards without hiding their timing or uncertainty.
- A lone “No” fragment immediately before the first pickup on a screenshot is not accepted as a rider name; it is treated as clipped header evidence. Reconcile across overlapping screenshots only when the existing matching rules support it. If no unambiguous named counterpart exists, require rider-name review. Do not automatically erase any saved run.
- Regression fixture includes the cropped header in both screenshot orders, confirms eight unique runs, and confirms distinct named passengers sharing the same route/time remain separate.

- For an existing unstarted future manifest, a review button may propose a saved standalone “No” run for removal only when exactly one named trip matches both scheduled times and both addresses, with no recorded progress or saved phone/notes on the suspect. Explicit confirmation removes just that run; Undo restores it. No automatic deletion.

## Dec 20 — contact agreement and review reminders

- A full-name match with multiple saved references may display the number only if every exact-name record agrees on the verified primary phone and no record has a conflicting entered number. Do not choose a reference, merge records, attach notes/history, or expose numbers based on a first name or unrelated imported alias. Different or unverified numbers require explicit review.
- Normalize the specific clipped OCR name suffixes and generational suffix punctuation without overwriting saved identity/reference history. This exposes conflicting records instead of silently trusting one variant.
- Show contact review for missing numbers, ambiguous matches and distinct numbers without a Home/Cell/Facility type, including where an already-verified primary number remains usable. Review is available from the existing dispatch phone check.
- Per-issue “Don't remind me” persists on the device across manifests. Changed number/identity/typing evidence creates a new review; manual review can resume reminders. Mutes never relax matching or verification rules. Suppress automatic contact review during an active shift or trip.
- Keep the existing local roster, reports and verification intact. Central multi-driver contact sync is a separate authenticated, authorized-storage milestone. Never commit live rider data: fictional cases only in regression tests.

- Keep the Start Shift / End Shift payroll action visible in the compact cockpit on all driver tabs and narrow screens, even when Tools is collapsed. Preserve the existing shift workflow and correction behavior.

- Closed runs use a distinct readable gray surface in every theme. Keep the rider name, towns, scheduled and recorded arrival times, and result readable at normal contrast; do not dim the contents.

### Ask Dispatch — personal-stop test candidate (2026-12-23)
- Driver requested on-demand questions only; no proactive reminders or personal errands stored. Spoken questions produce a visible and spoken answer, with mute. No automatic trip change or external message.
- If the browser microphone hangs, finishes with no recognition, is unavailable, or errors, restore Dictate and offer explicit iPad keyboard dictation and typing. Dictated text is reviewable before Ask. Test real iPad Chrome microphone permission, keyboard mic and spoken playback before release.
- Support explicit public business/town questions including “Will I be anywhere near CVS in Brentwood today so I can pick up medication?” Send only extracted business name and town to Places; do not send raw questions, manifests, names, notes or reasons for stopping. Existing private Routes endpoint receives only route endpoints and departure time.
- Validate exact business selection if ambiguous. Calculate both drives between consecutive runs; preserve at least 10 minutes early-arrival (or a larger configured lead), planned stop duration (default 15 min), and a separate five-minute contingency. Check at most three promising windows, stop at first feasible, reserve request allowance for dispatch. Do not claim an actual visit is safe or pharmacy is open: show assumptions, estimates and unverified hours. Never insert a personal stop or touch trip/shift/roster state.
- Candidate is limited to between-run opportunities on today’s manifest and explicit business/town questions; it is not a general AI conversation model. Google Places configuration and physical iPad voice behavior require verification on an isolated deployed test copy before production promotion.

### 2026-12-23 — ADS decision-support standard (all driver workflows)
- Design for a driver who wants the best next action, not just information. Use dated manifest data, recorded status, verified customer context, driver/vehicle service preferences, and reliable external data; distinguish missing, stale, estimated, and verified data. Never guess.
- Hard constraints: passenger commitments and confirmed run order first; protect at least 10 minutes early arrival (or any greater configured lead); never recommend personal stops during an active ride or outside between-run gaps; no proactive personal errands or automatic purchases, bookings, messages, reordering, status, or clock changes. Driver confirms consequential changes.
- Compare feasible alternatives by preference/subscription first. For unsubscribed services, evaluate current verified all-in price/special terms, travel and service time, wait uncertainty, and next pickup impact; choose efficient overall value—not just lowest price or closest location. Source and date offers. Do not imply prices, hours, eligibility, stock, wait or availability are confirmed without a source.
- Vehicle context: Washville is this driver's default car wash subscription. Generic wash requests resolve to Washville with 30 minutes reserved at the business, plus both driving legs, protected pickup lead and existing 5-min contingency. Choose earliest estimated completion among checked eligible locations; disclose search bounds and uncertainty. Do not use the fictional fleet vehicle/specification as the driver's assigned van. Verify vehicle identity/oil requirements and provider restrictions before shopping for oil-change specials.
- On-demand Ask Dispatch “What needs my attention?” gives next operational priorities from current trip state, unresolved conflicts, projected >15 min lateness in the next three pickups, and next pickup departure guidance. No external call, no edits; withhold leave-by advice for unresolved order; current active ride overrides errands; stale or preview manifest does not drive live advice. Read-aloud is optional with mute.
- Cross-system acceptance criteria:
  1. Manifest intake: automatically reconcile exact duplicates, flag unclear time/address/order, match verified contacts; do not silently cancel missing rows or overwrite completed runs. Prioritize review items before saving.
  2. Dispatch and ETA: convey next status/action, late-risk severity, leave-by time, routing freshness and fallback cause. Recalculate after real changes; retain verified history, budget for passenger routing, and require order confirmation when uncertain.
  3. Customer: recall correct verified contact and relevant notes; show next reviewed communication suggestion for late/ready situations without sending it. Never mix riders or use an unverified number as verified.
  4. Gaps/shopping: eligible between-run time only; compare detour, travel, service duration and contingency; subscriptions and employer rules first, otherwise verified prices/specials; no premature “safe” conclusion.
  5. Weather/driving outlook: identify actual route-relevant alerts with date, coverage, source and confidence; incomplete school/calendar coverage is not “all clear.”
  6. Vehicle maintenance: show real assigned vehicle, actual mileage/service due status and urgent issue before routine work. Do not diagnose from logs. Integrate shopping only when specifications and service options are verified.
  7. Shift/payroll: flag missing/overlapping or implausibly long shifts, allow reviewed corrections/history, distinguish recorded vs forecast hours. No automatic correction.
  8. Revenue: distinguish completed revenue from estimates and disclose missing fare/mileage inputs and rate assumptions; never optimize a ride order solely for earnings.
  9. Settings/driver ergonomics: high-value next step at a glance, secondary controls in Settings or existing contextual menus; iPad-landscape and keyboard/mic operation must be tested.
  10. Multi-driver/administration (demo only): preview coverage impacts before approval, distinguish sample vs actual trips. Driver-only operational release never makes unapproved assignments or changes permissions.
- Release process: run isolated fictional-data automated tests and targeted device/button checks; make test/demo changes first and promote only verified improvements. Actual Places/Routing credentials, public-price and hours evidence, iPad audio, vehicle maintenance, payroll-browser, and multi-driver end-to-end validation remain explicit release gates.
