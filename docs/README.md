# Pusat Dokumentasi FoCient (Focus & Efficient)

Selamat datang di direktori dokumentasi resmi monorepo **FoCient (Focus & Efficient)**. Seluruh dokumentasi teknis, spesifikasi sistem, kontrak API, riwayat perubahan, laporan audit, dan panduan operasional terorganisasi dalam 5 kategori berikut:

---

## Peta Direktori Dokumentasi

```text
├── README.md                                        # Ringkasan proyek, arsitektur singkat & quick start
├── CHANGELOG.md                                     # Master Changelog kronologis seluruh rilis
└── docs/
    ├── README.md                                    # Indeks navigasi ini
    ├── architecture/
    │   ├── system-specification.md                  # Spesifikasi Sistem & Inventaris Lengkap FoCient
    │   └── adr/                                     # 6 Architecture Decision Records (ADR-001 s.d. ADR-006)
    ├── api/
    │   └── openapi.yaml                             # Spesifikasi REST API OpenAPI 3.1
    ├── changelogs/
    │   ├── README.md                                # Indeks arsip changelog harian/sprint
    │   ├── 2026-12-03-web-rework-and-top3.md
    │   ├── 2026-12-04-ux-darkmode-and-security.md
    │   └── 2026-12-06-branding-and-docs-reorg.md
    ├── audits/
    │   ├── README.md                                # Indeks audit & matriks status resolusi
    │   └── 2026-12-03-system-audit.md
    └── runbooks/
        ├── local-setup.md                           # Panduan penyiapan lingkungan pengembangan lokal
        └── deployment.md                            # Panduan deployment produksi & Docker
```

---

## Navigasi Cepat

| Kategori | Dokumen | Deskripsi |
| :--- | :--- | :--- |
| **Arsitektur & Spesifikasi** | [Spesifikasi Sistem Lengkap](architecture/system-specification.md) | Inventaris menyeluruh stack, fitur web/PWA, 5 algoritma inti, 13 tabel database, 24 endpoint Web API, Express API, Mobile Flutter, keamanan, dan pengujian |
| | [Indeks ADR](architecture/adr/README.md) | 6 catatan keputusan arsitektur (*Monorepo*, *Guilt-Free Engine*, *Auth Security*, *Offline Drift*, *Calendar Scope*, *Timezone & DST*) |
| **Kontrak API** | [OpenAPI 3.1 Specification](api/openapi.yaml) | Skema lengkap endpoint REST API `@focient/server` |
| **Riwayat Perubahan** | [Master CHANGELOG.md](../CHANGELOG.md) | Ringkasan kronologis seluruh rilis dan perubahan utama proyek |
| | [Arsip Changelog Detail](changelogs/README.md) | Catatan teknis per sprint beserta daftar file, mekanisme, dan hasil uji |
| **Audit & Keamanan** | [Indeks Audit & Status Resolusi](audits/README.md) | Laporan audit sistem beserta pelacakan status penyelesaian temuan P0–P2 |
| **Operasional (Runbook)** | [Local Setup Runbook](runbooks/local-setup.md) | Langkah instalasi lokal, variabel environment, PostgreSQL/Redis, dan perintah dev |
| | [Production Deployment Runbook](runbooks/deployment.md) | Topologi produksi, Docker Compose, migrasi Prisma, dan checklist rilis |
