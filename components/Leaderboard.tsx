import React from 'react'

type Player = { id: string; name: string }
type Scores = Record<string, number>

type Props = {
  scores: Scores
  players: Player[]
}

const Leaderboard = ({ scores, players }: Props) => {
  const sortedPlayers = Object.entries(scores)
    .sort(([, a], [, b]) => b - a)
    .map(([playerId, score], index) => ({
      rank: index + 1,
      name: players.find((p) => p.id === playerId)?.name ?? 'Unknown Player',
      score,
    }))

  return (
    <div className="w-full max-w-lg mx-auto mt-6 border border-gray-200 rounded-xl overflow-hidden bg-white shadow-sm">
      <h3 className="px-4 py-3 bg-gray-50 border-b border-gray-200 font-semibold text-gray-700">
        Leaderboard
      </h3>
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
          <tr>
            <th className="px-4 py-2 text-left">Rank</th>
            <th className="px-4 py-2 text-left">Nama</th>
            <th className="px-4 py-2 text-right">Skor</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {sortedPlayers.map(({ rank, name, score }) => (
            <tr key={name} className="hover:bg-gray-50">
              <td className="px-4 py-3 font-bold text-gray-400">#{rank}</td>
              <td className="px-4 py-3 font-medium text-gray-800">{name}</td>
              <td className="px-4 py-3 text-right font-semibold text-brand-600">{score}</td>
            </tr>
          ))}
          {sortedPlayers.length === 0 && (
            <tr>
              <td colSpan={3} className="px-4 py-6 text-center text-gray-400">
                Belum ada skor
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export default Leaderboard
