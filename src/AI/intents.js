const { sameWord } = require('./matching');
const { WORD_CHARS, foldAccents } = require('../backend/word_chars');

const INTENTS = [
  { key: 'funds', place: 'wallet', description: 'my balance, how much ECO do I have, my wallet funds, my ECOin address', keywords: ['balance', 'saldo', 'funds', 'fondos', 'wallet', 'cartera', 'address', 'dirección', 'my ecoin', 'mi ecoin', 'fons', 'moneder', 'carteira', 'adreça', 'enderezo', 'el meu ecoin', 'o meu ecoin'] },
  { key: 'exchange', description: 'the value of one ECO, ECO price, ECOin exchange rate, how much is an ECO worth, ECO per hour, supply and inflation of ECOin', keywords: ['value of', 'valor de', 'eco value', 'ecoin value', 'valor del eco', 'price', 'precio', 'worth', 'vale un eco', 'cuánto vale', 'exchange', 'cotización', 'cambio', 'supply', 'suministro', 'inflation', 'inflación', 'eco/h', '1 eco', 'un eco', 'preu', 'prezo', 'quant val', 'canto vale', 'cotització', 'canvi', 'oferta total', 'inflació'] },
  { key: 'ubi', description: 'my UBI, universal basic income, can I claim the UBI, when did I claim, how much UBI did I receive', keywords: ['ubi', 'rbu', 'basic income', 'renta básica', 'claim', 'reclamar', 'cobrar', 'renda bàsica', 'renda básica'] },
  { key: 'karma', description: 'my karma score, my taxes, eco tax, arch tax, engagement score', keywords: ['karma', 'tax', 'impuesto', 'engagement', 'impost', 'imposto', 'taxa eco', 'taxa arch'] },
  { key: 'agenda', description: 'my agenda, what do I have coming up, upcoming dates, next days, schedule', keywords: ['agenda', 'schedule', 'próximo', 'upcoming', 'coming', 'esta semana', 'this week', 'calendar', 'calendario', 'aquesta setmana', 'propers dies', 'calendari', 'axenda', 'próximos días'] },
  { key: 'events', description: 'upcoming events, next event, events near me, what events are there', keywords: ['event', 'evento', 'esdeveniment'] },
  { key: 'tasks', description: 'my open tasks, pending tasks, to-do, what do I have to do', keywords: ['task', 'tarea', 'to-do', 'todo', 'pendiente', 'tasca', 'tarefa', 'pendent', 'tasques'] },
  { key: 'transfers', description: 'pending transfers, contracts waiting for my confirmation, payments to confirm', keywords: ['transfer', 'transferencia', 'contract', 'contrato', 'confirm', 'confirmar', 'payment', 'pago', 'contracte', 'pagament', 'pagamento'] },
  { key: 'relationships', description: 'who follows me, who do I follow, my followers, my mutual contacts, friends', keywords: ['follow', 'sigue', 'seguidor', 'follower', 'mutual', 'friend', 'amigo', 'contacto', 'segueix', 'segue', 'amic', 'contacte', 'mutus'] },
  { key: 'inbox', description: 'my inbox, unread messages, private messages, notifications, mentions', keywords: ['inbox', 'unread', 'no leído', 'mensaje', 'message', 'pm', 'notification', 'notificación', 'mention', 'mención', 'no llegit', 'non lido', 'missatge', 'mensaxe', 'notificació', 'bústia', 'buzón', 'caixa de entrada', 'menció'] },
  { key: 'government', place: 'parliament', description: 'current government, parliament, who rules, governance cycle, LARP house', keywords: ['government', 'gobierno', 'parliament', 'parlamento', 'rules', 'gobierna', 'larp', 'house', 'casa', 'govern', 'goberno', 'parlament', 'governa', 'goberna'] },
  { key: 'emergencies', description: 'active emergencies, alerts, is there any emergency', keywords: ['emergency', 'emergencia', 'alert', 'alerta', 'emergència', 'emerxencia', 'emergències'] },
  { key: 'jobs', description: 'open job offers, jobs for me, work, salary', keywords: ['job', 'trabajo', 'empleo', 'offer', 'oferta', 'salary', 'salario', 'vacante', 'feina', 'treball', 'ocupació', 'traballo', 'emprego', 'salari', 'feines'] },
  { key: 'market', description: 'items for sale in the market, second hand, auctions, what can I buy', keywords: ['market', 'mercado', 'buy', 'comprar', 'vender', 'item', 'auction', 'subasta', 'mercat', 'vendre', 'subhasta', 'poxa', 'subhastes'] },
  { key: 'tribes', description: 'my tribes, which tribes am I in, tribe members', keywords: ['tribe', 'tribu', 'tribo'] },
  { key: 'network', description: 'network status, inhabitants count, peers online, last sync, population', keywords: ['network', 'red', 'peer', 'inhabitant', 'habitante', 'population', 'población', 'online', 'sync', 'sincron', 'xarxa', 'rede', 'habitant', 'població', 'poboación'] },
  { key: 'me', place: 'profile', description: 'who am I, my identity, my id, my name, my profile, oasis version', keywords: ['who am i', 'quién soy', 'my id', 'mi id', 'identity', 'identidad', 'profile', 'perfil', 'version', 'versión', 'qui sóc', 'quen son', 'el meu id', 'o meu id', 'identitat', 'versió'] },
  { key: 'shops', description: 'products in the shops, what do the shops sell, shop catalogue, buy a product', keywords: ['shop', 'tienda', 'product', 'producto', 'catálogo', 'catalog', 'botiga', 'tenda', 'producte', 'produto', 'catàleg', 'botigues'] },
  { key: 'school', description: 'courses in the school, lessons, my courses, enrol, learn, certificates', keywords: ['school', 'escuela', 'course', 'curso', 'lesson', 'lección', 'learn', 'aprender', 'certificate', 'certificado', 'student', 'estudiante', 'escola', ' curs', 'lliçó', 'aprendre', 'certificat', 'estudiant', 'estudante'] },
  { key: 'projects', description: 'crowdfunding projects, projects looking for funding, pledges, project goals', keywords: ['project', 'proyecto', 'crowdfunding', 'pledge', 'aportación', 'financiar', 'funding', 'projecte', 'proxecto', 'aportació', 'achega', 'finançar'] },
  { key: 'housing', description: 'housing, places offered, rooms, homes, rent a place, accommodation', keywords: ['housing', 'vivienda', 'room', 'habitación', 'rent', 'alquil', 'accommodation', 'alojamiento', 'habitatge', 'vivenda', 'habitació', 'lloguer', 'aluguer', 'allotjament', 'aloxamento'] },
  { key: 'industry', description: 'industry facilities, factories, builds, production, what is being built', keywords: ['industry', 'industria', 'facility', 'fábrica', 'factory', 'build', 'construir', 'production', 'producción', 'indústria', 'fàbrica', 'producció', 'produción'] },
  { key: 'campaigns', description: 'campaigns, petitions, signatures, collective demands', keywords: ['campaign', 'campaña', 'petition', 'petición', 'signature', 'firma', 'demand', 'campanya', 'petició', 'signatura', 'sinatura', 'campanyes', 'signatures'] },
  { key: 'logistics', description: 'logistics routes, deliveries, transport, shipping, packages, bookings', keywords: ['logistic', 'logística', 'route', 'ruta', 'delivery', 'entrega', 'transport', 'envío', 'shipping', 'package', 'paquete', 'loxística', 'lliurament', 'enviament', 'paquet'] },
  { key: 'calendars', description: 'calendars, dates, upcoming dates in my calendars, deadlines, reminders', keywords: ['calendar', 'calendario', 'date', 'fecha', 'deadline', 'recordatorio', 'reminder', 'calendari', 'termini', 'prazo', 'recordatori'] },
  { key: 'votes', description: 'votations, polls, open votes, voting, ballots, what can I vote on', keywords: ['vote', 'votación', 'votar', 'poll', 'encuesta', 'ballot', 'referendum', 'votació', 'enquesta', 'enquisa', 'enquestes'] },
  { key: 'wiki', description: 'wiki pages, knowledge base, documentation written by inhabitants', keywords: ['wiki'] },
  { key: 'chats', description: 'my chats, group chats, conversations, chat rooms', keywords: ['chat', 'conversación', 'sala', 'xat', 'conversa'] },
  { key: 'mailing', description: 'mailing lists, subscriptions, newsletters, discussion lists', keywords: ['mailing', 'lista de correo', 'newsletter', 'subscri', 'llista de correu'] },
  { key: 'podcasts', description: 'podcasts, audio shows, episodes, radio', keywords: ['podcast', 'episode', 'episodio', 'radio', 'episodi'] },
  { key: 'media', description: 'audios, videos, images, documents, files, media library, how many files', keywords: ['audio', 'video', 'vídeo', 'image', 'imagen', 'photo', 'foto', 'document', 'documento', 'file', 'archivo', 'media', 'gallery', 'galería', 'torrent', 'àudio', 'imatge', 'imaxe', 'fitxer', 'arxiu', 'ficheiro', 'arquivo', 'galeria'] },
  { key: 'blogs', description: 'blogs, blog entries, articles, latest posts written by inhabitants', keywords: ['blog', 'entrada', 'article', 'artículo', 'artigo'] },
  { key: 'reports', description: 'reports, complaints, flagged content, incidents', keywords: ['report', 'reporte', 'denuncia', 'complaint', 'queja', 'flag', 'incident', 'denúncia', 'queixa', 'informe'] },
  { key: 'games', description: 'games, hall of fame, scores, best players, play', keywords: ['game', 'juego', 'play', 'jugar', 'score', 'puntuación', 'hall of fame', 'ranking', ' joc', 'xogo', 'xogar', 'puntuació'] },
  { key: 'tags', description: 'tags, hashtags, topics, most used tags, what is the network talking about', keywords: ['tag', 'etiqueta', 'hashtag', 'topic', 'tema', 'trending', 'tendencia', 'tendència', 'etiquetes'] },
  { key: 'favorites', description: 'my favorites, things I starred, saved items, bookmarks', keywords: ['favorite', 'favorito', 'starred', 'saved', 'guardado', 'bookmark', 'marcador', 'preferit', 'favorit', 'desat', 'gardado'] },
  { key: 'modules', description: 'which modules are enabled, what features does this node have, oasis modules', keywords: ['module', 'módulo', 'feature', 'funcionalidad', 'enabled', 'activado', 'disabled', 'desactivado', 'plugin', 'mòdul', 'funcionalitat', 'activat', 'desactivat'] },
  { key: 'dev', description: 'branches of code made by the community, my branches, verified branches, which branch is applied on this node, version of the code', keywords: [] },
  { key: 'forum', description: 'forums, latest discussions, threads, debates', keywords: [] },
  { key: 'pads', description: 'my pads, collaborative documents, shared notes', keywords: [] },
  { key: 'maps', description: 'maps, offline maps, markers, places on a map', keywords: [] },
  { key: 'rooms', description: 'audio rooms, voice rooms, open rooms to talk', keywords: [] },
  { key: 'bookmarks', description: 'bookmarks, saved links, saved websites', keywords: [] },
  { key: 'help', description: 'what can you do, help, how can you help me, what do you know, commands', keywords: ['what can you', 'qué puedes', 'help', 'ayuda', 'how can you', 'cómo puedes', 'what do you know', 'qué sabes', 'capabilities', 'què pots', 'que podes', 'ajuda', 'axuda', 'com pots', 'como podes', 'què saps'] }
];

const KEYWORD_MIN = 1;
const KEYWORD_ALONE = 2;
const KEYWORD_NEAR = 3;
const EMBED_MIN = 0.55;
const EMBED_MARGIN = 0.05;
const STEM_MIN = 3;
const STEM_TAIL = 2;
const STEM_LONG = 6;

const TOKEN_RE = new RegExp(`[${WORD_CHARS}]+`, 'g');
const norm = (s) => foldAccents(String(s || '').toLowerCase());
const tokensOf = (s) => norm(s).match(TOKEN_RE) || [];
const isWord = (word, key) => sameWord(word, key) || (key.length >= STEM_MIN && word.startsWith(key) && (word.length - key.length <= STEM_TAIL || key.length >= STEM_LONG));
const saysIt = (words, keys) => keys.length > 0 && words.some((_, at) => keys.every((key, step) => at + step < words.length && isWord(words[at + step], key)));

const spotsOf = (words, keys) => keys.length === 0 ? [] : words.flatMap((_, at) => keys.every((key, step) => at + step < words.length && isWord(words[at + step], key)) ? keys.map((_, step) => at + step) : []);

const keywordHits = (question) => {
  const words = tokensOf(question);
  let best = null;
  for (const it of INTENTS) {
    const hits = new Set(it.keywords.flatMap(k => spotsOf(words, tokensOf(k)))).size;
    if (hits >= KEYWORD_MIN && (!best || hits > best.hits)) best = { key: it.key, hits };
  }
  return best;
};

const detectByKeywords = (question) => {
  const found = keywordHits(question);
  return found ? found.key : null;
};

const detectByName = (question, places) => {
  const words = tokensOf(question);
  const names = new Map((Array.isArray(places) ? places : []).map(place => [place.key, tokensOf(place.name)]));
  const named = INTENTS.find(it => saysIt(words, names.get(it.place || it.key) || []));
  return named ? named.key : null;
};

let intentVectors = null;
const nearest = async (question, embed, cosine) => {
  const qv = await embed(String(question || '').toLowerCase()).catch(() => null);
  if (!qv) return null;
  if (!intentVectors) {
    const out = [];
    for (const it of INTENTS) { const v = await embed(it.description.toLowerCase()).catch(() => null); if (v) out.push({ key: it.key, v }); }
    intentVectors = out;
  }
  return intentVectors.map(it => ({ key: it.key, s: cosine(qv, it.v) })).sort((a, b) => b.s - a.s);
};

const detect = async (question, { embed, cosine, places } = {}) => {
  const worded = keywordHits(question);
  const named = detectByName(question, places);
  const compares = typeof embed === 'function' && typeof cosine === 'function';
  if (worded && (worded.hits >= KEYWORD_ALONE || worded.key === named || !compares)) return worded.key;
  const scored = compares ? await nearest(question, embed, cosine) : null;
  if (worded && (!scored || scored.slice(0, KEYWORD_NEAR).some(it => it.key === worded.key))) return worded.key;
  if (named) return named;
  if (!scored) return null;
  const best = scored[0];
  const second = scored[1];
  if (!best || best.s < EMBED_MIN) return null;
  if (second && best.s - second.s < EMBED_MARGIN) return null;
  return best.key;
};

const WRITING = 'write a text for me: a letter, a poem, a message, a greeting, a story, a joke, a summary, a translation';
const WRITING_MAYBE = 0.3;
let writingVector = null;
const mayAskToWrite = async (question, { embed, cosine } = {}) => {
  if (typeof embed !== 'function' || typeof cosine !== 'function') return null;
  const asked = await embed(String(question || '').toLowerCase()).catch(() => null);
  if (!writingVector) writingVector = await embed(WRITING).catch(() => null);
  return asked && writingVector ? cosine(asked, writingVector) >= WRITING_MAYBE : null;
};

const fmtEco = (n) => `${Number(n || 0).toFixed(6)} ECO`;
const fmtDate = (d) => { const t = new Date(d || 0); return Number.isFinite(t.getTime()) && t.getTime() > 0 ? t.toISOString().replace('T', ' ').slice(0, 16) : ''; };
const titleOf = (c) => String(c.title || c.name || c.question || c.concept || c.subject || '').trim();
const dateOf = (c) => c.date || c.startTime || c.startDate || c.deadline || c.endTime || c.createdAt || null;
const line = (text, href) => ({ text, href: href || null });
const dotted = (...parts) => parts.filter(Boolean).join(' · ');
const told = (...parts) => parts.filter(Boolean).join(' ');
const fill = (text, values) => String(text || '').replace(/\{(\w+)\}/g, (_, key) => values && values[key] != null ? String(values[key]) : '');
const speaker = (lang) => {
  const all = require('../client/assets/translations/i18n');
  const table = all[lang] || all.en;
  const say = (key, values) => fill(typeof table[key] === 'string' ? table[key] : all.en[key], values);
  say.count = (key, n, values) => {
    const size = Number(n) || 0;
    const form = size === 0 && typeof all.en[`${key}None`] === 'string' ? `${key}None` : size === 1 && typeof all.en[`${key}One`] === 'string' ? `${key}One` : key;
    return say(form, { n: size, ...values });
  };
  return say;
};

const RUNNERS = {
  async funds({ models, me, t }) {
    const out = [];
    const data = await models.banking.listBanking('overview', me).catch(() => null);
    const summary = (data && data.summary) || {};
    const addr = await models.banking.getUserAddress(me).catch(() => null);
    if (summary.hasValidWallet) out.push(line(t('aiFactWalletBalance', { amount: fmtEco(summary.userBalance) }), '/wallet'));
    else out.push(line(t('aiFactWalletOff'), '/settings#wallet'));
    out.push(line(addr ? t('aiFactAddress', { address: addr }) : t('aiFactAddressNone'), '/banking?filter=addresses'));
    if (data && data.exchange && data.exchange.isSynced) out.push(line(t('aiFactEcoValue', { value: Number(data.exchange.ecoValue || 0).toFixed(4) }), '/banking?filter=exchange'));
    if (Number.isFinite(Number(summary.industryBalance)) && Number(summary.industryBalance) !== 0) out.push(line(t('aiFactIndustryBalance', { amount: fmtEco(summary.industryBalance) }), '/industry'));
    return out;
  },
  async exchange({ models, me, t }) {
    const data = await models.banking.listBanking('exchange', me).catch(() => null);
    const ex = (data && data.exchange) || {};
    if (!ex.isSynced) return [line(t('aiFactEcoUnknown'), '/banking?filter=exchange')];
    const hours = Number(ex.ecoTimeMs || 0) / 3600000;
    const out = [
      line(t('aiFactEcoNow', { value: Number(ex.ecoValue || 0).toFixed(4), hours: hours > 0 ? t('aiFactHours', { n: hours.toFixed(2) }) : t('aiFactNotAvailable') }), '/banking?filter=exchange'),
      line(dotted(`${t('bankTotalSupply')}: ${fmtEco(ex.totalSupply)}`, `${t('bankCurrentSupply')}: ${fmtEco(ex.currentSupply)}`), '/banking?filter=exchange'),
      line(t('aiFactInflation', { annual: Number(ex.inflationFactor || 0).toFixed(2), monthly: Number(ex.inflationMonthly || 0).toFixed(2) }), '/banking?filter=exchange')
    ];
    if (ex.pubsSupply != null) out.push(line(dotted(`${t('bankPubsSupply')}: ${fmtEco(ex.pubsSupply)}`, ex.holdingSupply != null ? `${t('bankHoldingSupply')}: ${fmtEco(ex.holdingSupply)}` : ''), '/banking?filter=exchange'));
    return out;
  },
  async ubi({ models, me, t }) {
    const out = [];
    const data = await models.banking.listBanking('ubi', me).catch(() => null);
    const summary = (data && data.summary) || {};
    const bank = await models.banking.getBankingData(me).catch(() => ({}));
    if (summary.epochId) out.push(line(t('aiFactEpoch', { epoch: summary.epochId }), '/banking?filter=ubi'));
    if (summary.alreadyClaimed) out.push(line(t('aiFactUbiClaimed'), '/banking?filter=ubi'));
    else if (summary.alreadyRefused) out.push(line(t('aiFactUbiRefused'), '/banking?filter=ubi'));
    else if (data && data.pendingUBI) out.push(line(t('aiFactUbiAvailable', { amount: fmtEco(data.pendingUBI.amount) }), '/banking?filter=ubi'));
    else out.push(line(t('aiFactUbiNothing', { reason: t(summary.ubiAvailability === 'NO_FUNDS' ? 'aiFactUbiNoFunds' : 'aiFactUbiNoAllocation') }), '/banking?filter=ubi'));
    if (bank.estimatedUBI != null) out.push(line(t('aiFactUbiEstimated', { amount: fmtEco(bank.estimatedUBI) }), '/banking?filter=ubi'));
    out.push(line(told(t('aiFactUbiTotal', { amount: fmtEco(bank.totalClaimed) }), bank.lastClaimedDate ? t('aiFactUbiLast', { date: fmtDate(bank.lastClaimedDate) }) : ''), '/banking?filter=ubi'));
    const pubs = Array.isArray(data && data.ubiPubs) ? data.ubiPubs : [];
    if (pubs.length) out.push(line(t.count('aiFactUbiPubs', pubs.length), '/banking?filter=ubi'));
    return out;
  },
  async karma({ models, me, t }) {
    const bank = await models.banking.getBankingData(me).catch(() => ({}));
    return [
      line(t('aiFactKarma', { score: Number(bank.karmaScore || 0).toFixed(2) }), '/banking?filter=overview'),
      line(t('aiFactTaxes', { eco: fmtEco(bank.userEcoinTax), arch: fmtEco(bank.userArchTax), total: fmtEco(bank.userTotalTax) }), '/banking?filter=taxes'),
      line(t('aiFactUbiAfterTaxes', { amount: fmtEco(bank.estimatedUBI) }), '/banking?filter=ubi')
    ];
  },
  async agenda({ models, hrefFor, placeName, t }) {
    const items = await models.agenda.listAgenda('all').catch(() => []);
    const now = Date.now();
    const soon = (Array.isArray(items) ? items : [])
      .map(it => ({ it, at: new Date(dateOf(it) || 0).getTime() }))
      .filter(x => Number.isFinite(x.at) && x.at >= now - 3600000)
      .sort((a, b) => a.at - b.at)
      .slice(0, 8);
    if (!soon.length) return [line(t('aiFactAgendaNone'), '/agenda')];
    const kindOf = (type) => {
      const href = type ? hrefFor(type, 'x') : null;
      return href ? placeName(String(href).split('/')[1]) : String(type || '');
    };
    return soon.map(({ it, at }) => line(`${fmtDate(at)} · ${titleOf(it) || kindOf(it.type) || t('aiFactItem')}${it.type ? ` (${kindOf(it.type)})` : ''}`, hrefFor(it.type, it.id || it.tipId)));
  },
  async events({ models, hrefFor, t }) {
    const events = await models.events.listAll(null, 'all').catch(() => []);
    const now = Date.now();
    const upcoming = (Array.isArray(events) ? events : [])
      .map(e => ({ e, at: new Date(e.date || 0).getTime() }))
      .filter(x => Number.isFinite(x.at) && x.at >= now - 3600000 && String(x.e.status || '').toUpperCase() !== 'CLOSED')
      .sort((a, b) => a.at - b.at).slice(0, 8);
    if (!upcoming.length) return [line(t('aiFactEventsNone'), '/events')];
    return upcoming.map(({ e, at }) => line(dotted(fmtDate(at), titleOf(e), e.location, Number(e.price) > 0 ? fmtEco(e.price) : ''), hrefFor('event', e.id)));
  },
  async tasks({ models, me, hrefFor, t }) {
    const tasks = await models.tasks.listAll().catch(() => []);
    const mine = (Array.isArray(tasks) ? tasks : []).filter(task => String(task.status || '').toUpperCase() === 'OPEN' && (task.author === me || (Array.isArray(task.assignees) && task.assignees.includes(me))));
    if (!mine.length) return [line(t('aiFactTasksNone'), '/tasks')];
    return mine.slice(0, 10).map(task => line(dotted(titleOf(task), task.endTime ? t('aiFactDue', { date: fmtDate(task.endTime) }) : ''), hrefFor('task', task.id)));
  },
  async transfers({ models, me, hrefFor, people = [], t }) {
    const all = await models.transfers.listAll('all').catch(() => []);
    if (people.length) {
      const sum = (moves) => fmtEco(moves.reduce((total, move) => total + (Number(move.amount) || 0), 0));
      return people.flatMap(person => {
        const sent = (Array.isArray(all) ? all : []).filter(move => move.from === me && move.to === person.id);
        const received = (Array.isArray(all) ? all : []).filter(move => move.from === person.id && move.to === me);
        if (!sent.length && !received.length) return [line(t('aiFactNoTransfersWith', { name: person.name }), '/transfers')];
        return [
          sent.length ? line(t.count('aiFactSentTo', sent.length, { name: person.name, amount: sum(sent) }), '/transfers') : null,
          received.length ? line(t.count('aiFactReceivedFrom', received.length, { name: person.name, amount: sum(received) }), '/transfers') : null
        ].filter(Boolean);
      });
    }
    const pending = (Array.isArray(all) ? all : []).filter(move => String(move.status || '').toUpperCase() === 'UNCONFIRMED' && (move.to === me || move.from === me) && !(Array.isArray(move.confirmedBy) && move.confirmedBy.includes(me)));
    if (!pending.length) return [line(t('aiFactTransfersNone'), '/transfers?filter=pending')];
    return pending.slice(0, 10).map(move => line(dotted(fmtEco(move.amount), move.concept || move.id, move.from === me ? t('aiFactTo', { who: move.to }) : t('aiFactFrom', { who: move.from })), hrefFor('transfer', move.id)));
  },
  async relationships(deps) {
    const { models, me, people = [], t } = deps;
    if (people.length) return RUNNERS.related(deps);
    const users = await models.inhabitants.listInhabitants({ filter: 'all', includeInactive: true }).catch(() => []);
    const followers = [], following = [], mutuals = [];
    for (const u of (Array.isArray(users) ? users : []).slice(0, 400)) {
      if (!u || !u.id || u.id === me) continue;
      const rel = await models.friend.getRelationship(u.id).catch(() => null);
      if (!rel) continue;
      const name = u.name || u.id.slice(0, 9);
      if (rel.following && rel.followsMe) mutuals.push(name);
      else if (rel.following) following.push(name);
      else if (rel.followsMe) followers.push(name);
    }
    const names = (arr) => arr.length ? t('aiFactNames', { list: arr.slice(0, 12).join(', ') }) : '';
    return [
      line(t.count('aiFactMutuals', mutuals.length, { names: names(mutuals) }), '/inhabitants?filter=mutuals'),
      line(t.count('aiFactYouFollow', following.length + mutuals.length, { names: names([...mutuals, ...following]) }), '/inhabitants?filter=following'),
      line(t.count('aiFactFollowYou', followers.length + mutuals.length, { names: names([...mutuals, ...followers]) }), '/inhabitants?filter=followers')
    ];
  },
  async inbox({ sharedState, t }) {
    return [
      line(t.count('aiFactUnreadPms', sharedState.getInboxPmCount ? sharedState.getInboxPmCount() : 0), '/inbox?filter=pms'),
      line(t.count('aiFactUnreadNotices', sharedState.getInboxNotifCount ? sharedState.getInboxNotifCount() : 0), '/inbox?filter=notifications'),
      line(t.count('aiFactUnreadMentions', sharedState.getMentionsCount ? sharedState.getMentionsCount() : 0), '/mentions')
    ];
  },
  async government({ models, me, nameOf, t }) {
    const out = [];
    const card = await models.parliament.getLatestGovernmentCard().catch(() => null);
    if (card) {
      const leader = card.leaderId ? await nameOf(card.leaderId) : '';
      const method = String(card.method || '').toUpperCase();
      out.push(line(told(t('aiFactGovernment', { method: t(`parliamentMethod${method}`) || method }), leader ? t('aiFactLeader', { name: leader }) : '', card.end ? t('aiFactCycleEnds', { date: fmtDate(card.end) }) : ''), '/parliament'));
    } else out.push(line(t('aiFactGovernmentNone'), '/parliament'));
    if (models.larp && typeof models.larp.getUserHouse === 'function') {
      const house = await models.larp.getUserHouse(me).catch(() => null);
      if (house) out.push(line(t('aiFactLarpHouse', { house }), '/larp'));
    }
    return out;
  },
  async emergencies({ models, me, hrefFor, t }) {
    const all = await models.emergencies.listAll({ filter: 'all', viewerId: me }).catch(() => []);
    const active = (Array.isArray(all) ? all : []).filter(e => String(e.status || '').toUpperCase() !== 'RESOLVED').slice(0, 8);
    if (!active.length) return [line(t('aiFactEmergenciesNone'), '/emergencies')];
    return active.map(e => line(dotted(titleOf(e), e.status), hrefFor('emergency', e.id)));
  },
  async jobs({ models, me, hrefFor, t }) {
    const jobs = await models.jobs.listJobs('ALL', me).catch(() => []);
    const open = (Array.isArray(jobs) ? jobs : []).filter(j => String(j.status || 'OPEN').toUpperCase() !== 'CLOSED').slice(0, 8);
    if (!open.length) return [line(t('aiFactJobsNone'), '/jobs')];
    return open.map(j => line(dotted(titleOf(j), Number(j.salary) > 0 ? fmtEco(j.salary) : ''), hrefFor('job', j.id)));
  },
  async market({ models, hrefFor, t }) {
    const items = await models.market.listAllItems('all').catch(() => []);
    const forSale = (Array.isArray(items) ? items : []).filter(i => String(i.status || '').toUpperCase() === 'FOR SALE' || String(i.status || '').toUpperCase() === 'OPEN' || !i.status).slice(0, 8);
    if (!forSale.length) return [line(t('aiFactMarketNone'), '/market')];
    return forSale.map(i => line(dotted(titleOf(i), i.price != null ? fmtEco(i.price) : ''), hrefFor('market', i.id)));
  },
  async tribes({ models, me, hrefFor, t }) {
    const all = await models.tribes.listAll().catch(() => []);
    const mine = (Array.isArray(all) ? all : []).filter(tribe => Array.isArray(tribe.members) && tribe.members.includes(me));
    if (!mine.length) return [line(t('aiFactTribesNone'), '/tribes')];
    return mine.slice(0, 10).map(tribe => line(dotted(titleOf(tribe), t.count('aiFactMembers', tribe.members.length)), hrefFor('tribe', tribe.id)));
  },
  async network({ sharedState, t }) {
    const ts = sharedState.getLastSyncTs ? sharedState.getLastSyncTs() : null;
    const eco = sharedState.getEcoValue ? sharedState.getEcoValue() : null;
    return [
      line(t.count('aiFactInhabitants', sharedState.getInhabitantCount ? sharedState.getInhabitantCount() : 0), '/inhabitants'),
      line(t.count('aiFactTribeCount', sharedState.getTribesCount ? sharedState.getTribesCount() : 0), '/tribes'),
      line(t.count('aiFactPeersOnline', sharedState.getOnlinePeerCount ? sharedState.getOnlinePeerCount() : 0), '/peers'),
      line(ts ? t('aiFactLastSync', { when: fmtDate(ts) }) : t('aiFactNeverSynced'), '/peers'),
      line(eco ? t('aiFactEcoValue', { value: eco }) : t('aiFactEcoValueUnknown'), '/banking?filter=exchange')
    ];
  },
  async me({ me, nameOf, version, t }) {
    const name = await nameOf(me);
    return [
      line(t('aiFactYouAre', { name, id: me }), '/profile'),
      version ? line(t('aiFactVersion', { version }), '/settings') : null
    ].filter(Boolean);
  }
};

const listOf = (x) => Array.isArray(x) ? x : (x && Array.isArray(x.items) ? x.items : []);
const isOpen = (x) => { const s = String(x && x.status || 'OPEN').toUpperCase(); return !['CLOSED', 'RESOLVED', 'EXPIRED', 'DISSOLVED', 'CANCELLED', 'DELETED'].includes(s); };
const few = (arr, n = 8) => arr.slice(0, n);

Object.assign(RUNNERS, {
  async shops({ models, hrefFor, t }) {
    const items = listOf(await models.shops.listAllProducts({ filter: 'all' }).catch(() => []));
    const open = few(items.filter(isOpen));
    if (!open.length) return [line(t('aiFactShopsNone'), '/shops')];
    return open.map(p => line(dotted(titleOf(p), p.price != null ? fmtEco(p.price) : '', Number(p.stock) > 0 ? t('aiFactStock', { n: p.stock }) : ''), hrefFor('shopProduct', p.id || p.key)));
  },
  async school({ models, me, hrefFor, t }) {
    const courses = listOf(await models.school.listCourses('ALL', me, {}).catch(() => []));
    const mine = courses.filter(c => c.author === me || (Array.isArray(c.students) && c.students.includes(me)));
    const open = few(courses.filter(isOpen));
    const out = [line(told(t.count('aiFactSchool', courses.length), courses.length ? t.count('aiFactSchoolMine', mine.length) : ''), '/school')];
    return out.concat(open.map(c => line(dotted(titleOf(c), Number(c.price) > 0 ? fmtEco(c.price) : t('aiFactFree'), Array.isArray(c.students) ? t.count('aiFactStudents', c.students.length) : ''), hrefFor('schoolCourse', c.id))));
  },
  async projects({ models, hrefFor, t }) {
    const projects = listOf(await models.projects.listProjects('all', {}).catch(() => []));
    const open = few(projects.filter(isOpen));
    if (!open.length) return [line(t('aiFactProjectsNone'), '/projects')];
    return open.map(p => line(dotted(titleOf(p), p.goal != null ? t('aiFactGoal', { amount: fmtEco(p.goal) }) : '', p.pledged != null ? t('aiFactPledged', { amount: fmtEco(p.pledged) }) : '', p.deadline ? t('aiFactUntil', { date: fmtDate(p.deadline) }) : ''), hrefFor('project', p.id)));
  },
  async housing({ models, me, hrefFor, t }) {
    const items = listOf(await models.housing.listHousing('ALL', me, {}).catch(() => []));
    const open = few(items.filter(isOpen));
    if (!open.length) return [line(t('aiFactHousingNone'), '/housing')];
    return open.map(h => line(dotted(titleOf(h), h.price != null ? fmtEco(h.price) : '', h.location), hrefFor('housing', h.id)));
  },
  async industry({ models, me, hrefFor, t }) {
    const facilities = listOf(await models.industry.listFacilities('ALL').catch(() => []));
    const mine = facilities.filter(f => Array.isArray(f.members) && f.members.includes(me));
    const out = [line(told(t.count('aiFactIndustry', facilities.length), facilities.length ? t.count('aiFactIndustryMine', mine.length) : ''), '/industry')];
    return out.concat(few(facilities.filter(isOpen)).map(f => line(dotted(titleOf(f), Array.isArray(f.members) ? t.count('aiFactMembers', f.members.length) : ''), hrefFor('industry', f.id))));
  },
  async campaigns({ models, me, hrefFor, t }) {
    const items = listOf(await models.campaigns.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    const open = few(items.filter(isOpen));
    if (!open.length) return [line(t('aiFactCampaignsNone'), '/campaigns')];
    const signed = (c) => !Array.isArray(c.signers) ? '' : c.goal ? t.count('aiFactSignaturesOf', c.signers.length, { goal: c.goal }) : t.count('aiFactSignatures', c.signers.length);
    return open.map(c => line(dotted(titleOf(c), signed(c)), hrefFor('campaign', c.id)));
  },
  async logistics({ models, hrefFor, t }) {
    const routes = listOf(await models.logistics.listAll({ filter: 'all' }).catch(() => []));
    const open = few(routes.filter(isOpen));
    if (!open.length) return [line(t('aiFactLogisticsNone'), '/logistics')];
    return open.map(r => line(dotted(titleOf(r), r.price != null && Number(r.price) > 0 ? `${Number(r.price)} ${r.priceType === 'TIME' ? 'h' : 'ECO'}` : '', r.status), hrefFor('logisticsRoute', r.id)));
  },
  async calendars({ models, me, hrefFor, t }) {
    const cals = listOf(await models.calendars.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    if (!cals.length) return [line(t('aiFactCalendarsNone'), '/calendars')];
    const now = Date.now();
    const soon = cals.map(c => ({ c, at: new Date(dateOf(c) || 0).getTime() })).filter(x => Number.isFinite(x.at) && x.at >= now - 3600000).sort((a, b) => a.at - b.at);
    const out = [line(t.count('aiFactCalendars', cals.length), '/calendars')];
    return out.concat(few(soon).map(({ c, at }) => line(dotted(fmtDate(at), titleOf(c)), hrefFor('calendar', c.id))));
  },
  async votes({ models, hrefFor, t }) {
    const votes = listOf(await models.votes.listAll('all').catch(() => []));
    const polls = listOf(await models.polls.listAll('ALL', {}).catch(() => []));
    const openV = few(votes.filter(isOpen), 5);
    const openP = few(polls.filter(isOpen), 5);
    if (!openV.length && !openP.length) return [line(t('aiFactVotesNone'), '/votes')];
    return openV.map(v => line(dotted(t('aiFactVotation', { title: titleOf(v) }), v.deadline ? t('aiFactUntil', { date: fmtDate(v.deadline) }) : ''), hrefFor('vote', v.id)))
      .concat(openP.map(p => line(t('aiFactPoll', { title: titleOf(p) }), hrefFor('poll', p.id))));
  },
  async wiki({ models, me, hrefFor, t }) {
    const pages = listOf(await models.wiki.listPages({ viewerId: me }).catch(() => []));
    if (!pages.length) return [line(t('aiFactWikiNone'), '/wiki')];
    const out = [line(t.count('aiFactWiki', pages.length), '/wiki')];
    return out.concat(few(pages, 6).map(p => line(titleOf(p), hrefFor('wikiPage', p.id || p.slug))));
  },
  async chats({ models, me, hrefFor, t }) {
    const chats = listOf(await models.chats.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    const mine = chats.filter(c => c.author === me || (Array.isArray(c.members) && c.members.includes(me)) || (Array.isArray(c.participants) && c.participants.includes(me)));
    if (!mine.length) return [line(t('aiFactChatsNone'), '/chats')];
    return few(mine).map(c => line(dotted(titleOf(c), Array.isArray(c.members) ? t.count('aiFactMembers', c.members.length) : ''), hrefFor('chat', c.key || c.id)));
  },
  async mailing({ models, hrefFor, t }) {
    const lists = listOf(await models.mailing.listAll({ filter: 'all' }).catch(() => []));
    const active = few(lists.filter(l => String(l.status || 'ACTIVE').toUpperCase() === 'ACTIVE'));
    if (!active.length) return [line(t('aiFactMailingNone'), '/mailing')];
    return active.map(l => line(dotted(titleOf(l), Array.isArray(l.subscribers) ? t.count('aiFactSubscribers', l.subscribers.length) : ''), hrefFor('mailingList', l.id)));
  },
  async podcasts({ models, me, hrefFor, t }) {
    const channels = listOf(await models.podcasts.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    if (!channels.length) return [line(t('aiFactPodcastsNone'), '/podcasts')];
    return few(channels).map(c => line(dotted(titleOf(c), Array.isArray(c.episodes) ? t.count('aiFactEpisodes', c.episodes.length) : ''), hrefFor('podcast', c.id)));
  },
  async media({ models, t }) {
    const count = async (m) => m && typeof m.listAll === 'function' ? listOf(await m.listAll('all').catch(() => [])).length : 0;
    const [audios, videos, images, documents, torrents, files] = await Promise.all([count(models.audios), count(models.videos), count(models.images), count(models.documents), count(models.torrents), count(models.files)]);
    return [
      line(`${t('audiosLabel')}: ${audios}`, '/audios'), line(`${t('videosLabel')}: ${videos}`, '/videos'), line(`${t('imagesLabel')}: ${images}`, '/images'),
      line(`${t('docsLabel')}: ${documents}`, '/documents'), line(`${t('filesLabel')}: ${files}`, '/files'), line(`${t('torrentsLabel')}: ${torrents}`, '/torrents')
    ];
  },
  async blogs({ models, t }) {
    const blogs = listOf(await models.blog.listAll('all').catch(() => []));
    if (!blogs.length) return [line(t('aiFactBlogsNone'), '/blogs')];
    const latest = blogs.slice().sort((a, b) => new Date(dateOf(b) || 0) - new Date(dateOf(a) || 0));
    return [line(t.count('aiFactBlogs', blogs.length), '/blogs')].concat(few(latest, 6).map(b => line(dotted(titleOf(b) || t('aiFactUntitled'), dateOf(b) ? fmtDate(dateOf(b)) : ''), b.key || b.id ? `/blogs/${encodeURIComponent(b.key || b.id)}` : '/blogs')));
  },
  async reports({ models, hrefFor, t }) {
    const reports = listOf(await models.reports.listAll().catch(() => []));
    const open = few(reports.filter(isOpen));
    if (!open.length) return [line(t('aiFactReportsNone'), '/reports')];
    return open.map(r => line(dotted(titleOf(r), r.status), hrefFor('report', r.id)));
  },
  async games({ models, nameOf, t }) {
    const hall = listOf(await models.games.getHallOfFame().catch(() => []));
    if (!hall.length) return [line(t('aiFactGamesNone'), '/games')];
    const out = [];
    for (const h of few(hall, 6)) out.push(line(dotted(h.game || t('gamesTitle'), await nameOf(h.author), h.score != null ? String(h.score) : ''), '/games'));
    return out;
  },
  async tags({ models, t }) {
    const tags = listOf(await models.tags.listTags('all', '').catch(() => []));
    if (!tags.length) return [line(t('aiFactTagsNone'), '/tags')];
    const top = tags.slice().sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0));
    return [line(t.count('aiFactTagsInUse', tags.length), '/tags')].concat(few(top, 10).map(tag => line(dotted(`#${tag.name || tag.tag || tag.id || tag}`, tag.count != null ? String(tag.count) : ''), `/tags/${encodeURIComponent(String(tag.name || tag.tag || tag.id || tag))}`)));
  },
  async favorites({ models, placeName, t }) {
    const res = await models.favorites.listAll({}).catch(() => null);
    const counts = res && res.counts && typeof res.counts === 'object' ? res.counts : {};
    const keys = Object.keys(counts).filter(k => Number(counts[k]) > 0);
    if (!keys.length) return [line(t('aiFactFavoritesNone'), '/favorites')];
    return keys.map(k => line(`${placeName(k)}: ${counts[k]}`, `/favorites?filter=${encodeURIComponent(k)}`));
  },
  async modules({ config, placeName, t }) {
    const mods = (config && config.modules) || {};
    const on = Object.keys(mods).filter(k => k.endsWith('Mod') && mods[k] === 'on').map(k => placeName(k.slice(0, -3)));
    const off = Object.keys(mods).filter(k => k.endsWith('Mod') && mods[k] !== 'on').map(k => placeName(k.slice(0, -3)));
    return [line(t.count('aiFactModulesOn', on.length, { list: on.join(', ') }), '/modules'), line(t.count('aiFactModulesOff', off.length, { list: off.join(', ') }), '/modules')];
  },
  async related({ models, people = [], t }) {
    const out = [];
    for (const person of people) {
      const rel = await models.friend.getRelationship(person.id).catch(() => null);
      const how = rel && rel.following && rel.followsMe ? 'aiFactRelMutual' : rel && rel.following ? 'aiFactRelYouFollow' : rel && rel.followsMe ? 'aiFactRelFollowsYou' : 'aiFactRelNone';
      out.push(line(t(how, { name: person.name }), `/author/${encodeURIComponent(person.id)}`));
    }
    return out;
  },
  async people(deps) {
    return (await RUNNERS.related(deps)).concat(await RUNNERS.transfers(deps));
  },
  async dev({ models, version, t }) {
    const tree = await models.dev.tree().catch(() => null);
    const branches = (tree && Array.isArray(tree.versions) ? tree.versions : []).flatMap(found => Array.isArray(found.branches) ? found.branches : []);
    const mine = listOf(await models.dev.myBranches().catch(() => []));
    const running = (tree && tree.current) || version;
    const out = [line(told(running ? t('aiFactDev', { version: running }) : '', t.count('aiFactDevBranches', branches.length), branches.length ? t.count('aiFactDevVerified', branches.filter(branch => branch.verified).length) : ''), '/dev')];
    if (mine.length) out.push(line(t('aiFactDevMine', { list: mine.join(', ') }), '/dev'));
    if (tree && tree.applied) out.push(line(t('aiFactDevApplied'), '/dev'));
    return out;
  },
  async forum({ models, t }) {
    const forums = listOf(await models.forum.listAll('all').catch(() => []));
    return [line(t.count('aiFactPlaceCount', forums.length, { place: t('forumTitle') }), '/forum')].concat(few(forums, 6).map(forum => line(titleOf(forum), '/forum')).filter(found => found.text));
  },
  async pads({ models, me, t }) {
    const pads = listOf(await models.pads.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    return [line(t.count('aiFactPlaceCount', pads.length, { place: t('padsTitle') }), '/pads')].concat(few(pads, 6).map(pad => line(titleOf(pad), '/pads')).filter(found => found.text));
  },
  async maps({ models, me, t }) {
    const maps = listOf(await models.maps.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    return [line(t.count('aiFactPlaceCount', maps.length, { place: t('mapsLabel') }), '/maps')].concat(few(maps, 6).map(map => line(titleOf(map), '/maps')).filter(found => found.text));
  },
  async rooms({ models, me, t }) {
    const rooms = listOf(await models.rooms.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    return [line(t.count('aiFactPlaceCount', rooms.length, { place: t('roomsTitle') }), '/rooms')].concat(few(rooms, 6).map(room => line(titleOf(room), '/rooms')).filter(found => found.text));
  },
  async bookmarks({ models, me, t }) {
    const bookmarks = listOf(await models.bookmarks.listAll({ filter: 'all', viewerId: me }).catch(() => []));
    return [line(t.count('aiFactPlaceCount', bookmarks.length, { place: t('bookmarksLabel') }), '/bookmarks')];
  },
  async help({ t, model }) {
    return [line(t('aiFactHelpData'), '/ai'), line(t('aiFactHelpOasis'), '/ai'), model === false ? null : line(t('aiFactHelpModel'), '/ai')].filter(Boolean);
  }
});

const PERSONAL = new Set(['transfers', 'relationships']);

const run = async (key, deps = {}) => {
  const named = Array.isArray(deps.people) && deps.people.length > 0;
  const runner = RUNNERS[named && !PERSONAL.has(key) ? 'people' : key];
  if (!runner) return null;
  try { return await runner({ placeName: (name) => name, ...deps, t: speaker(deps.lang) }); } catch (_) { return null; }
};

module.exports = { INTENTS, detect, detectByKeywords, detectByName, mayAskToWrite, run, RUNNERS };
