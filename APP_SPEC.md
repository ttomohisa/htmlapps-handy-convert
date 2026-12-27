# APP_SPEC.md

## 1. Product identity

- **Name:** Handy Convert
- **Japanese subtitle:** 日付・時刻・文字変換
- **English subtitle:** Date, time & text utilities
- **Repository:** `ttomohisa/htmlapps-handy-convert`
- **Browser Kitty path:** `/tools/handy-convert/`
- **Current implementation version:** v1.1.2
- **Release artifacts:** checked-in `handy-convert.html`, generated `dist/index.html`, and `dist/index.self-extract.html`

## 2. Purpose

Handy Convert collects small conversions that people often search for individually: date differences, date arithmetic, Japanese era conversion, world clocks, time-zone conversion, kana conversion, and full-width / half-width conversion.

The product deliberately stays narrower than a general-purpose converter. Its scope is:

- calendar dates,
- local/world time,
- Japanese text representation.

It does not grow into unit, currency, media, developer-data, or general calculator tooling.

## 3. Primary users and outcome

A user should be able to open one page, choose **Date / Time / Text**, perform a small conversion immediately, copy the result where appropriate, and close the page. No account, installation, file upload, or server processing is required.

## 4. Navigation and responsive structure

- Desktop/tablet: category tabs stay available below the sticky header while scrolling.
- Smartphone: reuse the canonical `components/mobile-bottom-bar.html` page-tab pattern with exactly three destinations: Date, Time, Text.
- Only the active category is shown. Do not stack all tools into one long mobile page.
- Store only the selected language and last active category in local storage.
- Do not store entered text, dates, birth dates, or conversion history.

## 5. Date tools

### 5.1 Between two dates

Inputs:

- start date,
- end date,
- swap action,
- Today shortcut on both date fields,
- optional “count both endpoints” setting.

Results:

- elapsed days,
- weeks + days,
- calendar years / months / days where meaningful,
- weekdays excluding Saturdays and Sundays,
- direction when the second date is earlier.

Default semantics: equal dates = 0 days. “Count both endpoints” changes equal dates to 1 day.

Public holidays are not considered.

### 5.2 Add / subtract a period

Inputs:

- base date,
- non-negative integer quantity (zero is valid; a blank field is invalid),
- unit: day / week / month / year,
- direction: after / before.

Month/year behavior is clamped to the last valid day of the destination month. Example: January 31 + 1 month = February 28 (or 29 in a leap year).

### 5.3 Age / elapsed period

Inputs:

- start date / birth date,
- reference date with Today shortcut.

Results:

- full elapsed years,
- calendar years / months / days,
- total elapsed days.

This is a calendar elapsed-period calculation, not a legal-age determination.

### 5.4 Gregorian / Japanese era

Support:

- Meiji,
- Taisho,
- Showa,
- Heisei,
- Reiwa.

The supported Gregorian range starts at **1873-01-01** to avoid implying pre-Gregorian Japanese dates are handled as modern Gregorian dates.

Requirements:

- Gregorian date to era date,
- era date to Gregorian date,
- display `元年` for the first year in Japanese,
- reject dates outside an era’s actual range,
- include weekday in displayed results,
- provide Copy for textual results.

### Business-day deadline (v1.1.0)

- The user provides a reference date and an integer from 1 to 366. Count strictly backward, starting on the previous calendar day regardless of the reference day of week.
- Skip Saturdays, Sundays and up to 366 distinct, manually supplied closure dates. Accept one strict `YYYY-MM-DD` date per line; ignore blank lines, trim surrounding whitespace and deduplicate. Validation rejects the entire list and identifies a malformed line. Reject text exceeding 16,000 characters or a result outside years 0001–9999.
- UTC calendar arithmetic avoids DST effects. List every skipped date in descending order and identify each as a weekend or closure. A date that is both is counted once, as a weekend. No holiday data is fetched automatically. Inputs are not stored.
- Copy the displayed deadline. An empty or invalid calculation clears both previous output and copy state.

## 6. Time tools

### 6.1 World clock (implemented in v0.3.0)

- Use the device clock; do not fetch network time.
- Bundle a curated city-to-IANA-time-zone list locally.
- Search and add cities.
- Remove a city with Toast + Undo.
- Persist selected cities only, including an intentionally empty list. Only absent or malformed stored preferences receive the default cities.
- Show previous/next-day context and UTC offset.
- Avoid duplicate “current location” and city entries when they resolve to the same zone.

### 6.2 Time-zone conversion (implemented in v0.4.0)

- Source city/time zone + local date/time.
- Language changes preserve the source and destination selections, including intentionally equal zones, the entered date/time, and the selected DST occurrence.
- Primary destination city/time zone with Swap action. Swap preserves the selected instant, including the correct occurrence during a daylight-saving overlap.
- Additional same-instant results for cities already selected in the World clock.
- Current-time shortcut and startup set the wall-clock input at minute precision and preserve the actual current instant, including the correct occurrence during a daylight-saving overlap. Explicit occurrence selection and date/time edits keep their existing behavior.
- The primary destination offers the existing localized Copy plus a separate bilingual Copy ISO action. ISO output is `YYYY-MM-DDTHH:mm±HH:mm`, derived from the selected numeric instant and the destination offset. It is locale-independent, uses `+00:00` for UTC, and includes no seconds or city name. Both copy values clear and their buttons disable for invalid or unsupported conversions.
- Use IANA zones and browser `Intl` data rather than fixed UTC offsets.
- Resolve a wall-clock input back to matching instants. A daylight-saving gap produces an inline error; an overlap exposes first/second occurrence selection.
- Time input is minute-precision. Reject source or primary destination dates requiring historical sub-minute UTC offsets, or destination years outside 0001–9999, with a distinct explanatory inline error. An unsupported additional city shows its own limitation without hiding an otherwise valid primary result.
- Do not persist the entered conversion date/time.

## 7. Text tools (implemented in v0.5.0)

One shared text input shows multiple useful outputs without requiring a “from/to” selector.

Outputs:

- hiragana,
- full-width katakana,
- half-width katakana,
- half-width Latin letters/digits/selected punctuation/spaces,
- full-width Latin letters/digits/selected punctuation/spaces.

Detailed width-conversion settings may independently include/exclude letters, digits, punctuation, and spaces. When enabled, **Keep kana and Japanese punctuation as typed** skips the existing kana and punctuation width-normalization pass without changing the separate kana conversions. The default remains off. **Half-width digits only** selects digits as the only target and enables preservation; it never overwrites the source.

Do not apply broad Unicode normalization to the entire string when that would change characters outside the selected conversion scope.

Each of the five results has a localized **Use as input** action beside Copy. It replaces the shared input with the exact result and recomputes all results, allowing chained conversions. It is disabled for empty or identical results. Result data is kept transiently separate from translated empty-state messages.

Use as input and Clear show a five-second Toast + Undo and focus the input. Undo restores the exact prior input only if no newer edit, replacement, or Undo has occurred. A delayed Copy response must not replace a newer text-edit Undo. No history is retained beyond the transient Undo callback.

Input text is never persisted.

## 8. Copy behavior

- Copy buttons appear only for useful textual outputs and remain disabled while the related result is empty or invalid.
- Text Copy preserves the exact converted string, including surrounding whitespace, line breaks, whitespace-only strings, and literal em dashes. Empty-state messages and invalid date placeholders are never copied.
- Use the Clipboard API with the template-compatible fallback. Fallback failure reports a Toast and removes its temporary textarea.
- Show success/failure through the canonical Toast component.
- Do not maintain clipboard history.

## 9. Data and privacy

- All calculations run in the browser.
- Runtime network access is disabled with `connect-src 'none'`.
- No analytics, telemetry, remote fonts, API calls, CDN assets, or hidden update checks.
- No login or server-side storage.
- User-entered dates and text are not persisted.
- Language, active category and selected world-clock cities may be stored locally.

## 10. Non-goals

Current non-goals include:

- automatic public-holiday calendars or country-specific schedules (manually entered closures are supported),
- currency or unit conversion,
- Base64 / URL encoding / JSON / hashes,
- QR codes,
- general calculator functions,
- natural-language date parsing,
- network time synchronization,
- cloud sync,
- conversion history,
- Unix timestamps unless a later product decision explicitly adds them.

## 11. UX and accessibility

- Mobile-first from 320px upward.
- Brand color `#16624F` for primary/action states.
- Light-only UI.
- Inline SVG icons; no emoji used as interface icons.
- Handy Convert brand/favicon icon uses four quadrants: calendar (top-left), clock (top-right), a hand-drawn SVG hiragana `あ` symbol (bottom-left), and the existing swap/convert arrows (bottom-right). The same `あ` symbol is reused by the Text navigation icon.
- Visible focus styles and keyboard operation.
- `aria-live` for result/status updates where appropriate.
- Respect `prefers-reduced-motion`.
- The header language button shows EN / JA for the target language, with localized title and accessible label (`英語に切り替え` / `Switch to Japanese`); the exact local-processing badge and Help remain bilingual.
- Help dialog closes with its close button, Escape, and backdrop click. While a native modal is open, both document scroll containers are locked; the existing Help body remains independently scrollable. Closing restores normal page scrolling without a JavaScript lock to clean up.
- The bilingual application header shows the same untruncated product title, mark, language button, and Help button, with no version badge or hero. The desktop footer and final Help disclosure carry the release version instead.
- Long labels must not create horizontal scrolling in Japanese or English.
- Interactive controls should provide comfortable touch targets on smartphones.
- Text conversion shows a clear empty-result message and a live character count.
- World-clock city search supports Arrow Up / Arrow Down / Enter / Escape keyboard operation.

## 12. Browser and runtime target

- Current stable Chrome / Edge as primary targets.
- Current Firefox and Safari where browser `Intl` support allows.
- Direct `file://` opening is required.
- No runtime dependency is allowed.

## 13. Stable conversion scope (since v1.0.0)

v1.0.0 was the first stable release of the planned Date / Time / Text scope. No new product feature was added during the final release pass; the release was promoted after documentation, packaging, regression, and edge-case verification.

Implemented now:

- template-derived bilingual shell,
- Date / Time / Text category navigation,
- canonical smartphone bottom page tabs,
- local-only privacy boundary,
- Between two dates,
- Add / subtract period,
- Age / elapsed period,
- Gregorian / Japanese era conversion,
- World clock with current device zone, bundled city search, add/remove, Toast + Undo, previous/next-day context, UTC offset, and locally persisted city selection,
- time-zone conversion with source/destination selection, current-time shortcut, swap, previous/next-day context, and additional World-clock city previews,
- explicit daylight-saving gap and overlap handling,
- localized help and error/status states,
- one shared, non-persisted text input,
- hiragana, full-width katakana, and half-width kana conversion,
- full-width / half-width conversion with independent letter, digit, symbol, and space targets,
- text Clear with Toast + Undo, character count, actionable empty states, and copy actions for all text results,
- disabled copy actions when a result is empty or invalid,
- sticky desktop category tabs, larger header/touch targets, and keyboard city-search navigation.

The Text category must preserve characters outside the intended conversion ranges and must not broadly normalize the whole input string.

## 14. Acceptance criteria

- `build-standalone.ps1` produces readable and self-extracting one-file variants and refreshes the checked-in `handy-convert.html` from the exact readable build. Explicit `-OutputPath` builds do not replace the checked-in download.
- Repository validation rejects a checked-in download that differs from a fresh build beyond the build timestamp, without silently updating it.
- `scripts/verify-standalone.ps1` passes.
- Build placeholders appear exactly once in source and are fully resolved in generated output.
- CSP retains `connect-src 'none'`.
- No runtime external script, stylesheet, font, image, module, frame, or network API dependency.
- Japanese and English UI both fit at 320px / 360px without horizontal scrolling.
- Smartphone navigation uses the canonical bottom page-tab pattern and reserves safe-area bottom space.
- Calendar helpers preserve years 0001–9999 without JavaScript’s special 1900 offset for years below 0100. Era conversion retains its 1873 lower bound.
- Date calculations cover equal dates, reverse direction, month/year boundaries, leap years, month-end clamping, and era boundaries.
- Time-zone conversion covers ordinary offsets, date-boundary changes, a DST gap, and a DST overlap with both occurrences selectable. Fixed-clock tests cover Current time and startup at both overlap occurrences. ISO copy tests cover Japanese/English, native/fallback clipboard paths, whole/half/quarter-hour offsets, early years, invalid-state recovery, and preservation of the existing localized copy.
- Text conversion covers voiced/semi-voiced kana, half-width kana, mixed full/half-width ASCII, punctuation, spaces, multiline input, and preservation of kanji/emoji outside the conversion scope.
- Gregorian/era invalid inputs produce an explanatory inline error rather than a native alert.
- Copy result works with a compatibility fallback and produces a Toast. Regression tests cover native/fallback exact whitespace, chained kana/width results, stale Undo, repeated/no-op reuse, and delayed Copy completion.
- Help content matches current behavior and contains no starter text. At short viewport heights, the header/Close and final Help note remain reachable, outside-wheel scrolling does not move the background page, and Close/Escape/backdrop/reopen restore normal navigation.
- Modal layout, version labels, and the local-processing shield are covered by the repository's source/readable-artifact regression loop; native scrolling, focus, and resize behavior still require browser verification.
- README files, config, changelog, screenshots, and favicon match Handy Convert.

## Shared mobile footer and Help build information

- Hide the informational footer and local-processing badge on phones (width ≤820px or coarse-pointer landscape up to 940×520); keep the three functional bottom category buttons and Help. On desktop the local-processing shield remains at the top right of the working area. Both clock tools fit alongside one another at widths of 1000px or more.
- The build disclosure is the final item in the scrollable Help body. It uses the shared information icon, right-hand chevron, and two-column detail rows. Show the configured version, MIT License, generated manifest UTC timestamp (not page-open time), and the full license in a nested disclosure. Retain Escape, close button and backdrop dismissal without describing the modes in the UI.

## Offline application information

- Keep the app title, language switch and Help in the header. Use the desktop footer for the version, the app license and the configured GitHub link. At 820 CSS pixels or less hide the informational footer, preserving controls and operational notices.
- Finish Help with a collapsed **アプリ情報 / About this app** section. Show the same release version, a UTC build timestamp and the original license. Keep the source address readable offline. A repository link opens only at the user's request.
- Copy only the public app name, version, build time, variant and source revision when available. If clipboard access fails, offer the same text for manual copying. Never read the clipboard or include file paths or user input in this operation.
- Test both languages with a keyboard, a narrow viewport and a clean offline browser. Verify the last line of the license is reachable, Escape closes Help and keyboard focus returns to the trigger.
- Keep `src/app-info.json` aligned with `LICENSE`, the repository configuration and the actual distributed components. The builder reads these files locally through `scripts/expand-app-info.ps1`. Review the original attribution, license, notice, applicable source and distribution terms before changing a component or its recorded digest. Bundled text hashes use UTF-8 without BOM, trimmed and with LF line endings.

## v1.1.1 — Interaction requirements

If a change to your world clocks cannot be saved, you can retry with the current list. Entered dates and text for conversion stay out of storage.

## v1.1.2 — Interaction requirements

World clocks keep additions and removals from other tabs. If the combined list exceeds the limit, a warning lets you retry without silently dropping cities.
