/**
 * Links to products and shops. An address is only ever read as text: nothing in here opens, loads
 * or looks up anything, so it works without a network and pasted content is never run.
 */

/** Only http(s) links may ever be rendered; stored or imported text is not trusted. */
export function safeHttpUrl(text: string): string | null {
  try {
    const url = new URL(text)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/**
 * Product link: returns a clean http(s) address, "" for empty input or `null` when no address can
 * be found. Shopping apps copy links with text around them, so the first address is used.
 */
export function normalizeUrl(input: string): string | null {
  const text = input.trim()
  if (text === '') return ''
  const embedded = /https?:\/\/[^\s"'<>「」『』【】《》（），。！？；：、]+/i.exec(text)?.[0]
  const candidate = embedded ?? (/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(text) ? `https://${text}` : null)
  return candidate === null ? null : safeHttpUrl(candidate)
}

// ---------------------------------------------------------------------------
// Shop link

export type ShopLinkInput =
  | { kind: 'EMPTY' }
  | { kind: 'LINK'; url: string }
  /** Several different addresses, in the order in which they appear. The user has to pick one. */
  | { kind: 'CHOICE'; urls: string[] }
  | { kind: 'UNSAFE' }
  | { kind: 'INVALID' }

/** Schemes that run code or read local data. */
const UNSAFE_SCHEME = /^(?:javascript|vbscript|data|file|blob|filesystem):/i

/** Reads whatever was typed or pasted: an address, a bare domain or a whole sharing message. */
export function readShopLink(input: string): ShopLinkInput {
  // Zero-width characters are never part of an address, but they can hide one or disguise a scheme.
  const text = input.replace(/\p{Cf}/gu, '').trim()
  if (text === '') return { kind: 'EMPTY' }
  // Browsers skip line breaks inside a scheme, so "java\nscript:" has to be recognised as well.
  if (UNSAFE_SCHEME.test(text.replace(/[\s\p{Cc}]/gu, ''))) return { kind: 'UNSAFE' }

  const [first, ...others] = new Set(findShopUrls(text))
  if (first === undefined) return { kind: 'INVALID' }
  return others.length === 0 ? { kind: 'LINK', url: first } : { kind: 'CHOICE', urls: [first, ...others] }
}

/** The standard form of a public http(s) address, or `null` for anything else. */
export function toShopUrl(text: string): string | null {
  const href = safeHttpUrl(text)
  if (href === null) return null
  const { hostname, username, password } = new URL(href)
  // A name before "@" can pose as the shop, as in https://taobao.com@example.com.
  if (username !== '' || password !== '') return null
  return /\.(?:[a-z]{2,}|xn--[a-z0-9-]+)\.?$/.test(hostname) ? href : null
}

export type ShopDestination = 'TAOBAO' | 'TMALL' | 'WEBSITE'

/** Where a link leads, judged by its host alone. Mentioning a platform elsewhere proves nothing. */
export function shopDestination(url: string): ShopDestination {
  const host = new URL(url).hostname.replace(/\.$/, '')
  const belongsTo = (domain: string) => host === domain || host.endsWith(`.${domain}`)
  // tb.cn is the platform's own shortener for sharing messages.
  if (belongsTo('taobao.com') || belongsTo('tb.cn')) return 'TAOBAO'
  return belongsTo('tmall.com') || belongsTo('tmall.hk') ? 'TMALL' : 'WEBSITE'
}

function findShopUrls(text: string): string[] {
  // An address on its own is taken literally, whatever it ends with.
  const literal = /^https?:\/\/[\x21-\x7E]+$/i.test(text) && !/.https?:\/\//i.test(text) ? toShopUrl(text) : null
  if (literal !== null) return [literal]

  const isDomain = /^[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:[/?#]\S*)?$/.test(text)
  const source = isDomain ? `https://${text}` : text
  const found: string[] = []
  // ASCII without the characters that addresses never contain, or letters and digits of any script.
  const run = /https?:\/\/(?:[!#-;=?-\[\]_a-z~]|(?![\x00-\x7F])[\p{L}\p{M}\p{N}])+/giu
  for (let match = run.exec(source); match; match = run.exec(source)) {
    const address = withoutAttachedText(match[0])
    // What was cut off may be the next address.
    run.lastIndex = match.index + Math.max(address.length, 'http://'.length)
    const url = toShopUrl(address)
    if (url !== null) found.push(url)
  }
  return found
}

/** Letters of languages that are written without spaces. */
const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}ー'
/** "https://m.tb.cn点击链接", but not a Chinese domain such as "https://www.雾月.com". */
const TEXT_AFTER_HOST = new RegExp(`^(https?://[^/?#]*\\.[a-z0-9-]*[a-z0-9])[${CJK}][^.]*$`, 'iu')
/** "https://m.tb.cn/h.abc点击链接", but not a Chinese path such as "https://example.com/店铺/雾月". */
const TEXT_AFTER_PATH = new RegExp(`^(https?://[^/?#]*[/?#].*?[^/=?&#_+.\\-${CJK}])[${CJK}]`, 'isu')

/** Sharing messages often continue right after the address, without a space. */
function withoutAttachedText(run: string): string {
  let address = run
  const keep = (pattern: RegExp) => (address = pattern.exec(address)?.[1] ?? address)
  // Another address. After "=" or inside a path it belongs to this one, as in "?url=https://…".
  keep(/^(.*?[^/=?#])https?:\/\//is)
  keep(/^(https?:\/\/[^/?#]+\/)https?:\/\//i)
  keep(TEXT_AFTER_HOST)
  keep(TEXT_AFTER_PATH)
  const url = toShopUrl(address)
  // The large platforms never use Chinese in an address, so there it is always text.
  if (url !== null && shopDestination(url) !== 'WEBSITE') keep(/^([\x00-\x7F]*)/)
  return beforeClosingBracket(address).replace(/[.,;:!?'*([]+$/, '')
}

/** A closing bracket that was never opened belongs to the text around the address. */
function beforeClosingBracket(address: string): string {
  const open = { ')': 0, ']': 0 }
  for (let index = 0; index < address.length; index += 1) {
    const character = address[index]
    if (character === '(') open[')'] += 1
    else if (character === '[') open[']'] += 1
    else if ((character === ')' || character === ']') && (open[character] -= 1) < 0) return address.slice(0, index)
  }
  return address
}
