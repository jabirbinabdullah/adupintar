import prisma from '@/lib/prisma'

// Kategori dengan sample terlalu kecil di-skip supaya tidak menyesatkan
// (1x salah dari 1 soal = wrongRate 100% tapi tidak berarti secara statistik).
const MIN_SAMPLE_SIZE = 3
const MAX_RECOMMENDATIONS = 3

export type PracticeRecommendation = {
  categoryId: string
  categoryName: string
  icon: string
  color: string
  wrongCount: number
  totalCount: number
  wrongRate: number
}

// Rule-based (bukan AI) — agregasi QuestionAnswer per kategori soal, urutkan
// dari wrongRate tertinggi. Sesuai 8.2: "rule-based berbasis data QuestionAnswer
// yang sudah dikumpulkan, bukan full adaptive-testing engine (IRT) dari nol".
export async function getPracticeRecommendations(
  userId: string
): Promise<PracticeRecommendation[]> {
  const answers = await prisma.questionAnswer.findMany({
    where: { userId },
    select: {
      isCorrect: true,
      question: {
        select: {
          categoryId: true,
          category: { select: { name: true, icon: true, color: true } },
        },
      },
    },
  })

  const byCategory = new Map<
    string,
    { name: string; icon: string; color: string; wrong: number; total: number }
  >()

  for (const a of answers) {
    const catId = a.question.categoryId
    const entry = byCategory.get(catId) ?? {
      name: a.question.category.name,
      icon: a.question.category.icon,
      color: a.question.category.color,
      wrong: 0,
      total: 0,
    }
    entry.total += 1
    if (!a.isCorrect) entry.wrong += 1
    byCategory.set(catId, entry)
  }

  return Array.from(byCategory.entries())
    .map(([categoryId, v]) => ({
      categoryId,
      categoryName: v.name,
      icon: v.icon,
      color: v.color,
      wrongCount: v.wrong,
      totalCount: v.total,
      wrongRate: v.wrong / v.total,
    }))
    .filter((r) => r.totalCount >= MIN_SAMPLE_SIZE && r.wrongRate > 0)
    .sort((a, b) => b.wrongRate - a.wrongRate)
    .slice(0, MAX_RECOMMENDATIONS)
}
