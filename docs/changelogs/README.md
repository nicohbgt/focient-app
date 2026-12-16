# Arsip Changelog Detail — FoCient (Focus & Efficient)

Untuk ringkasan kronologis tingkat proyek, lihat [`CHANGELOG.md`](../../CHANGELOG.md) di root repositori. Direktori ini menyimpan catatan teknis rinci per tanggal/sprint beserta mekanisme perubahan, daftar berkas, dan bukti pengujian otomatis.

| Tanggal | Dokumen | Ringkasan Cakupan | Commit Referensi |
| :--- | :--- | :--- | :--- |
| **16 Des 2026** | [2026-12-16-best-time-resolver-quiet-hours.md](2026-12-16-best-time-resolver-quiet-hours.md) | Enkapsulasi resolver “Pilih Jam Terbaik” dengan jalur Quiet Hours terpisah; hasil runtime `07:00` masih perlu ditelusuri terhadap ekspektasi `05:30` | *(belum dikomit)* |
| **9 - 14 Des 2026** | [2026-12-14-targeted-audit-and-settings-refactor.md](2026-12-14-targeted-audit-and-settings-refactor.md) | Refaktor Workspace Settings, isolasi CI `test:web`, perbaikan sistem notifikasi & push, proteksi `00:00` Jam Tenang, toleransi penyelesaian `±15 menit`, isolasi bahasa di Settings, hapus tombol Back Login/Register, dan hapus satu hari untuk tugas berulang | `69b411d`, `4895878`, `1bda413` |
| **8 Des 2026 (Fitur & Fix)** | [2026-12-08-category-zones-overtime-and-ux-fixes.md](2026-12-08-category-zones-overtime-and-ux-fixes.md) | Mode kategori Jam Aktif vs Di Luar Jam Aktif, kapasitas meter lembur (>100%) di Dashboard/Sidebar/Setup, hapus kategori bawaan (min. 1), perbaikan badge Daftar Tugas, persistensi & durasi kustom Quick Add, zero em-dash UX | *(pending commit)* |
| **8 Des 2026 (Hotfix)** | [2026-12-08-production-auth-supabase-demo-hotfix.md](2026-12-08-production-auth-supabase-demo-hotfix.md) | Hotfix produksi: normalisasi Supabase PgBouncer, sinkronisasi skema idempoten read-first + cooldown, hardening seluruh rute `/api/auth/*` & PKCE callback, isolasi 100% Mode Demo/Guest dari sesi Google | `165ca56` |
| **8 Des 2026** | [2026-12-08-code-quality-refactoring.md](2026-12-08-code-quality-refactoring.md) | Refaktor penuh kualitas kode 7 kriteria: quality gate CI, dekomposisi UI & store, ekstraksi Server Services (DI), paket bersama `@focient/engine`, CSRF origin guard, `: any` **103 → 24**, empty `catch {}` **40 → 0**, real runtime HTTP/DI tests | `b53f157` |
| **7 Des 2026** | [2026-12-07-audit-remediation.md](2026-12-07-audit-remediation.md) | Remediasi menyeluruh audit 12 domain, patch `cross-spawn`, CI critical gate, verifikasi 377 tes & re-audit pasca-remediasi (**3.58 → 4.35 / 5**) | `930787c` |
| **6–7 Des 2026** | [2026-12-06-branding-and-docs-reorg.md](2026-12-06-branding-and-docs-reorg.md) | Standardisasi nama sistem `FoCient (Focus & Efficient)` lintas monorepo & reorganisasi total struktur dokumentasi | `5b3356c` |
| **4 Des 2026** | [2026-12-04-ux-darkmode-and-security.md](2026-12-04-ux-darkmode-and-security.md) | Penguatan keamanan P0/P1/P2, Mode Gelap bebas neon + tab *Referensi Tampilan*, `InfoTooltip` portal, penguatan scheduling engine, pemurnian UX writing | `ca51931`, `37b218c`, `48290b3`, `3b15f1e` |
| **3 Des 2026** | [2026-12-03-web-rework-and-top3.md](2026-12-03-web-rework-and-top3.md) | Rework Web (Onboarding Phase 2, TimePicker 24 Jam, persistensi Settings, Mobile PWA, Energy Auto-Scheduler, kuota ketat Top 3, pembersihan ikon dekoratif) | `15285cc`, `2fe02fe` |

## Konvensi Penamaan Changelog Baru
Setiap arsip sprint baru menggunakan pola:
```text
docs/changelogs/YYYY-MM-DD-<ringkasan-singkat>.md
```
Lalu ringkasannya ditambahkan pada bagian atas [`CHANGELOG.md`](../../CHANGELOG.md) di root dan tabel indeks di file ini.
