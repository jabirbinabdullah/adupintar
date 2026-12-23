// @types/pdfkit belum mendeklarasikan opsi `headerRows` milik doc.table()
// (ada sejak pdfkit 0.17: baris header diulang saat tabel pindah halaman).
declare namespace PDFKit.Mixins {
  interface TableOptions {
    headerRows?: number
  }
}
