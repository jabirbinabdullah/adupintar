/**
 * Generate URL gambar hasil kompetisi menggunakan Cloudinary Text Overlay.
 * Tidak memerlukan upload — Cloudinary generate on-the-fly dari URL transformasi.
 *
 * Menggunakan "sample" sebagai base image jika belum ada asset khusus.
 * Di production, ganti BASE_PUBLIC_ID dengan asset background yang di-upload ke Cloudinary.
 */

const BASE_PUBLIC_ID = process.env.CLOUDINARY_OG_BASE_IMAGE ?? 'samples/landscapes/nature-mountains'
const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME

export function generateShareImageUrl(params: {
  competitionName: string
  winnerName: string
  score?: string
}): string | null {
  if (!CLOUD_NAME) return null

  const { competitionName, winnerName, score } = params

  const encode = (text: string) =>
    encodeURIComponent(text.slice(0, 40).replace(/,/g, ' '))

  const titleText = encode(competitionName)
  const winnerText = encode(`Pemenang: ${winnerName}`)
  const scoreText = score ? encode(`Skor: ${score}`) : null

  const layers = [
    // Overlay gelap agar teks terbaca
    `l_fetch:aHR0cHM6Ly9yZXMuY2xvdWRpbmFyeS5jb20vZGVtby9pbWFnZS91cGxvYWQvc2FtcGxlcw==`,
    `c_fill,w_1200,h_630,g_center`,
    `e_colorize,co_rgb:000000,o_50`,
    // Judul kompetisi
    `l_text:Arial_52_bold:${titleText},co_white,g_north,y_160`,
    // Nama pemenang
    `l_text:Arial_40:${winnerText},co_yellow,g_center,y_-40`,
    // Skor (opsional)
    ...(scoreText ? [`l_text:Arial_30:${scoreText},co_white,g_south,y_100`] : []),
    // Branding
    `l_text:Arial_24:Adu%20Pintar%20-%20Platform%20Kuis%20%26%20Kompetisi,co_rgb:cccccc,g_south,y_50`,
  ].join('/')

  return `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/${layers}/${BASE_PUBLIC_ID}`
}
