# Changelog & Dokumentasi Teknis: Refaktor Settings dan 6 Perbaikan Audit Sistem (9 - 14 Desember 2026)

Dokumen ini merangkum perubahan teknis pada monorepo **FoCient (Focus & Efficient)** yang mencakup refaktor halaman Workspace Settings (`69b411d`), isolasi CI web (`4895878`), dan 6 perbaikan audit terarah (`1bda413`).

---

## 1. Ringkasan Commit

| Tanggal | Commit | Cakupan Utama |
| :--- | :--- | :--- |
| 14 Des 2026 | `1bda413` | Perbaikan sistem notifikasi & push, proteksi `00:00` Jam Tenang pada auto-scheduling, toleransi evaluasi penyelesaian `±15 menit`, isolasi bahasa di Settings, penghapusan tombol Back di Login/Register, dan hapus satu hari untuk tugas berulang |
| 9 Des 2026 | `4895878` | Isolasi variabel `DATABASE_URL` dan `DIRECT_URL` pada langkah `test:web` di GitHub Actions CI |
| 9 Des 2026 | `69b411d` | Refaktor struktur 6 tab Workspace Settings, guardrail anti-burnout 8 jam, `adaptiveRescheduleMode`, `isDeepFocus`, ekspor `.ics`/`.csv`, `DELETE /api/auth/account`, dan penghapusan toggle dark/light mode pada landing page |

---

## 2. Rincian Perubahan Audit Terarah (`1bda413`)

### 2.1 Sistem Notifikasi, Ikon Mobile, dan Push Notifikasi
- **Penyebab sebelumnya:**
  - Interval `30000ms` di `focient-store.tsx` memicu notifikasi `high`/`low` workload, saran jadwal harian, dan pengingat berlapis 6j/3j/1j secara terus-menerus tanpa memeriksa `notificationPrefs`.
  - Deduplikasi pengingat hanya disimpan di `useRef` memori sehingga halaman yang dimuat ulang memicu ulang notifikasi yang sama.
  - `addTask` dan `toggleTaskComplete` menambahkan notifikasi baru ke lonceng setiap kali pengguna membuat atau menyelesaikan tugas meskipun Toast sudah tampil.
  - `showPwaNotification` memanggil `swRegistration.showNotification` tanpa memeriksa `swRegistration.active` dan tanpa fallback ke `new Notification`, serta menggunakan `/brand/focient-logo.png` yang tidak ada di daftar `PRECACHE_ASSETS` Service Worker.
- **Perubahan yang diterapkan:**
  - Menghapus pemicu otomatis `triggerWorkloadAlert`, `triggerScheduleRecommendation`, dan pengingat 6j/3j/1j dari interval latar belakang di `apps/web/src/state/focient-store.tsx`, serta menghapus `addAppNotification` dari `addTask` dan `toggleTaskComplete`.
  - Mematuhi `notificationPrefs.focusReminders` dan `notificationPrefs.dailySummary`, serta menyimpan kunci pengingat harian ke `localStorage` dengan pola `focient_fired_reminders_<userId>_<YYYY-MM-DD>`.
  - Menyaring kategori `workload` saat memuat notifikasi dan menghapus tab filter `Beban Kerja` di `apps/web/src/screens/components/NotificationCenterModal.tsx`.
  - Memperjelas tombol notifikasi mobile (`40x40`, `<BellIcon size={20} />`, badge jumlah belum dibaca) pada header atas mobile di `apps/web/src/screens/components/MainAppShell.tsx`.
  - Memperbarui `apps/web/public/sw.js`, `apps/web/src/lib/pwa-notifications.ts`, dan `apps/web/src/lib/web-push.ts` agar menggunakan `/icons/icon-192x192.png`, `renotify: true`, pengecekan `swRegistration?.active`, dan fallback ke `new Notification(...)`.
  - Menambahkan kartu status izin perangkat (**Aktifkan Push** / **Kirim Uji Push**) pada `apps/web/src/screens/settings/sections/NotificationsSection.tsx` dan menghubungkannya dari `SettingsScreen.tsx`.

### 2.2 Auto-Scheduling & Proteksi `00:00` pada Jam Tenang
- **Penyebab sebelumnya:**
  - `quietHourStart` dan `quietHourEnd` pada store dan onboarding (`Step3TimeScreen.tsx`) dapat bernilai `''` atau `'00:00'`/`'00:00'` meskipun `quietHourEnabled` bernilai `true`. Akibatnya Jam Tenang dianggap tidak aktif dan celah `[0, workStart]` langsung memilih `00:00`.
  - Fallback akhir di `generateEnergyAlignedSchedule()` dan saran slot bentrok (`% 24`) tidak memeriksa Jam Tenang sehingga dapat membungkus waktu melewati tengah malam ke `00:00`.
- **Perubahan yang diterapkan:**
  - Menambahkan `resolveEffectiveQuietHours()` di `apps/web/src/lib/energy-scheduler.ts`: bila `quietHourEnabled` aktif tetapi jam kosong atau masih placeholder `00:00`/`00:00`, sistem otomatis menerapkan jendela bawaan `22:00 - 07:00`.
  - Menyelaraskan fallback akhir pada `generateEnergyAlignedSchedule()` agar tetap mencari slot bebas di luar Jam Tenang (atau menggeser ke besok) dan membatasi format akhir `proposedEnd` ke `23:59` agar tidak membungkus ke `00:00`.
  - Memprioritaskan celah pasca-kerja `[workEnd, 24:00]` sebelum `[00:00, workStart]` saat Jam Tenang dinonaktifkan secara eksplisit.
  - Menyelaraskan nilai bawaan `22:00 - 07:00` pada `Step3TimeScreen.tsx`, `focient-store.tsx`, `DashboardScreen.tsx`, `TodayPlanScreen.tsx`, `InsightsScreen.tsx`, dan mengganti perhitungan `% 24` pada saran bentrok di `focient-store.tsx` serta `ReschedulingScreen.tsx`.

### 2.3 Toleransi Evaluasi Penyelesaian Tugas ("Sesuai Rencana")
- **Aturan baru (`apps/web/src/lib/execution-analytics.ts`):**
  - `ON_PLAN_START_TOLERANCE_MINUTES = 15`: pergeseran jam mulai hingga `±15 menit` pada hari yang sama tidak dianggap keluar dari rencana.
  - `ON_PLAN_DURATION_TOLERANCE_MINUTES = 15`: durasi aktual hingga `+15 menit` di atas estimasi (`+20 menit` untuk tugas berdurasi >= 90 menit) tetap dihitung `outcome: 'on_time'` dan `onPlan: true`.
  - Penyelesaian tugas lewat centang langsung pada hari terjadwal tanpa kelebihan durasi tercatat tetap dihitung `on_time` dan `onPlan: true`.
- **Pembaruan UI:**
  - Menambahkan keterangan kriteria toleransi secara langsung pada `InsightsScreen.tsx` dan `TaskDetailModal.tsx`.
  - Mengganti label punitif (`Terlambat +Xm`, `Selesai Terlambat`) menjadi label netral (`Waktu Ekstra +Xm`, `Waktu Ekstra`) di `InsightsScreen.tsx`, `DashboardScreen.tsx`, `TaskListScreen.tsx`, `TaskDetailModal.tsx`, `tasks/[id]/page.tsx`, dan toast penyelesaian di `focient-store.tsx`.

### 2.4 Pengaturan Bahasa Terpusat di Settings & Penghapusan Tombol Back Auth
- **Bahasa hanya di Settings:** Menghapus tombol ganti bahasa dari header mobile di `MainAppShell.tsx` dan `TopNavBar` di `NavBar.tsx`, serta mengubah pintasan bahasa di `CommandPalette.tsx` agar membuka halaman `Settings`. Penggantian bahasa hanya dilakukan di `Settings -> Account & Language`.
- **Login & Register:** Menghapus tautan `Kembali / Back` menuju `/` (`href="/"`) dari `apps/web/src/screens/auth/LoginScreen.tsx` dan `apps/web/src/screens/auth/RegisterScreen.tsx`.

### 2.5 Hapus Tugas Berulang untuk Satu Hari Saja
- **Skema Basis Data & Kontrak:**
  - Menambahkan kolom opsional `recurrenceExcludedDates String?` (array tanggal ISO `YYYY-MM-DD` terserialisasi JSON) pada model `Task` di `packages/database/schema.prisma`, DDL self-heal `packages/database/src/index.ts`, `scripts/ensure-db-schema.mjs`, dan migrasi `packages/database/migrations/20261214080000_recurring_excluded_dates/migration.sql`.
  - Menambahkan field `recurrenceExcludedDates` pada `CreateTaskDto`, `UpdateTaskDto`, `TaskResponseDto` (`packages/contracts/src/dtos.ts`), serta `TaskCoreSchema` (`packages/contracts/src/schemas.ts`).
- **API, Evaluasi Tanggal, dan Store:**
  - Memproses dan memvalidasi `recurrenceExcludedDates` pada `POST /api/tasks` dan `PUT /api/tasks/[id]`.
  - Memperbarui `isTaskOnDate()` di `apps/web/src/lib/date-utils.ts` agar mengembalikan `false` pada tanggal yang terdaftar di `recurrenceExcludedDates`, sehingga slot, kapasitas harian, deteksi bentrok, dan daftar tugas otomatis bebas pada tanggal tersebut tanpa mengganggu hari berulang lainnya.
  - Menambahkan state `selectedTaskOccurrenceDate` dan aksi `skipRecurringTaskOnDate(id, dateISO)` (dengan tombol Undo 6 detik dan sinkronisasi `PUT /api/tasks/[id]`) di `focient-store.tsx`.
- **Antarmuka Penghapusan:**
  - Mengirim tanggal terpilih saat membuka detail tugas dari `TaskListScreen.tsx`.
  - Menyediakan dua pilihan eksplisit saat menghapus tugas berulang di `TaskDetailModal.tsx`, `AddTaskModal.tsx`, dan `apps/web/src/app/(app)/tasks/[id]/page.tsx`: **Hapus untuk Hari Ini Saja** dan **Hapus Semua Jadwal Berulang**.

---

## 3. Rincian Refaktor Workspace Settings & CI (`69b411d`, `4895878`)

- **Struktur Tab Settings:**
  - `Profile & Role` (`ProfileRoleSection.tsx`): nama lengkap, badge email read-only, dan pemilih peran (`Role Archetype`) tanpa duplikasi kartu akun terhubung.
  - `Account & Language` (`AccountLanguageSection.tsx`): profil akun + avatar, akun Google terhubung, pemilih bahasa (`ID`/`EN`), pemilih zona waktu IANA (`@focient/contracts/timezone`), tombol Sign Out, ekspor kalender `.ics`/`.csv` (`apps/web/src/lib/calendar-export.ts`), dan hapus akun (`DELETE /api/auth/account`) dengan modal konfirmasi.
  - `Rhythm & Capacity` (`RhythmCapacitySection.tsx`): guardrail peringatan lembut bila rentang jam kerja melebihi 8 jam (480 menit) dan pilihan **Adaptive Rescheduling Behavior** (`ask_confirmation` vs `auto_shift_non_top3`).
  - `Categories` (`CategoriesSection.tsx`): pembersihan subjudul, toggle **Deep Focus Category** (`isDeepFocus`), dan daftar **Existing Categories** dengan aksi Edit dan Hapus.
  - `Notifications` (`NotificationsSection.tsx`): seluruh checkbox diganti komponen `Toggle`.
  - **Dirty State & Feedback:** Bar *unsaved changes* sticky dengan tombol **Simpan Perubahan** (`#2563EB`) aktif saat ada perubahan, sementara aksi tambah/edit/hapus kategori langsung tersimpan dengan toast.
- **Migrasi Database:** `packages/database/migrations/20261209150000_settings_reschedule_mode_and_deep_focus/migration.sql` menambahkan `users.adaptiveRescheduleMode`, `categories.focusType`, dan `categories.isDeepFocus`.
- **Landing Page & CI:** Menghapus tombol ganti dark/light mode pada `MarketingHeader.tsx` dan `LandingPageScreen.tsx`, serta menambahkan `DATABASE_URL: ''` dan `DIRECT_URL: ''` pada step `test:web` di `.github/workflows/ci.yml`.

---

## 4. Verifikasi Pengujian

Seluruh verifikasi dijalankan ulang setelah perubahan terakhir (`1bda413`):

| Pemeriksaan | Perintah | Hasil |
| :--- | :--- | :--- |
| Lint & Quality Gate | `npm run lint` | Lulus, 0 pelanggaran (226 file TypeScript) |
| Typecheck Monorepo | `npm run typecheck` | Lulus, 7/7 paket (`contracts`, `database`, `engine`, `server`, `ui-tokens`, `web`) |
| Pengujian Web | `npm run test:web` | Lulus, **210/210** (termasuk 6 uji regresi di `apps/web/test/audit-dec14-targeted-fixes.test.ts`) |
| Pengujian Server | `npm run test:server` | Lulus, **101/109** (0 gagal, 8 uji DB langsung dilewati tanpa koneksi Postgres) |
