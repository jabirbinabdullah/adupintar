import { z } from 'zod'
import { CompetitionFormat, CompetitionType } from '@prisma/client'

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
export type CreateCompetitionInput = z.infer<typeof createCompetitionSchema>
