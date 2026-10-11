import type { Server as NetServer } from 'http'
import type { NextApiRequest, NextApiResponse } from 'next'
import { Server as ServerIO } from 'socket.io'
import { registerQuizSocketHandlers } from '@/lib/socketQuizHandlers'

export type NextApiResponseServerIO = NextApiResponse & {
  socket: {
    server: NetServer & { io: ServerIO }
  }
}

export const config = { api: { bodyParser: false } }

const ioHandler = (req: NextApiRequest, res: NextApiResponseServerIO) => {
  if (res.socket.server.io) {
    res.end()
    return
  }

  // eslint-disable-next-line no-console -- log startup satu kali, bukan debug log app
  console.log('[socket.io] initialising server…')
  const io = new ServerIO(res.socket.server as NetServer, {
    path: '/api/socket',
    addTrailingSlash: false,
  })
  res.socket.server.io = io

  registerQuizSocketHandlers(io)

  res.end()
}

export default ioHandler
