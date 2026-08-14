const ONE_DAY_MS = 24 * 60 * 60 * 1000

// Tanggal "YYYY-MM-DD" di zona Asia/Jakarta (WIB, UTC+7, tanpa DST).
// Dipakai sebagai batas hari untuk streak & liga mingguan supaya konsisten
// dengan target pasar, bukan batas hari UTC server yang bisa salah geser
// untuk user yang main larut malam.
export function jakartaDateString(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d)
}

export function yesterdayJakartaDateString(d: Date = new Date()): string {
  return jakartaDateString(new Date(d.getTime() - ONE_DAY_MS))
}
