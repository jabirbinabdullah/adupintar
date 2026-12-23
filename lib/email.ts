import nodemailer from 'nodemailer'

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: false,
    auth: {
      user: process.env.SMTP_USER ?? '',
      pass: process.env.SMTP_PASS ?? '',
    },
  })
}

// Nama kompetisi & pengundang diisi user — tanpa escape, isinya bisa menyisipkan
// tautan palsu ke email resmi Adu Pintar.
const escapeHtml = (v: string) =>
  v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

export async function sendInvitationEmail({
  to,
  inviterName,
  competitionName,
  competitionType,
  token,
}: {
  to: string
  inviterName: string
  competitionName: string
  competitionType: string
  token: string
}) {
  const baseUrl = process.env.NEXTAUTH_URL ?? 'http://localhost:3002'
  const acceptUrl = `${baseUrl}/invite/${token}`

  const typeLabel: Record<string, string> = {
    INDIVIDUAL: 'Individu',
    TEAM: 'Tim',
    QUIZ: 'Kuis',
  }

  const transporter = createTransporter()

  await transporter.sendMail({
    from: `"Adu Pintar" <${process.env.SMTP_USER}>`,
    to,
    subject: `Undangan: Ikuti kompetisi "${competitionName}"`,
    html: `
<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Arial, sans-serif; background: #f4f4f5; margin: 0; padding: 24px;">
  <div style="max-width: 520px; margin: 0 auto; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.08);">
    <div style="background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 32px 24px; text-align: center;">
      <h1 style="color: #fff; margin: 0; font-size: 24px;">🏆 Adu Pintar</h1>
    </div>
    <div style="padding: 32px 24px;">
      <p style="color: #374151; font-size: 16px; margin: 0 0 16px;">Halo,</p>
      <p style="color: #374151; font-size: 16px; margin: 0 0 24px;">
        <strong>${escapeHtml(inviterName)}</strong> mengundang Anda untuk ikut kompetisi:
      </p>
      <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin-bottom: 28px;">
        <p style="margin: 0 0 8px; font-size: 20px; font-weight: bold; color: #111827;">${escapeHtml(competitionName)}</p>
        <p style="margin: 0; color: #6b7280; font-size: 14px;">Tipe: ${escapeHtml(typeLabel[competitionType] ?? competitionType)}</p>
      </div>
      <a href="${acceptUrl}"
         style="display: inline-block; background: #6366f1; color: #fff; text-decoration: none;
                padding: 14px 32px; border-radius: 8px; font-weight: bold; font-size: 16px;">
        Lihat &amp; Terima Undangan
      </a>
      <p style="color: #9ca3af; font-size: 13px; margin: 24px 0 0;">
        Undangan berlaku 7 hari. Jika Anda tidak merasa diundang, abaikan email ini.
      </p>
    </div>
  </div>
</body>
</html>`,
    text: `${inviterName} mengundang Anda ke kompetisi "${competitionName}".\n\nTerima undangan: ${acceptUrl}\n\nUndangan berlaku 7 hari.`,
  })
}
