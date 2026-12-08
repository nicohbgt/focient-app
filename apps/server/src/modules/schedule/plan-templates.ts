import type { Task } from '@focient/database';

export interface PlanTaskDraft {
  title: string;
  categoryName: string;
  duration: number;
  energy: NonNullable<Task['energyLevel']>;
  notes: string;
}

export function buildMotivationDrafts(
  motivationType: string,
  categoryNames: string[],
  visualGoals?: string[]
): PlanTaskDraft[] {
  const c0 = categoryNames[0];
  const c1 = categoryNames[1];
  const c2 = categoryNames[2];

  let drafts: PlanTaskDraft[];

  if (motivationType === 'IDENTITY_DRIVEN') {
    drafts = [
      {
        title: 'Sesi Belajar & Penguasaan Keahlian Kunci',
        categoryName: c0 || 'Fokus Inti',
        duration: 90,
        energy: 'HIGH',
        notes: 'Blok fokus mendalam untuk meningkatkan kapabilitas diri tanpa distraksi.',
      },
      {
        title: 'Praktik Penerapan Eksplorasi Baru',
        categoryName: c1 || 'Pengembangan',
        duration: 60,
        energy: 'MEDIUM',
        notes: 'Eksperimen langsung untuk menguji pemahaman konsep baru.',
      },
      {
        title: 'Refleksi Harian & Jurnal Pembelajaran',
        categoryName: c2 || 'Refleksi',
        duration: 30,
        energy: 'LOW',
        notes: 'Mencatat insight penting dan evaluasi ritme fokus hari ini.',
      },
    ];
  } else if (motivationType === 'DISCIPLINE_DRIVEN') {
    drafts = [
      {
        title: 'Rutinitas Utama: Eksekusi Target Harian',
        categoryName: c0 || 'Fokus Inti',
        duration: 75,
        energy: 'HIGH',
        notes: 'Rutinitas pagi saat energi fokus Anda berada di puncak.',
      },
      {
        title: 'Pemrosesan Tugas Terstruktur',
        categoryName: c1 || 'Operasional',
        duration: 45,
        energy: 'MEDIUM',
        notes: 'Menyelesaikan blok kegiatan teratur secara konsisten.',
      },
      {
        title: 'Penutupan Hari & Tinjauan Jadwal Esok',
        categoryName: c2 || 'Administrasi',
        duration: 30,
        energy: 'LOW',
        notes: 'Menjaga kerapian rencana kerja sebelum beristirahat.',
      },
    ];
  } else if (motivationType === 'SOCIAL_DRIVEN') {
    drafts = [
      {
        title: 'Penyelesaian Hasil Kolaborasi Utama',
        categoryName: c0 || 'Proyek Tim',
        duration: 90,
        energy: 'HIGH',
        notes: 'Memastikan hasil kerja untuk rekan dan pemangku kepentingan tuntas tepat waktu.',
      },
      {
        title: 'Sinkronisasi & Koordinasi Tanggung Jawab',
        categoryName: c1 || 'Komunikasi',
        duration: 45,
        energy: 'MEDIUM',
        notes: 'Menyelaraskan ekspektasi kerja bersama.',
      },
      {
        title: 'Dokumentasi & Berbagi Progres',
        categoryName: c2 || 'Dokumentasi',
        duration: 30,
        energy: 'LOW',
        notes: 'Transparansi progres agar tim tetap selaras.',
      },
    ];
  } else {
    drafts = [
      {
        title: 'Selesaikan Target Utama Proyek',
        categoryName: c0 || 'Fokus Inti',
        duration: 90,
        energy: 'HIGH',
        notes: 'Mendorong pencapaian target terbesar yang berdampak langsung.',
      },
      {
        title: 'Tindak Lanjut Sasaran Antara',
        categoryName: c1 || 'Eksekusi',
        duration: 60,
        energy: 'MEDIUM',
        notes: 'Menjaga momentum perkembangan harian.',
      },
      {
        title: 'Evaluasi Capaian & Rekap Hasil',
        categoryName: c2 || 'Review',
        duration: 30,
        energy: 'LOW',
        notes: 'Mengukur kemajuan terhadap target mingguan.',
      },
    ];
  }

  if (visualGoals && Array.isArray(visualGoals) && visualGoals.length > 0) {
    drafts[0].title = `Fokus Target: ${visualGoals[0]}`;
    if (visualGoals.length > 1 && drafts[1]) {
      drafts[1].title = `Progres: ${visualGoals[1]}`;
    }
  }

  return drafts;
}
