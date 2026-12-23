import { z } from 'zod'
import {
  CompetitionFormat,
  CompetitionType,
  AssessmentType,
  AntiCheatEventType,
} from '@prisma/client'

// --- Auth ---

export const registerSchema = z.object({
  name: z.string().min(2, 'Nama minimal 2 karakter').max(50, 'Nama maksimal 50 karakter'),
  email: z.string().email('Format email tidak valid'),
  password: z.string().min(8, 'Password minimal 8 karakter'),
})

export const loginSchema = z.object({
  email: z.string().email('Format email tidak valid'),
  password: z.string().min(1, 'Password tidak boleh kosong'),
})

// --- Team ---

export const createTeamSchema = z.object({
  name: z
    .string()
    .min(3, 'Nama tim minimal 3 karakter')
    .max(30, 'Nama tim maksimal 30 karakter')
    .regex(/^[a-zA-Z0-9 _-]+$/, 'Nama tim hanya boleh mengandung huruf, angka, spasi, _ atau -'),
})

export const createTeamFromKelasSchema = z.object({
  kelasId: z.string().min(1, 'Kelas wajib dipilih'),
  name: z
    .string()
    .min(3, 'Nama tim minimal 3 karakter')
    .max(30, 'Nama tim maksimal 30 karakter')
    .regex(/^[a-zA-Z0-9 _-]+$/, 'Nama tim hanya boleh mengandung huruf, angka, spasi, _ atau -')
    .optional(),
})

// --- Sekolah & Kelas ---

export const createSchoolSchema = z.object({
  name: z
    .string()
    .min(3, 'Nama sekolah minimal 3 karakter')
    .max(100, 'Nama sekolah maksimal 100 karakter'),
  npsn: z.string().max(20, 'NPSN maksimal 20 karakter').optional(),
  address: z.string().max(200, 'Alamat maksimal 200 karakter').optional(),
})

export const updateSchoolSchema = z.object({
  name: z
    .string()
    .min(3, 'Nama sekolah minimal 3 karakter')
    .max(100, 'Nama sekolah maksimal 100 karakter')
    .optional(),
  npsn: z.string().max(20, 'NPSN maksimal 20 karakter').optional().nullable(),
  address: z.string().max(200, 'Alamat maksimal 200 karakter').optional().nullable(),
})

export const createKelasSchema = z.object({
  name: z
    .string()
    .min(2, 'Nama kelas minimal 2 karakter')
    .max(30, 'Nama kelas maksimal 30 karakter'),
  nickname: z
    .string()
    .min(2, 'Julukan minimal 2 karakter')
    .max(40, 'Julukan maksimal 40 karakter')
    .optional(),
  gradeLevel: z
    .number()
    .int()
    .min(1, 'Tingkat kelas tidak valid')
    .max(12, 'Tingkat kelas tidak valid'),
  schoolId: z.string().min(1, 'Sekolah wajib dipilih'),
})

export const updateKelasSchema = z.object({
  name: z
    .string()
    .min(2, 'Nama kelas minimal 2 karakter')
    .max(30, 'Nama kelas maksimal 30 karakter')
    .optional(),
  nickname: z
    .string()
    .min(2, 'Julukan minimal 2 karakter')
    .max(40, 'Julukan maksimal 40 karakter')
    .optional()
    .nullable(),
  gradeLevel: z
    .number()
    .int()
    .min(1, 'Tingkat kelas tidak valid')
    .max(12, 'Tingkat kelas tidak valid')
    .optional(),
})

export const assignKelasStudentsSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1, 'Pilih minimal 1 siswa'),
  action: z.enum(['assign', 'unassign']).default('assign'),
})

// --- Competition ---

export const createCompetitionSchema = z.object({
  name: z
    .string()
    .min(3, 'Nama kompetisi minimal 3 karakter')
    .max(100, 'Nama kompetisi maksimal 100 karakter'),
  description: z.string().max(500, 'Deskripsi maksimal 500 karakter').optional(),
  type: z.nativeEnum(CompetitionType, { error: () => ({ message: 'Tipe kompetisi tidak valid' }) }),
  format: z.nativeEnum(CompetitionFormat, {
    error: () => ({ message: 'Format kompetisi tidak valid' }),
  }),
  quizId: z.string().optional(),
  timePerQuestion: z.number().int().min(10).max(120).optional(),
})

export const updateCompetitionSchema = z.object({
  name: z
    .string()
    .min(3, 'Nama kompetisi minimal 3 karakter')
    .max(100, 'Nama kompetisi maksimal 100 karakter')
    .optional(),
  description: z.string().max(500, 'Deskripsi maksimal 500 karakter').optional().nullable(),
  quizId: z.string().optional().nullable(),
  timePerQuestion: z.number().int().min(10).max(120).optional().nullable(),
})

export type UpdateCompetitionInput = z.infer<typeof updateCompetitionSchema>

// --- Asesmen / Ujian ---

const assessmentWindowRefine = <T extends { windowStart: Date; windowEnd: Date }>(
  schema: z.ZodType<T>
) =>
  schema.refine((data) => data.windowStart < data.windowEnd, {
    message: 'Waktu mulai jendela ujian harus sebelum waktu selesai',
    path: ['windowEnd'],
  })

export const createAssessmentSchema = assessmentWindowRefine(
  z.object({
    title: z.string().min(3, 'Judul minimal 3 karakter').max(150, 'Judul maksimal 150 karakter'),
    description: z.string().max(500, 'Deskripsi maksimal 500 karakter').optional(),
    type: z.nativeEnum(AssessmentType, { error: () => ({ message: 'Tipe ujian tidak valid' }) }),
    windowStart: z.coerce.date(),
    windowEnd: z.coerce.date(),
    durationMinutes: z
      .number()
      .int()
      .min(1, 'Durasi minimal 1 menit')
      .max(300, 'Durasi maksimal 300 menit'),
  })
)

export const updateAssessmentSchema = z.object({
  title: z
    .string()
    .min(3, 'Judul minimal 3 karakter')
    .max(150, 'Judul maksimal 150 karakter')
    .optional(),
  description: z.string().max(500, 'Deskripsi maksimal 500 karakter').optional().nullable(),
  type: z
    .nativeEnum(AssessmentType, { error: () => ({ message: 'Tipe ujian tidak valid' }) })
    .optional(),
  windowStart: z.coerce.date().optional(),
  windowEnd: z.coerce.date().optional(),
  durationMinutes: z
    .number()
    .int()
    .min(1, 'Durasi minimal 1 menit')
    .max(300, 'Durasi maksimal 300 menit')
    .optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  blockCopyPaste: z.boolean().optional(),
  detectTabSwitch: z.boolean().optional(),
})

export const assignAssessmentKelasSchema = z.object({
  kelasIds: z.array(z.string().min(1)).min(1, 'Pilih minimal 1 kelas'),
})

export const assignAssessmentQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        questionId: z.string().min(1),
        points: z.number().int().min(1).max(100).optional().nullable(),
      })
    )
    .min(1, 'Pilih minimal 1 soal'),
})

export const submitAnswerSchema = z.object({
  answer: z.string().min(1, 'Jawaban tidak boleh kosong').max(500, 'Jawaban maksimal 500 karakter'),
  timeSpent: z.number().positive().max(600).optional(),
})

// Simpan otomatis jawaban ujian. Berbeda dari submitAnswerSchema (kuis): string
// kosong diizinkan dan berarti "hapus jawaban" (siswa mengosongkan isian singkat).
export const saveAssessmentAnswerSchema = z.object({
  answer: z.string().max(500, 'Jawaban maksimal 500 karakter'),
})

export const MAX_GRADES_PER_REQUEST = 200

export const gradeShortAnswerSchema = z.object({
  grades: z
    .array(
      z.object({
        attemptId: z.string().min(1),
        pointsAwarded: z.number().int().min(0, 'Poin tidak boleh negatif'),
      })
    )
    .min(1, 'Pilih minimal 1 jawaban untuk dinilai')
    .max(MAX_GRADES_PER_REQUEST, `Maksimal ${MAX_GRADES_PER_REQUEST} jawaban per permintaan`)
    .refine((grades) => new Set(grades.map((g) => g.attemptId)).size === grades.length, {
      message: 'Satu attempt hanya boleh dinilai sekali per permintaan',
    }),
})

export const reportCheatEventsSchema = z.object({
  events: z
    .array(
      z.object({
        type: z.nativeEnum(AntiCheatEventType, {
          error: () => ({ message: 'Tipe event tidak valid' }),
        }),
        occurredAt: z.coerce.date(),
        meta: z.record(z.string(), z.unknown()).optional(),
      })
    )
    .min(1, 'Minimal 1 event')
    .max(50, 'Maksimal 50 event per batch'),
})

// --- Duel (Fase 8.5) ---

export const createDuelSchema = z.object({
  opponentId: z.string().min(1, 'Lawan tidak valid'),
  quizId: z.string().min(1, 'Kuis tidak valid'),
})

export type CreateDuelInput = z.infer<typeof createDuelSchema>

// --- Gamifikasi (Fase 8.1 slice 2) ---

export const streakWagerSchema = z.object({
  amount: z
    .number()
    .int()
    .min(5, 'Minimal pertaruhkan 5 XP')
    .max(200, 'Maksimal pertaruhkan 200 XP'),
})

export type StreakWagerInput = z.infer<typeof streakWagerSchema>

export const aiInsightsSchema = z.object({
  enabled: z.boolean(),
})

export type AiInsightsInput = z.infer<typeof aiInsightsSchema>

// --- Chat ---

export const sendChatMessageSchema = z.object({
  content: z
    .string()
    .min(1, 'Pesan tidak boleh kosong')
    .max(500, 'Pesan maksimal 500 karakter')
    .transform((s) => s.trim()),
})

export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>

// --- Route params ---

// Dipakai untuk req.query.id, req.query.stageId, dsb.
// String(req.query.x) selalu menghasilkan string, tapi bisa "undefined" — ini mencegahnya.
export const idParamSchema = z.object({
  id: z.string().min(1, 'ID tidak valid'),
})

// --- Dev ---

export const makeAdminSchema = z.object({
  email: z.string().email('Format email tidak valid'),
})

// Tipe TypeScript otomatis dari schema — tidak perlu definisikan ulang secara manual
export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type CreateTeamInput = z.infer<typeof createTeamSchema>
export type CreateTeamFromKelasInput = z.infer<typeof createTeamFromKelasSchema>
export type CreateSchoolInput = z.infer<typeof createSchoolSchema>
export type UpdateSchoolInput = z.infer<typeof updateSchoolSchema>
export type CreateKelasInput = z.infer<typeof createKelasSchema>
export type UpdateKelasInput = z.infer<typeof updateKelasSchema>
export type AssignKelasStudentsInput = z.infer<typeof assignKelasStudentsSchema>
export type CreateCompetitionInput = z.infer<typeof createCompetitionSchema>
export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>
export type UpdateAssessmentInput = z.infer<typeof updateAssessmentSchema>
export type AssignAssessmentKelasInput = z.infer<typeof assignAssessmentKelasSchema>
export type AssignAssessmentQuestionsInput = z.infer<typeof assignAssessmentQuestionsSchema>
export type SaveAssessmentAnswerInput = z.infer<typeof saveAssessmentAnswerSchema>
export type SubmitAnswerInput = z.infer<typeof submitAnswerSchema>
export type GradeShortAnswerInput = z.infer<typeof gradeShortAnswerSchema>
export type ReportCheatEventsInput = z.infer<typeof reportCheatEventsSchema>
