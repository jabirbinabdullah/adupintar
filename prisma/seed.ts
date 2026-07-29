/**
 * Seed data untuk simulasi & pengujian fitur secara lokal.
 * Menghapus data lama di tabel yang di-seed lalu membuat ulang dari nol
 * (dependency-safe order) — JANGAN dijalankan ke database production.
 *
 * Jalankan: npx prisma db seed
 */
import type { Prisma } from '@prisma/client'
import { fakerID_ID as faker } from '@faker-js/faker'
import { hash } from 'bcryptjs'
import prisma from '../lib/prisma'

const SEED_PASSWORD = 'Password123!'
const TOTAL_USERS = 120
const TOTAL_ADMINS = 8
const TOTAL_TEAMS = 30
const TOTAL_QUESTIONS = 240
const TOTAL_QUIZZES = 15
const TOTAL_COMPETITIONS = 36

function avatarUrl(seed: string): string {
  return `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(seed)}`
}

function posterUrl(seed: string): string {
  return `https://picsum.photos/seed/${encodeURIComponent(seed)}/800/400`
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function sample<T>(arr: readonly T[], n: number): T[] {
  return shuffle(arr).slice(0, Math.min(n, arr.length))
}

function shuffle<T>(arr: readonly T[]): T[] {
  const result = [...arr]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// faker.lorem selalu menghasilkan teks Latin (tidak terlokalisasi id_ID), jadi
// deskripsi & chat pakai template Indonesia sederhana dari modul yang memang
// terlokalisasi (word.noun/adjective/verb).
function idSentence(): string {
  const templates = [
    () => `Materi ini membahas ${faker.word.noun()} yang ${faker.word.adjective()} bagi peserta.`,
    () =>
      `Segmen ini dirancang untuk ${faker.word.verb()} pemahaman peserta secara ${faker.word.adjective()}.`,
    () =>
      `Cocok untuk peserta yang ingin ${faker.word.verb()} wawasan seputar ${faker.word.noun()}.`,
    () => `Pembahasan singkat mengenai ${faker.word.noun()} dan ${faker.word.noun()} terkait.`,
  ]
  return pick(templates)()
}

function idParagraph(sentenceCount = 2): string {
  return Array.from({ length: sentenceCount }, () => idSentence()).join(' ')
}

const CHAT_PHRASES = [
  'Semangat semuanya, siap-siap ya!',
  'Wah seru banget kompetisinya kali ini.',
  'Siapa yang siap jadi juara?',
  'Good luck buat semua peserta!',
  'Soal tadi lumayan menantang ya.',
  'Kapan babak selanjutnya dimulai?',
  'Selamat untuk yang menang!',
  'Skor sementara ketat banget nih.',
  'Yuk saling dukung, jangan lupa fair play.',
  'Deg-degan nunggu hasil babak ini.',
]

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

// ─── Reset ────────────────────────────────────────────────────────────────

async function resetDatabase() {
  console.log('Membersihkan data lama...')
  await prisma.match.deleteMany()
  await prisma.leagueStanding.deleteMany()
  await prisma.invitation.deleteMany()
  await prisma.chatMessage.deleteMany()
  await prisma.questionAnswer.deleteMany()
  await prisma.registration.deleteMany()
  await prisma.competition.deleteMany()
  await prisma.stageQuestion.deleteMany()
  await prisma.quizStage.deleteMany()
  await prisma.quiz.deleteMany()
  await prisma.question.deleteMany()
  await prisma.category.updateMany({ data: { parentId: null } })
  await prisma.category.deleteMany()
  await prisma.notification.deleteMany()
  await prisma.pushSubscription.deleteMany()
  await prisma.follow.deleteMany()
  await prisma.activityFeed.deleteMany()
  await prisma.quizResult.deleteMany()
  await prisma.account.deleteMany()
  await prisma.session.deleteMany()
  await prisma.verificationToken.deleteMany()
  await prisma.user.updateMany({ data: { teamId: null } })
  await prisma.team.deleteMany()
  await prisma.user.deleteMany()
}

// ─── Users ────────────────────────────────────────────────────────────────

async function seedUsers() {
  console.log('Membuat users...')
  const passwordHash = await hash(SEED_PASSWORD, 12)

  const users: Prisma.UserCreateManyInput[] = []

  // Admin tetap (dipakai untuk login manual saat testing)
  users.push({
    email: 'admin@test.com',
    name: 'Admin Test',
    password: passwordHash,
    role: 'ADMIN',
    avatarUrl: avatarUrl('admin@test.com'),
  })

  for (let i = 1; i < TOTAL_ADMINS; i++) {
    const name = faker.person.fullName()
    users.push({
      email: faker.internet
        .email({ firstName: name.split(' ')[0], provider: 'adupintar-test.dev' })
        .toLowerCase(),
      name,
      password: passwordHash,
      role: 'ADMIN',
      avatarUrl: avatarUrl(name + i),
    })
  }

  for (let i = 0; i < TOTAL_USERS - TOTAL_ADMINS; i++) {
    const name = faker.person.fullName()
    const banned = Math.random() < 0.04
    users.push({
      email: faker.internet
        .email({ firstName: name.split(' ')[0], provider: 'adupintar-test.dev' })
        .toLowerCase(),
      name,
      password: passwordHash,
      role: 'USER',
      avatarUrl: Math.random() < 0.7 ? avatarUrl(name + i) : null,
      banned,
    })
  }

  await prisma.user.createMany({ data: users, skipDuplicates: true })
  return prisma.user.findMany()
}

// ─── Teams ────────────────────────────────────────────────────────────────

const TEAM_PREFIXES = ['Tim', 'Squad', 'Klan', 'Grup']
const TEAM_WORDS = [
  'Garuda',
  'Elang',
  'Macan',
  'Komodo',
  'Rajawali',
  'Banteng',
  'Cendrawasih',
  'Harimau',
  'Merpati',
  'Singa',
  'Naga',
  'Phoenix',
  'Kilat',
  'Badai',
  'Petir',
  'Nusantara',
  'Cakrawala',
  'Cendekia',
  'Wirama',
  'Anugerah',
  'Perkasa',
  'Jaya',
]

async function seedTeams(users: { id: string; role: string }[]) {
  console.log('Membuat teams...')
  const pool = shuffle(users.filter((u) => u.role === 'USER'))
  const usedNames = new Set<string>()
  let cursor = 0
  let created = 0

  for (let i = 0; i < TOTAL_TEAMS; i++) {
    // butuh 1 leader + 2-4 anggota tambahan dari pool yang belum dipakai
    const memberCount = randomInt(2, 4)
    if (cursor + 1 + memberCount > pool.length) break

    let name = `${pick(TEAM_PREFIXES)} ${pick(TEAM_WORDS)}`
    while (usedNames.has(name))
      name = `${pick(TEAM_PREFIXES)} ${pick(TEAM_WORDS)} ${randomInt(1, 999)}`
    usedNames.add(name)

    const leader = pool[cursor]
    const members = pool.slice(cursor + 1, cursor + 1 + memberCount)
    cursor += 1 + memberCount

    const team = await prisma.team.create({
      data: {
        name,
        leaderId: leader.id,
        avatarUrl: Math.random() < 0.6 ? avatarUrl(name) : null,
      },
    })

    await prisma.user.updateMany({
      where: { id: { in: [leader.id, ...members.map((m) => m.id)] } },
      data: { teamId: team.id },
    })
    created++
  }

  console.log(`  ${created} teams dibuat`)
  return prisma.team.findMany()
}

// ─── Categories & Questions ─────────────────────────────────────────────

const CATEGORY_DEFS: { name: string; icon: string; color: string; children?: string[] }[] = [
  { name: 'Pengetahuan Umum', icon: '🌍', color: '#6366f1' },
  { name: 'Sejarah', icon: '🏛️', color: '#b45309' },
  { name: 'Sains', icon: '🔬', color: '#0891b2', children: ['Fisika', 'Kimia', 'Biologi'] },
  { name: 'Matematika', icon: '➗', color: '#7c3aed' },
  { name: 'Bahasa Indonesia', icon: '📖', color: '#dc2626' },
  { name: 'Bahasa Inggris', icon: '🇬🇧', color: '#2563eb' },
  { name: 'Geografi', icon: '🗺️', color: '#16a34a' },
  { name: 'Olahraga', icon: '⚽', color: '#ea580c' },
  { name: 'Teknologi', icon: '💻', color: '#0d9488' },
  { name: 'Seni & Budaya', icon: '🎭', color: '#db2777' },
  { name: 'Agama', icon: '🕌', color: '#059669' },
  { name: 'Ekonomi', icon: '💰', color: '#ca8a04' },
]

async function seedCategories() {
  console.log('Membuat categories...')
  const categories = []
  for (const def of CATEGORY_DEFS) {
    const parent = await prisma.category.create({
      data: {
        name: def.name,
        slug: faker.helpers.slugify(def.name).toLowerCase(),
        icon: def.icon,
        color: def.color,
        description: idSentence(),
      },
    })
    categories.push(parent)

    for (const childName of def.children ?? []) {
      const child = await prisma.category.create({
        data: {
          name: childName,
          slug: faker.helpers.slugify(childName).toLowerCase(),
          icon: def.icon,
          color: def.color,
          description: idSentence(),
          parentId: parent.id,
        },
      })
      categories.push(child)
    }
  }
  return categories
}

const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const
const QUESTION_TYPES = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER'] as const

// Template berbasis modul faker yang terlokalisasi id_ID (word, person, location,
// company) — faker.lorem tidak dipakai karena selalu menghasilkan teks Latin.
function buildMultipleChoice(categoryName: string) {
  const templates: Array<() => { content: string; options: string[]; correctIndex: number }> = [
    () => {
      const a = randomInt(2, 50)
      const b = randomInt(2, 50)
      const correct = a + b
      const wrongs = new Set<number>()
      while (wrongs.size < 3) {
        const candidate = correct + randomInt(1, 12) * (Math.random() < 0.5 ? -1 : 1)
        if (candidate !== correct && candidate >= 0) wrongs.add(candidate)
      }
      const options = shuffle([correct, ...wrongs])
      return {
        content: `Berapa hasil dari ${a} + ${b}?`,
        options: options.map(String),
        correctIndex: options.indexOf(correct),
      }
    },
    () => ({
      content: `Manakah kota berikut yang paling sering dikaitkan dengan topik "${categoryName}"?`,
      options: faker.helpers.uniqueArray(() => faker.location.city(), 4),
      correctIndex: randomInt(0, 3),
    }),
    () => ({
      content: `Siapa di antara tokoh berikut yang berkaitan dengan topik "${categoryName}"?`,
      options: faker.helpers.uniqueArray(() => faker.person.fullName(), 4),
      correctIndex: randomInt(0, 3),
    }),
    () => ({
      content: `Istilah mana yang paling tepat untuk kategori "${categoryName}"?`,
      options: faker.helpers.uniqueArray(() => faker.word.noun(), 4),
      correctIndex: randomInt(0, 3),
    }),
    () => ({
      content: `Organisasi atau lembaga mana yang relevan dengan topik "${categoryName}"?`,
      options: faker.helpers.uniqueArray(() => faker.company.name(), 4),
      correctIndex: randomInt(0, 3),
    }),
  ]
  return pick(templates)()
}

function buildTrueFalseStatement(categoryName: string): string {
  const templates = [
    () => `${faker.person.fullName()} dikenal sebagai tokoh penting dalam bidang ${categoryName}.`,
    () =>
      `Peristiwa ini terjadi pada tahun ${faker.date.past({ years: 50 }).getFullYear()}, terkait topik ${categoryName}.`,
    () =>
      `${faker.location.city()} merupakan salah satu tempat yang sering dibahas dalam materi ${categoryName}.`,
    () => `Istilah "${faker.word.noun()}" umum digunakan dalam konteks ${categoryName}.`,
  ]
  return pick(templates)()
}

function buildQuestionContent(type: (typeof QUESTION_TYPES)[number], categoryName: string) {
  if (type === 'TRUE_FALSE') {
    return {
      content: buildTrueFalseStatement(categoryName),
      options: ['Benar', 'Salah'],
      correctAnswer: String(randomInt(0, 1)),
    }
  }
  if (type === 'SHORT_ANSWER') {
    return {
      content: `Lengkapi: istilah yang berkaitan dengan topik "${categoryName}" ini adalah ____.`,
      options: null,
      correctAnswer: faker.word.noun(),
    }
  }
  const { content, options, correctIndex } = buildMultipleChoice(categoryName)
  return { content, options, correctAnswer: String(correctIndex) }
}

async function seedQuestions(categories: { id: string; name: string }[], adminIds: string[]) {
  console.log('Membuat questions...')
  const questions: Prisma.QuestionCreateManyInput[] = []

  for (let i = 0; i < TOTAL_QUESTIONS; i++) {
    const type = pick(QUESTION_TYPES)
    const category = pick(categories)
    const { content, options, correctAnswer } = buildQuestionContent(type, category.name)
    const timesAnswered = randomInt(0, 400)
    const timesCorrect = randomInt(0, timesAnswered)

    questions.push({
      content,
      type,
      options: options as Prisma.InputJsonValue,
      correctAnswer,
      explanation:
        Math.random() < 0.5 ? `Jawaban ini berkaitan dengan topik ${category.name}.` : null,
      difficulty: pick(DIFFICULTIES),
      points: pick([1, 1, 1, 2, 2, 3]),
      archived: Math.random() < 0.05,
      tags: faker.helpers.arrayElements(
        ['ujian', 'latihan', 'tka', 'osn', 'trivia', 'cepat-tepat'],
        { min: 0, max: 3 }
      ),
      timesAnswered,
      timesCorrect,
      categoryId: category.id,
      createdById: pick(adminIds),
    })
  }

  await prisma.question.createMany({ data: questions })
  return prisma.question.findMany()
}

// ─── Quizzes ─────────────────────────────────────────────────────────────

const STAGE_TYPES = ['WAJIB', 'REBUTAN', 'LEMPARAN', 'CHALLENGE'] as const

async function seedQuizzes(questions: { id: string }[], adminIds: string[]) {
  console.log('Membuat quizzes + stages...')
  const quizzes = []

  for (let i = 0; i < TOTAL_QUIZZES; i++) {
    const quiz = await prisma.quiz.create({
      data: {
        name: `Paket Soal ${faker.word.adjective({ length: { min: 4, max: 10 } })} #${i + 1}`,
        description: idSentence(),
        shuffleQuestions: Math.random() < 0.8,
        shuffleOptions: Math.random() < 0.8,
        createdById: pick(adminIds),
      },
    })

    const stageCount = randomInt(2, 3)
    for (let s = 0; s < stageCount; s++) {
      const stage = await prisma.quizStage.create({
        data: {
          name: `Babak ${s + 1}`,
          type: pick(STAGE_TYPES),
          order: s + 1,
          description: idSentence(),
          timePerQuestion: pick([15, 20, 30, 45]),
          pointsCorrect: pick([10, 20]),
          pointsWrong: pick([0, 0, -5]),
          pointsPass: pick([0, 5]),
          quizId: quiz.id,
        },
      })

      const stageQuestions = sample(questions, randomInt(6, 10))
      await prisma.stageQuestion.createMany({
        data: stageQuestions.map((q, idx) => ({
          stageId: stage.id,
          questionId: q.id,
          order: idx + 1,
        })),
      })
    }

    quizzes.push(quiz)
  }

  return quizzes
}

// ─── Competitions, Registrations, Matches, Standings ────────────────────

type RegLite = { id: string }

// Meniru algoritma pairing di pages/api/competitions/[id]/start.ts
function pairWithByes(regs: RegLite[]) {
  const shuffled = shuffle(regs)
  return shuffled.flatMap((reg, i) => {
    if (i % 2 !== 0) return []
    const opponent = shuffled[i + 1]
    return [{ p1: reg.id, p2: opponent?.id ?? null }]
  })
}

async function simulateSingleElimination(
  competitionId: string,
  registrations: RegLite[],
  targetStatus: 'IN_PROGRESS' | 'FINISHED'
) {
  let currentParticipants = registrations
  let round = 1
  // Untuk IN_PROGRESS: hentikan penyelesaian babak secara acak agar turnamen
  // benar-benar terlihat "sedang berjalan" (bukan langsung selesai semua).
  const stopAtRound =
    targetStatus === 'IN_PROGRESS'
      ? randomInt(1, Math.max(1, Math.ceil(Math.log2(registrations.length))))
      : Infinity

  while (currentParticipants.length > 1) {
    const pairs = pairWithByes(currentParticipants)
    const resolveThisRound = round < stopAtRound || targetStatus === 'FINISHED'

    const winners: string[] = []
    for (const pair of pairs) {
      if (!pair.p2) {
        // bye — otomatis menang tanpa lawan
        await prisma.match.create({
          data: {
            competitionId,
            round,
            participant1Id: pair.p1,
            participant2Id: null,
            winnerId: pair.p1,
            status: 'FINISHED',
          },
        })
        winners.push(pair.p1)
        continue
      }

      if (resolveThisRound) {
        const score1 = randomInt(0, 100)
        let score2 = randomInt(0, 100)
        if (score2 === score1) score2 += 1 // SE wajib ada pemenang
        const winnerId = score1 > score2 ? pair.p1 : pair.p2
        await prisma.match.create({
          data: {
            competitionId,
            round,
            participant1Id: pair.p1,
            participant2Id: pair.p2,
            score1,
            score2,
            winnerId,
            status: 'FINISHED',
            scheduledAt: faker.date.recent({ days: 30 }),
          },
        })
        winners.push(winnerId)
      } else {
        await prisma.match.create({
          data: {
            competitionId,
            round,
            participant1Id: pair.p1,
            participant2Id: pair.p2,
            status: 'PENDING',
            scheduledAt: Math.random() < 0.5 ? faker.date.soon({ days: 14 }) : null,
          },
        })
      }
    }

    if (!resolveThisRound) break // babak berikutnya belum dibuat, meniru advanceSingleEliminationBracket
    if (winners.length < 2) break // juara sudah didapat
    currentParticipants = winners.map((id) => ({ id }))
    round++
  }

  if (targetStatus === 'FINISHED') {
    await prisma.competition.update({ where: { id: competitionId }, data: { status: 'FINISHED' } })
  }
}

async function simulateRoundRobin(
  competitionId: string,
  registrations: RegLite[],
  targetStatus: 'IN_PROGRESS' | 'FINISHED'
) {
  await prisma.leagueStanding.createMany({
    data: registrations.map((r) => ({ competitionId, registrationId: r.id })),
  })

  const pairs: { p1: string; p2: string }[] = []
  registrations.forEach((reg, i) => {
    registrations.slice(i + 1).forEach((opp) => pairs.push({ p1: reg.id, p2: opp.id }))
  })

  const resolveFraction = targetStatus === 'FINISHED' ? 1 : 0.6

  for (const pair of pairs) {
    const shouldResolve = Math.random() < resolveFraction
    if (!shouldResolve) {
      await prisma.match.create({
        data: {
          competitionId,
          round: 1,
          participant1Id: pair.p1,
          participant2Id: pair.p2,
          status: 'PENDING',
          scheduledAt: Math.random() < 0.5 ? faker.date.soon({ days: 14 }) : null,
        },
      })
      continue
    }

    const isDraw = Math.random() < 0.15
    const score1 = randomInt(0, 100)
    const score2 = isDraw ? score1 : randomInt(0, 100)
    const winnerId = isDraw ? null : score1 > score2 ? pair.p1 : pair.p2

    await prisma.match.create({
      data: {
        competitionId,
        round: 1,
        participant1Id: pair.p1,
        participant2Id: pair.p2,
        score1,
        score2,
        winnerId,
        status: 'FINISHED',
        scheduledAt: faker.date.recent({ days: 30 }),
      },
    })

    if (winnerId === pair.p1) {
      await prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: pair.p1 },
        data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
      })
      await prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: pair.p2 },
        data: { losses: { increment: 1 }, played: { increment: 1 } },
      })
    } else if (winnerId === pair.p2) {
      await prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: pair.p2 },
        data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
      })
      await prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: pair.p1 },
        data: { losses: { increment: 1 }, played: { increment: 1 } },
      })
    } else {
      await prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: { in: [pair.p1, pair.p2] } },
        data: { draws: { increment: 1 }, points: { increment: 1 }, played: { increment: 1 } },
      })
    }
  }

  if (targetStatus === 'FINISHED') {
    await prisma.competition.update({ where: { id: competitionId }, data: { status: 'FINISHED' } })
  }
}

const COMPETITION_TOPICS = [
  'Cerdas Cermat',
  'Kompetisi Sains',
  'Battle Trivia',
  'Adu Cepat',
  'Olimpiade Mini',
  'Tantangan Pengetahuan',
  'Liga Kuis',
  'Turnamen Otak Atik',
  'Kejuaraan Antar Kampus',
  'Piala Cerdas',
]

async function seedCompetitions(
  users: { id: string; role: string }[],
  teams: { id: string }[],
  quizzes: { id: string }[]
) {
  console.log('Membuat competitions + registrations + matches...')
  const individualUsers = users.filter((u) => u.role === 'USER')
  const statuses = [
    'PENDING',
    'IN_PROGRESS',
    'IN_PROGRESS',
    'FINISHED',
    'FINISHED',
    'FINISHED',
  ] as const
  const formats = ['SINGLE_ELIMINATION', 'ROUND_ROBIN'] as const

  let createdCount = 0

  for (let i = 0; i < TOTAL_COMPETITIONS; i++) {
    const type = pick(['INDIVIDUAL', 'INDIVIDUAL', 'TEAM', 'QUIZ'] as const)
    const format = pick(formats)
    const status = pick(statuses)

    const competition = await prisma.competition.create({
      data: {
        name: `${pick(COMPETITION_TOPICS)} ${faker.date.past({ years: 1 }).getFullYear()} #${i + 1}`,
        description: idParagraph(3),
        posterUrl: Math.random() < 0.7 ? posterUrl(`comp-${i}`) : null,
        type,
        format,
        status: 'PENDING', // set ke status final di akhir setelah match dibuat
        timePerQuestion: pick([15, 20, 30]),
        quizId: type === 'QUIZ' ? pick(quizzes).id : null,
      },
    })

    // Registrasi peserta
    let registrations: RegLite[] = []
    if (type === 'TEAM') {
      const chosenTeams = sample(
        teams,
        format === 'SINGLE_ELIMINATION' ? pick([4, 8]) : randomInt(4, 6)
      )
      registrations = await Promise.all(
        chosenTeams.map((t) =>
          prisma.registration.create({ data: { competitionId: competition.id, teamId: t.id } })
        )
      )
    } else {
      const chosenUsers = sample(
        individualUsers,
        format === 'SINGLE_ELIMINATION' ? pick([4, 8, 16]) : randomInt(4, 8)
      )
      registrations = await Promise.all(
        chosenUsers.map((u) =>
          prisma.registration.create({ data: { competitionId: competition.id, userId: u.id } })
        )
      )
    }

    if (status !== 'PENDING' && registrations.length >= 2) {
      if (format === 'SINGLE_ELIMINATION') {
        await simulateSingleElimination(competition.id, registrations, status)
      } else {
        await simulateRoundRobin(competition.id, registrations, status)
      }
      if (status === 'IN_PROGRESS') {
        await prisma.competition.update({
          where: { id: competition.id },
          data: { status: 'IN_PROGRESS' },
        })
      }
      // simulateSingleElimination/simulateRoundRobin sudah set FINISHED sendiri jika perlu
    }

    // Chat untuk kompetisi yang sudah berjalan
    if (status !== 'PENDING') {
      const chatters = sample(individualUsers, randomInt(3, 8))
      for (const user of chatters) {
        const messageCount = randomInt(1, 3)
        for (let m = 0; m < messageCount; m++) {
          await prisma.chatMessage.create({
            data: {
              competitionId: competition.id,
              userId: user.id,
              content: pick(CHAT_PHRASES),
              deleted: Math.random() < 0.05,
            },
          })
        }
      }
    }

    // Undangan untuk sebagian kompetisi
    if (Math.random() < 0.3) {
      const inviter = pick(users.filter((u) => u.role === 'ADMIN'))
      const inviteCount = randomInt(1, 3)
      for (let n = 0; n < inviteCount; n++) {
        const status2 = pick(['PENDING', 'ACCEPTED', 'EXPIRED'] as const)
        await prisma.invitation.create({
          data: {
            email: faker.internet.email().toLowerCase(),
            status: status2,
            expiresAt:
              status2 === 'EXPIRED'
                ? faker.date.past({ years: 0.1 })
                : faker.date.soon({ days: 7 }),
            competitionId: competition.id,
            invitedById: inviter.id,
          },
        })
      }
    }

    createdCount++
  }

  console.log(`  ${createdCount} competitions dibuat`)
}

// ─── Notifications, Follow, ActivityFeed, QuizResult ────────────────────

async function seedSocialData(
  users: { id: string; role: string }[],
  quizzes: { id: string; name: string }[]
) {
  console.log('Membuat notifications, follows, activity feed, quiz results...')

  const notifTypes = ['COMPETITION_STARTED', 'MATCH_SCHEDULED', 'MATCH_FINISHED'] as const
  const notifications: Prisma.NotificationCreateManyInput[] = []
  for (const user of users) {
    const count = randomInt(0, 6)
    for (let i = 0; i < count; i++) {
      const type = pick(notifTypes)
      notifications.push({
        userId: user.id,
        type,
        message:
          type === 'COMPETITION_STARTED'
            ? `Kompetisi "${pick(COMPETITION_TOPICS)}" telah dimulai! Cek jadwal pertandinganmu.`
            : type === 'MATCH_SCHEDULED'
              ? 'Jadwal match kamu telah ditentukan.'
              : 'Match kamu telah selesai.',
        read: Math.random() < 0.5,
      })
    }
  }
  await prisma.notification.createMany({ data: notifications })

  const follows: Prisma.FollowCreateManyInput[] = []
  const seenPairs = new Set<string>()
  for (let i = 0; i < 150; i++) {
    const follower = pick(users)
    const following = pick(users)
    if (follower.id === following.id) continue
    const key = `${follower.id}:${following.id}`
    if (seenPairs.has(key)) continue
    seenPairs.add(key)
    follows.push({ followerId: follower.id, followingId: following.id })
  }
  await prisma.follow.createMany({ data: follows, skipDuplicates: true })

  const activities: Prisma.ActivityFeedCreateManyInput[] = []
  const activityTypes = ['JOINED_COMPETITION', 'WON_MATCH', 'QUIZ_PLAYED'] as const
  for (let i = 0; i < 100; i++) {
    const actor = pick(users)
    const type = pick(activityTypes)
    activities.push({
      actorId: actor.id,
      type,
      description:
        type === 'JOINED_COMPETITION'
          ? `Bergabung ke kompetisi "${pick(COMPETITION_TOPICS)}"`
          : type === 'WON_MATCH'
            ? 'Memenangkan match di kompetisi'
            : `Bermain kuis "${pick(quizzes).name}"`,
    })
  }
  await prisma.activityFeed.createMany({ data: activities })

  const quizResults: Prisma.QuizResultCreateManyInput[] = []
  for (let i = 0; i < 130; i++) {
    quizResults.push({
      quizId: pick(quizzes).id,
      userId: pick(users).id,
      score: randomInt(0, 500),
      playedAt: faker.date.recent({ days: 60 }),
    })
  }
  await prisma.quizResult.createMany({ data: quizResults })
}

// ─── Main ─────────────────────────────────────────────────────────────────

async function main() {
  const start = Date.now()
  await resetDatabase()

  const users = await seedUsers()
  const adminIds = users.filter((u) => u.role === 'ADMIN').map((u) => u.id)

  const teams = await seedTeams(users)
  const categories = await seedCategories()
  const questions = await seedQuestions(categories, adminIds)
  const quizzes = await seedQuizzes(questions, adminIds)
  await seedCompetitions(users, teams, quizzes)
  await seedSocialData(users, quizzes)

  const seconds = ((Date.now() - start) / 1000).toFixed(1)
  console.log(`\nSelesai dalam ${seconds}s.`)
  console.log(`Login test: email salah satu user di atas, password "${SEED_PASSWORD}"`)
  console.log(`Admin siap pakai: admin@test.com / ${SEED_PASSWORD}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
