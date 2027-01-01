const { wordsOf, sameWord, holds, rarityOf, wordScorer, crowdOf, vectorStore } = require('./matching')

const ANSWERS = 3
const MIN = 0.4
const CLOSE = 0.1

const nearScorer = vectorStore('AI-knowledge-vectors.json')
const rarities = new Map()

const rarityFor = (lang) => {
  if (!rarities.has(lang)) {
    const all = require('../client/assets/translations/i18n')
    rarities.set(lang, rarityOf(Object.values(all[lang] || all.en).filter(text => typeof text === 'string')))
  }
  return rarities.get(lang)
}

const textOf = (value) => typeof value === 'string' ? value.trim() : ''
const byScore = (a, b) => b.score - a.score
const saidOf = (entry) => [entry.name, entry.title, entry.text].filter(Boolean).join(': ')

const headingsOf = (entries) => {
  const found = new Map()
  for (const entry of entries) if (entry.title && !found.has(`${entry.key} ${entry.title}`)) found.set(`${entry.key} ${entry.title}`, { ...entry, text: '' })
  return [...found.values()]
}

const sectionOf = (entries, heading) => entries.filter(entry => entry.key === heading.key && entry.title === heading.title).slice(0, ANSWERS)

const find = async (question, { lore, lang, embed } = {}) => {
  const asked = textOf(question)
  const entries = (Array.isArray(lore) ? lore : [])
    .map(entry => ({ key: textOf(entry.key), name: textOf(entry.name), title: textOf(entry.title), text: textOf(entry.text), href: textOf(entry.href), whole: entry.whole === true }))
    .filter(entry => entry.text)
  if (!asked || !entries.length) return []
  const all = [...entries, ...headingsOf(entries)]
  const docs = [...new Set(all.map(saidOf))]
  const rarity = rarityFor(lang)
  const worded = wordScorer(asked, docs, rarity)
  if (!worded) return []
  const near = typeof embed === 'function' ? await nearScorer(asked, docs, embed) : null
  const told = all.map(entry => near ? near(saidOf(entry)) : 0)
  const crowd = crowdOf(told)
  const stands = (at) => crowd < 1 ? Math.max(0, told[at] - crowd) / (1 - crowd) : 0
  const words = [...new Set(wordsOf(asked))]
  const namesOf = (entry) => [wordsOf(entry.name), wordsOf(entry.key)].filter(name => holds(name, words))
  const named = entries.filter(entry => namesOf(entry).length)
  const parts = named.some(entry => !entry.whole) ? named.filter(entry => !entry.whole) : named
  const about = new Set(parts.map(entry => entry.key))
  if (!about.size) {
    const found = all.map((entry, at) => ({ ...entry, score: (worded(saidOf(entry)) + stands(at)) / 2 })).filter(entry => entry.score >= MIN).sort(byScore)
    if (!found.length) return []
    const [best] = found
    if (!best.text) return sectionOf(entries, best).map(entry => ({ ...entry, score: best.score }))
    return found.filter(entry => entry.text).slice(0, ANSWERS)
  }
  const spoken = named.flatMap(namesOf).flat()
  const inDocs = docs.map(wordsOf)
  const seen = new Map(words.map(word => [word, inDocs.filter(doc => doc.some(other => sameWord(other, word))).length]))
  const weigh = (word) => Math.log(1 + docs.length / Math.max(seen.get(word), 1)) ** 2
  const sum = (list) => list.reduce((total, word) => total + weigh(word), 0)
  const rest = words.filter(word => !spoken.some(name => sameWord(name, word)))
  const nameWeight = sum(words) - sum(rest)
  const reach = nameWeight + sum(rest.filter(word => seen.get(word) > 0))
  const share = (text) => {
    const has = wordsOf(text)
    return reach ? sum(rest.filter(word => has.some(other => sameWord(other, word)))) / reach : 0
  }
  const fits = all
    .map((entry, at) => ({ ...entry, leads: true, score: about.has(entry.key) && entry.title ? (share(entry.text || entry.title) + stands(at)) / 2 : 0 }))
    .filter(entry => entry.score >= MIN)
    .sort(byScore)
  if (fits.length) {
    const [best] = fits
    if (!best.text) return sectionOf(entries, best).map(entry => ({ ...entry, leads: true, score: best.score }))
    return fits.filter(entry => entry.text && entry.score >= best.score - CLOSE).slice(0, ANSWERS)
  }
  return [...about]
    .flatMap(key => {
      const own = entries.filter(entry => entry.key === key)
      return [own.find(entry => !entry.title), own.find(entry => entry.title)].filter(Boolean)
    })
    .slice(0, ANSWERS)
    .map(entry => ({ ...entry, about: true, leads: !rest.length, score: 0 }))
}

module.exports = { find }
