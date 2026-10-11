import type { NextApiResponse } from 'next'
import type { ZodSchema } from 'zod'
import type { ZodError } from 'zod'

// ── App Router version (Route Handlers) ──────────────────────────────────────
// Returns { success, data, errors } — caller decides what to do with it

type ValidateResult<T> =
  | { success: true; data: T; errors?: never }
  | { success: false; data?: never; errors: Record<string, string> }

export function validate<T>(schema: ZodSchema<T>, data: unknown): ValidateResult<T> {
  const result = schema.safeParse(data)
  if (!result.success) {
    return { success: false, errors: formatZodErrors(result.error) }
  }
  return { success: true, data: result.data }
}

// ── Pages Router version (API Routes) ────────────────────────────────────────
// Writes a 400 response directly and returns null — existing API routes unchanged

export function validateLegacy<T>(
  schema: ZodSchema<T>,
  data: unknown,
  res: NextApiResponse
): T | null {
  const result = schema.safeParse(data)
  if (!result.success) {
    res.status(400).json({ error: 'Validasi gagal', errors: formatZodErrors(result.error) })
    return null
  }
  return result.data
}

function formatZodErrors(error: ZodError): Record<string, string> {
  return Object.fromEntries(
    error.issues.map((issue) => [issue.path.join('.') || 'input', issue.message])
  )
}
