import type { Difficulty, QuestionType } from '@prisma/client'

const DEEPSEEK_ENDPOINT = 'https://api.deepseek.com/chat/completions'
const DEEPSEEK_MODEL = 'deepseek-chat'

// Dilempar saat DeepSeek mengembalikan HTTP non-OK (down, kuota habis, dll).
export class DeepSeekApiError extends Error {}

// Dilempar saat respons DeepSeek berhasil di-parse sebagai JSON tapi bentuknya
// tidak sesuai kontrak yang diminta (mis. "soal" bukan array).
export class AiFormatError extends Error {}

// Panggilan generik ke DeepSeek chat completion — dipakai bersama oleh semua
// fitur AI (generate soal admin, hint kuis, ringkasan performa mingguan).
// Selalu minta respons JSON (response_format json_object) supaya pemanggil
// bisa langsung JSON.parse tanpa strip markdown/prose.
async function callDeepSeek(params: {
  systemPrompt: string
  userPrompt: string
  temperature?: number
}): Promise<string> {
  const response = await fetch(DEEPSEEK_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: params.temperature ?? 0.7,
    }),
  })

  if (!response.ok) {
    const err = await response.json().catch(() => ({}))
    console.error('[deepseek]', err)
    throw new DeepSeekApiError('DeepSeek API error')
  }

  const data = (await response.json()) as {
    choices: Array<{ message: { content: string } }>
  }
  return data.choices[0]?.message?.content ?? ''
}

// ─── Generate soal (dipindah dari pages/api/admin/questions/generate.ts) ────

export type GeneratedQuestion = {
  content: string
  type: QuestionType
  options?: string[]
  correctAnswer: string
  explanation: string
  difficulty: Difficulty
  points: number
}

const GENERATE_SYSTEM_PROMPT =
  'Kamu adalah pembuat soal kuis profesional berbahasa Indonesia. Kembalikan HANYA JSON sesuai format yang diminta, tanpa teks lain.'

export async function generateQuestions(params: {
  topic: string
  categoryName: string
  difficulty: Difficulty
  type: QuestionType
  count: number
}): Promise<GeneratedQuestion[]> {
  const { topic, categoryName, difficulty, type, count } = params

  const typeLabel =
    type === 'MULTIPLE_CHOICE'
      ? 'pilihan ganda (4 opsi A-D)'
      : type === 'TRUE_FALSE'
        ? 'benar/salah'
        : 'isian singkat'
  const diffLabel = difficulty === 'EASY' ? 'mudah' : difficulty === 'MEDIUM' ? 'sedang' : 'sulit'

  const typeInstructions =
    type === 'MULTIPLE_CHOICE'
      ? `- Setiap soal harus memiliki tepat 4 pilihan jawaban (A, B, C, D)
- "correctAnswer" berisi huruf pilihan yang benar: "A", "B", "C", atau "D"`
      : type === 'TRUE_FALSE'
        ? `- Setiap soal adalah pernyataan yang bisa dinilai benar atau salah
- "correctAnswer" berisi "Benar" atau "Salah"`
        : `- Setiap soal dijawab dengan teks singkat (1-5 kata)
- "correctAnswer" berisi jawaban yang diterima`

  const userPrompt = `Buat ${count} soal kuis bertipe ${typeLabel} tentang topik: "${topic}".
Kategori: ${categoryName}. Tingkat kesulitan: ${diffLabel}.

${typeInstructions}

Kembalikan JSON dengan format berikut:
{
  "soal": [
    {
      "content": "teks soal di sini",
      ${type === 'MULTIPLE_CHOICE' ? '"options": ["Opsi A", "Opsi B", "Opsi C", "Opsi D"],' : ''}
      "correctAnswer": "${type === 'MULTIPLE_CHOICE' ? 'A/B/C/D' : type === 'TRUE_FALSE' ? 'Benar/Salah' : 'jawaban'}",
      "explanation": "penjelasan singkat mengapa jawaban ini benar",
      "points": ${difficulty === 'EASY' ? 1 : difficulty === 'MEDIUM' ? 2 : 3}
    }
  ]
}

Pastikan soal relevan, akurat secara faktual, menggunakan bahasa Indonesia yang baik, dan tidak ambigu.`

  const content = await callDeepSeek({ systemPrompt: GENERATE_SYSTEM_PROMPT, userPrompt })
  const parsed = JSON.parse(content) as { soal: Array<Record<string, unknown>> }
  const rawQuestions = parsed.soal

  if (!Array.isArray(rawQuestions)) {
    throw new AiFormatError('Format respons AI tidak valid')
  }

  return rawQuestions.map((q): GeneratedQuestion => {
    if (type === 'MULTIPLE_CHOICE') {
      const opts = q.options as string[]
      const answerLetter = String(q.correctAnswer).toUpperCase().trim()
      const idx = ['A', 'B', 'C', 'D'].indexOf(answerLetter)
      return {
        content: String(q.content),
        type,
        options: opts,
        correctAnswer: idx >= 0 ? String(idx) : '0',
        explanation: String(q.explanation ?? ''),
        difficulty,
        points: Number(q.points ?? 1),
      }
    }
    if (type === 'TRUE_FALSE') {
      const ans = String(q.correctAnswer).toLowerCase()
      return {
        content: String(q.content),
        type,
        options: ['Benar', 'Salah'],
        correctAnswer: ans === 'benar' || ans === 'true' ? '0' : '1',
        explanation: String(q.explanation ?? ''),
        difficulty,
        points: Number(q.points ?? 1),
      }
    }
    return {
      content: String(q.content),
      type,
      correctAnswer: String(q.correctAnswer ?? ''),
      explanation: String(q.explanation ?? ''),
      difficulty,
      points: Number(q.points ?? 1),
    }
  })
}

// ─── Hint kuis (Fase 8.2) ─────────────────────────────────────────────────────
// Dipanggil setelah user menjawab salah — bukan pengganti correctAnswer/
// explanation yang sudah ada, tapi pelengkap: bantu penalaran tanpa langsung
// membocorkan kunci jawaban secara verbatim.

const HINT_SYSTEM_PROMPT =
  'Kamu adalah tutor kuis yang membantu siswa belajar dari kesalahan, berbahasa Indonesia. Kembalikan HANYA JSON sesuai format yang diminta, tanpa teks lain.'

export async function generateHint(params: {
  questionContent: string
  wrongAnswerGiven: string
  difficulty: Difficulty
}): Promise<string> {
  const userPrompt = `Siswa menjawab soal berikut dengan SALAH:
"${params.questionContent}"

Jawaban siswa: "${params.wrongAnswerGiven}"
Tingkat kesulitan: ${params.difficulty}

Beri satu petunjuk singkat (maksimal 2 kalimat, bahasa Indonesia) yang membantu siswa memahami cara berpikir yang benar untuk soal ini. JANGAN sebutkan jawaban yang benar secara langsung — bantu penalaran, bukan kunci jawaban.

Kembalikan JSON: {"hint": "teks petunjuk di sini"}`

  const content = await callDeepSeek({
    systemPrompt: HINT_SYSTEM_PROMPT,
    userPrompt,
    temperature: 0.6,
  })
  const parsed = JSON.parse(content) as { hint?: unknown }
  return typeof parsed.hint === 'string' ? parsed.hint : ''
}

// ─── Ringkasan performa mingguan (Fase 8.2) ──────────────────────────────────

export type WeeklyStats = {
  displayName: string
  quizzesPlayed: number
  totalScore: number
  xpGained: number
  currentStreak: number
  weakestCategory: string | null
}

const WEEKLY_SUMMARY_SYSTEM_PROMPT =
  'Kamu adalah asisten belajar yang ramah dan memberi semangat, berbahasa Indonesia. Kembalikan HANYA JSON sesuai format yang diminta, tanpa teks lain.'

export async function generateWeeklySummary(stats: WeeklyStats): Promise<string> {
  const userPrompt = `Buat ringkasan performa mingguan untuk siswa bernama ${stats.displayName} berdasarkan data berikut:
- Kuis dimainkan minggu ini: ${stats.quizzesPlayed}
- Total skor: ${stats.totalScore}
- XP didapat: ${stats.xpGained}
- Streak saat ini: ${stats.currentStreak} hari
${stats.weakestCategory ? `- Kategori yang paling sering salah: ${stats.weakestCategory}` : ''}

Tulis 2-3 kalimat singkat, ramah, dan memotivasi merangkum performa minggu ini${
    stats.weakestCategory ? ' serta sarankan untuk latihan di kategori yang lemah' : ''
  }. Sapa dengan nama depan.

Kembalikan JSON: {"summary": "teks ringkasan di sini"}`

  const content = await callDeepSeek({
    systemPrompt: WEEKLY_SUMMARY_SYSTEM_PROMPT,
    userPrompt,
    temperature: 0.8,
  })
  const parsed = JSON.parse(content) as { summary?: unknown }
  return typeof parsed.summary === 'string' ? parsed.summary : ''
}
