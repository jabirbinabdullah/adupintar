# Next.js + TypeScript Starter (untuk belajar)

Proyek ini adalah starter minimal untuk belajar React + Next.js + TypeScript, disiapkan untuk penggunaan bersama GitHub Copilot di VS Code.

## Cara pakai (singkat)
1. Clone/atau buat folder baru, lalu simpan file-file yang ada di repository ini.
2. Jalankan:
   - npm install
   - npm run dev
3. Buka http://localhost:3000

## Struktur singkat
- pages/ - halaman Next.js + API (pages/api/products)
- components/ - komponen React (ProductCard.tsx)
- styles/ - global CSS
- .vscode/ - rekomendasi extension & beberapa setting

## Tips memakai GitHub Copilot di proyek ini
- Saat membuat komponen baru, tulis komentar pendek atau signature fungsi lalu tunggu saran inline.
- Contoh prompt (gunakan di Copilot Chat atau komentar di file):
  - "Buatkan unit test Jest untuk components/ProductCard.tsx yang memeriksa render nama dan pemanggilan onBuy saat tombol diklik."
  - "Refactor ProductCard menjadi menggunakan CSS Module dan tambahkan prop `discount?: number` yang menampilkan harga diskon jika tersedia."
  - "Tulis API POST /api/checkout yang menerima array produk dan menghitung total, validasi input sederhana."

## Praktik keamanan & lisensi
- Jangan masukkan secrets ke dalam file kode (gunakan .env.local untuk env vars).
- Review saran Copilot sebelum commit — periksa lisensi/asal snippet jika salinan panjang muncul.

## Jika mau dikembangkan
- Tambahkan Tailwind CSS (saya bisa bantu konfigurasi).
- Tambahkan autentikasi (NextAuth.js) dan contoh protected page.
- Tambahkan database (Prisma + PostgreSQL) dan contoh CRUD.

Selamat belajar!