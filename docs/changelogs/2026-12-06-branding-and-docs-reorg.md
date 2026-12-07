# Changelog — Standardisasi Nama Sistem & Reorganisasi Dokumentasi

**Tanggal:** 6–7 Desember 2026  
**Cakupan:** Seluruh Monorepo (`README.md`, `CHANGELOG.md`, `docs/**`, `package.json`, `apps/web`, `apps/server`, `apps/mobile`)

---

## 1. Standardisasi Nama Sistem: `FoCient (Focus & Efficient)`
Menyeragamkan penamaan resmi sistem menjadi **FoCient (Focus & Efficient)** (dengan nama singkat tetap `FoCient` pada judul tab browser, `short_name` PWA, dan label aplikasi mobile):
- `README.md` — judul utama diperbarui menjadi `# FoCient (Focus & Efficient)`.
- `package.json` — `description` diperbarui menjadi `"FoCient (Focus & Efficient)"`.
- `docs/architecture/system-specification.md` — header nama sistem menjadi `FoCient (Focus & Efficient)`.
- `docs/api/openapi.yaml` — judul dan deskripsi API menjadi `FoCient (Focus & Efficient) API Specification`.
- `apps/web/public/manifest.json` & `apps/web/test/pwa-notifications.test.ts` — `name` manifest PWA diseragamkan ke `"FoCient (Focus & Efficient)"`.
- `apps/web/src/screens/landing/LandingPageScreen.tsx` & `MarketingFooter.tsx` — teks footer diseragamkan dari `FoCient • Focus & Flow` ke `FoCient (Focus & Efficient)`.
- `apps/web/src/lib/email-service.ts` & `apps/server/src/modules/email/email.service.ts` — tanda tangan email diseragamkan menjadi `FoCient (Focus & Efficient)`.
- `apps/mobile/pubspec.yaml` — deskripsi aplikasi mobile diseragamkan ke `FoCient (Focus & Efficient) Mobile Client (Android & iOS)`.

---

## 2. Reorganisasi Dokumentasi Monorepo
Menata ulang seluruh file dokumentasi yang sebelumnya datar di `docs/` menjadi struktur modular berbasis domain:

| Path Lama | Path Baru | Tujuan |
| :--- | :--- | :--- |
| *(baru)* | `CHANGELOG.md` | Master changelog kronologis di root repositori |
| *(baru)* | `docs/README.md` | Portal indeks navigasi seluruh dokumentasi |
| `docs/spesifikasi-sistem-focient.md` | `docs/architecture/system-specification.md` | Spesifikasi sistem & inventaris lengkap (diperbarui ke tautan relatif portabel) |
| `docs/adr/*` | `docs/architecture/adr/*` + `README.md` | Pengelompokan seluruh 6 ADR di bawah domain arsitektur |
| `docs/openapi.yaml` | `docs/api/openapi.yaml` | Pemisahan kontrak API dari dokumen arsitektur/changelog |
| `docs/changelog-2026-12-03.md` | `docs/changelogs/2026-12-03-web-rework-and-top3.md` | Arsip changelog sprint 3 Desember 2026 |
| `docs/changelog-2026-12-04.md` | `docs/changelogs/2026-12-04-ux-darkmode-and-security.md` | Arsip changelog sprint 4 Desember 2026 |
| *(baru)* | `docs/changelogs/2026-12-06-branding-and-docs-reorg.md` | Arsip changelog sprint 6–7 Desember 2026 |
| `docs/audit-sistem-2026-12-03.md` | `docs/audits/2026-12-03-system-audit.md` + `README.md` | Pengelompokan laporan audit beserta matriks status resolusi pasca-hardening |
| `docs/runbooks/*` | `docs/runbooks/*` *(tetap)* | Panduan setup lokal dan deployment produksi |

### Perbaikan Tautan & Sinkronisasi Metadata
- Memperbarui seluruh tautan di `README.md` dari path rusak `file:///docs/...` menjadi path relatif GitHub standar (`docs/...`).
- Menyelaraskan informasi versi di `README.md` (Next.js `16.4`, jumlah uji otomatis terkini: **173 web tests**, **96 server tests**, **16 token tests**).
- Memperbarui tautan internal di `docs/architecture/system-specification.md` agar 100% relatif (tanpa path absolut lokal mesin).
