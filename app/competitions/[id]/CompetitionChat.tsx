'use client'

import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { io } from 'socket.io-client'
import Avatar from '@/components/Avatar'

type ChatUser = { id: string; name: string; avatarUrl: string | null }
type Message = {
  id: string
  content: string
  createdAt: string
  userId: string
  user: ChatUser
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}

export default function CompetitionChat({ competitionId }: { competitionId: string }) {
  const { data: session } = useSession()
  const isAdmin = session?.user?.role === 'ADMIN'

  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  // Muat pesan awal
  useEffect(() => {
    fetch(`/api/competitions/${competitionId}/chat`)
      .then((r) => r.json())
      .then((d) => setMessages(d.data ?? []))
  }, [competitionId])

  // Socket — terima pesan baru dan notif hapus
  useEffect(() => {
    const socket = io({ path: '/api/socket' })
    socket.emit('join-comp', competitionId)

    socket.on('chat-message', (msg: Message) => {
      setMessages((prev) => [...prev, msg])
    })

    socket.on('chat-deleted', (id: string) => {
      setMessages((prev) => prev.filter((m) => m.id !== id))
    })

    return () => {
      socket.emit('leave-comp', competitionId)
      socket.disconnect()
    }
  }, [competitionId])

  // Auto-scroll ke bawah saat pesan baru masuk
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    const content = input.trim()
    if (!content || sending || !session) return
    setSending(true)
    setInput('')
    await fetch(`/api/competitions/${competitionId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    })
    setSending(false)
  }

  const handleDelete = async (id: string) => {
    await fetch(`/api/competitions/${competitionId}/chat/${id}`, { method: 'DELETE' })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-2xl flex flex-col h-[420px]">
      <div className="px-4 py-3 border-b border-gray-100 flex-shrink-0">
        <h3 className="text-sm font-semibold text-gray-700">Chat Kompetisi</h3>
      </div>

      {/* Daftar pesan */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 && (
          <p className="text-xs text-gray-400 text-center mt-8">
            Belum ada pesan. Mulai percakapan!
          </p>
        )}
        {messages.map((m) => {
          const isOwn = m.userId === session?.user?.id
          return (
            <div key={m.id} className={`flex items-start gap-2 ${isOwn ? 'flex-row-reverse' : ''}`}>
              <Avatar name={m.user.name} url={m.user.avatarUrl} size={28} />
              <div
                className={`max-w-[70%] group ${isOwn ? 'items-end' : 'items-start'} flex flex-col`}
              >
                {!isOwn && (
                  <span className="text-[10px] text-gray-400 mb-0.5 ml-1">{m.user.name}</span>
                )}
                <div
                  className={`relative px-3 py-2 rounded-2xl text-sm ${
                    isOwn
                      ? 'bg-brand-600 text-white rounded-tr-sm'
                      : 'bg-gray-100 text-gray-800 rounded-tl-sm'
                  }`}
                >
                  {m.content}
                  {isAdmin && !isOwn && (
                    <button
                      onClick={() => handleDelete(m.id)}
                      className="absolute -top-2 -right-2 hidden group-hover:flex w-5 h-5 bg-red-500 text-white rounded-full items-center justify-center text-xs leading-none"
                      title="Hapus pesan"
                    >
                      ×
                    </button>
                  )}
                </div>
                <span className="text-[10px] text-gray-400 mt-0.5 mx-1">
                  {timeLabel(m.createdAt)}
                </span>
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      {session ? (
        <div className="px-3 py-2 border-t border-gray-100 flex gap-2 flex-shrink-0">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
            maxLength={500}
            placeholder="Tulis pesan..."
            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || sending}
            className="px-3 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors"
          >
            Kirim
          </button>
        </div>
      ) : (
        <p className="px-4 py-3 text-xs text-gray-400 border-t border-gray-100 text-center">
          Login untuk ikut chat.
        </p>
      )}
    </div>
  )
}
