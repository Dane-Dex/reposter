import { describe, expect, it } from 'vitest'

import { parseFeed, stripHtml } from './rss.js'

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Example Blog</title>
    <item>
      <title>Первый пост</title>
      <link>https://example.com/1</link>
      <description>&lt;p&gt;Привет &amp;amp; мир&lt;/p&gt;</description>
      <pubDate>Mon, 08 Dec 2026 09:00:00 GMT</pubDate>
      <guid>https://example.com/1</guid>
      <enclosure url="https://example.com/a.jpg" type="image/jpeg"/>
    </item>
    <item>
      <title>Второй пост</title>
      <link>https://example.com/2</link>
      <description>Без картинки</description>
      <pubDate>Tue, 09 Dec 2026 10:00:00 GMT</pubDate>
      <guid>https://example.com/2</guid>
    </item>
  </channel>
</rss>`

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Feed</title>
  <entry>
    <title>Запись</title>
    <link rel="alternate" href="https://example.org/post"/>
    <id>tag:example.org,2026:1</id>
    <updated>2026-12-08T11:00:00Z</updated>
    <summary>Короткое описание</summary>
  </entry>
</feed>`

describe('parseFeed', () => {
  it('читает RSS 2.0', () => {
    const { title, posts } = parseFeed(RSS)
    expect(title).toBe('Example Blog')
    expect(posts).toHaveLength(2)

    const first = posts[0]
    expect(first?.externalId).toBe('https://example.com/1')
    expect(first?.url).toBe('https://example.com/1')
    expect(first?.title).toBe('Первый пост')
    expect(first?.text).toBe('Привет & мир')
    expect(first?.publishedAt).toBe('2026-12-08T09:00:00.000Z')
    expect(first?.media).toHaveLength(1)
    expect(first?.media[0]?.type).toBe('photo')
  })

  it('читает Atom', () => {
    const { title, posts } = parseFeed(ATOM)
    expect(title).toBe('Atom Feed')
    expect(posts).toHaveLength(1)
    expect(posts[0]?.url).toBe('https://example.org/post')
    expect(posts[0]?.externalId).toBe('tag:example.org,2026:1')
  })

  it('возвращает пустой результат на мусоре', () => {
    const { posts } = parseFeed('<html><body>нет ленты</body></html>')
    expect(posts).toEqual([])
  })
})

describe('stripHtml', () => {
  it('превращает разметку в текст', () => {
    expect(stripHtml('<p>Строка 1</p><p>Строка 2</p>')).toBe('Строка 1\nСтрока 2')
  })

  it('заменяет <br> переводом строки', () => {
    expect(stripHtml('a<br/>b')).toBe('a\nb')
  })

  it('раскрывает сущности', () => {
    expect(stripHtml('&lt;b&gt; &amp; &quot;кавычки&quot;')).toBe('<b> & "кавычки"')
  })
})
