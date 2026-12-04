# Changelog Pembaruan FoCient — 4 Desember 2026

Dokumen ini merangkum seluruh refactoring UX writing, penguatan mesin penjadwalan, penyederhanaan UI/UX prioritas tugas, penambahan tooltip informatif, serta implementasi Mode Gelap (*Zero-Neon Dark Mode*) pada aplikasi web FoCient.

---

## 1. Alur Simpan Pengaturan & Alert Pindah Halaman (Tanpa Redundansi & Tanpa Ikon Dekoratif)
- **File yang Diubah:**
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
  - `apps/web/src/components/organism/ContextPreservationDialog.tsx`
  - `apps/web/src/components/i18n/copywriting.ts`
  - `apps/web/src/state/focient-store.tsx`
  - `apps/web/src/components/organism/NavBar.tsx`
  - `apps/web/src/screens/components/MainAppShell.tsx`
  - `apps/web/src/screens/components/AppNavigation.tsx`
- **Mekanisme:**
  - Kartu/banner amber redundan di bawah header *Pengaturan Ruang Kerja* dihapus sepenuhnya; status `Perubahan belum disimpan`, tombol `Batalkan`, dan tombol utama `Simpan Perubahan` tetap terpusat rapi pada kartu header.
  - Saat pengguna mengubah pengaturan tanpa menyimpan lalu mengklik menu lain, `safeNavigate(tab, event)` mencegah perpindahan halaman lebih dulu (`event.preventDefault()`) agar halaman Pengaturan tidak langsung tertutup sebelum pengguna memilih aksi.
  - Alert `ContextPreservationDialog` kini bersih tanpa ikon dekoratif (`SparklesIcon` dihapus), sinkron penuh dengan bahasa aktif pengguna, dan menyediakan tepat **2 pilihan tegas**:
    1. **`Batal Simpan`** (`Discard Changes`): membatalkan perubahan sementara (termasuk mengembalikan pratinjau tema) lalu berpindah halaman.
    2. **`Simpan Perubahan`** (`Save Changes`): menyimpan pengaturan ke database / penyimpanan lokal terlebih dahulu lalu berpindah halaman.

---

## 2. Konsistensi UX Writing & Pemurnian Bahasa Indonesia / Inggris
- **File yang Diubah:**
  - `apps/web/src/lib/energy-scheduler.ts`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
  - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
  - `apps/web/src/screens/tasks/AddTaskModal.tsx`
  - `apps/web/src/screens/tasks/TaskDetailModal.tsx`
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
  - `apps/web/src/screens/onboarding/Step2RhythmScreen.tsx`
  - `apps/web/src/screens/landing/LandingPageScreen.tsx`
- **Perbaikan Utama:**
  - Menambahkan helper `getLocalizedRhythmLabel()` dan `getLocalizedFocusLabel()` sehingga mode Bahasa Indonesia tidak lagi menampilkan istilah Inggris:
    - `Early Bird` → **`Ritme Pagi`** | `Steady Pacer` → **`Ritme Stabil`** | `Night Owl` → **`Ritme Malam`** (ID internal database tetap konsisten).
    - `Top 3 Focus` → **`Prioritas Utama`** (ID) / `Top 3 Focus` (EN).
    - `Backlog` → **`Antrean Tugas`** (ID) / `Backlog` (EN).
    - `Auto-Atur Jam` / `Auto` → **`Atur Otomatis`** (ID) / `Auto-Schedule` (EN).
  - Menyeragamkan seluruh sapaan Bahasa Indonesia menjadi **`Anda`** dengan tata bahasa yang tenang, baku, dan bebas rasa bersalah (*guilt-free*).

---

## 3. Penguatan Dampak Ritme Energi, Gaya Penjadwalan, Jam Kerja & Jam Tenang
- **File yang Diubah:**
  - `apps/web/src/lib/energy-scheduler.ts`
  - `apps/web/src/lib/top3-priority.ts`
  - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
- **Mekanisme:**
  - `computeEnergyAlignmentScore()` dan `generateEnergyAlignedSchedule()` kini secara aktif mengevaluasi 4 aturan sekaligus:
    1. **Ritme Energi Harian** (*Ritme Pagi / Stabil / Malam*): mendahulukan tugas intensitas tinggi ke jam puncak energi dan menjadi pertimbangan pemecah seri pada resolusi **3 Prioritas Utama** (`resolveTop3Tasks`).
    2. **Gaya Penjadwalan** (*Terstruktur* vs *Fleksibel*): gaya *Terstruktur* mengelompokkan tugas berat di awal jam puncak, sedangkan gaya *Fleksibel* menyelingi tugas berat dengan tugas sedang/ringan serta mendeteksi kelelahan beruntun (`styleMismatchCount`).
    3. **Jam Mulai & Selesai Kerja:** mendeteksi tugas di luar jam kerja (`outsideWorkHoursCount`), menariknya ke rentang kerja aktif, dan menandai tugas berlebih berintensitas rendah/sedang sebagai **`Dikesampingkan`** (`priorityAction: 'deferred'`) agar batas kerja sehat tetap terlindungi.
    4. **Jam Tenang:** mendeteksi benturan Jam Tenang (`quietHoursConflictCount`) dan memindahkan tugas ke slot aman di luar jam istirahat.
  - Pada kartu *Penjadwalan Ritme Energi & Penyesuaian* di `TodayPlanScreen`, pengguna kini langsung melihat ringkasan 4 aturan aktif serta label status tiap usulan (**`Didahulukan`**, **`Diseimbangkan`**, atau **`Dikesampingkan`**).

---

## 4. Penyederhanaan UI/UX Prioritas Tugas & Penambahan Tooltip Ringkas (`InfoTooltip`)
- **File Baru & Diubah:**
  - `apps/web/src/components/primitive/InfoTooltip.tsx` *(baru)*
  - `apps/web/src/components/primitive/index.ts`
  - `apps/web/src/screens/tasks/AddTaskModal.tsx`
  - `apps/web/src/screens/dashboard/DashboardScreen.tsx`
  - `apps/web/src/screens/plan/TodayPlanScreen.tsx`
  - `apps/web/src/screens/insights/InsightsScreen.tsx`
  - `apps/web/src/screens/rescheduling/ReschedulingScreen.tsx`
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
- **Mekanisme:**
  - Pada form input tugas (`AddTaskModal` & *Tambah Cepat Tugas* di Beranda), pengguna langsung melihat hubungan antara **Kategori Tugas** (menampilkan intensitas bawaannya, mis. *Bawaan Fokus: Tinggi*) dengan **Intensitas Tugas** yang tetap dapat diubah, diikuti 1 baris **Dampak prioritas** yang menjelaskan secara lugas apakah tugas masuk kandidat 3 Prioritas Utama & jam puncak, diseimbangkan, atau ditempatkan di luar jam puncak.
  - Komponen `InfoTooltip` minimalis (pemicu tipografis `?` tanpa ikon dekoratif mencolok, mendukung hover, klik/sentuh mobile, keyboard `Escape`, serta Mode Terang & Gelap) dipasang pada kartu dan bagian kunci di Beranda, Rencana Hari Ini, Refleksi, Penyesuaian Jadwal, Modal Tugas, dan Pengaturan.

---

## 5. Mode Gelap Tenang Bebas Efek Neon (*Zero-Neon Dark Mode*) & Tab `Referensi Tampilan`
- **File yang Diubah:**
  - `apps/web/src/app/globals.css`
  - `apps/web/src/app/layout.tsx`
  - `apps/web/src/components/brand/FoCientWordmark.tsx`
  - `apps/web/src/state/focient-store.tsx`
  - `apps/web/src/screens/settings/SettingsScreen.tsx`
- **Mekanisme:**
  - Menambahkan tab sub-menu ke-6 di Pengaturan bernama **`Referensi Tampilan`** (*Display Preferences*) untuk memisahkan pengaturan **Mode Warna** (`Mode Terang`, `Mode Gelap`, `Ikuti Sistem`) dan fondasi **Tema Tampilan** (`Tenang Standar`) agar siap dikembangkan untuk tema dekoratif di masa depan.
  - Menggunakan palet *Matte Architectural Slate* (`#0B1120` kanvas, `#131C2E` kartu, `#26344C` garis batas tipis, `#EEF2F7` teks utama, warna semantik matte lembut) dengan **nol efek neon** dan **nol perubahan pada Mode Terang**.
  - `FoCientWordmark` otomatis beralih ke versi terang di Mode Gelap, dan skrip inisialisasi di `layout.tsx` mencegah kilatan layar putih (*FOUC*) saat memuat halaman dalam Mode Gelap.

---

## 6. Hasil Verifikasi Otomatis

| Pemeriksaan | Perintah | Hasil |
| :--- | :--- | :--- |
| Typecheck Monorepo | `npm run typecheck` | **5/5 paket lolos** (`@focient/contracts`, `@focient/database`, `@focient/server`, `@focient/ui-tokens`, `@focient/web`) |
| Unit & Contract Test Web | `npm run test:web` | **165/165 tes lolos** (0 gagal), termasuk suite regresi baru untuk seluruh 6 poin pembaruan 4 Desember 2026 |
| Unit & Integration Test Server | `npm run test:server` | **88 lolos, 0 gagal** (8 tes integrasi PostgreSQL dilewati otomatis tanpa `DATABASE_URL` lokal) |
| Production Build | `npm run build` | **4/4 paket & 28/28 rute Next.js berhasil dikompilasi** |
| End-to-End Smoke Test | `npm run smoke` | **Lolos** (build artifacts, guilt-free token guardrails, server `/health` UP) |
