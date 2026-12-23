import { describe, it, expect, vi } from 'vitest'

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }))

import { sendInvitationEmail } from '@/lib/email'

describe('sendInvitationEmail', () => {
  it('meng-escape nama kompetisi dan pengundang di HTML', async () => {
    await sendInvitationEmail({
      to: 'penerima@test.dev',
      inviterName: '<b>Budi</b>',
      competitionName: '<a href="https://jahat.test">Verifikasi akun</a><!--',
      competitionType: 'QUIZ',
      token: 'tok',
    })
    const { html } = sendMail.mock.calls[0][0]
    expect(html).not.toContain('<a href="https://jahat.test">')
    expect(html).not.toContain('<b>Budi</b>')
    expect(html).not.toContain('<!--')
    expect(html).toContain('&lt;a href=&quot;https://jahat.test&quot;&gt;Verifikasi akun')
  })
})
