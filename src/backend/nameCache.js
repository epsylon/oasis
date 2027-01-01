const { foldAccents } = require('./word_chars')

const cache = new Map()
const byName = new Map()
const TAG_SEPARATOR = ':'
const TAG_MIN = 4
const TAG_MAX = 43

const HIDDEN_RE = /[\u00ad\u034f\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\u3164\ufe00-\ufe0f\ufeff\uffa0]/g
const WIDE_RE = /[\uff01-\uff5e]/g
const WIDE_SHIFT = 0xfee0
const TAG_TAIL_RE = new RegExp(`(?:${TAG_SEPARATOR}[A-Za-z0-9]{${TAG_MIN},${TAG_MAX}})+$`)
const nameKey = (name) => foldAccents(String(name || '').replace(HIDDEN_RE, '').replace(WIDE_RE, c => String.fromCharCode(c.charCodeAt(0) - WIDE_SHIFT)))
  .replace(/\s+/g, ' ').trim().toLowerCase().replace(TAG_TAIL_RE, '').replace(/[.\-\s]+$/, '')

const get = (feedId) => {
  if (!feedId) return null
  const entry = cache.get(String(feedId))
  return entry ? entry.name : null
}

const set = (feedId, name, ts) => {
  if (!feedId || typeof name !== 'string' || !name) return
  const id = String(feedId)
  const t = Number(ts) || 0
  const prev = cache.get(id)
  if (prev && (prev.ts || 0) > t) return
  if (prev) {
    const before = byName.get(nameKey(prev.name))
    if (before) { before.delete(id); if (!before.size) byName.delete(nameKey(prev.name)) }
  }
  cache.set(id, { name, ts: t })
  const key = nameKey(name)
  if (!byName.has(key)) byName.set(key, new Set())
  byName.get(key).add(id)
}

const named = (name) => {
  const feeds = byName.get(nameKey(name))
  return feeds ? [...feeds] : []
}

const tagOf = (feedId) => String(feedId || '').replace(/\.ed25519$/, '').replace(/[^A-Za-z0-9]/g, '').toLowerCase()

const sameName = (a, b) => nameKey(a) !== '' && nameKey(a) === nameKey(b)

const tagFor = (feedId, name) => {
  const id = String(feedId || '')
  const others = named(name).filter(f => f !== id).map(tagOf)
  if (!id || !others.length) return ''
  const mine = tagOf(id)
  for (let len = TAG_MIN; len < mine.length; len++) {
    const tag = mine.slice(0, len)
    if (!others.some(other => other.startsWith(tag))) return tag
  }
  return mine
}

const tagged = (feedId, name) => {
  const shown = String(name || '')
  const tag = shown ? tagFor(feedId, shown) : ''
  return tag ? `${shown.trim().replace(/[.\-\s]+$/, '')}${TAG_SEPARATOR}${tag}` : shown
}

const withTag = (name, tag) => {
  const wanted = String(tag || '').toLowerCase()
  return wanted.length >= TAG_MIN ? named(name).filter(f => tagOf(f).startsWith(wanted)) : []
}

const has = (feedId) => !!feedId && cache.has(String(feedId))
const size = () => cache.size

const images = new Map()
const NULL_IMAGE_RE = /^&0{43}=\.sha256$/

const image = (feedId) => (feedId && images.get(String(feedId))) || null

const setImage = (feedId, img) => {
  const link = typeof img === 'string' ? img : (img && typeof img.link === 'string' ? img.link : null)
  if (!feedId || !link || !link.startsWith('&') || NULL_IMAGE_RE.test(link)) return
  images.set(String(feedId), link)
}

module.exports = { get, set, named, sameName, has, size, image, setImage, tagOf, tagged, withTag, TAG_SEPARATOR, TAG_MIN, TAG_MAX }
