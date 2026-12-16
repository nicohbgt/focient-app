# Changelog Teknis: Resolver “Pilih Jam Terbaik” dan Quiet Hours (16 Desember 2026)

## Ringkasan

Penjadwalan slot pada `apps/web/src/lib/energy-scheduler.ts` mulai dipisahkan melalui kelas murni `BestTimeResolver`. Resolver memilih jalur pencarian berdasarkan `quietHourEnabled` dan validitas jam Quiet Hours, serta mempertimbangkan jam aktif, jendela bangun, buffer, waktu saat ini, dan tugas yang sudah terjadwal.

## Perubahan yang Dicatat

- **Jalur tanpa Quiet Hours:** tugas yang harus berada di jam aktif dicari di rentang kerja. Tugas yang boleh di luar jam aktif dicari pada rentang standar `07:00–21:00`.
- **Jalur dengan Quiet Hours:** rentang bangun dihitung dari jam Quiet Hours. Untuk `22:00–05:30`, pencarian luar jam aktif seharusnya dimulai pada `05:30`; pencarian jam aktif dibatasi pada irisan rentang kerja dan rentang bangun.
- **Validasi slot:** kursor hari ini memperhitungkan waktu saat ini dan buffer, waktu disejajarkan ke interval lima menit, dan durasi beserta buffer harus muat tanpa benturan sebelum akhir jendela.
- `findOptimalScheduleSlot()` mendelegasikan pencarian per tanggal ke resolver agar pemanggil saran slot yang sudah ada menggunakan logika baru.

## Status Verifikasi dan Catatan Lanjutan

Skenario yang diharapkan: `workHours = 09:00–15:00`, `quietHours = 22:00–05:30` aktif, tanggal besok, tugas kategori luar jam aktif, dan tidak ada benturan menghasilkan `05:30`.

Setelah implementasi dijalankan, hasil yang dilaporkan adalah `07:00`. Penelusuran menemukan bahwa penyimpanan Settings mengirim jam Quiet Hours tetapi tidak mengirim `quietHourEnabled`. Store sebelumnya hanya mengaktifkan flag secara optimistis; endpoint dapat mempertahankan nilai lama `false`. Setelah Settings dimuat ulang, flag `false` mengarahkan resolver ke jalur tanpa Quiet Hours, yang memakai awal standar `07:00` untuk tugas luar jam aktif.

Pembaruan lanjutan di `focient-store.tsx` kini menyertakan flag hasil derivasi dari rentang jam yang valid saat menyimpan Settings, sambil tetap menghormati nilai eksplisit. Perubahan ini telah diperiksa secara statis, tetapi skenario runtime `05:30` **belum dijalankan ulang** dan belum diverifikasi tuntas.

## Berkas Implementasi

- `apps/web/src/lib/energy-scheduler.ts`
- `apps/web/src/state/focient-store.tsx`

Tidak ada perubahan pada JSX/CSS, skema database, maupun endpoint API. Tes otomatis belum dijalankan.
