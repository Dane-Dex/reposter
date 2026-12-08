import type { Api } from 'grammy'
import type { InputMediaPhoto } from 'grammy/types'

import type { RawPost } from '../model/types.js'
import { buildMessage, withMediaLink } from './format.js'

const CAPTION_LIMIT = 1024
const MESSAGE_LIMIT = 4096

async function sendText(api: Api, chatId: string, post: RawPost, fallbackNote?: string): Promise<number> {
  const text = buildMessage(post, MESSAGE_LIMIT)
  const message = await api.sendMessage(chatId, fallbackNote ? `${text}\n\n${fallbackNote}` : text, {
    parse_mode: 'HTML',
  })
  return message.message_id
}

/**
 * Sends a post with all media Telegram can fetch by URL. If a photo or video
 * URL is unreachable, falls back to text plus a link so nothing is lost.
 */
export async function publishPost(api: Api, chatId: string, post: RawPost): Promise<number> {
  const photos = post.media.filter((item) => item.type === 'photo').slice(0, 10)
  const videos = post.media.filter((item) => item.type === 'video')
  const gifs = post.media.filter((item) => item.type === 'gif')
  const caption = () => buildMessage(post, CAPTION_LIMIT)

  try {
    if (photos.length >= 2) {
      const [first] = photos
      const media: InputMediaPhoto[] = photos.map((item, index) => ({
        type: 'photo',
        media: item.url,
        ...(index === 0 && first ? { caption: caption(), parse_mode: 'HTML' } : {}),
      }))
      const messages = await api.sendMediaGroup(chatId, media)
      const [message] = messages
      if (message) return message.message_id
    }

    const [singlePhoto] = photos
    if (photos.length === 1 && singlePhoto) {
      const message = await api.sendPhoto(chatId, singlePhoto.url, {
        caption: caption(),
        parse_mode: 'HTML',
      })
      return message.message_id
    }

    const [video] = videos
    if (video) {
      const message = await api.sendVideo(chatId, video.url, {
        caption: caption(),
        parse_mode: 'HTML',
        supports_streaming: true,
      })
      return message.message_id
    }

    const [gif] = gifs
    if (gif) {
      const message = await api.sendAnimation(chatId, gif.url, {
        caption: caption(),
        parse_mode: 'HTML',
      })
      return message.message_id
    }
  } catch {
    return sendText(api, chatId, withMediaLink(post))
  }

  return sendText(api, chatId, post)
}
