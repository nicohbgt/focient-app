# Changelog Sprint — Refaktor Kualitas Kode 7 Kriteria (8 Desember 2026)

- **Tanggal:** 8 Desember 2026
- **Sistem:** FoCient (Focus & Efficient)
- **Laporan Audit:** [`../audits/2026-12-08-code-quality-7-criteria-audit.md`](../audits/2026-12-08-code-quality-7-criteria-audit.md)

---

## Ringkasan Perubahan

### 1. Pembersihan Dead Code, Duplikasi & N+1 Query (Tahap 1)
- **Penghapusan Dead Code (~1.500+ LOC):** Menghapus 4 berkas berreferensi nol: `apps/web/src/screens/design-system/DesignSystemScreen.tsx`, `apps/web/src/screens/inspector/ScreenInspectorOverlay.tsx`, `apps/web/src/screens/components/AppNavigation.tsx`, dan `apps/web/src/screens/auth/WelcomeScreen.tsx`.
- **Komponen `<GoogleIcon />` Tunggal:** Menambahkan `apps/web/src/components/icons/GoogleIcon.tsx` untuk menghilangkan 6 duplikasi inline SVG Google di `GoogleSignInButton.tsx` dan `SettingsScreen.tsx`.
- **Eliminasi 5 Loop N+1 Prisma:** Mengganti `for`-loop insert satu-per-satu dengan batch `createMany` pada `apps/server/src/modules/auth/auth.service.ts` (`completeOnboarding`, `createGuestSession`), `apps/server/src/modules/category/category.service.ts`, `apps/server/src/modules/schedule/schedule.service.ts`, dan `apps/web/src/app/api/onboarding/complete/route.ts`.
- **Residual Security & Mobile Hygiene:** Menghapus pembacaan legacy `localStorage.getItem('focient_token')` dan menambahkan `credentials: 'include'` pada `apps/web/src/lib/pwa-notifications.ts`; menambahkan guard `NODE_ENV === 'production'` pada `/api/notifications`; serta menghapus fallback tanggal hardcoded `'October, 10th'` di `apps/mobile/lib/data/onboarding_task.dart`.

### 2. Quality Gate, Linter & Store Resilience (Tahap 2)
- **Linter & Formatter Monorepo:** Menambahkan `.prettierrc`, skrip `scripts/lint-quality.mjs` (`npm run lint`), dan langkah `Lint & Code Quality Gate` pada `.github/workflows/ci.yml` dengan ratchet gate ketat (`MAX_ANY_CEILING = 25`, `MAX_EMPTY_CATCH_CEILING = 0`, larangan `debugger`, `@ts-ignore`, `httpOnly: false`, dan `localStorage` `focient_token`).
- **Penguatan `focient-store.tsx`:** Membungkus nilai provider dengan `useMemo<FocientContextType>`, menambahkan cleanup timer `toastTimerRef`, serta optimistic rollback + toast peringatan saat mutasi server gagal pada `addTask`, `removeTask`, dan `toggleTaskComplete`.

### 3. Dekomposisi Modular Web, Server Services & Shared `@focient/engine` (Tahap 3)
- **Dekomposisi `SettingsScreen.tsx` (1.937 -> 927 LOC):** Diekstrak ke 6 komponen modular di `apps/web/src/screens/settings/sections/` (`GoogleAccountCard`, `RhythmCapacitySection`, `CategoriesSection`, `NotificationsSection`, `AppearanceSection`, `AccountLanguageSection`).
- **Dekomposisi `LandingPageScreen.tsx` (1.477 -> 308 LOC):** Diekstrak ke 5 komponen modular di `apps/web/src/screens/landing/sections/` (`HeroSection`, `PhilosophyComparisonSection`, `InteractiveFeaturesSection`, `HowItWorksSection`, `LandingFooter`) dengan state timer & simulasi terisolasi.
- **Ekstraksi Server Service Layer (DI):** Menambahkan `TaskService`, `ScheduleService` (+ `plan-templates.ts`), dan `CategoryService` dengan injeksi `db = prisma`. Seluruh controller Express utama (`task.controller.ts` 96 LOC, `schedule.controller.ts` 216 LOC, `category.controller.ts` 44 LOC) kini memiliki **0 panggilan `prisma.*` langsung**.
- **Paket Bersama `@focient/engine`:** Menambahkan workspace `packages/engine` sebagai sumber kebenaran tunggal untuk utilitas waktu/kapasitas, `WorkloadEngine`, dan `Top3PrioritiesEngine` yang dikonsumsi bersama oleh `@focient/server` dan `@focient/web`.
- **Modularisasi `focient-store.tsx`:** Memisahkan `focient-types.ts`, `focient-defaults.ts`, `focient-title.ts`, dan `focient-storage.ts`, serta mengekspor selective domain hooks (`useFocientAuth`, `useFocientTasks`, `useFocientTheme`, `useFocientUi`).
- **Type Safety, Error Handling & CSRF Defense-in-Depth:** Memangkas explicit `: any` / `as any` dari `103 -> 24` (-76,7%), menghapus seluruh `40` blok `catch {}` kosong hingga `0` (-100%), serta memasang `validateOriginForMutation(request)` (`403`) pada seluruh endpoint mutasi cookie di `apps/web/src/app/api/*`.
- **Real Runtime Test Suites:** Menambahkan `packages/engine/test/engine.test.ts` (5 tes), `apps/server/test/services-unit.test.ts` (5 tes DI tanpa DB live), dan `apps/web/test/api-routes-runtime.test.ts` (4 suite runtime HTTP `401`/`403`/anti-forged Google).
