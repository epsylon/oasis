const { wordsOf, holds, wordScorer, crowdOf, vectorStore } = require('./matching')

const ROUTES = [
  { path: '/blogs',         mod: 'blogsMod',   description: 'blogs, blog posts, articles, written entries, long posts, public writing' },
  { path: '/polls',         mod: 'pollsMod',   description: 'polls, survey, ask a question with options, multiple choice, anonymous poll, count answers' },
  { path: '/polls?filter=CREATE', mod: 'pollsMod', description: 'create a poll, new survey, ask the network with options' },
  { path: '/polls?filter=ELECTION', mod: 'pollsMod', description: 'election polls, choose one winner, single answer poll, who wins, tie' },
  { path: '/polls?filter=SURVEY', mod: 'pollsMod', description: 'survey polls, several answers, ranking of options, percentages, opinion survey' },
  { path: '/polls?filter=COLLABORATION', mod: 'pollsMod', description: 'collaboration polls, who chose each option, volunteers, sign up for tasks, organize together' },
  { path: '/blogs?filter=CREATE', mod: 'blogsMod', description: 'write a blog, publish a blog, compose an article, new blog entry' },
  { path: '/blogs?filter=TOP', mod: 'blogsMod', description: 'best blogs, most commented blogs, most valued blog entries' },
  { path: '/feed',          mod: 'feedMod',    description: 'feed, microblog, opinions, share thoughts, vote on posts, refeeds' },
  { path: '/forum',         mod: 'forumMod',   description: 'forum, discussions, threads, debates, conversation by category' },
  { path: '/inhabitants',   mod: null, description: 'inhabitants, users, people, profiles, contacts, follow, block' },
  { path: '/inhabitants?filter=SUGGESTED', mod: null, description: 'suggested inhabitants, recommendations, who to follow, similar people, people you might know, friend suggestions' },
  { path: '/data',          mod: null,         description: 'matches, match skills, cross-data, big data of the network, affinities, cohesion coefficient, who shares my expertise, skill overlap, algorithmic suggestions' },
  { path: '/data?filter=INHABITANTS', mod: null, description: 'people with the same skills, professional matches, find collaborators' },
  { path: '/data?filter=JOBS', mod: null, description: 'jobs that match my skills, work suited to my profile' },
    { path: '/inhabitants?filter=CVs', mod: null, description: 'curriculums, CVs, resumes, professional profiles, people with experience, find expertise' },
  { path: '/inhabitants?filter=TOP%20KARMA', mod: null, description: 'top karma, most active inhabitants, highest reputation, leaderboard' },
  { path: '/inhabitants?filter=TOP%20ECO', mod: null, description: 'top eco, most ecological, least carbon footprint, sustainable users, efficient inhabitants' },
  { path: '/inhabitants?filter=TOP%20ACTIVITY', mod: null, description: 'top activity, most recently active inhabitants, fresh users, recently online' },
  { path: '/inhabitants?filter=contacts', mod: null, description: 'my contacts, who I follow, my network, friends list, mutuals' },
  { path: '/inhabitants?filter=GALLERY', mod: null, description: 'gallery of inhabitants, all avatars, visual list, photos' },
  { path: '/tribes',        mod: 'tribesMod',   description: 'tribes, groups, communities, private rooms, sub-tribes, governance, public tribes, browse all visible tribes' },
  { path: '/tribes?filter=mine', mod: 'tribesMod', description: 'my tribes, tribes I created, tribes I authored, my groups' },
  { path: '/tribes?filter=membership', mod: 'tribesMod', description: 'tribes I am a member of, my memberships, joined tribes, where I belong' },
  { path: '/larp',          mod: 'larpMod',    description: 'larp, role playing, nine houses, academia, solaris, arrakis, terraverde, unsystem, dogma, helix, quark, hermandad, governance cycle, ruling house, will test' },
  { path: '/larp?filter=houses', mod: 'larpMod', description: 'list of houses, all houses, browse houses, every house, choose a house, house directory, house grid' },
  { path: '/larp?filter=rules',  mod: 'larpMod', description: 'larp faq, rules, governance wall, starting house, will test, invitation code, larp emblem' },
  { path: '/larp/academia',    mod: 'larpMod', description: 'ACADEMIA house, aca, education, teachers, coordinators, newcomers, talent discovery, selection process, nosce te ipsum, take will test, leave house, return to academia' },
  { path: '/larp/solaris',     mod: 'larpMod', description: 'SolarIS house, sol, governance, law, diplomacy, politics, rulers, lawyers, diplomats, communication, mediation' },
  { path: '/larp/arrakis',     mod: 'larpMod', description: 'ARRakis house, arr, engineers, scientists, technicians, technology, invention, problem solving, building, prototypes, repairs, automation' },
  { path: '/larp/terraverde',  mod: 'larpMod', description: 'TERRA.VErDE house, ter, farmers, ecologists, doctors, nutritionists, healthcare, food, nature, climate, biosphere, regeneration' },
  { path: '/larp/unsystem',    mod: 'larpMod', description: 'UNSYSTem house, uns, chaos agents, trolls, punks, sabotage, tactical chaos, provocation, anti-system' },
  { path: '/larp/dogma',       mod: 'larpMod', description: 'DogmA house, dog, thinkers, journalists, philosophers, information control, knowledge, archive, narratives, ai, memory' },
  { path: '/larp/helix',       mod: 'larpMod', description: 'HeliX house, hlx, clowns, influencers, musicians, priests, entertainment, culture, humor, celebration, ritual, joy, festival' },
  { path: '/larp/quark',       mod: 'larpMod', description: 'QuarK house, quk, athletes, soldiers, street people, protection, security, defense, survival, family, mutual aid' },
  { path: '/larp/hermandad',   mod: 'larpMod', description: 'HERmanDAD house, hrm, architects, builders, investors, industrialists, construction, development, sustainability, logistics, production, supply chain' },
  { path: '/larp/test',        mod: 'larpMod', description: 'will test, psychological test, take house test, assigned to house, find my house, profile questions' },
  { path: '/chats',         mod: 'chatsMod',    description: 'chats, messaging, encrypted rooms, group conversations' },
  { path: '/pads',          mod: 'padsMod',     description: 'pads, collaborative editor, shared notes, encrypted documents' },
  { path: '/rooms',         mod: 'roomsMod',    description: 'rooms, audio rooms, voice rooms, group audio, talk together, live conversation' },
  { path: '/wiki',          mod: 'wikiMod',     description: 'wiki, knowledge base, shared pages, articles, documentation, glossary, versioned pages' },
  { path: '/campaigns',     mod: 'campaignsMod', description: 'campaigns, petitions, signatures, sign a petition, collect signatures, change.org, goal, supporters' },
  { path: '/podcasts',      mod: 'podcastsMod', description: 'podcasts, podcast channels, episodes, audio series, video series, listen, subscribe to a podcast, download a whole podcast' },
  { path: '/logistics',     mod: 'logisticsMod', description: 'logistics, trips, rides, carpool, ride sharing, shipments, deliveries, carry goods, move something, transport, book a seat, route ratings' },
  { path: '/mailing',       mod: 'mailingMod',  description: 'mailing lists, mailing list, mailman, newsletter, list of subscribers, write to a list, list archive, threads' },
  { path: '/emergencies',        mod: 'emergenciesMod',   description: 'emergencies, alerts, warnings, weather warning, power outage, water cut, health alert, security, lost and found, neighborhood notice' },
  { path: '/calendars',     mod: 'calendarsMod', description: 'calendar, events by date, schedule, reminders, recurring dates' },
  { path: '/maps',          mod: 'mapsMod',     description: 'maps, locations, markers, geography, places' },
  { path: '/events',        mod: 'eventsMod',   description: 'events, agenda, meetups, gatherings, RSVP' },
  { path: '/agenda',        mod: 'agendaMod',  description: 'agenda, scheduled items, upcoming, my dates, my tasks events transfers projects jobs market reports tribes' },
  { path: '/agenda?filter=discarded', mod: 'agendaMod', description: 'discarded agenda items, archived agenda, removed from agenda, hidden tasks' },
  { path: '/tasks',         mod: 'tasksMod',    description: 'tasks, todo, assignments, work items, priorities' },
  { path: '/projects',      mod: 'projectsMod', description: 'projects, milestones, backers, crowdfunding, bounties' },
  { path: '/school',        mod: 'schoolMod',   description: 'school, courses, classes, lessons, learning, teach, study, education, enroll, students, certificates, diploma pdf, exams, course invite code, join course with code' },
  { path: '/industry',      mod: 'industryMod', description: 'industry, facilities, factories, workshops, means of manufacturing, commons, cooperatives, blueprints, builds' },
  { path: '/industry?filter=BLUEPRINTS', mod: 'industryMod', description: 'blueprints, designs, recipes, open hardware designs, copyleft designs, bill of materials, materials list' },
  { path: '/industry?filter=BUILDS', mod: 'industryMod', description: 'builds, manufacturing runs, fabrication orders, batches, build status, contributions to a build' },
  { path: '/industry?filter=MEMBER', mod: 'industryMod', description: 'facilities I belong to, my industry memberships, where I am a worker' },
  { path: '/industry?filter=MINE', mod: 'industryMod', description: 'facilities I steward, industries I created' },
  { path: '/industry?filter=ACTIVE', mod: 'industryMod', description: 'working facilities, active factories, industries manufacturing right now' },
  { path: '/industry?filter=PAUSED', mod: 'industryMod', description: 'paused facilities, halted manufacturing, stopped industries' },
  { path: '/industry?filter=DISSOLVED', mod: 'industryMod', description: 'dissolved facilities, closed factories, ended cooperatives' },
  { path: '/industry?filter=RULES', mod: 'industryMod', description: 'industry rules, how facilities work, stewardship, quorum, majority, karma shares, distribution' },
  { path: '/housing',       mod: 'housingMod',  description: 'housing, homes, flats, apartments, rooms, lodging, accommodation, real estate, places to live' },
  { path: '/housing?filter=SALE', mod: 'housingMod', description: 'homes for sale, property for sale, real estate on sale, houses being sold' },
  { path: '/housing?filter=RENT', mod: 'housingMod', description: 'places to rent, rentals, monthly rent, flat to let, room to rent' },
  { path: '/housing?filter=COUCHSURFING', mod: 'housingMod', description: 'couchsurfing, free stay, hospitality, host me, sofa to sleep, guest room offered for free' },
  { path: '/housing?filter=REQUESTED', mod: 'housingMod', description: 'places I requested, my housing requests, stays I asked for' },
  { path: '/housing?filter=MINE', mod: 'housingMod', description: 'my places, housing listings I published, my properties' },
  { path: '/jobs',          mod: 'jobsMod',     description: 'jobs, work, hiring, salaries, vacancies, applications' },
  { path: '/market',        mod: 'marketMod',  description: 'market, marketplace, buy, sell, items, auctions, ECO' },
  { path: '/shops',         mod: 'shopsMod',    description: 'shops, stores, products, ecommerce, vendors' },
  { path: '/banking',       mod: 'bankingMod', description: 'banking, wallet, ECO balance, send money, transfers, payments, UBI claim, karma score, eco tax penalty, ECOin value' },
  { path: '/transfers',     mod: 'transfersMod', description: 'transfers, payments, money movements, ECO transactions, history, smart contracts, contract PDF, export contract' },
  { path: '/wallet',        mod: 'walletMod',  description: 'wallet, ECOin address, send and receive, QR code, balance' },
  { path: '/parliament',    mod: 'parliamentMod', description: 'parliament, governance, government, proposals, laws, leaders, voting' },
  { path: '/courts',        mod: 'courtsMod',  description: 'courts, judges, accusations, mediators, justice, disputes' },
  { path: '/votes',         mod: 'votesMod',   description: 'votes, votations, ballots, decisions, polling, voting, polls, surveys, multi-option votes' },
  { path: '/opinions',      mod: 'opinionsMod', description: 'opinions, reactions, ratings, sentiment, expressing views, interesting useful funny boring sad joyful angry confused inspiring frustrating curious sympathetic challenged surprised exited categories' },
  { path: '/trending',      mod: 'trendingMod', description: 'trending, popular, hot, top voted, what is being discussed, most opinions, top spread, viral content' },
  { path: '/activity',      mod: null,         description: 'activity, recent actions, what is happening, my history, others actions, feed votes, opinions activity, spread activity' },
  { path: '/activity?filter=mine', mod: null, description: 'my activity, my actions, what I did, my history, what I published' },
  { path: '/activity?filter=recent', mod: null, description: 'today activity, last 24h, recent today, what happened recently' },
  { path: '/activity?filter=supported', mod: null, description: 'activity of people I support, what my supported inhabitants published, content from those I follow' },
  { path: '/activity?filter=replicated', mod: null, description: 'replicated activity, content I replicate, what I spread, my replicas' },
  { path: '/activity?filter=favorites', mod: null, description: 'my favorites activity, favourite content, things I marked as favorite, saved items across modules' },
  { path: '/activity?filter=top', mod: null, description: 'top activity, most valued content, most voted, content with the most opinions' },
  { path: '/reports',       mod: 'reportsMod', description: 'reports, bug reports, abuse, incidents, severity, confirmations' },
  { path: '/audios',        mod: 'audiosMod',   description: 'audios, music, podcasts, voice recordings, sound files' },
  { path: '/audios?filter=bcs', mod: 'audiosMod', description: 'BCS audios, blockchain sonification audios, melody compositions published by inhabitants, transcode source audio, embedded steganography' },
  { path: '/audios?filter=favorites', mod: 'audiosMod', description: 'favorite audios, starred audios, saved music' },
  { path: '/videos',        mod: 'videosMod',   description: 'videos, films, clips, recordings, watch' },
  { path: '/images',        mod: 'imagesMod',   description: 'images, photos, pictures, gallery, memes' },
  { path: '/images?filter=bcs', mod: 'imagesMod', description: 'BCS images, image of my blockchain, melody colours strip, hidden message in an image, steganography in pictures, transcode image' },
  { path: '/documents',     mod: 'docsMod', description: 'documents, PDFs, files, papers, references' },
  { path: '/bookmarks',     mod: 'bookmarksMod', description: 'bookmarks, links, saved websites, favorites' },
  { path: '/files',         mod: 'filesMod', description: 'files, any file type, uploads, downloads, binaries, archives' },
  { path: '/torrents',      mod: 'torrentsMod', description: 'torrents, magnet links, file sharing, downloads' },
  { path: '/tags',          mod: 'tagsMod',    description: 'tags, hashtags, topics, categories, labels' },
  { path: '/search',        mod: null,         description: 'search, find, query, lookup' },
  { path: '/inbox',         mod: null,         description: 'inbox, notifications, mentions, emergencies, messages addressed to me, received PM' },
  { path: '/inbox?filter=unread', mod: null,   description: 'unread messages, pending to read, new messages, what I have not read yet, unread notifications' },
  { path: '/inbox?filter=sent', mod: null,     description: 'sent messages, outgoing PM, my sent private messages, what I wrote' },
  { path: '/inbox?filter=reminders', mod: null, description: 'reminders, task reminders, calendar reminders, automatic notifications' },
  { path: '/phone',         mod: 'phoneMod',   description: 'phone, call, calls, voice call, call someone, ring, telephone, voip, audio call, private audio message, PaM, voicemail, voice message, missed calls, call history' },
  { path: '/inbox?filter=notifications', mod: null, description: 'bot notifications, BankingBot, PoliticalBot, MarketBot, notices per bot, unread notices' },
  { path: '/inbox?filter=archived', mod: null, description: 'archived messages, archived PMs, put away conversations' },
  { path: '/pm',            mod: null, description: 'private messages, direct messages, DMs, encrypted PM, compose new PM' },
  { path: '/mentions',      mod: null,         description: 'mentions, who mentioned me, tagged me, my mentions, posts mentioning me, tribe mentions' },
  { path: '/games',         mod: 'gamesMod',    description: 'games, play, mini-games, scoring, fun' },
  { path: '/ai',            mod: 'aiMod',       description: '42, AI assistant, ask the AI, chat with AI, oasis assistant, artificial intelligence, ai help, ai answers' },
  { path: '/pixelia',       mod: 'pixeliaMod', description: 'pixelia, pixel canvas, draw, collaborative pixel art' },
  { path: '/cv',            mod: null,      description: 'cv, curriculum, resume, my profile, skills, experiences' },
  { path: '/backup',        mod: 'backupMod',  description: 'backup, export keys, import keys, recovery kit, full copy of my data, restore on another device, encrypted backup' },
  { path: '/cipher',        mod: 'cipherMod',  description: 'cipher, encrypt, decrypt, password, vault' },
  { path: '/dev',           mod: 'devMod',      description: 'developer, code of Oasis, tree of versions and branches, branches made by the community, verify a branch, apply a branch on this node' },
  { path: '/dev/community', mod: 'devMod',      description: 'community patches, upload a patch, download a patch, propose a change to the code' },
  { path: '/dev/rules',     mod: 'devMod',      description: 'rules to share code, how to make a branch, steps to contribute code' },
  { path: '/dev/files',     mod: 'devMod',     description: 'source code, oasis codebase, file tree, browse files, read the code' },
  { path: '/dev/search',    mod: 'devMod',     description: 'grep the codebase, find a function, find a string in source files' },
  { path: '/dev/map',       mod: 'devMod',     description: 'module map, which file implements a module, models views routes tests' },
  { path: '/stats',         mod: null,   description: 'stats, statistics, KPIs, metrics, dashboard, carbon footprint' },
  { path: '/peers',         mod: null,   description: 'peers, connections, network, nodes, who am I connected to, LAN, refresh discovery, export peer list, import peer list, remove idle' },
  { path: '/peers?filter=connections', mod: null, description: 'connections of this node right now, open links, peers I am connected to, connection list' },
  { path: '/peers?filter=lan', mod: null, description: 'peers on my local network, nodes found nearby, LAN discovery' },
  { path: '/peers?filter=health', mod: null, description: 'health of the peers, how each pub or peer is doing, reachable, failing, unreachable, outdated peers, forget unreachable' },
  { path: '/invites',       mod: 'invitesMod', description: 'invites, pub invitations, join code, follow PUB, federations, federated networks, import pubs, export pubs, unreachable pubs, redeem tribe invite code, join tribe by code, redeem course code, join school course by code, accept invitation' },
  { path: '/graphos',       mod: 'graphosMod', description: 'graphos, network map, visualization, relationship graph' },
  { path: '/modules',       mod: null,         description: 'modules, features, enable disable plugins, settings' },
  { path: '/settings',      mod: null,         description: 'settings, preferences, change the language, change the theme, configuration' },
  { path: '/changelog',     mod: null,         description: 'changelog, what is new, release notes, changes in this version, latest updates of Oasis, version history' },
  { path: '/favorites',     mod: 'favoritesMod', description: 'favorites, starred items, saved content, my bookmarks audios videos images documents files pads rooms chats calendars maps torrents' },
  { path: '/favorites?filter=recent', mod: 'favoritesMod', description: 'recent favorites, latest starred items' },
  { path: '/logs',          mod: 'logsMod',    description: 'logs, life log, personal records, journal, experiences' },
  { path: '/melody',        mod: 'melodyMod',  description: 'melody, sound of my blockchain, music, generate sound, audio of blocks, sonification, publish BCS, hidden message, steganography, embed text in waveform' },
  { path: '/melody?filter=all', mod: 'melodyMod', description: 'BCS from other inhabitants, all blockchain compositions, listen to peers melodies, transcode audio of others' },
  { path: '/profile',       mod: null,         description: 'my profile, my avatar, my page, my identity, my data, my clearnet link' },
  { path: '/profile/edit',  mod: null,         description: 'edit profile, edit avatar, change name, change description, visibility prefs, sensors, eco tax toggle, clearnet toggle, GPG fingerprint' },
  { path: '/blockexplorer', mod: null, description: 'blockexplorer, blockchain, blockchain explorer, blocks, ledger, chain, carbon footprint per block, chain history' },
  { path: '/fediverse',     mod: 'fediverseMod', description: 'multiverse, fediverse, mastodon, telegram, activitypub, external social networks, federated timeline, telegram chats and channels, cross-post, fediverse handle, follow external accounts' },
  { path: '/stats?filter=ALL',  mod: null, description: 'global stats, network kpis, total carbon footprint, total inhabitants, network size' },
  { path: '/stats?filter=MINE', mod: null, description: 'my stats, my carbon footprint, my activity numbers, personal kpis' },
  { path: '/tribes/create', mod: 'tribesMod',   description: 'create tribe, new tribe, new group, start community, create private room' },
  { path: '/chats?filter=create', mod: 'chatsMod', description: 'create chat, new chat, start conversation, new encrypted room' },
  { path: '/pads?filter=create', mod: 'padsMod', description: 'create pad, new pad, new collaborative document, start shared note' },
  { path: '/rooms?filter=create', mod: 'roomsMod', description: 'create room, new room, open an audio room, start a voice room' },
  { path: '/wiki?filter=create', mod: 'wikiMod', description: 'create wiki page, new wiki page, write article, document knowledge' },
  { path: '/campaigns?filter=CREATE', mod: 'campaignsMod', description: 'start a campaign, create a petition, collect signatures for a cause' },
  { path: '/podcasts?filter=CREATE', mod: 'podcastsMod', description: 'create podcast, new podcast channel, start a podcast, publish episodes' },
  { path: '/logistics?filter=CREATE', mod: 'logisticsMod', description: 'offer a ride, request a ride, offer transport, need to move something, publish a shipment, new route' },
  { path: '/mailing?filter=CREATE', mod: 'mailingMod', description: 'create mailing list, new mailing list, open a list, closed encrypted list' },
  { path: '/emergencies?filter=CREATE', mod: 'emergenciesMod', description: 'create emergency, raise emergency, raise alert, warn the network, report outage' },
  { path: '/calendars?filter=create', mod: 'calendarsMod', description: 'create calendar, new calendar, start schedule' },
  { path: '/maps?filter=create', mod: 'mapsMod', description: 'create map, new map, new offline map' },
  { path: '/events?filter=create', mod: 'eventsMod', description: 'create event, new event, schedule meetup' },
  { path: '/projects?filter=CREATE', mod: 'projectsMod', description: 'create project, new project, start crowdfunding' },
  { path: '/school?filter=create', mod: 'schoolMod', description: 'create course, new course, teach a class, offer lessons' },
  { path: '/industry?filter=CREATE', mod: 'industryMod', description: 'create facility, new factory, new workshop, found a cooperative, means of manufacturing' },
  { path: '/housing?filter=CREATE', mod: 'housingMod', description: 'publish a place, offer accommodation, list a home, new housing listing, host someone' },
  { path: '/jobs?filter=CREATE', mod: 'jobsMod', description: 'create job, post job offer, new vacancy, hire' },
  { path: '/market?filter=create', mod: 'marketMod', description: 'create market item, sell something, new auction, list for sale' },
  { path: '/shops?filter=create', mod: 'shopsMod', description: 'create shop, open store, new vendor, list products' },
  { path: '/tasks?filter=create', mod: 'tasksMod', description: 'create task, new todo, new assignment' },
  { path: '/reports?filter=create', mod: 'reportsMod', description: 'create report, file bug, report issue, report abuse' }
]

const keyOf = (route) => route.path.split(/[?#]/)[0].split('/')[1]
const OPTIONS = 3
const NEAR = { floor: 0.35, min: 0.6, clear: 0.07, lift: 0.15, rest: 1 }
const WORDED = { floor: 0.15, min: 0.6, clear: 0.2, lift: 0, rest: 0.5 }
const NAME_HIT = 0.75
const MODULES = new Map()
for (const route of ROUTES) if (!MODULES.has(keyOf(route))) MODULES.set(keyOf(route), route.mod || null)

const nearScorer = vectorStore('AI-routes-vectors.json')

const nameScorer = (query, worded) => {
  const asked = wordsOf(query)
  return {
    score: (name) => Math.max(worded ? worded(name) : 0, holds(wordsOf(name), asked) ? NAME_HIT : 0),
    alone: (name) => holds(asked, wordsOf(name))
  }
}

const textOf = (value) => typeof value === 'string' ? value.trim() : ''
const byScore = (a, b) => b.score - a.score

const modulesOf = ({ places, isModuleEnabled }) => {
  const named = new Map((Array.isArray(places) ? places : []).map(place => [place.key, place]))
  const found = new Map()
  for (const route of ROUTES) {
    if (route.mod && typeof isModuleEnabled === 'function' && !isModuleEnabled(route.mod)) continue
    const key = keyOf(route)
    const place = named.get(key) || {}
    const name = textOf(place.name)
    const about = textOf(place.about)
    if (!found.has(key)) found.set(key, { key, mod: route.mod || null, name, about: name && about ? `${name}: ${about}` : about, routes: [] })
    found.get(key).routes.push(route)
  }
  return [...found.values()]
}

const describedOf = (modules) => [...new Set(modules.flatMap(m => [m.about, ...m.routes.map(route => route.description)]).filter(Boolean))]
const namedOf = (modules) => [...new Set(modules.flatMap(m => [m.name, m.key]).filter(Boolean))]

const pageOf = (m, pages, about, { alone, clear }) => {
  const root = pages.find(page => page.path === `/${m.key}`)
  if (!root) return pages[0]
  if (alone) return root
  const [best, next] = pages.filter(page => page !== root)
  const rivals = Math.max(root.score, about, next ? next.score : 0)
  return best && best.score - rivals >= clear ? best : root
}

const rank = (modules, named, score, { clear, lift, rest }) => {
  const seen = modules.map(m => {
    const pages = m.routes.map(route => ({ path: route.path, score: score(route.description) })).sort(byScore)
    const about = score(m.about)
    return { m, pages, about, score: Math.max(about, pages[0].score) }
  })
  const crowd = crowdOf(seen.map(found => found.score))
  return seen.map(({ m, pages, about, score: told }) => {
    const alone = named.alone(m.name) || named.alone(m.key)
    const found = Math.max(named.score(m.name), named.score(m.key), told - crowd >= lift ? rest * told : 0)
    return { key: m.key, mod: m.mod, path: pageOf(m, pages, about, { alone, clear }).path, score: found }
  }).sort(byScore)
}

const settle = (ranked, { floor, min, clear }) => {
  const options = ranked.filter(found => found.score >= floor).slice(0, OPTIONS)
  const [first, second] = ranked
  const jump = options.length && first.score >= min && (!second || first.score - second.score >= clear) ? first.path : null
  return { jump, options }
}

const resolve = async (query, { places, isModuleEnabled, embed } = {}) => {
  const asked = String(query || '').trim()
  const modules = modulesOf({ places, isModuleEnabled })
  const described = describedOf(modules)
  const worded = wordScorer(asked, [...namedOf(modules), ...described])
  const near = asked && typeof embed === 'function' ? await nearScorer(asked, described, embed) : null
  const named = nameScorer(asked, worded)
  if (near) {
    const found = settle(rank(modules, named, near, NEAR), NEAR)
    if (found.options.length) return found
  }
  return worded ? settle(rank(modules, named, worded, WORDED), WORDED) : { jump: null, options: [] }
}

module.exports = { ROUTES, MODULES, resolve }
