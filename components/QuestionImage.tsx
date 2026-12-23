// Gambar soal di layar kuis dan ujian live. Tingginya dibatasi supaya pilihan
// jawaban tidak terdorong keluar layar saat waktu berjalan.
export default function QuestionImage({ url }: { url?: string | null }) {
  if (!url) return null
  return (
    // key: elemen baru per gambar, supaya gambar soal sebelumnya tidak tertinggal
    // di layar selama gambar berikutnya dimuat.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={url}
      src={url}
      alt="Gambar soal"
      className="max-w-full max-h-64 mx-auto rounded-lg my-4"
    />
  )
}
