# Changelog Detail — 7 Desember 2026 (Remediasi Audit 12 Domain)

Dokumen ini mencatat seluruh eksekusi perbaikan dari laporan audit komprehensif 12 domain ([`../audits/2026-12-07-comprehensive-12-domain-audit.md`](../audits/2026-12-07-comprehensive-12-domain-audit.md)) di seluruh monorepo **FoCient (Focus & Efficient)**.

---

## 1. Penguatan Autentikasi, Otorisasi & Rate Limit (`apps/server`, `packages/contracts`)
- **Hapus Bypass Google OAuth (`apps/server/src/modules/auth/auth.service.ts`, `auth.controller.ts`):** Menghapus total fallback `googleUser?.email` dan akun hardcoded `google.member@focient.dev` pada `POST /api/auth/google`; kini wajib lolos verifikasi kriptografis `googleOidcService.verifyIdToken()`.
- **Kompatibilitas Hash Kata Sandi Lintas Backend (`auth.service.ts`):** Menambahkan `verifyPasswordHash()` yang mendukung `bcryptjs` (Server/Mobile), OWASP salted `pbkdf2_sha512$210000$...` (Web), dan legacy PBKDF2 128-hex dengan `crypto.timingSafeEqual`, sehingga akun pendaftar Web dapat login langsung di Express Server / Mobile Flutter.
- **Perbaikan Alur 2-Langkah Reset Kata Sandi (`otp.repository.ts`, `auth.service.ts`):** Menambahkan `verifyWithoutConsuming()` untuk `POST /api/auth/verify-reset-otp` (tetap menegakkan expiry, lockout 5 percobaan, dan pencatatan gagal) tanpa mengonsumsi `usedAt`, sehingga langkah berikutnya `POST /api/auth/reset-password` berhasil memverifikasi & mengonsumsi OTP sekali pakai.
- **Anti-User-Enumeration & Dual-Gate Overwrite (`auth.service.ts`):** `forgotPassword()` mengembalikan respons generik `200 OK` (menghapus `404 NotFoundError`); opsi `register.overwrite` kini mewajibkan `NODE_ENV !== 'production'` dan (`NODE_ENV === 'test'` atau `ENABLE_DEV_ENDPOINTS === 'true'`).
- **Validasi Profil & Rate Limit Menyeluruh (`packages/contracts/src/schemas.ts`, `security.middleware.ts`, `auth.controller.ts`):** Menambahkan `UpdateProfileSchema` pada `PATCH /api/auth/profile` dan memasang `authLimiter` pada `/register`, `/google`, `/demo`, `/guest` serta `otpVerifyLimiter` pada `/reset-password`.

## 2. Integritas Database & Persistensi Pengaturan (`packages/database`, `apps/web`, `apps/server`)
- **Migrasi Prisma Baru (`packages/database/migrations/20261207000000_add_week_start_and_quiet_hour_enabled/migration.sql`):** Menambahkan kolom `weekStartDay` (`TEXT NOT NULL DEFAULT 'monday'`) pada tabel `users` dan `quietHourEnabled` (`BOOLEAN NOT NULL DEFAULT true`) pada `notification_preferences`.
- **Sinkronisasi Penuh Web & Server (`apps/web/src/app/api/settings/route.ts`, `auth/me/route.ts`, `apps/server/src/modules/auth/auth.service.ts`, `packages/contracts/src/dtos.ts`):** Membaca dan menyimpan `weekStartDay` serta `quietHourEnabled` secara persisten di PostgreSQL (tidak lagi hanya di local JSON fallback).

## 3. Penguatan Web API, Error Boundaries, Email Redaction & State (`apps/web`)
- **Tasks & Categories API (`apps/web/src/app/api/tasks/route.ts`, `tasks/[id]/route.ts`, `categories/route.ts`):**
  - Memverifikasi kepemilikan `categoryId` (`where: { id, userId: user.id }`) sebelum menyimpan/memperbarui tugas (anti-IDOR FK).
  - Validasi ketat judul (maks. 160), durasi (1–720 menit), istirahat (0–60 menit), tanggal ISO `YYYY-MM-DD`, dan jam 24 jam `HH:mm` (menghapus default lama `'10:00 AM'`).
  - Mengisi kolom `targetDate`, `scheduledStart`, dan `scheduledEnd` secara otomatis serta menegakkan kuota Top-3 maksimal 3 tugas aktif per hari di server.
  - Menghentikan *silent failure* di production (tidak lagi mengembalikan `200 []` atau `201` palsu saat PostgreSQL gagal).
- **Next.js Error Boundaries (`apps/web/src/app/error.tsx`, `apps/web/src/app/global-error.tsx`):** Menambahkan halaman pemulihan error yang tenang dan bebas rasa bersalah dengan tombol muat ulang & navigasi kembali.
- **HTTP API Client (`apps/web/src/lib/api-client.ts`):** Menambahkan `credentials: 'include'` untuk cookie `HttpOnly` dan menghapus pembacaan `localStorage.getItem('focient_token')`.
- **Redaksi OTP Produksi (`apps/web/src/lib/email-service.ts`):** Di `NODE_ENV=production`, tidak mencetak kode OTP ke log jika provider email belum terkonfigurasi dan mengembalikan status *fail-closed* (`success: false, delivered: false`).
- **Aksesibilitas Bahasa & Kebersihan Logout (`apps/web/src/app/layout.tsx`, `apps/web/src/state/focient-store.tsx`):** Menyinkronkan atribut `<html lang>` secara dinamis (`id`/`en`) serta menyapu seluruh key `focient_web_tasks_*`, `focient_notifications_*`, dan `focient_web_backlog_*` dari `localStorage` saat logout.

## 4. Paritas DTO & Perbaikan Stale Cache Mobile Flutter (`apps/mobile`)
- **`task_state.dart` & `dto_mappers.dart`:** Menambahkan status `TaskStatusEnum.needsAdjustment` (`NEEDS_ADJUSTMENT`), parser aman `recurrenceDays` yang mendukung array maupun JSON string dari Prisma, validasi warna hex aman, serta menghapus tanggal fallback hardcoded `'October, 3rd 2026'` / `'October, 10th'`.
- **`focient_repository.dart`:** Memperbaiki bug di `getTasks()` agar respons daftar kosong (`[]`) dari server tetap memperbarui `_taskCache` dan penyimpanan lokal (menghapus bug tugas terakhir muncul kembali).

## 5. CI/CD, Patch Dependensi, Runbook & Uji Regresi
- **`.github/workflows/ci.yml`:** Menambahkan branch `staging` ke trigger `push` & `pull_request` serta menjadikan `npm run security:scan` (`--audit-level=critical`) bersifat *blocking*.
- **Patch Kerentanan Kritis Dependensi (`package-lock.json`):** Memperbarui `cross-spawn` `7.0.6 → 7.1.2` melalui `npm audit fix` sehingga `npm audit --audit-level=high` & `critical` menghasilkan **0 vulnerabilities**.
- **`docs/runbooks/deployment.md`:** Melengkapi dokumentasi variabel lingkungan wajib terbaru (`OTP_SECRET`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `RESEND_API_KEY`/`BREVO_API_KEY`, `ENABLE_DEV_ENDPOINTS`).
- **Uji Regresi Baru:** Memperluas `apps/server/test/security-auth.test.ts` dan `apps/web/test/security-hardening.test.ts` untuk memverifikasi seluruh perbaikan di atas.
- **Re-Audit Pasca-Remediasi:** Menyusun [`../audits/2026-12-07-post-remediation-12-domain-reaudit.md`](../audits/2026-12-07-post-remediation-12-domain-reaudit.md) dengan peningkatan skor rata-rata 12 domain dari **3.58 / 5** menjadi **4.35 / 5**.

---

## 6. Bukti Verifikasi Penuh
- `npm run db:generate --prefix packages/database` & `npm run typecheck`: **5/5 paket lulus** (0 error)
- `npm run test:tokens`: **16/16 lulus**
- `npm run test:web`: **174/174 lulus**
- `npm run test:server`: **92/92 lulus**, 0 gagal *(8 live Postgres integration test di-skip)*
- `npm run test:coverage`: **23/23 lulus** (**90,96% line coverage**, **84,54% branch coverage**)
- `npm run build` & `npm run smoke`: **4/4 workspace build lulus** & smoke test **0 error** (`/health` = `UP`)
- `flutter analyze` & `flutter test`: **No issues found** & **72/72 tes lulus**
- `npm run security:scan` & `npm audit --audit-level=high`: **0 vulnerabilities**
