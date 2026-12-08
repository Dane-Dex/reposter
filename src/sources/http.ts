const USER_AGENT = 'reposter/0.1 (Telegram cross-poster)'

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    body?: string,
  ) {
    super(`HTTP ${status} for ${url}${body ? `: ${body.slice(0, 200)}` : ''}`)
    this.name = 'HttpError'
  }
}

export interface FetchOptions {
  method?: string
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
  userAgent?: string
}

async function request(url: string, options: FetchOptions = {}): Promise<Response> {
  const { method = 'GET', headers = {}, body, timeoutMs = 20_000, userAgent } = options
  const response = await fetch(url, {
    method,
    body,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'user-agent': userAgent ?? USER_AGENT,
      accept: '*/*',
      ...headers,
    },
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new HttpError(response.status, url, text)
  }
  return response
}

export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  const response = await request(url, options)
  return response.text()
}

export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const response = await request(url, options)
  return (await response.json()) as T
}

export function describeError(error: unknown): string {
  if (error instanceof HttpError) return `HTTP ${error.status}`
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'таймаут запроса'
    const cause = (error as { cause?: unknown }).cause
    if (cause instanceof Error && cause.message) {
      return `${error.message} (${cause.message})`
    }
    return error.message
  }
  return String(error)
}
