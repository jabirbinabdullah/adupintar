import type { NextApiRequest, NextApiResponse } from 'next'

export type Question = {
  text: string
  options: string[]
  correctAnswer: number // index of the correct option
}

export type Quiz = {
  id: string
  title: string
  questions: Question[]
}

export const quizzes: Quiz[] = [
  {
    id: 'tech-quiz-1',
    title: 'Kuis Teknologi Dasar',
    questions: [
      {
        text: 'Apa kepanjangan dari CPU?',
        options: [
          'Central Processing Unit',
          'Computer Personal Unit',
          'Central Power Unit',
          'Core Processing Unit',
        ],
        correctAnswer: 0,
      },
      {
        text: 'Manakah di bawah ini yang merupakan bahasa pemrograman?',
        options: ['HTML', 'JPEG', 'Python', 'CSS'],
        correctAnswer: 2,
      },
      {
        text: 'Berapa bit dalam satu byte?',
        options: ['4', '8', '16', '32'],
        correctAnswer: 1,
      },
    ],
  },
  {
    id: 'science-quiz-1',
    title: 'Kuis Sains Umum',
    questions: [
      {
        text: 'Apa planet terdekat dengan Matahari?',
        options: ['Venus', 'Mars', 'Merkurius', 'Bumi'],
        correctAnswer: 2,
      },
      {
        text: 'Apa rumus kimia untuk air?',
        options: ['O2', 'H2O', 'CO2', 'NaCl'],
        correctAnswer: 1,
      },
    ],
  },
]

export default function handler(req: NextApiRequest, res: NextApiResponse<Quiz[]>) {
  res.status(200).json(quizzes)
}
