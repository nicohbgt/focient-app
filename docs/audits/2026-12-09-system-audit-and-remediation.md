# Audit Sistem dan Laporan Remediasi Menyeluruh (2026-12-09)

Dokumen ini merangkum temuan audit sistem pada monorepo Focient serta perbaikan yang diterapkan dalam empat gelombang (Wave 1 sampai Wave 4).

## Ringkasan Eksekutif

Audit dilakukan terhadap infrastruktur Docker dan basis data, kontrak API bersama, keamanan backend Express dan route handler Next.js, logika penjadwalan dan manajemen state frontend web, paritas aplikasi mobile Flutter, serta pipeline CI/CD dan cakupan pengujian. Seluruh temuan kritis dan tinggi telah ditangani dan disinkronkan antara web, server, dan mobile.

## Wave 1: Infrastruktur, Kontrak, Keamanan, dan Basis Data

### 1. Infrastruktur Docker dan Sinkronisasi Skema Basis Data
- Memperbaiki `apps/web/Dockerfile` dan `apps/server/Dockerfile` serta konfigurasi `docker-compose.yml` agar build produksi monorepo berjalan konsisten.
- Menyelaraskan `packages/database/src/index.ts`, `scripts/ensure-db-schema.mjs`, dan `packages/database/package.json` untuk 11 kolom eksekusi dan tautan tugas, indeks pendukung, `current_schema()`, serta skrip `db:seed`.
- Menghapus dependensi `next` yang tidak semestinya di `apps/server/package.json` dan `packages/contracts/package.json`, serta menghapus direktori root `prisma/` yang tidak terpakai.

### 2. Kontrak Bersama dan Mesin Kapasitas 3-Zona
- Memperbaiki `UpdateTaskSchema` di `packages/contracts/src/schemas.ts` agar pembaruan parsial tidak menimpa field yang tidak dikirim dengan nilai default.
- Menyatukan kalkulasi kapasitas 3-zona (`active_hours`, `outside_active_hours`, `quiet_hours`) di `packages/engine/src/capacity.ts`, `packages/engine/src/index.ts`, dan `apps/web/src/lib/capacity-calculator.ts`.
- Menyelaraskan token warna mode gelap pada `packages/ui-tokens/tokens/color-dark-token.json` dan `apps/web/src/app/layout.tsx`.

### 3. Keamanan Backend Express
- `google-oidc.service.ts`: menerapkan fail-closed saat `GOOGLE_CLIENT_ID` tidak dikonfigurasi.
- `session.service.ts`: memvalidasi pencabutan sesi dengan verifikasi JWT.
- `otp.repository.ts` dan `auth.service.ts`: menambahkan cooldown 30 detik di level basis data untuk pengiriman OTP.
- `category.service.ts`, `task.service.ts`, `notification.service.ts`, `insight.service.ts`, `schedule.service.ts`, `schedule.controller.ts`, dan `health.controller.ts`: memvalidasi kepemilikan kategori dan ketergantungan tugas, menambahkan dukungan `scheduleWindow`, mengimplementasikan `getWeeklyPreview()` dan `scheduleBacklogTask()` dengan data riil, serta menghapus fallback jam hardcoded `'11:40'` di `formatTask`.

### 4. Keamanan Route Handler Web
- Memperketat validasi SSRF termasuk IPv6 pada `apps/web/src/lib/security.ts` dan pengecekan header `Sec-Fetch-Site`.
- Memperbaiki `auth-otp-store.ts` dan endpoint auth (`verify-otp`, `register`, `logout`) agar OTP diverifikasi sebelum dikonsumsi.
- Memperketat validasi kepemilikan, deteksi siklus dependensi tugas, serialisasi nilai null, dan batas kapasitas maksimal `960` menit pada endpoint tugas, kategori, workload, jadwal, onboarding, pengaturan, dan notifikasi push.

## Wave 2: State Web, Formulir, Overlay, Analitik, dan Mode Gelap

- `focient-store.tsx` dan `focient-types.ts`: melengkapi snapshot Undo, menunda timer `DELETE` agar dapat dibatalkan, memperbaiki `quickShiftTask` agar hanya menggeser maju dengan mempertimbangkan rantai tugas terkait, menangani pergantian `todayDateKey` pada tengah malam, dan mengisolasi penyimpanan `localStorage` per pengguna.
- `energy-scheduler.ts`: memperhitungkan batas waktu pendahulu saat menjadwalkan ke hari berikutnya di `findOptimalScheduleSlot`, serta menyertakan `includeCompleted` di `computeEnergyAlignmentScore`.
- `task-form-utils.ts`, `TaskDetailModal.tsx`, `AddTaskModal.tsx`, dan `tasks/[id]/page.tsx`: mengekstrak utilitas deteksi bentrokan dan tautan tugas bersama, serta memperbaiki bug penutupan 1-frame pada `isEditingActual`.
- `GlobalToastHost.tsx`, `ActiveFocusBar.tsx`, dan `MainAppShell.tsx`: memperbaiki tumpang tindih toast dengan FAB dan area aman layar.
- `InsightsScreen.tsx`, `DashboardScreen.tsx`, `NavBar.tsx`, dan `globals.css`: memperbaiki perhitungan tingkat penyelesaian `lastWeek`, membuat chip intensitas bersifat eksklusif, merapikan indikator kapasitas, dan memperbaiki 4 aturan CSS mode gelap.

## Wave 3: CI/CD, Cakupan Pengujian, dan Uji Regresi

- Memperbarui `.github/workflows/ci.yml` dan `scripts/check-coverage.mjs` untuk menegakkan pengecekan lint, typecheck, uji unit, cakupan kode, build, dan smoke test.
- Menambahkan kasus uji regresi pada `packages/engine/test/engine.test.ts`, `apps/server/test/services-unit.test.ts`, dan `apps/web/test/remediation-regression.test.ts`.
- Memperbarui `apps/server/test/dto-compatibility.test.ts` dan `apps/server/test/security-auth.test.ts` agar sesuai dengan perilaku baru `formatTask` dan `GoogleOidcService`.

## Wave 4: Paritas Mobile Flutter

- Menambahkan `apps/mobile/lib/core/capacity_calculator.dart` yang sejajar dengan kalkulator kapasitas 3-zona di `@focient/engine`.
- Memperbarui model dan state (`workspace_category.dart`, `task_state.dart`, `dto_mappers.dart`, `auth_state.dart`, `focient_repository.dart`, `onboarding_state.dart`) serta `riverpod_providers.dart` (`dailyCapacityMetricsProvider`).
- Memperbarui layar dan widget (`focient_daily_capacity_meter.dart`, `focient_dashboard_screen.dart`, `focient_add_task_screen.dart`, `focient_task_detail_screen.dart`, `focient_today_plan_screen.dart`, `focient_insight_screen.dart`).
- Menambahkan uji unit paritas di `apps/mobile/test/capacity_and_parity_test.dart`.

## Hasil Verifikasi Terakhir

Seluruh pengecekan dijalankan setelah perubahan terakhir:

- `npm run lint`: 0 pelanggaran pada 223 file TypeScript.
- `npm run typecheck`: 7/7 paket berhasil (`@focient/contracts`, `@focient/database`, `@focient/engine`, `@focient/server`, `@focient/ui-tokens`, `@focient/web`).
- `npm run test:tokens`: 16/16 uji lulus.
- `npm run test:engine`: 6/6 uji lulus.
- `npm run test:server`: 109 uji tercatat, 101 lulus, 0 gagal (8 uji dilewati karena tidak ada instans PostgreSQL lokal aktif saat run).
- `npm run test:web`: 203/203 uji lulus.
- `npm run test:coverage`: 23/23 uji lulus (cakupan baris total 71.82%, ambang >= 50%; cakupan cabang total 85.71%, ambang >= 50%).
- `npm run build`: 5/5 build produksi berhasil.
- `npm run smoke`: seluruh pengecekan artefak build, kosakata token, dan endpoint `/health` server lulus tanpa error.
- `flutter analyze --no-fatal-infos --no-fatal-warnings`: 0 isu ditemukan.
- `flutter test --reporter=expanded`: 76/76 uji lulus.
