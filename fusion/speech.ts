import { z } from 'zod'
import { locale } from './locale'

const auth = z.object({
  region: z.string().regex(/^[a-z0-9-]{4,40}$/),
  compartmentId: z.string().min(1),
  token: z.string().min(1),
})
export async function transcribe(
  getSession: () => Promise<unknown>,
  update: (text: string) => void,
  signal: AbortSignal,
) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
  let socket: WebSocket | undefined, context: AudioContext | undefined
  const stop = () => {
    stream.getTracks().forEach((t) => t.stop())
    if (context && context.state !== 'closed') void context.close()
    socket?.close()
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    signal.throwIfAborted()
    context = new AudioContext({ sampleRate: 16000 })
    await context.audioWorklet.addModule('/studio-pcm.js')
    const source = context.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(context, 'studio-pcm')
    const { region, token, compartmentId } = auth.parse(await getSession())
    signal.throwIfAborted()
    const ws = new WebSocket(
      'wss://realtime.aiservice.' +
        region +
        '.oci.oraclecloud.com/ws/transcribe/stream?encoding=audio/raw;rate=16000&languageCode=' +
        locale() +
        '&isAckEnabled=false',
    )
    socket = ws
    let committed = ''
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => ws.close(), 120000)
      ws.onopen = () => ws.send(JSON.stringify({ authenticationType: 'TOKEN', token, compartmentId }))
      ws.onclose = (e) => {
        clearTimeout(timeout)
        if (signal.aborted || e.wasClean) resolve()
        else reject(Error())
      }
      ws.onerror = () => reject(Error())
      ws.onmessage = ({ data }) => {
        try {
          const msg = JSON.parse(data)
          if (msg.event === 'ERROR') throw Error()
          if (msg.event === 'CONNECT') {
            node.port.onmessage = (e) => {
              if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 128000) ws.send(e.data)
            }
            source.connect(node)
            node.connect(node.context.destination)
          }
          if (msg.event === 'RESULT') {
            const current = msg.transcriptions?.[0]
            if (typeof current?.transcription === 'string') {
              const text = (committed + ' ' + current.transcription).trim().slice(-4000)
              if (current.isFinal) committed = text
              update(text)
            }
          }
        } catch {
          reject(Error())
        }
      }
    })
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
  }
}
