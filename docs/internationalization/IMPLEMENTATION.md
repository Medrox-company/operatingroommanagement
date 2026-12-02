# Czech, English and German

The application supports `cs` (default), `en` and `de`. Three circular Czech, British and German flag buttons select the language directly beside the OperatingRoom logo in the dashboard footer. The selected flag has a white ring. The same direct buttons are in the sign-in footer; language selection is absent from the side navigation and mobile More menu. The device preference is saved as `or-app-language`; changes synchronize between tabs. A blocked storage API still permits a session-only choice. SSR remains Czech and reads no other visitor's language state.

## Presentation boundary

- `lib/i18n/language.ts` owns the language subscription, locales (`cs-CZ`, `en-GB`, `de-DE`), fixed decimal formatting and weekday labels.
- `contexts/LanguageContext.tsx` initializes the preference after hydration and updates the document language/title.
- `lib/i18n/catalog.json` contains source Czech/UI keys and `[English, German]` values. There are over 7,000 entries, including dialog, validation, accessibility and API-error messages.
- `tr(value)` translates presentation strings. Numbers, objects, React elements and callbacks retain their original types. Arrays translate their string items. Unknown text is retained.
- `t('Otevřít detail sálu {0}', room.name)` interpolates a clinical name unchanged. Translate interface values explicitly: `t('Nyní: {0}', tr(phase.title))`. Never translate an ID, input value, stored status, clinical command or a canonical timestamp.
- React components subscribe with `useAppLanguage()`; language is included in presentation memo dependencies. Switching does not key/remount forms or modules.
- `localizeFormatter` handles chart callback results. Toasts translate their presentation while preserving IDs, promise data and actions.

User-entered room/staff/patient names, notes and identifiers stay canonical. Configured workflow identity, permissions, clinical callbacks, hospital working-day boundaries and timezone calculations do not depend on the selected language. Existing standard workflow labels are translated only for display. There are no database migrations or translation-service calls.

## Planner and reports

The non-React planner is an opaque-origin sandbox. Its local presentation adapter is injected by `lib/i18n/frame.ts`; the existing parent/protocol/channel checks gate language messages. Language updates keep the same frame, draft and selection. The adapter preserves original text for reversible changes and excludes inputs, editable content and configured names/notes. Its observer is confined to that legacy document; no observer rewrites the React application.

Standalone print HTML uses `localizePrintHtml` before opening the print preview, including calendar, room schedule, statistics and planner reports. Report CSV headings/presentation values use the selected language. Raw JSON backups and machine keys remain unchanged.

## Maintaining copy

1. Wrap new UI copy with `tr`, or use `t` for named interpolation. Keep names/notes outside translation.
2. `node scripts/i18n/extract-messages.mjs /tmp/orm-source-messages.json` inventories interface source keys. It never contacts a translation service.
3. Add both translations to `lib/i18n/catalog.json`. Reviewed terminology overrides belong in `scripts/i18n/overrides.tsv`.
4. `node scripts/i18n/build-catalog.mjs` applies reviewed overrides and checks nonempty translations and interpolation integrity. An optional input JSON can be supplied when importing a prepared catalog.
5. Run `node --test tests/i18n/*.test.js`, type checking, and the relevant module tests.

The initial draft catalog was prepared locally using the official Helsinki-NLP OPUS-MT Czech→English and English→German models (Apache-2.0), then corrected for interface and clinical terminology. Model weights and Python dependencies were temporary authoring tools; none is shipped with the application. Source text was not uploaded to a translation service. The checked-in catalog is the runtime source of truth.

Migration helpers in `scripts/i18n` are authoring tools. The codemod is intentionally marked/idempotent and must not be reapplied blindly to newly edited clinical handlers.

## Validation

- Actual language-store/catalog/interpolation/escaping/chart/planner tests run in `tests/i18n/language.test.js`.
- Existing isolated component loaders use Czech identity imports. Structural design assertions normalize only transparent presentation calls; actual locale tests load unmodified source.
- The full application suite passed: 1,517 successful tests, 2 skipped. This includes source-key coverage for both languages, real interpolation and protected clinical names, plus existing clinical and permission regression tests.
- Web production build, mobile production build and TypeScript checking passed. Mobile emits its existing bundle-size/dynamic-import warnings.
- Browser verification includes persisted language after reload, desktop and mobile sign-in, and the authenticated application. No clinical state was changed during verification.
