import type { RealtimeChannel } from '@supabase/supabase-js'

/** Channels still saying goodbye, by topic. */
const leaving = new Map<string, Promise<unknown>>()

/**
 * Removes a channel and remembers that it is on its way out. Until the server has answered, the client
 * hands the same dying channel to anyone who asks for its topic, and that screen would stay silent.
 */
export function closeChannel(
  db: { removeChannel: (channel: RealtimeChannel) => Promise<unknown> },
  channel: RealtimeChannel,
) {
  const done: Promise<unknown> = db
    .removeChannel(channel)
    .catch(() => {})
    .finally(() => {
      if (leaving.get(channel.topic) === done) leaving.delete(channel.topic)
    })
  leaving.set(channel.topic, done)
  return done
}

/** Resolves once a topic is free to be opened again. */
export const channelClosed = async (topic: string) => void (await leaving.get(`realtime:${topic}`))
