import type {
  CompetitionFormat,
  CompetitionStatus,
  CompetitionType,
  MatchStatus,
  Role,
} from '@prisma/client'

// Re-export Prisma enums untuk dipakai di seluruh project
export type { CompetitionFormat, CompetitionStatus, CompetitionType, MatchStatus, Role }

// Payload JWT yang disimpan di cookie
export interface JwtPayload {
  userId: string
  email: string
  role: Role
}

// Response standar API
export interface ApiResponse<T = unknown> {
  data?: T
  error?: string
}

// Socket.io events (quiz)
export interface QuizPlayer {
  id: string
  name: string
  score: number
}

export interface QuizQuestion {
  id: number
  question: string
  options: string[]
  answer: string
}

export interface QuizRoom {
  players: QuizPlayer[]
  currentQuestion: number
  isStarted: boolean
}
