const fs = require('fs')
const { WORD_CHARS, foldAccents } = require('../backend/word_chars')

const CROWD = 10
const STEM_MIN = 4
const STEM_TAIL = 2
const HAN = '\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF'
const WORD_RE = new RegExp(`[${HAN}]+|(?:(?![${HAN}])[${WORD_CHARS}])+`, 'g')
const HAN_RE = new RegExp(`^[${HAN}]`)

const pairsOf = (run) => Array.from({ length: run.length - 1 }, (_, i) => run.slice(i, i + 2))
const wordsOf = (text) => {
  const plain = foldAccents(String(text || '').toLowerCase())
  return (plain.match(WORD_RE) || []).flatMap(run => HAN_RE.test(run) ? (run.length > 2 ? pairsOf(run) : [run]) : (run.length > 1 ? [run] : []))
}

const sameWord = (a, b) => {
  if (a === b) return true
  let shared = 0
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared += 1
  return shared >= STEM_MIN && Math.max(a.length, b.length) - shared <= STEM_TAIL
}

const holds = (words, others) => words.length > 0 && words.every(word => others.some(other => sameWord(other, word)))

const rarityOf = (texts) => {
  const seen = new Map()
  for (const text of texts) for (const word of new Set(wordsOf(text))) seen.set(word, (seen.get(word) || 0) + 1)
  return (word) => {
    let found = 0
    for (const [other, times] of seen) if (times > found && sameWord(other, word)) found = times
    return Math.log(1 + texts.length / Math.max(found, 1)) ** 2
  }
}

const wordScorer = (query, texts, rarity) => {
  const docs = new Map(texts.map(text => [text, wordsOf(text)]))
  const has = (text, word) => (docs.get(text) || []).some(w => sameWord(w, word))
  const spread = (word) => {
    let found = 0
    for (const text of docs.keys()) if (has(text, word)) found += 1
    return Math.log(1 + docs.size / Math.max(found, 1))
  }
  const weights = new Map()
  for (const word of new Set(wordsOf(query))) weights.set(word, (rarity || spread)(word))
  let total = 0
  for (const weight of weights.values()) total += weight
  if (!total) return null
  return (text) => {
    let sum = 0
    for (const [word, weight] of weights) if (has(text, word)) sum += weight
    return sum / total
  }
}

const dot = (a, b) => {
  let s = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) s += a[i] * b[i]
  return s
}

const crowdOf = (scores) => [...scores].sort((a, b) => b - a)[Math.floor(scores.length / CROWD)] || 0

const vectorStore = (file) => {
  const where = () => { try { return require('../configs/state-manager').statePath(file) } catch (_) { return null } }
  let vectors = null
  const read = () => {
    try {
      const found = JSON.parse(fs.readFileSync(where(), 'utf8'))
      return new Map(Object.entries(found && typeof found === 'object' ? found : {}).filter(([, vec]) => Array.isArray(vec)))
    } catch (_) {
      return new Map()
    }
  }
  const write = () => { try { const p = where(); if (p) fs.writeFileSync(p, JSON.stringify(Object.fromEntries(vectors))) } catch (_) {} }
  const known = async (texts, embed, size) => {
    if (!vectors) vectors = read()
    let dirty = false
    for (const text of texts) {
      const found = vectors.get(text)
      if (Array.isArray(found) && found.length === size) continue
      const vec = await embed(text)
      if (!Array.isArray(vec)) return null
      vectors.set(text, vec)
      dirty = true
    }
    if (dirty) {
      const wanted = new Set(texts)
      for (const text of [...vectors.keys()]) if (!wanted.has(text)) vectors.delete(text)
      write()
    }
    return vectors
  }
  return async (query, texts, embed) => {
    const asked = await embed(query.toLowerCase())
    if (!Array.isArray(asked)) return null
    const found = await known(texts.map(text => text.toLowerCase()), embed, asked.length)
    if (!found) return null
    return (text) => {
      const vec = found.get(text.toLowerCase())
      return vec ? dot(asked, vec) : 0
    }
  }
}

module.exports = { wordsOf, sameWord, holds, rarityOf, wordScorer, crowdOf, vectorStore }
