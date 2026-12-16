# Changelog — FoCient (Focus & Efficient)

Seluruh perubahan penting pada monorepo **FoCient (Focus & Efficient)** dicatat secara kronologis pada dokumen ini. Rincian teknis, daftar file, dan bukti verifikasi tiap sprint tersedia pada arsip di direktori [`docs/changelogs/`](docs/changelogs/README.md).

---

## [2026-12-16 (Resolver “Pilih Jam Terbaik” dan Quiet Hours)]
> Arsip lengkap: [`docs/changelogs/2026-12-16-best-time-resolver-quiet-hours.md`](docs/changelogs/2026-12-16-best-time-resolver-quiet-hours.md)

- Menambahkan `BestTimeResolver` di `energy-scheduler.ts` untuk memisahkan pencarian slot saat Quiet Hours aktif dan nonaktif, termasuk pembatasan jendela bangun, buffer, benturan, dan waktu berjalan.
- **Penyebab hasil `07:00`:** penyimpanan Settings mengirim jam Quiet Hours tanpa flag `quietHourEnabled`; state optimistis aktif, tetapi database dapat mempertahankan nilai lama `false`, sehingga setelah reload resolver memilih jalur standar `07:00`.
- Store kini menyertakan flag Quiet Hours hasil derivasi saat rentang valid disimpan, sambil menghormati flag eksplisit. Skenario besok `22:00–05:30` untuk kategori luar jam aktif belum diverifikasi ulang setelah perubahan ini.

## [2026-12-14 (Audit Terarah: Notifikasi, Jam Tenang, Toleransi Penyelesaian, Navigasi, dan Tugas Berulang)]
> Arsip lengkap: [`docs/changelogs/2026-12-14-targeted-audit-and-settings-refactor.md`](docs/changelogs/2026-12-14-targeted-audit-and-settings-refactor.md)

- **Sistem Notifikasi & Push (`focient-store.tsx`, `pwa-notifications.ts`, `sw.js`, `web-push.ts`, `NotificationCenterModal.tsx`, `NotificationsSection.tsx`, `MainAppShell.tsx`):**
  - Menghentikan spam notifikasi otomatis beban kerja (`high`/`low` workload), saran jadwal harian berulang, pengingat berlapis 6j/3j/1j, serta duplikasi notifikasi saat menambah atau menyelesaikan tugas.
  - Menyimpan kunci pengingat harian di `localStorage` (`focient_fired_reminders_<userId>_<YYYY-MM-DD>`) agar refresh halaman tidak memicu ulang notifikasi pada hari yang sama, serta menyaring kategori `workload` di pusat notifikasi.
  - Memperjelas tombol notifikasi mobile (`40x40`, `<BellIcon size={20} />` dengan badge jumlah belum dibaca) di header atas mobile, menyelaraskan ikon push ke `/icons/icon-192x192.png` dengan `renotify: true`, menambahkan fallback ke `new Notification(...)` bila Service Worker belum aktif, serta menambahkan kontrol status & uji push perangkat pada tab Notifikasi di Pengaturan.
- **Proteksi `00:00` Jam Tenang pada Auto-Scheduling (`energy-scheduler.ts`, `focient-store.tsx`, `Step3TimeScreen.tsx`, `DashboardScreen.tsx`, `TodayPlanScreen.tsx`, `InsightsScreen.tsx`, `ReschedulingScreen.tsx`):**
  - Menambahkan `resolveEffectiveQuietHours()` agar Jam Tenang aktif secara konsisten (`22:00 - 07:00` sebagai bawaan bila `quietHourEnabled` aktif tetapi jam belum diisi atau masih placeholder `00:00`/`00:00`), memperbaiki fallback akhir penjadwalan dan perhitungan saran bentrok (`% 24`) agar slot `00:00` di dalam Jam Tenang tidak pernah diusulkan.
- **Toleransi Evaluasi Penyelesaian Tugas (`execution-analytics.ts`, `InsightsScreen.tsx`, `TaskDetailModal.tsx`, `DashboardScreen.tsx`, `TaskListScreen.tsx`, `tasks/[id]/page.tsx`):**
  - Menerapkan toleransi `±15 menit` untuk pergeseran jam mulai di hari yang sama dan `+15 menit` untuk durasi pengerjaan (`20 menit` untuk tugas >= 90 menit), serta menyelesaikan tugas lewat centang di hari yang sama tetap terhitung **Sesuai Rencana (`onPlan = true`)**.
  - Menampilkan penjelasan kriteria toleransi langsung di halaman Refleksi dan Detail Tugas serta mengganti label punitif menjadi non-punitif (`Waktu Ekstra +Xm`).
- **Isolasi Bahasa di Settings & Pembersihan Navigasi Auth (`MainAppShell.tsx`, `NavBar.tsx`, `CommandPalette.tsx`, `LoginScreen.tsx`, `RegisterScreen.tsx`):**
  - Menghapus pengubah bahasa dari header fitur utama (`MainAppShell`, `TopNavBar`) sehingga pengaturan bahasa terpusat di `Settings -> Account & Language`.
  - Menghapus tombol `Kembali / Back` menuju landing page (`/`) pada halaman Login dan Register.
- **Hapus Satu Hari untuk Tugas Berulang (`schema.prisma`, `date-utils.ts`, `/api/tasks`, `/api/tasks/[id]`, `focient-store.tsx`, `TaskDetailModal.tsx`, `AddTaskModal.tsx`, `tasks/[id]/page.tsx`, `TaskListScreen.tsx`):**
  - Menambahkan kolom `tasks.recurrenceExcludedDates` beserta migrasi `20261214080000_recurring_excluded_dates`, evaluasi pengecualian per tanggal di `isTaskOnDate()`, aksi `skipRecurringTaskOnDate()` dengan Undo 6 detik, serta pilihan **Hapus untuk Hari Ini Saja** vs **Hapus Semua Jadwal Berulang** di seluruh modal/halaman detail tugas.
- **Pengujian (`audit-dec14-targeted-fixes.test.ts`):** Menambahkan 6 uji regresi baru; total `lint` 0 pelanggaran, `typecheck` 7/7 paket lulus, `test:web` 210/210 lulus, dan `test:server` 101/109 lulus (0 gagal).

---

## [2026-12-09 (Refaktor Workspace Settings, Landing Page, dan CI)]
> Arsip lengkap: [`docs/changelogs/2026-12-14-targeted-audit-and-settings-refactor.md`](docs/changelogs/2026-12-14-targeted-audit-and-settings-refactor.md)

- **Refaktor Workspace Settings (`SettingsScreen.tsx`, `ProfileRoleSection.tsx`, `AccountLanguageSection.tsx`, `RhythmCapacitySection.tsx`, `CategoriesSection.tsx`, `NotificationsSection.tsx`, `calendar-export.ts`, `DELETE /api/auth/account`):**
  - Memisahkan tab `Profile & Role` dari `Account & Language` (menghapus duplikasi Connected Account, memusatkan Bahasa, Zona Waktu IANA, ekspor `.ics`/`.csv`, Sign Out, dan Delete Account dengan modal konfirmasi).
  - Menambahkan guardrail anti-burnout 8 jam (480 menit) dan pilihan **Adaptive Rescheduling Behavior** (`ask_confirmation` vs `auto_shift_non_top3`), dukungan toggle **Deep Focus Category** (`isDeepFocus`) + daftar **Existing Categories** lengkap dengan aksi Edit/Hapus, standarisasi seluruh checkbox notifikasi ke komponen `Toggle`, serta bar *unsaved changes* sticky dengan feedback simpan langsung untuk aksi kategori.
  - Menambahkan migrasi `20261209150000_settings_reschedule_mode_and_deep_focus` pada `@focient/database` dan pembaruan skema `@focient/contracts`.
- **Landing Page & CI (`.github/workflows/ci.yml`, `MarketingHeader.tsx`, `LandingPageScreen.tsx`):** Menghapus tombol ganti dark/light mode dari halaman landing/marketing dan mengisolasi `test:web` di CI (`DATABASE_URL: ''`, `DIRECT_URL: ''`) agar uji kontrak web tidak bergantung pada layanan PostgreSQL CI.

---

## [2026-12-09 (Audit Menyeluruh dan Remediasi Wave 1 sampai Wave 4)]
- **Infrastruktur dan Skema Basis Data:** Menyelaraskan Dockerfile web dan server, `docker-compose.yml`, serta skrip sinkronisasi skema basis data (11 kolom eksekusi/tautan tugas, indeks, `current_schema()`, dan `db:seed`). Menghapus dependensi `next` yang tidak diperlukan dan direktori `prisma/` root yang tidak terpakai.
- **Kontrak dan Mesin Kapasitas 3-Zona:** Memperbaiki `UpdateTaskSchema` untuk pembaruan parsial, menyatukan kalkulasi kapasitas 3-zona (`active_hours`, `outside_active_hours`, `quiet_hours`) antara `@focient/engine`, web, dan mobile, serta menyelaraskan token warna mode gelap.
- **Keamanan Backend dan Route Web:** Menerapkan fail-closed OIDC Google, pencabutan sesi terverifikasi JWT, cooldown OTP 30 detik di basis data, validasi kepemilikan kategori dan tugas, pencegahan siklus dependensi, proteksi SSRF IPv6, pengecekan `Sec-Fetch-Site`, dan batas kapasitas `960` menit.
- **State Web, Formulir, Overlay, dan Analitik:** Memperbaiki snapshot Undo, timer `DELETE` tertunda, pergeseran jadwal berantai (`quickShiftTask`), pergantian tanggal tengah malam, isolasi `localStorage` per pengguna, utilitas formulir bersama (`task-form-utils.ts`), tumpang tindih toast/FAB, perhitungan `lastWeek` di Insight, dan 4 aturan CSS mode gelap.
- **Paritas Mobile Flutter:** Menambahkan `DailyCapacityCalculator` di Flutter, menyinkronkan provider `dailyCapacityMetricsProvider`, DTO mapper, layar utama/tugas/insight, dan uji unit paritas.
- **CI/CD dan Pengujian:** Memperbarui workflow CI, skrip pengecekan cakupan (`check-coverage.mjs`), serta menambahkan uji regresi di engine, server, web, dan mobile.
- **Dokumentasi:** Menambahkan laporan audit dan remediasi di [`docs/audits/2026-12-09-system-audit-and-remediation.md`](docs/audits/2026-12-09-system-audit-and-remediation.md).

## [2026-12-09 (UX Flow Streamlining: Active Focus Bar & Unified Task Sheet)] — Penyederhanaan Alur Start/End Tugas & Single Task Sheet
- **Siklus Fokus `Start -> Active Focus Bar -> End` (Paket 1 — `ActiveFocusBar.tsx`, `GlobalToastHost.tsx`, `MainAppShell.tsx`, `focient-store.tsx`):**
  - Menambahkan **Active Focus Bar** global yang tampil melayang di seluruh halaman saat ada tugas `inProgress` (baik berjalan maupun dijeda) dengan timer berjalan *real-time* (`MM:SS / durasi rencana`), akumulasi waktu jeda (`accumulatedFocusSeconds` + `isFocusPaused` + `resumeTask` + `stopFocusSession`) sehingga tombol **`Lanjutkan` (`Resume`)** meneruskan waktu tanpa mengulang dari `00:00`, serta kartu khusus **Tugas Sedang Berjalan / Fokus Sedang Dijeda** di bagian atas Dasbor.
  - Menerapkan aturan **1 Fokus Aktif** pada `startTask()` (otomatis menjeda tugas lain yang sedang berjalan agar pelacakan durasi aktual tetap akurat).
  - Memasang **`GlobalToastHost`** di `MainAppShell` sehingga seluruh notifikasi Toast (termasuk tombol **`Urungkan` / Undo 6 detik** dan tombol **`Sesuaikan Durasi`** pasca-selesai) tampil jelas tanpa memblokir pengguna.
  - Menyeragamkan kontrol kartu di seluruh layar (`DashboardScreen` Top 3 & Linimasa, `TodayPlanScreen`, `TaskListScreen`) dengan checkbox selesai cepat di kiri + tombol live `MM:SS • Selesai` di kanan.
- **Unified Single Task Sheet untuk Read, Edit & Delete (Paket 3 — `TaskDetailModal.tsx`, `tasks/[id]/page.tsx`, `focient-store.tsx`):**
  - Menghapus *double modal hop*: klik **Ubah Tugas** di `TaskDetailModal` kini langsung beralih ke form edit *in-place* berfitur penuh (kategori + zona waktu, durasi kustom, intensitas, *Pilih Jam Terbaik*, jeda istirahat, *Rangkaian Tugas*, dan pengulangan).
  - Menambahkan tombol geser cepat 1-klik (**`+15 menit`** dan **`Pindah ke Besok`** via `quickShiftTask`) yang aman terhadap Jam Tenang & bentrok jadwal, pilihan preset cepat koreksi durasi aktual (`Sesuai Rencana / -15m / +15m`), serta **Hapus 1-klik + Toast Urungkan** untuk tugas mandiri (tetap menjaga konfirmasi untuk tugas berulang atau induk rangkaian).
  - Menyelaraskan halaman mandiri `/tasks/[id]` agar memiliki kapabilitas fokus, geser cepat, rangkaian tugas, dan edit lengkap yang setara dengan *Task Sheet*.

---

## [2026-12-09 (Capacity Unification, Execution Insights, Badge Focus & Linked Tasks)] — Penyatuan Kapasitas Kerja, Evaluasi Realisasi vs Rencana, Fokus Badge & Rangkaian Tugas Berkaitan
- **Penyatuan Perumusan Beban Kerja & Kapasitas Realistis (`capacity-calculator.ts`, `DashboardScreen.tsx`, `TodayPlanScreen.tsx`, `InsightsScreen.tsx`, `NavBar.tsx`, `/api/workload`):** Menjadikan `calculateDailyCapacityMetrics()` & `getUnifiedCapacityVisuals()` sebagai *Single Source of Truth* tunggal lintas Dasbor, Sidebar, Rencana Hari Ini, Refleksi, dan API. Persentase kapasitas kini konsisten 100% (menghitung total durasi fokus *Jam Aktif* harian termasuk tugas selesai/berjalan/terjadwal **tanpa** menambahkan `restMinutes` ke persentase kapasitas), serta menampilkan `effectiveRestMinutes` secara realistis dan terpisah (tidak menghitung jeda setelah tugas terakhir).
- **Pelacakan Realisasi vs Rencana & Umpan Balik Refleksi (`schema.prisma`, `execution-analytics.ts`, `focient-store.tsx`, `InsightsScreen.tsx`, `DashboardScreen.tsx`, `TaskDetailModal.tsx`):** Menambahkan kolom rencana awal (`plannedDateDisplay`, `plannedStartHourDisplay`, `plannedDurationMinutes`), pelacakan eksekusi (`startedAt`, `actualDurationMinutes`, `rescheduleCount`, `lastRescheduledAt`), tombol **Mulai** / **Selesai**, serta koreksi cepat durasi aktual pada detail tugas. Halaman Refleksi kini menampilkan **Tingkat Penyelesaian (`Completion Rate`)**, **Waktu Dihemat nyata** (menghapus rumus dummy `completed * 15`), ringkasan **Sesuai Rencana / Lebih Cepat / Tepat Waktu / Terlambat / Penyesuaian Jadwal**, **Akurasi Estimasi**, dan kartu **Umpan Balik tanpa rasa bersalah**.
- **Fokus Badge Navigasi & Kartu Interpretasi Daftar Tugas (`MainAppShell.tsx`, `focient-store.tsx`, `TaskListScreen.tsx`):** Memfokuskan penanda angka navigasi secara ketat pada **Rencana Hari Ini** (tanpa penghitungan ganda `+ reschedule`) dan **Daftar Tugas** saja (menghapus badge pada **Refleksi**), serta menambahkan **Kartu Interpretasi Tugas & Petunjuk Kegiatan Berikutnya** yang dinamis dengan tombol aksi 1-klik di halaman Daftar Tugas.
- **Rangkaian Tugas Berkaitan / Satu Kesatuan (`energy-scheduler.ts`, `AddTaskModal.tsx`, `TaskDetailModal.tsx`, `TodayPlanScreen.tsx`):** Menambahkan dukungan relasi tugas (`linkedGroupId`, `linkedGroupTitle`, `dependsOnTaskId`, `linkedOrder`) pada database, kontrak, server, API, dan UI. Penjadwalan Ritme Energi otomatis kini menjaga urutan rangkaian tugas secara ketat dan memindahkan seluruh rangkaian sebagai satu blok utuh tanpa mengacak urutannya, serta *Pilih Jam Terbaik* menempatkan tugas lanjutan setelah tugas pendahulunya selesai.

---

## [2026-12-08 (Color Palette & Theme Parity)] — Penyelarasan Palet Warna Mode Terang & Gelap di Seluruh Halaman
- **Penyelarasan Token Warna Global (`globals.css`):** Melengkapi cakupan `[data-theme="dark"]` untuk seluruh permukaan, tint semantik, border, ring/ring-offset (`--tw-ring-offset-color`), seleksi teks, efek hover/active, serta komponen *Design System* (`CommandPalette`, `Tooltip`, `TaskCard`, `DailyCapacityMeter`, `Toast`, `Keyboard`) agar tidak ada lagi bercak putih/pastel, teks gelap tak terbaca, atau kilatan terang pada Mode Gelap maupun efek neon berlebihan.
- **Keselarasan Landing Page & Marketing (`LandingPageScreen.tsx`, `MarketingHeader.tsx`, `MarketingFooter.tsx`, `LandingFooter.tsx`, `InteractiveFeaturesSection.tsx`, `about/page.tsx`, `guidance/page.tsx`):** Menambahkan tombol ganti Mode Terang/Gelap pada header Landing & Marketing, menyatukan footer dengan `.focient-marketing-footer` yang adaptif di kedua mode warna (menghapus blok hitam `bg-slate-950` di Mode Terang dan inversi `bg-slate-900` di Mode Gelap), menerapkan ritme kontras seksi bergantian (`#0B1120` vs `#0F172A`) di Mode Gelap, serta mengganti banner CTA `/about` & `/guidance` ke `.focient-cta-banner` adaptif.
- **Perbaikan Elevasi Auth, Onboarding, Error & Metadata (`(auth)/layout.tsx`, `(app)/layout.tsx`, `layout.tsx`, `focient-store.tsx`, `global-error.tsx`, `CapacityMeterSkeleton.tsx`, `NavBar.tsx`, `TaskCard.tsx`, `CommandPalette.tsx`):** Memperbaiki inversi kanvas Auth & Onboarding (`bg-slate-100` → `bg-slate-50`), menyinkronkan `<meta name="theme-color">` (`#F8FAFC` / `#0B1120`), membuat `global-error.tsx` mematuhi preferensi `focient-theme`, mengganti warna hex keras pada komponen inti ke variabel CSS, dan mengunci semuanya dengan uji regresi otomatis di `capacity-and-categories.test.ts`.

---

## [2026-12-08 (UX & Mobile Polish)] — Perbaikan Logika Pilih Jam Terbaik, Layout Responsif Mobile, dan Avatar Navigasi ala Instagram
- **Perbaikan "Pilih Jam Terbaik" (`energy-scheduler.ts`, `focient-store.tsx`, `AddTaskModal.tsx`, `DashboardScreen.tsx`):** Menambahkan `findOptimalScheduleSlot` yang secara ketat menghormati 3 zona waktu (*Jam Aktif*, *Luar Jam Aktif*, *Jam Tenang*), seluruh jadwal aktif maupun berulang pengguna (`isTaskOnDate`), menyinkronkan status `quietHourEnabled` saat memuat/menyimpan Pengaturan, tidak pernah mengusulkan slot Jam Tenang atau bentrok, dan otomatis menggeser ke tanggal berikutnya (mis. besok) bila slot hari ini penuh/terlewat.
- **Mobile Form 1 Input per Baris & Pengamanan Layout (`AddTaskModal.tsx`, `TaskDetailModal.tsx`, `DashboardScreen.tsx`, `Step3TimeScreen.tsx`, `Step4TaskScreen.tsx`, `RhythmCapacitySection.tsx`, `DatePickerField.tsx`, `TimePicker24.tsx`, `MainAppShell.tsx`):** Mengubah pasangan input tanggal/jam menjadi `grid-cols-1 sm:grid-cols-2`, mengunci lebar popover kalender & pemilih waktu agar tidak keluar viewport, serta menambahkan `min-w-0` dan `overflow-x-clip`.
- **Perbaikan Pengaturan & Penyederhanaan Pill (`SettingsScreen.tsx`, `RhythmCapacitySection.tsx`, `CategoriesSection.tsx`, `DashboardScreen.tsx`, `TodayPlanScreen.tsx`):** Kartu header *Pengaturan Ruang Kerja* menjadi statis (tidak menggantung saat scroll), opsi *Jeda Istirahat Bawaan* menjadi strip scroll horizontal, 3 kartu zona kategori mobile dibatasi lebar ringkas (`w-[228px] max-w-[72vw]`), serta memangkas tumpukan pill berlebih pada *Beban Kerja Hari Ini* dan *Penjadwalan Ritme Energi*.
- **Avatar Profil pada Tab Pengaturan Mobile (`MainAppShell.tsx`):** Memindahkan foto profil dari header mobile (sebelah notifikasi) menjadi ikon tab ke-5 (*Pengaturan*) di bottom navigation bar mengikuti pola Instagram.

---

## [2026-12-08 (UX & Visual Refinement)] — Navigasi Mobile 5 Tab, Strip Horizontal, Visibilitas & Riwayat Tugas, Visualisasi Refleksi Mingguan
- **Navigasi Mobile Standar 5 Tab + Thumb-Zone FAB (`MainAppShell.tsx`):** Merapikan bottom navigation bar responsif dari 6 item menjadi standar industri **5 tab simetris** (`Beranda`, `Rencana`, `Tugas`, `Refleksi`, `Pengaturan`) dengan target sentuh `52px` (*Fitts's Law*, *Jakob's Law*, *Hick's Law*, *Nielsen #4*) serta memindahkan CTA `+ Tambah Tugas` ke *Floating Action Button* di sudut kanan bawah; menghapus duplikasi ikon pengaturan di header mobile.
- **List Horizontal Rapi & Scrollable per Section (`Step1WorkspaceScreen.tsx`, `Step5ReviewScreen.tsx`, `CategoriesSection.tsx`, `DashboardScreen.tsx`, `TodayPlanScreen.tsx`, `InsightsScreen.tsx`):** Mengganti seluruh kumpulan tag/chip/pill bertumpuk (`flex-wrap`) dengan strip horizontal 1 baris rapi yang hanya scroll di dalam section terkait (*Miller's Law*, *Nielsen #8*).
- **Visibilitas Beban Kerja & Riwayat Tugas Dashboard (`DashboardScreen.tsx`):** Memperbaiki status `Kosong (0%)` menjadi `Luar Jam Aktif` bila ada tugas non-lembur, melengkapi strip pill dengan `Jam Aktif`, `Luar Jam Aktif`, `Lembur`, `Berjalan & Selesai`, `Antrean`, dan `Riwayat Selesai`, serta menambahkan tab switcher `Hari Ini | Riwayat` pada kartu Linimasa (*Nielsen #1 & #6*).
- **Visualisasi Refleksi Mingguan Lengkap (`InsightsScreen.tsx`):** Menambahkan grafik **Ritme Energi Mingguan** (7 hari *Jam Puncak* vs *Di Luar Puncak* + skor keselarasan harian), **Alokasi per Kategori Mingguan** (dengan status zona & rasio selesai), serta **Riwayat Tugas Selesai Mingguan**.
- **Penyederhanaan Kartu & Copy Efektif (`TodayPlanScreen.tsx`, `energy-scheduler.ts`, Onboarding & Settings):** Meringkas subjudul padat pada kartu *Penjadwalan Ritme Energi* menjadi strip chip horizontal bersih, menyederhanakan salinan kartu lintas layar, serta menjaga tugas yang sedang berjalan (`20:00 - 22:00` pada `20:08`) agar tidak digeser 10 menit secara tidak perlu.

---

## [2026-12-08 (Feature & Logic Fix)] — Mode Zona Waktu Kategori, Kapasitas Meter Lembur (>100%), Perbaikan Badge & Quick Add
> Arsip lengkap: [`docs/changelogs/2026-12-08-category-zones-overtime-and-ux-fixes.md`](docs/changelogs/2026-12-08-category-zones-overtime-and-ux-fixes.md)

### Category Time-Window Modes & Overtime Capacity Meter (>100%)
- **2 Mode Zona Waktu Kategori (`scheduleWindow`):** Menambahkan kolom `categories.scheduleWindow` (`active_hours` | `outside_active_hours`) pada Prisma schema, migrasi SQL, auto-heal database, serta endpoint `GET/POST/PATCH /api/categories`, `/api/auth/me`, dan `/api/onboarding/complete`.
- **Model 3 Zona Waktu Harian, Auto-Rescheduling & Deteksi Lembur (`capacity-calculator.ts`, `energy-scheduler.ts`):** Memisahkan **Jam Aktif** (diatur oleh Ritme Kerja pengguna), **Di Luar Jam Aktif** (selisih antara Jam Aktif & Jam Tenang untuk tugas non-kerja tanpa lembur), dan **Jam Tenang**. Auto-rescheduling (`DashboardScreen` & `TodayPlanScreen`) kini otomatis mengalokasikan tugas kategori Di Luar Jam Aktif (termasuk intensitas Sedang/Tinggi) ke jam di luar jam aktif, sementara tugas kategori Jam Aktif yang dikerjakan di luar jam aktif mendorong Kapasitas Meter melewati `100%` (*Melebihi Kapasitas (Lembur)*).
- **Hapus Kategori Bawaan (Minimal 1) & Konfirmasi Terpadu Seluruh Pengaturan:** Pengguna dapat menghapus kategori bawaan maupun kustom (min. 1 tersisa); seluruh perubahan Pengaturan (Profil, Ritme, Kapasitas, Kategori, Notifikasi, Preferensi Tampilan, Bahasa) kini memakai bar konfirmasi sticky (`Perubahan belum disimpan` / `Batalkan` / `Simpan Perubahan`) serta dialog konfirmasi saat berpindah tab Pengaturan maupun berpindah halaman lain.
- **Penyelarasan Istilah Ritme Bahasa Inggris:** Menyelaraskan label Bahasa Inggris menjadi **Morning Rhythm**, **Steady Rhythm**, dan **Evening Rhythm** (selaras dengan *Ritme Pagi*, *Ritme Stabil*, *Ritme Malam*).

### Bug Fixes & UX Polish
- **Perbaikan Revert Durasi Kustom Tugas & Mode Zona Kategori (`focient-store.tsx`, `AddTaskModal.tsx`, `TaskDetailModal.tsx`, `SettingsScreen.tsx`, `PATCH /api/categories`):** Memperbaiki *infinite refetch loop* pada `useEffect` sinkronisasi store (dependency `user` objek → `user?.id, user?.provider`), mengisolasi inisialisasi form edit agar input durasi kustom (`1 - 720` menit) tidak ter-reset ke `60`, menyimpan mutasi kategori ke DB sebelum `updateSettings()`, dan menambahkan fallback pencocokan nama kategori pada `PATCH /api/categories`.
- **Penjadwalan Sadar Waktu Terkini, Penggeseran ke Besok & Celah Pra-Kerja (`energy-scheduler.ts`, `DashboardScreen.tsx`, `TodayPlanScreen.tsx`):** `generateEnergyAlignedSchedule` dan `suggestOptimalSlotForTask` (*Pilih Jam Terbaik*) kini memeriksa waktu lokal terkini (`currentTimeMinutes`) sehingga slot yang sudah terlewat hari ini tidak pernah diusulkan; tugas kategori Jam Aktif yang melewati jam aktif hari ini otomatis digeser ke **Besok** (`proposedDateOffsetDays: 1`); serta kategori *Di Luar Jam Aktif* mendukung penuh celah **sebelum jam aktif** (mis. `06:30 - 08:00`) maupun **setelah jam aktif** (mis. `17:00 - 22:00`) tanpa menabrak Jam Tenang.
- **Badge Sidebar "Daftar Tugas" & Scope Backlog:** Badge Daftar Tugas tidak lagi menghitung `backlogTasks` (Antrean Tugas) maupun tugas selesai/lampau; cache `focient_web_backlog_${userId}` dipisah per akun; titik biru kalender hanya muncul pada tanggal dengan tugas aktif.
- **Persistensi Tugas Quick Add & Durasi Kustom:** Menambahkan `ensureDatabaseSchema()` + timeout `10000ms` pada seluruh rute `/api/tasks` dan `/api/tasks/[id]`, rollback cache lokal yang sinkron dengan pesan error server, serta input **Durasi Kustom (`1 - 720` menit)** pada Quick Add Dashboard.
- **Zero Em-Dash AI Slop:** Menghapus seluruh em-dash (`—`) pada teks UX antarmuka web dan menguncinya dengan uji regresi otomatis.

---

## [2026-12-08 (Hotfix Produksi)] — Perbaikan Supabase PostgreSQL, Autentikasi & Isolasi Mode Demo
> Arsip lengkap: [`docs/changelogs/2026-12-08-production-auth-supabase-demo-hotfix.md`](docs/changelogs/2026-12-08-production-auth-supabase-demo-hotfix.md)  
> Laporan Audit Pra-Commit: [`docs/audits/2026-12-08-production-hotfix-audit.md`](docs/audits/2026-12-08-production-hotfix-audit.md)

### Database & Supabase Compatibility
- **Normalisasi Supabase PgBouncer (`packages/database/src/index.ts`):** Menambahkan `normalizeDatabaseUrl()` agar `DATABASE_URL` pooler (`port 6543` / `pooler.supabase.com`) otomatis memakai `pgbouncer=true&connection_limit=1`, mencegah error PostgreSQL `42P05` dan `MaxClientsInSessionMode`.
- **Sinkronisasi Skema Idempoten Read-First (`ensureDatabaseSchema()` & `scripts/ensure-db-schema.mjs`):** Menginspeksi `information_schema.columns` terlebih dahulu (0 `ACCESS EXCLUSIVE` lock & aman di role non-DDL), hanya menerapkan `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` bagi kolom yang benar-benar belum ada, menerapkan cooldown kegagalan `60s`, serta mencoba `DIRECT_URL` → `DATABASE_URL` saat build deploy dengan timeout `10s`.

### Authentication & OAuth Hardening
- **Paritas Timeout & Schema-Guard di Seluruh Rute Auth:** Menyelaraskan `ensureDatabaseSchema()` + `withDbTimeout(..., 10000)` pada `auth-server.ts` dan seluruh rute `/api/auth/*` (`google`, `login`, `register`, `verify-otp`, `forgot-password`, `reset-password`, `send-otp`), membedakan error DB (`503`) vs autentikasi (`401`), dan mencegah penerbitan cookie yatim saat `createSession()` gagal di production.
- **Perbaikan Google OAuth Callback (`apps/web/src/app/auth/callback/page.tsx`):** Menambahkan `hasStartedRef`, menghapus `lang` dari dependency `useEffect`, menukar `?code=` PKCE baru sebelum fallback `getSession()`, membersihkan timer/subscription saat unmount, dan menyetel `prompt: 'select_account'`.

### Demo / Guest Sandbox Isolation & Regression Tests
- **Isolasi 100% Mode Demo (`focient-store.tsx` & `SettingsScreen.tsx`):** `loginAsGuest()` kini mencabut cookie `HttpOnly` via `POST /api/auth/logout`, menjalankan `supabase.auth.signOut()`, menyapu cache `localStorage` akun sebelumnya, menghapus panggilan 404 `/api/auth/demo`, serta memblokir seluruh sinkronisasi/mutasi backend (`/api/auth/me`, `/api/tasks`, `/api/settings`, `/api/categories`, `/api/notifications`, `/api/onboarding/complete`, `/api/schedule/rebalance`, dan SSE `/api/realtime`) saat `isGuestUser` aktif.
- **Pengujian Regresi (`apps/web/test/api-routes-runtime.test.ts`):** Mengunci perilaku normalisasi PgBouncer, self-heal read-only + cooldown, isolasi Mode Demo/SSE, dan urutan PKCE callback.

---

## [2026-12-08] — Refaktor Kualitas Kode 7 Kriteria (Readability, Maintainability, Reliability, Security, Testability, Efficiency, Modularity)
> Arsip lengkap: [`docs/changelogs/2026-12-08-code-quality-refactoring.md`](docs/changelogs/2026-12-08-code-quality-refactoring.md)  
> Laporan Audit Before vs After: [`docs/audits/2026-12-08-code-quality-7-criteria-audit.md`](docs/audits/2026-12-08-code-quality-7-criteria-audit.md)

### Architecture, Modularity & Efficiency
- **Paket Bersama `@focient/engine` (`packages/engine`):** Sumber kebenaran tunggal untuk algoritma `WorkloadEngine`, `Top3PrioritiesEngine`, dan utilitas waktu/kapasitas yang dikonsumsi oleh `@focient/server` dan `@focient/web`.
- **Server Service Layer (Dependency Injection):** Mengekstrak `TaskService`, `ScheduleService` (+ `plan-templates.ts`), dan `CategoryService` sehingga controller Express (`task.controller.ts` 96 LOC, `schedule.controller.ts` 216 LOC, `category.controller.ts` 44 LOC) tipis dan memiliki **0 query `prisma.*` langsung**.
- **Dekomposisi UI & Store Web:** Memecah `SettingsScreen.tsx` (1.937 → 927 LOC, 6 section) dan `LandingPageScreen.tsx` (1.477 → 308 LOC, 5 section dengan isolasi timer/simulasi); memisahkan `focient-types.ts`, `focient-defaults.ts`, `focient-title.ts`, `focient-storage.ts`, serta mengekspor selective domain hooks (`useFocientAuth`, `useFocientTasks`, `useFocientTheme`, `useFocientUi`) dan memoization `useMemo` di `FocientContext.Provider`.
- **Eliminasi N+1 & Dead Code:** Menghapus 4 file dead code (~1.500+ LOC), menyatukan `<GoogleIcon />`, dan mengganti 5 loop insert Prisma dengan batch `createMany`.

### Reliability, Security, Type Safety & Testing
- **Quality Gate & Ratchet CI:** Menambahkan `.prettierrc`, `scripts/lint-quality.mjs` (`npm run lint`), dan gerbang CI; memangkas explicit `: any` (`103 → 24`, -76,7%) dan seluruh empty `catch {}` (`40 → 0`, -100%).
- **CSRF Origin Defense & Store Rollback:** Memasang `validateOriginForMutation()` (`403`) pada semua route mutasi API Web, menghapus pembacaan legacy `localStorage` `focient_token` di `pwa-notifications.ts`, menambahkan guard DB production di `/api/notifications`, serta optimistic rollback + cleanup timer toast di `focient-store.tsx`.
- **Real Runtime Tests:** Menambahkan `packages/engine/test/engine.test.ts`, `apps/server/test/services-unit.test.ts`, dan `apps/web/test/api-routes-runtime.test.ts`; seluruh suite lintas monorepo lulus 100% (termasuk Next.js production build, smoke test, `0` critical vulnerabilities, dan 72/72 Flutter tests).

---

## [2026-12-07] — Remediasi Komprehensif Audit 12 Domain & Re-Audit Pasca-Remediasi
> Arsip lengkap: [`docs/changelogs/2026-12-07-audit-remediation.md`](docs/changelogs/2026-12-07-audit-remediation.md)  
> Laporan Audit & Re-Audit: [`docs/audits/2026-12-07-comprehensive-12-domain-audit.md`](docs/audits/2026-12-07-comprehensive-12-domain-audit.md) · [`docs/audits/2026-12-07-post-remediation-12-domain-reaudit.md`](docs/audits/2026-12-07-post-remediation-12-domain-reaudit.md)

### Security & Authentication
- **Server Google OAuth Hardening (`apps/server`):** Menghapus fallback tidak terverifikasi (`googleUser` & `google.member@focient.dev`) pada `POST /api/auth/google` — kini wajib lolos verifikasi Google OIDC.
- **Kompatibilitas Hash Kata Sandi Web ↔ Server:** Menambahkan `verifyPasswordHash()` pada `apps/server` agar mendukung `bcryptjs`, OWASP salted `pbkdf2_sha512$210000$...` (Web), dan legacy PBKDF2 128-hex.
- **Perbaikan 2-Step Reset OTP & Anti-Enumeration (`apps/server`):** Menambahkan `verifyWithoutConsuming()` pada `OtpRepository`, respons generik `200 OK` pada `forgotPassword()`, dual-gate `register.overwrite`, validasi Zod `UpdateProfileSchema`, serta rate limiter penuh pada `/register`, `/google`, `/demo`, `/guest`, dan `/reset-password`.
- **Redaksi OTP Produksi (`apps/web/src/lib/email-service.ts`):** Menolak pencetakan kode OTP ke log & *fail-closed* bila provider email belum terkonfigurasi di `NODE_ENV=production`.
- **Patch Kerentanan Dependensi:** Memperbarui `cross-spawn` (`7.0.6 → 7.1.2`), sehingga `npm audit --audit-level=high` dan `critical` mencapai **0 vulnerabilities**.

### Database, API, State & Mobile Parity
- **Migrasi Prisma (`20261207000000_add_week_start_and_quiet_hour_enabled`):** Menambahkan kolom `weekStartDay` (`users`) & `quietHourEnabled` (`notification_preferences`) beserta persistensi penuh pada endpoint settings/profile Web & Server.
- **Hardening Web Tasks & Categories API:** Verifikasi kepemilikan `categoryId`, normalisasi jam 24h (hapus default `'10:00 AM'`), pengisian `targetDate`/`scheduledStart`/`scheduledEnd`, kuota Top-3 server-side, dan penghapusan *silent error* di production.
- **Error Handling & UX Web:** Menambahkan `apps/web/src/app/error.tsx` & `global-error.tsx`, `credentials: 'include'` pada `api-client.ts`, sinkronisasi dinamis `<html lang>`, dan sapu bersih seluruh key cache `focient_web_tasks_*` saat logout.
- **Mobile Flutter (`apps/mobile`):** Menambahkan `TaskStatusEnum.needsAdjustment`, parser aman `recurrenceDays` (JSON string / List), tanggal fallback dinamis, dan perbaikan bug stale cache kosong pada `FocientRepository.getTasks()`.
- **CI/CD, Runbook & Re-Audit:** Menambahkan branch `staging` ke `.github/workflows/ci.yml`, menjadikan `npm run security:scan` (`critical`) blocking, memperbarui `docs/runbooks/deployment.md`, serta menerbitkan re-audit 12 domain dengan peningkatan skor rata-rata **3.58 → 4.35 / 5** (377 tes lintas paket & Flutter lulus).

---

## [2026-12-06 – 2026-12-07] — Standardisasi Nama Sistem & Reorganisasi Dokumentasi
> Arsip lengkap: [`docs/changelogs/2026-12-06-branding-and-docs-reorg.md`](docs/changelogs/2026-12-06-branding-and-docs-reorg.md)  
> Commit: `5b3356c`

### Changed
- Menyeragamkan nama sistem menjadi **FoCient (Focus & Efficient)** secara konsisten di seluruh repositori (`README.md`, `package.json`, `apps/web/public/manifest.json`, footer web, template email web & server, `docs/api/openapi.yaml`, `apps/mobile/pubspec.yaml`, dan spesifikasi sistem).
- Mereorganisasi seluruh dokumentasi monorepo ke struktur terstandar di `docs/` (`architecture/`, `architecture/adr/`, `api/`, `changelogs/`, `audits/`, `runbooks/`) serta menambahkan `CHANGELOG.md` utama di root dan portal indeks `docs/README.md`.
- Memperbarui tautan internal dokumentasi menjadi tautan relatif portabel dan menyelaraskan `README.md` dengan versi stack terbaru (Next.js 16, 173 web tests, 96 server tests).

---

## [2026-12-04] — Penguatan Keamanan (P0/P1/P2), Mode Gelap Bebas Neon & Refactoring UX
> Arsip lengkap: [`docs/changelogs/2026-12-04-ux-darkmode-and-security.md`](docs/changelogs/2026-12-04-ux-darkmode-and-security.md)  
> Commit: `ca51931`, `37b218c`, `48290b3`, `3b15f1e`

### Security (P0, P1 & P2 Hardening)
- **P0 — Reset Kata Sandi Wajib OTP & Anti-User-Enumeration:** `POST /api/auth/forgot-password` menerbitkan OTP 6 digit `PASSWORD_RESET` ter-hash dan mengembalikan respons generik `200 OK`; `POST /api/auth/reset-password` wajib memverifikasi & mengonsumsi OTP tersebut sebelum memperbarui kata sandi.
- **P0 — Verifikasi Kriptografis Google OAuth & CSRF `state`:** `POST /api/auth/google` menolak payload `googleUser` mentah (`401`) dan memverifikasi `supabaseAccessToken` atau Google ID Token di server; `GET /api/auth/google` menerapkan cookie `focient_oauth_state` anti-Login-CSRF dan menghapus fallback auto-login demo.
- **P0 — Penghapusan Bypass OTP & Kebocoran `devCode`:** Menghapus kode OTP magic (`123456`/`512890`/`123123`), menyimpan hanya HMAC-SHA256 hash, menerapkan cooldown 30 detik, dan melarang pengembalian `devCode` di luar `NODE_ENV=development`.
- **P0 — Pembersihan Secret & Pelacakan Git:** Mengeluarkan `.env`, `packages/database/.env`, dan `.focient_local_auth_db.json` dari indeks Git, menghapus fallback hardcoded `VAPID_PRIVATE_KEY`, dan menghentikan penyimpanan token sesi/kata sandi plaintext di `localStorage` dan local DB.
- **P0 — Penguncian Web Push & Anti-IDOR/SSRF:** `/api/notifications/push` dan `/api/notifications/subscribe` mewajibkan sesi terautentikasi, menghapus broadcast publik & `targetUserId`/`guestUserId`, serta memvalidasi endpoint HTTPS publik dan path internal.
- **P1 — Cookie `HttpOnly`/`Secure`, OWASP Hashing, Rate Limit & Security Headers:** Seluruh sesi web memakai cookie `HttpOnly` + `SameSite=Lax` + `Secure` (production); hashing kata sandi ditingkatkan ke PBKDF2-HMAC-SHA512 **210.000 iterasi dengan random salt unik per pengguna**; rate limiter aktif di rute auth/push; `next.config.mjs` memasang CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, dan `Permissions-Policy`.
- **P2 — SSE Terautentikasi, Validasi Ketat & Dual-Gate Dev:** `/api/realtime` wajib sesi aktif (maks. 5 stream/pengguna); kata sandi min. 8 karakter dan validasi ketat pada `tasks/[id]`, `categories`, `settings`; endpoint `/api/dev/*` (Web & Server) dikunci ganda (`NODE_ENV !== 'production'` + `ENABLE_DEV_ENDPOINTS=true`).

### Added
- **Mode Gelap Bebas Efek Neon (*Matte Architectural Slate*) & Tab `Referensi Tampilan`:** Pilihan *Mode Terang*, *Mode Gelap*, *Ikuti Sistem*, fondasi Tema Tampilan, anti-FOUC script, adaptasi `FoCientWordmark` & `FoCientLogo`, serta kalibrasi kontras ikon/tombol/aset Mode Gelap.
- **Komponen `InfoTooltip` Anti-Terpotong:** Berbasis `createPortal` + posisi `fixed` yang menjepit posisi di dalam batas viewport secara otomatis.
- **Dokumentasi Spesifikasi Sistem & Suite Uji Keamanan:** Menambahkan `docs/architecture/system-specification.md` dan `apps/web/test/security-hardening.test.ts`.

### Changed & Fixed
- Menyederhanakan alur simpan Pengaturan (hapus banner amber redundan, tahan navigasi `<Link>` saat dirty, dialog konfirmasi bersih tanpa ikon dekoratif dengan 2 pilihan: *Batal Simpan* / *Simpan Perubahan*).
- Memurnikan UX writing Bahasa Indonesia/Inggris (*Ritme Pagi / Stabil / Malam*, *Prioritas Utama*, *Antrean Tugas*, *Atur Otomatis*).
- Memperkuat dampak **Ritme Energi**, **Gaya Penjadwalan**, **Jam Kerja**, dan **Jam Tenang** pada `energy-scheduler.ts` & `top3-priority.ts` dengan label aksi per usulan (*Didahulukan*, *Diseimbangkan*, *Dikesampingkan*).
- Menyederhanakan UI/UX prioritas tugas pada form tambah tugas (*Kategori* → intensitas bawaan + 1 baris *Dampak prioritas*).

---

## [2026-12-03] — Website Rework, Energy Auto-Scheduler, Top-3 Quota & Mobile PWA
> Arsip lengkap: [`docs/changelogs/2026-12-03-web-rework-and-top3.md`](docs/changelogs/2026-12-03-web-rework-and-top3.md)  
> Commit: `15285cc`, `2fe02fe`

### Added
- **Mesin Penjadwalan Ritme Energi (`energy-scheduler.ts`):** Skor keselarasan energi `0–100%`, penjadwalan otomatis batch ke `/api/schedule/rebalance` dengan dukungan Undo, serta rekomendasi slot bebas bentrok 1-klik.
- **Resolver Kanonikal Top 3 (`top3-priority.ts`):** Menegakkan kuota ketat maksimal 3 tugas prioritas utama aktif per hari sesuai Algoritma 4.
- **Aset Ikon PWA Presisi:** Menambahkan ikon `192x192`, `512x512`, *maskable*, dan `apple-touch-icon.png` (`180x180`).
- **Suite Regresi Komprehensif:** `apps/web/test/rework-dec2026-comprehensive.test.ts`.

### Fixed
- Memperbaiki bug Onboarding Phase 2 yang terpental kembali ke Phase 1 saat memilih ritme energi (`updateStoredUser` tanpa event reset).
- Memperbaiki input jam 24 jam (`TimePicker24` & `normalizeTime24Input`) agar pengetikan angka + `Enter` tidak menghasilkan jam rusak (`16:`, `0`, `68:8`).
- Memperbaiki validasi *Quick Add* Dashboard agar tidak mereset form saat jam mulai kosong.
- Memperbaiki persistensi Pengaturan ke PostgreSQL (timeout dinaikkan ke `5000ms`, perbaikan nilai `0` menit jeda, kontrol simpan eksplisit tanpa autosave redundan).
- Menambahkan akses langsung Pengaturan pada header & navigasi bawah Mobile PWA.
- Menghapus ikon dekoratif berlebih dan kartu redundan pada hasil refactoring.

---

## [2026-11-26] — Integrasi Google OAuth PKCE, Sinkronisasi Profil & Migrasi DB
> Commit: `f11a6fb`, `07a037a`, `fdc52e9`, `d8f44cb`, `831a1e5`, `05a98fa`

### Added & Fixed
- Mengintegrasikan alur Supabase Google OAuth PKCE (`/auth/callback`) dan sinkronisasi avatar/provider Google di Beranda & Pengaturan.
- Menambahkan migrasi Prisma untuk kolom `avatarUrl` dan `provider` guna memperbaiki kegagalan CI pipeline di `main`.
- Menghilangkan *OAuth bouncing* dan *onboarding redirect loop* serta meningkatkan toleransi latensi database pooler.

---

## [2026-11-23 – 2026-11-25] — App Router Kanonikal, Paritas Mode Demo & Landing Page
> Commit: `6c8ae63` .. `3ab28c5`

### Added & Changed
- Bermigrasi ke rute file-based Next.js App Router kanonikal dengan *route groups* (`(app)`, `(auth)`, `(marketing)`).
- Menyelaraskan paritas penuh antara Mode Demo dan akun terdaftar (termasuk alur demo onboarding dan kategori umum).
- Menambahkan `TabTitleSynchronizer` (`[Nama Halaman] - FoCient`, bersih tanpa emoji lonceng) serta mengintegrasikan `@vercel/analytics`.
- Merapikan tipografi, navigasi, dan tata letak halaman Landing.

---

## [2026-11-20 – 2026-11-21] — Pondasi Monorepo, Build Produksi & Pipeline CI
> Commit: `c2286d9` .. `66c374d`

### Fixed & Changed
- Menetapkan build produksi webpack pada `@focient/web` untuk kompatibilitas resolusi ekstensi ESM.
- Menambahkan konfigurasi `globalEnv` pada `turbo.json`, memastikan `prisma generate` berjalan di fase build, serta memindahkan Tailwind/PostCSS/Autoprefixer agar build produksi stabil lintas platform.
