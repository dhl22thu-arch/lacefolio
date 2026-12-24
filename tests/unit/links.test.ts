import { describe, expect, it } from 'vitest'
import { shopLinkMessage } from '@/domain/form'
import { normalizeUrl, readShopLink, safeHttpUrl, shopDestination, toShopUrl } from '@/domain/links'

/** Invented addresses in the formats that shops and sharing messages use. */

const link = (url: string) => ({ kind: 'LINK', url })

describe('product link', () => {
  it('extracts a link from copied share text and refuses other protocols', () => {
    expect(normalizeUrl('')).toBe('')
    expect(normalizeUrl('「裙子」https://example.com/item?id=1 点击链接直接打开')).toBe('https://example.com/item?id=1')
    expect(normalizeUrl('http://example.com/abc，复制本条信息')).toBe('http://example.com/abc')
    expect(normalizeUrl('example.com/a')).toBe('https://example.com/a')
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('data:text/html,hi')).toBeNull()
    expect(normalizeUrl('只是文字')).toBeNull()
  })
})

describe('shop link', () => {
  it('is optional', () => {
    expect(readShopLink('')).toEqual({ kind: 'EMPTY' })
    expect(readShopLink(' \n\u3000\u200B')).toEqual({ kind: 'EMPTY' })
    expect(shopLinkMessage('')).toBeNull()
  })

  it.each([
    ['brand website', 'https://www.example.com/', 'https://www.example.com/'],
    ['without encryption', 'http://shop.example.co.jp/lolita', 'http://shop.example.co.jp/lolita'],
    ['Taobao shop', 'https://shop123456789.taobao.com/?spm=a1z10.1-c.0.0', 'https://shop123456789.taobao.com/?spm=a1z10.1-c.0.0'],
    ['Taobao for other countries', 'https://shop123.world.taobao.com', 'https://shop123.world.taobao.com/'],
    ['Tmall shop', 'https://example.tmall.com/shop/view_shop.htm', 'https://example.tmall.com/shop/view_shop.htm'],
    ['short sharing address', 'https://m.tb.cn/h.5AbCdEf?tk=XyZ12345678', 'https://m.tb.cn/h.5AbCdEf?tk=XyZ12345678'],
    ['spaces around it', '  https://m.tb.cn/h.5AbCdEf \n', 'https://m.tb.cn/h.5AbCdEf'],
    ['bare domain', 'shop123.taobao.com', 'https://shop123.taobao.com/'],
    ['bare domain with a path', 'www.example.com/shop?a=1', 'https://www.example.com/shop?a=1'],
    ['capital letters', 'HTTPS://Shop123.TaoBao.com/ABC', 'https://shop123.taobao.com/ABC'],
    ['port', 'https://shop.example.com:8443/', 'https://shop.example.com:8443/'],
    ['another address inside', 'https://example.com/go?to=https://shop.example.com/a', 'https://example.com/go?to=https://shop.example.com/a'],
    ['unusual ending, on its own', 'https://example.com/shop/hello!', 'https://example.com/shop/hello!'],
    ['balanced brackets', '看 https://example.com/dress_(blue) 这家', 'https://example.com/dress_(blue)'],
    ['Chinese path', 'https://example.com/店铺/雾月', 'https://example.com/%E5%BA%97%E9%93%BA/%E9%9B%BE%E6%9C%88'],
    ['Chinese domain', 'https://www.雾月.com/', 'https://www.xn--7ovo18h.com/'],
    ['mixed domain', 'https://www.lo裙.com', 'https://www.xn--lo-6q9f.com/'],
    ['accented domain', 'https://www.münchen-kleid.de/shop', 'https://www.xn--mnchen-kleid-dlb.de/shop'],
  ])('accepts an address: %s', (_, input, expected) => {
    expect(readShopLink(input)).toEqual(link(expected))
    expect(shopLinkMessage(input)).toBeNull()
    // Saving the result again changes nothing.
    expect(readShopLink(expected)).toEqual(link(expected))
  })

  it.each([
    ['【淘宝】https://m.tb.cn/h.5AbCdEf?tk=XyZ12345678 CZ0001 「雾月洋装原创设计 蔷薇园JSK」\n点击链接直接打开 或者 淘宝搜索直接打开', 'https://m.tb.cn/h.5AbCdEf?tk=XyZ12345678'],
    ['【淘宝】7天无理由退货 https://e.tb.cn/h.TxYz?tk=AbC HU006 「快来看看这家店铺」', 'https://e.tb.cn/h.TxYz?tk=AbC'],
    ['【淘宝】\nhttps://m.tb.cn/h.5AbCdEf\nCZ0001「雾月洋装」', 'https://m.tb.cn/h.5AbCdEf'],
    // A single-line field removes line breaks, which joins the address with the text after it.
    ['【淘宝】https://m.tb.cn/h.5AbCdEf点击链接直接打开', 'https://m.tb.cn/h.5AbCdEf'],
    ['https://shop123.taobao.com超好看', 'https://shop123.taobao.com/'],
    ['https://shop123.taobao.com/超好看', 'https://shop123.taobao.com/'],
    ['https://example.com/shopこのお店', 'https://example.com/shop'],
    ['店铺（https://shop123.taobao.com/）很好', 'https://shop123.taobao.com/'],
    ['店铺(https://example.com/a)很好', 'https://example.com/a'],
    ['[雾月](https://example.com/a)', 'https://example.com/a'],
    ['“https://example.com/a”，推荐！', 'https://example.com/a'],
    ['Look: https://example.com/a. Nice!', 'https://example.com/a'],
    ['https://example.com/a，复制本条信息', 'https://example.com/a'],
    ['https://example.com/a✨快来', 'https://example.com/a'],
    ['\u200Bhttps://m.tb\u200B.cn/h.5AbCdEf\u200B点击', 'https://m.tb.cn/h.5AbCdEf'],
    ['https://m.tb.cn/h.5AbCdEf 再看 https://m.tb.cn/h.5AbCdEf', 'https://m.tb.cn/h.5AbCdEf'],
    ['https://m.tb.cn/h.5AbCdEf 复制 javascript:alert(1)', 'https://m.tb.cn/h.5AbCdEf'],
  ])('finds the address in %j', (input, expected) => {
    expect(readShopLink(input)).toEqual(link(expected))
  })

  it('leaves the choice to the user when there are several addresses', () => {
    const [first, second] = ['https://m.tb.cn/h.First?tk=1', 'https://shop123.taobao.com/']
    for (const text of [
      `店铺 ${second} 裙子 ${first}`,
      `${second}\n${first}`,
      // A second paste into the same field.
      `${second}${first}`,
      `店铺${second}超好看${first}点击`,
      `${second}，${first}；${second}`,
    ]) {
      expect(readShopLink(text)).toEqual({ kind: 'CHOICE', urls: [second, first] })
    }
    expect(readShopLink(`${first}${second}`)).toEqual({ kind: 'CHOICE', urls: [first, second] })
    expect(shopLinkMessage(`${first} ${second}`)).toBe('找到多个网址，请选择其中一个')
  })

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(document.cookie)',
    'java\nscript:alert(1)',
    'java\u200Bscript:alert(1)',
    '\u0001javascript:alert(1)',
    'javascript:location="https://shop123.taobao.com/"',
    'data:text/html,<script>alert(1)</script>',
    'data:text/html,https://shop123.taobao.com/',
    'file:///C:/Users/',
    'blob:https://example.com/1',
    'vbscript:msgbox(1)',
  ])('refuses the unsafe address %j', (input) => {
    expect(readShopLink(input)).toEqual({ kind: 'UNSAFE' })
    expect(shopLinkMessage(input)).toContain('安全')
    expect(toShopUrl(input)).toBeNull()
  })

  it.each([
    '雾月洋装',
    'shop',
    'someone@example.com',
    'https://',
    'https://localhost/',
    'https://shop/',
    'https://192.168.1.1/',
    'https://[::1]/',
    'https:\\\\example.com',
    'taobao://shop.m.taobao.com/shop',
    'ftp://example.com/',
    'https://taobao.com@example.com/',
    'https://user:secret@example.com/',
    '复制这段描述￥AbCd1234￥后打开手机淘宝',
  ])('explains what is wrong with %j', (input) => {
    expect(readShopLink(input)).toEqual({ kind: 'INVALID' })
    expect(shopLinkMessage(input)).toBe('没有找到有效网址，请粘贴以 https:// 开头的链接')
  })

  it('accepts long addresses up to the limit', () => {
    const url = (length: number) => 'https://shop123.taobao.com/?a='.padEnd(length, 'x')
    expect(shopLinkMessage(url(2000))).toBeNull()
    expect(shopLinkMessage(url(2001))).toBe('链接太长了')
    expect(readShopLink(`【淘宝】${url(1500)} 点击`)).toEqual(link(url(1500)))
  })

  it('names the platform by its host only', () => {
    const expected = {
      'https://shop123.taobao.com/': 'TAOBAO',
      'http://taobao.com/': 'TAOBAO',
      'https://shop123.taobao.com./': 'TAOBAO',
      'https://m.tb.cn/h.5AbCdEf': 'TAOBAO',
      'https://e.tb.cn/h.5AbCdEf': 'TAOBAO',
      'https://example.tmall.com/': 'TMALL',
      'https://detail.tmall.hk/': 'TMALL',
      'https://www.example.com/taobao.com': 'WEBSITE',
      'https://www.example.com/?from=https://shop123.taobao.com/': 'WEBSITE',
      'https://taobao.com.example.com/': 'WEBSITE',
      'https://mytaobao.com/': 'WEBSITE',
      'https://taobao.example.com/': 'WEBSITE',
      'https://nottmall.com/': 'WEBSITE',
      'https://xtb.cn/': 'WEBSITE',
    }
    for (const [url, destination] of Object.entries(expected)) expect([url, shopDestination(url)]).toEqual([url, destination])
  })

  it('never returns anything but complete http(s) addresses, whatever is pasted', () => {
    const parts = [
      'https://', 'http://', 'https:', '//', 'm.tb.cn', 'shop1.taobao.com', 'example.com', '雾月.com', '/h.Ab', '/a/../b', '?tk=1&x=', '#',
      '点击', 'です', '「', '」', '，', '。', '.', ',', '(', ')', '[', ']', '!', ' ', '\n', '\u200B', '✨', '@', ':', '8443', '%E5', '%', '\\', '|', '"', "'",
      'javascript:', 'data:', 'alert(1)', 'ü', 'x', '1',
    ]
    // A fixed sequence of pseudo-random numbers, so that a failure can be repeated.
    let seed = 20261224
    const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit
    const seen = { LINK: 0, CHOICE: 0, UNSAFE: 0, INVALID: 0, EMPTY: 0 }
    for (let round = 0; round < 40_000; round += 1) {
      const text = Array.from({ length: 1 + random(9) }, () => parts[random(parts.length)]).join('')
      const result = readShopLink(text)
      seen[result.kind] += 1
      const urls = result.kind === 'LINK' ? [result.url] : result.kind === 'CHOICE' ? result.urls : []
      for (const url of urls) {
        expect([text, /^https?:\/\/[\x21-\x7E]+$/.test(url), safeHttpUrl(url), toShopUrl(url)]).toEqual([text, true, url, url])
        // A saved link that is opened for editing must not turn into something else.
        if (!/.https?:\/\//.test(url)) expect([text, readShopLink(url)]).toEqual([text, link(url)])
      }
    }
    // Every outcome occurred, so none of the checks above was skipped.
    expect(Object.entries(seen).filter(([, count]) => count === 0)).toEqual([])
  })

  it('stays fast with a very long text', () => {
    const started = performance.now()
    for (const part of ['店a', 'https://a.com', '店a.', 'https://a.b店', '(', 'a店/', 'https://m.tb.cn/a店']) {
      readShopLink(`https://www.example${part.repeat(20_000 / part.length)}.`)
    }
    expect(performance.now() - started).toBeLessThan(2000)
  })
})
