# Changelog Detail — Mode Zona Waktu Kategori, Kapasitas Meter Lembur (>100%), Perbaikan Badge & Quick Add (8 Desember 2026)

- **Tanggal:** 8 Desember 2026
- **Sistem:** FoCient (Focus & Efficient)
- **Lingkup:** 3-Zone Day Model, Category `scheduleWindow` (`active_hours` / `outside_active_hours`), Overtime Capacity Meter (>100%), Onboarding Setup Parity, Badge Daftar Tugas, Quick Add DB Persistence & Custom Duration, Zero Em-Dash UX Writing

---

## Ringkasan Perubahan
1. **Badge Daftar Tugas & User-Scoped Backlog (`focient-store.tsx`, `TaskListScreen.tsx`):**
   - Menghapus `allBacklogTasks.length` dari `badgeCounts.tasks` sehingga badge Daftar Tugas hanya menghitung tugas terjadwal aktif (non-selesai, non-backlog).
   - Memisahkan `localStorage` backlog per akun (`focient_web_backlog_${userId}`) dan membersihkan key global lama `focient_web_backlog`.
   - Titik biru kalender hanya aktif pada tanggal yang memiliki tugas belum selesai.
2. **Mode Zona Waktu Kategori & Kapasitas Lembur (>100%):**
   - Menambahkan `categories.scheduleWindow` di `packages/database/schema.prisma`, migrasi `20261208000000_add_category_schedule_window`, `packages/database/src/index.ts`, `scripts/ensure-db-schema.mjs`, `api/categories/route.ts` (`GET/POST/PATCH`), `api/auth/me/route.ts`, dan `api/onboarding/complete/route.ts`.
   - Membuat kalkulator murni `apps/web/src/lib/capacity-calculator.ts` dengan model 3 zona (Jam Aktif, Di Luar Jam Aktif, Jam Tenang) dan kapasitas >100% saat tugas kategori Jam Aktif dikerjakan di luar jam aktif.
   - Mengimplementasikan UI lengkap di Pengaturan (`CategoriesSection`, `SettingsScreen`), Dashboard, Sidebar (`NavBar`, `MainAppShell`), `DailyCapacityMeter`, `AddTaskModal`, dan seluruh Onboarding Setup (`Step1WorkspaceScreen`, `AddCategoryModal`, `Step3TimeScreen`, `Step4TaskScreen`, `Step5ReviewScreen`), termasuk izin hapus kategori bawaan dengan syarat minimal 1 kategori tersisa.
3. **Perbaikan Quick Add Database & Durasi Kustom:**
   - Menambahkan `ensureDatabaseSchema()` + timeout `10000ms` di `api/tasks/route.ts` & `api/tasks/[id]/route.ts`, serta tombol & input **Durasi Kustom (`1 - 720` menit)** pada Quick Add Dashboard.
4. **Pembersihan Em-Dash AI Slop & Pengujian Regresi:**
   - Menghapus seluruh em-dash (`—`) pada teks UX web (`DashboardScreen`, `SettingsScreen`, `about/page.tsx`, `error.tsx`, `MarketingFooter`) dan menambahkan suite uji baru di `apps/web/test/capacity-and-categories.test.ts`.
