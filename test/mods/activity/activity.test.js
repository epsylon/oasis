const { eq, ok, notOk } = require('../../helpers/assert');
const { makeNetwork, makePeer } = require('../../helpers/setup');

const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

describe('activity: feed', (t) => {
  t('A creates a public tribe → A sees it in activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    await A.use('tribes').createTribe('Pub', '', null, '', [], false, 'strict', null, 'OPEN', '');
    const feed = await A.use('activity').listFeed('all');
    ok(Array.isArray(feed));
    const tribe = feed.find(a => a.type === 'tribe');
    ok(tribe);
  });

  t('A creates a private tribe → A (member) sees its create in activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    await A.use('tribes').createTribe('Hidden', '', null, '', [], true, 'strict', null, 'OPEN', '');
    const feed = await A.use('activity').listFeed('all');
    const tribe = feed.find(a => a.type === 'tribe');
    ok(tribe, 'A as member sees own private tribe creation');
  });

  t('B (non-member) does NOT see private tribe creation in activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    await A.use('tribes').createTribe('Secret', '', null, '', [], true, 'strict', null, 'OPEN', '');
    B.setActor();
    const feed = await B.use('activity').listFeed('all');
    const tribe = feed.find(a => a.type === 'tribe');
    ok(!tribe, 'B sees no private tribe activity');
  });
});

describe('activity: the feed cache under concurrent changes', (t) => {
  t('publishing something while the feed is being listed does not break the listing', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const activity = A.use('activity');
    const listing = activity.listFeed('all');
    activity.invalidateCache();
    const feed = await listing;
    ok(Array.isArray(feed), 'the listing that was running still answers');
    ok(Array.isArray(await activity.listFeed('all')), 'and the next one too');
  });
});

describe('activity: private task comment does not leak', (t) => {
  const start = () => new Date(Date.now() + 3600e3).toISOString();
  const end = () => new Date(Date.now() + 7200e3).toISOString();

  const commentOnTask = async (peer, taskKey) => {
    const ssb = await peer.cooler.open();
    return new Promise((res, rej) =>
      ssb.publish({ type: 'post', root: taskKey, text: 'a comment about the task' }, (e, r) => e ? rej(e) : res(r)));
  };

  t('author sees the comment on their own private task', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const task = await A.use('tasks').createTask('Secret task', 'd', start(), end(), 'HIGH', '', [], 'PRIVATE');
    await commentOnTask(A, task.key);
    const feed = await A.use('activity').listFeed('all');
    const comment = feed.find(a => a.type === 'post' && a.content && a.content.root === task.key);
    ok(comment, 'author sees the comment referencing their private task');
  });

  t('non-author does NOT see a comment referencing a private task', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const task = await A.use('tasks').createTask('Secret task', 'd', start(), end(), 'HIGH', '', [], 'PRIVATE');
    await commentOnTask(A, task.key);
    B.setActor();
    const feed = await B.use('activity').listFeed('all');
    const leaked = feed.find(a => a.type === 'post' && a.content && a.content.root === task.key);
    ok(!leaked, 'B must not see a comment that references a private task');
  });

  t('comment referencing a PUBLIC task is visible to others', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const task = await A.use('tasks').createTask('Open task', 'd', start(), end(), 'LOW', '', [], 'PUBLIC');
    await commentOnTask(A, task.key);
    B.setActor();
    const feed = await B.use('activity').listFeed('all');
    const comment = feed.find(a => a.type === 'post' && a.content && a.content.root === task.key);
    ok(comment, 'B sees comments on public tasks');
  });
});

describe('activity: vote tally matches the votes module', (t) => {
  const OPTS = ['YES', 'NO', 'ABSTENTION', 'CONFUSED', 'FOLLOW_MAJORITY', 'NOT_INTERESTED'];
  const deadline = () => new Date(Date.now() + 8 * 864e5).toISOString();

  t('activity aggregates votesVote and ignores non-owner content forgery', async () => {
    const net = makeNetwork();
    const A = makePeer(net); const B = makePeer(net); const C = makePeer(net); const D = makePeer(net);

    A.setActor();
    const v = await A.use('votes').createVote('Best pasta?', deadline());
    B.setActor(); await B.use('votes').voteOnVote(v.key, 'YES');
    C.setActor(); await C.use('votes').voteOnVote(v.key, 'NO');

    D.setActor();
    const ssbD = await D.cooler.open();
    await new Promise((res, rej) => ssbD.publish({
      type: 'votes', replaces: v.key, question: 'Best pasta?', options: OPTS,
      deadline: deadline(), createdBy: A.keypair.id, status: 'OPEN',
      votes: { YES: 99, NO: 0, ABSTENTION: 0, CONFUSED: 0, FOLLOW_MAJORITY: 0, NOT_INTERESTED: 0 },
      totalVotes: 99, voters: Array.from({ length: 99 }, (_, i) => '@ballotstuff' + i + '.ed25519'),
      createdAt: new Date().toISOString()
    }, (e) => e ? rej(e) : res()));

    A.setActor();
    const authoritative = await A.use('votes').getVoteById(v.key);
    const feed = await A.use('activity').listFeed('votes');
    const card = feed.find(a => a.type === 'votes' && a.content && a.content.question === 'Best pasta?');
    ok(card, 'the vote shows up as an activity card');
    eq(Number(card.content.totalVotes), Number(authoritative.totalVotes), 'activity total equals the votes module total');
    eq(Number(card.content.totalVotes), 2, 'only the two real votesVote ballots are counted');
    eq(Number(card.content.votes.YES), 1, 'YES tallied from the votesVote, not the forged 99');
    eq(Number(card.content.votes.NO), 1, 'NO tallied from the real ballot');
  });

  t('a vote with no ballots still shows up in activity (no card dropped)', async () => {
    const net = makeNetwork(); const A = makePeer(net);
    A.setActor();
    const v = await A.use('votes').createVote('Lonely poll?', deadline());
    const inAll = (await A.use('activity').listFeed('all')).find(a => a.type === 'votes' && a.content.question === 'Lonely poll?');
    const inVotes = (await A.use('activity').listFeed('votes')).find(a => a.type === 'votes' && a.content.question === 'Lonely poll?');
    ok(inAll, 'vote appears under the all feed');
    ok(inVotes, 'vote appears under the votes feed');
    eq(Number(inVotes.content.totalVotes), 0, 'zero ballots reported as zero');
    ok(v);
  });
});

describe('activity: own content survives log window', (t) => {
  t('own old feed appears in filter=feed despite heavy later traffic from others', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    await A.use('feed').createFeed('my ancient feed text');
    const ssbB = await B.cooler.open();
    for (let i = 0; i < 1100; i++) {
      await new Promise((res, rej) => ssbB.publish({ type: 'post', text: 'noise ' + i }, e => e ? rej(e) : res()));
    }
    A.setActor();
    A.use('activity').invalidateCache();
    const feed = await A.use('activity').listFeed('feed');
    const mine = feed.find(a => a.type === 'feed' && a.author === A.keypair.id);
    ok(mine, 'own old feed still appears in activity');
  });
});

describe('activity: foreign tombstone cannot hide content', (t) => {
  t('a tombstone by another author does not remove the victim feed from activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const r = await A.use('feed').createFeed('my persistent feed');
    const ssbB = await B.cooler.open();
    await new Promise((res, rej) => ssbB.publish({ type: 'tombstone', target: r.key, deletedAt: new Date().toISOString() }, e => e ? rej(e) : res()));
    A.use('activity').invalidateCache();
    const feed = await A.use('activity').listFeed('feed');
    const mine = feed.find(a => a.type === 'feed' && a.author === A.keypair.id);
    ok(mine, 'foreign tombstone ignored, own feed still visible');
  });

  t('a self tombstone still removes own content from activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('feed').createFeed('to be deleted');
    const ssbA = await A.cooler.open();
    await new Promise((res, rej) => ssbA.publish({ type: 'tombstone', target: r.key, deletedAt: new Date().toISOString() }, e => e ? rej(e) : res()));
    A.use('activity').invalidateCache();
    const feed = await A.use('activity').listFeed('feed');
    const mine = feed.find(a => a.type === 'feed' && a.content && a.content.text === 'to be deleted');
    ok(!mine, 'self tombstone still hides the content');
  });
});

describe('activity: unconfirmed transfer does not leak to third parties', (t) => {
  t('sender sees own unconfirmed transfer in activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    await A.use('transfers').createTransfer(B.keypair.id, 'Invoice - Shop order: Widget', '1.5', nextYear, [], 'ECONOMIC');
    const feed = await A.use('activity').listFeed('all');
    ok(feed.find(a => a.type === 'transfer'), 'sender sees the unconfirmed transfer');
  });

  t('recipient sees the unconfirmed transfer in activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    await A.use('transfers').createTransfer(B.keypair.id, 'Invoice - Shop order: Widget', '1.5', nextYear, [], 'ECONOMIC');
    B.setActor();
    const feed = await B.use('activity').listFeed('all');
    ok(feed.find(a => a.type === 'transfer'), 'recipient sees the unconfirmed transfer');
  });

  t('third party does NOT see the unconfirmed transfer in activity (all)', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net); const C = makePeer(net);
    A.setActor();
    await A.use('transfers').createTransfer(B.keypair.id, 'Invoice - Shop order: Widget', '1.5', nextYear, [], 'ECONOMIC');
    C.setActor();
    const feed = await C.use('activity').listFeed('all');
    ok(!feed.find(a => a.type === 'transfer'), 'third party sees no unconfirmed transfer');
  });

  t('third party does NOT see the unconfirmed transfer in the transfer filter tab', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net); const C = makePeer(net);
    A.setActor();
    await A.use('transfers').createTransfer(B.keypair.id, 'Invoice - Shop order: Widget', '1.5', nextYear, [], 'ECONOMIC');
    C.setActor();
    const feed = await C.use('activity').listFeed('transfer');
    ok(!feed.find(a => a.type === 'transfer'), 'third party sees no unconfirmed transfer in transfer tab');
  });

  t('a self-transfer (CLOSED) stays visible to third parties', async () => {
    const net = makeNetwork(); const A = makePeer(net); const C = makePeer(net);
    A.setActor();
    await A.use('transfers').createTransfer(A.keypair.id, 'self note', '2', nextYear, [], 'ECONOMIC');
    C.setActor();
    const feed = await C.use('activity').listFeed('all');
    ok(feed.find(a => a.type === 'transfer'), 'CLOSED self-transfer remains public');
  });
});

describe('activity: general OPEN chat replies surface in activity as a thread', (t) => {
  t('a general OPEN chat with messages appears as a chatThread (all)', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('chats').createChat('Lobby', 'general chat', null, 'general', 'OPEN', [], null);
    await A.use('chats').sendMessage(r.key, 'hello everyone');
    const feed = await A.use('activity').listFeed('all');
    const th = feed.find(a => a.type === 'chatThread' && a.content.chatRoot === r.key);
    ok(th, 'chatThread present in activity all');
    eq(th.content.title, 'Lobby');
    ok(th.content.replies.some(m => m.text === 'hello everyone'), 'reply text embedded');
  });

  t('the chatThread appears in the chat filter and carries the title', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('chats').createChat('Lobby2', 'general chat', null, 'general', 'OPEN', [], null);
    await A.use('chats').sendMessage(r.key, 'first message');
    const feed = await A.use('activity').listFeed('chat');
    const th = feed.find(a => a.type === 'chatThread' && a.content.chatRoot === r.key);
    ok(th, 'chatThread in chat filter');
    eq(th.content.title, 'Lobby2');
  });

  t('both the creation card and the thread appear when a chat has messages', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('chats').createChat('BothCard', 'g', null, 'general', 'OPEN', [], null);
    await A.use('chats').sendMessage(r.key, 'a message');
    const feed = await A.use('activity').listFeed('all');
    ok(feed.find(a => a.type === 'chat' && (a.rootId || a.id) === r.key), 'creation card present');
    ok(feed.find(a => a.type === 'chatThread' && a.content.chatRoot === r.key), 'thread present');
  });

  t('a third party sees the general OPEN chat thread', async () => {
    const net = makeNetwork(); const A = makePeer(net); const C = makePeer(net);
    A.setActor();
    const r = await A.use('chats').createChat('PublicRoom', 'g', null, 'general', 'OPEN', [], null);
    await A.use('chats').sendMessage(r.key, 'anyone can read this');
    C.setActor();
    const feed = await C.use('activity').listFeed('all');
    ok(feed.find(a => a.type === 'chatThread' && a.content.chatRoot === r.key), 'third party sees the thread');
  });

  t('every chat attachment format carries into the thread and the view renders it', async () => {
    const FORMATS = [
      { name: 'ImgRoom', mime: 'image/png', marker: 'zoom-link' },
      { name: 'VideoRoom', mime: 'video/mp4', marker: '<video' },
      { name: 'AudioRoom', mime: 'audio/mpeg', marker: '<audio' },
      { name: 'PdfRoom', mime: 'application/pdf', marker: '📄 PDF' },
      { name: 'TorrentRoom', mime: 'application/x-bittorrent', marker: '\u2B07' }
    ];
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    for (const f of FORMATS) {
      const r = await A.use('chats').createChat(f.name, 'g', null, 'general', 'OPEN', [], null);
      await A.use('chats').sendMessage(r.key, `sharing ${f.mime}`, '&aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=.sha256', null, f.mime);
    }
    const feed = await A.use('activity').listFeed('all');
    for (const f of FORMATS) {
      const th = feed.find(a => a.type === 'chatThread' && a.content.title === f.name);
      ok(th, `thread present for ${f.mime}`);
      const reply = th.content.replies.find(m => m.text === `sharing ${f.mime}`);
      ok(reply, `reply embedded for ${f.mime}`);
      eq(reply.mimeType, f.mime);
      ok(String(reply.image || '').startsWith('&'), `blob carried for ${f.mime}`);
    }
    const { activityView } = require('../../../src/views/activity_view');
    const html = String(await activityView(feed, 'chat', A.keypair.id, '', {}));
    for (const f of FORMATS) {
      ok(html.includes(f.marker), `activity renders ${f.mime} attachment (${f.marker})`);
    }
  });

  t('an attachment-only chat message still surfaces in the thread', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('chats').createChat('OnlyMedia', 'g', null, 'general', 'OPEN', [], null);
    await A.use('chats').sendMessage(r.key, '', '&bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb=.sha256', null, 'audio/ogg');
    const feed = await A.use('activity').listFeed('all');
    const th = feed.find(a => a.type === 'chatThread' && a.content.chatRoot === r.key);
    ok(th, 'thread present for attachment-only message');
    ok(th.content.replies.some(m => String(m.image || '').startsWith('&')), 'attachment reply embedded');
  });

  t('closing the chat removes its thread from activity', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('chats').createChat('Temp', 'g', null, 'general', 'OPEN', [], null);
    await A.use('chats').sendMessage(r.key, 'to be hidden');
    await A.use('chats').closeChatById(r.key);
    const feed = await A.use('activity').listFeed('all');
    ok(!feed.find(a => a.type === 'chatThread' && a.content.chatRoot === r.key), 'closed chat thread hidden');
    ok(!feed.find(a => a.type === 'chat' && (a.rootId || a.id) === r.key), 'closed chat card hidden');
  });
});

describe('activity: industry builds gated by approval', (t) => {
  t('a proposed build is hidden; it appears once the member vote approves it', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const created = await A.use('industry').createFacility({ name: 'GateBuild', sector: 'software', membershipPolicy: 'open', quorum: 2, majority: 0.5 });
    const facId = created.key || created.id;
    B.setActor(); await B.use('industry').joinFacility(facId); A.setActor();
    const bpForBuild = await A.use('industry').createBlueprint(facId, { name: 'Recipe', laborHours: 1 });
    const build = await A.use('industry').createBuild(facId, { blueprintId: bpForBuild.key, title: 'Batch', notes: 'go', startDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10), endDate: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10) });
    const buildId = build.key || build.id;
    const feedA = await A.use('activity').listFeed('all');
    ok(!feedA.find(a => a.type === 'industryBuild'), 'proposed build hidden');
    await A.use('industry').voteBuild(buildId, 'yes');
    B.setActor(); await B.use('industry').voteBuild(buildId, 'yes');
    const feedB = await B.use('activity').listFeed('all');
    ok(feedB.find(a => a.type === 'industryBuild' && a.id === buildId), 'approved build visible');
  });
});

describe('activity: the TOP filter', (t) => {
  t('orders the feed by the most active inhabitant', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    const publish = (peer, content) => new Promise((res, rej) =>
      peer.node.publish(content, (e) => e ? rej(e) : res()));

    B.setActor();
    await publish(B, { type: 'post', text: 'b only one' });

    A.setActor();
    await publish(A, { type: 'post', text: 'a one' });
    await publish(A, { type: 'post', text: 'a two' });
    await publish(A, { type: 'post', text: 'a three' });

    const activity = A.use('activity');
    activity.invalidateCache();
    const top = await activity.listFeed('top');
    ok(top.length >= 4, 'everything is listed');
    eq(top[0].author, A.keypair.id, 'the busiest inhabitant leads');
    eq(top[0].authorActions, 3, 'and carries their action count');
    eq(top[top.length - 1].author, B.keypair.id, 'the quietest one closes');
  });
});

describe('activity: every card can be visited', (t) => {
  t('a feed entry links to its own page', () => {
    const { getViewDetailsAction } = require('../../../src/views/activity_view');
    const href = getViewDetailsAction('feed', { id: '%f.sha256', content: {} });
    eq(href, `/feed/${encodeURIComponent('%f.sha256')}`, 'the feed card points at the feed detail');
  });
});

describe('activity: wiki pages surface as cards', (t) => {
  t('a wiki page appears in the feed and under the wiki filter, once even after edits', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const created = await A.use('wiki').createPage({ title: 'Field guide', body: 'v1', tags: ['nature'] });
    await A.use('wiki').updatePage(created.key, { body: 'v2', summary: 'typo' });
    const all = await A.use('activity').listFeed('all');
    const wikiActions = all.filter(a => a.type === 'wikiPage');
    eq(wikiActions.length, 1, 'one card for the page, not one per version');
    const wikiOnly = await A.use('activity').listFeed('wiki');
    eq(wikiOnly.length, 1, 'the wiki filter lists it');
    const { activityView } = require('../../../src/views/activity_view');
    const html = String(await activityView(all, 'wiki', A.keypair.id, '', {}));
    ok(html.includes('Field guide') && html.includes('/wiki/'), 'the card shows the title and links to the wiki');
    ok(html.includes('name="filter" value="wiki"') || html.includes('value="wiki"'), 'the WIKI chip is offered');
  });
});

describe('activity: emergencies surface as cards', (t) => {
  t('an emergency appears in the feed, under the emergency filter, once even after an update', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const created = await A.use('emergencies').createEmergency({ title: 'Bridge closed', text: 'detour', category: 'SECURITY', tags: ['traffic'] });
    await A.use('emergencies').updateEmergency(created.key, { text: 'detour via north' });
    const all = await A.use('activity').listFeed('all');
    eq(all.filter(a => a.type === 'emergency').length, 1, 'one card for the emergency, not one per version');
    const only = await A.use('activity').listFeed('emergency');
    eq(only.length, 1, 'the emergency filter lists it');
    const { activityView } = require('../../../src/views/activity_view');
    const html = String(await activityView(all, 'emergency', A.keypair.id, '', {}));
    ok(html.includes('Bridge closed') && html.includes('/emergencies/'), 'the card shows the title and links to the emergency');
  });
});

describe('activity: mailing lists surface as cards, closed ones never do', (t) => {
  t('an OPEN list appears once under the mailing filter; a CLOSED list leaves no public trace', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const created = await A.use('mailing').createList({ title: 'Neighbours', description: 'Street news', listType: 'OPEN', tags: ['street'] });
    await A.use('mailing').updateList(created.key, { description: 'Street news, revised' });
    await A.use('mailing').createList({ title: 'Secret circle', listType: 'CLOSED' });
    const all = await A.use('activity').listFeed('all');
    const listActions = all.filter(a => a.type === 'mailingList');
    eq(listActions.length, 1, 'one card for the list, not one per version, and none for the closed list');
    const only = await A.use('activity').listFeed('mailing');
    eq(only.length, 1, 'the mailing filter lists it');
    const { activityView } = require('../../../src/views/activity_view');
    const html = String(await activityView(all, 'mailing', A.keypair.id, '', {}));
    ok(html.includes('Neighbours') && html.includes('/mailing/'), 'the card shows the title and links to the list');
    ok(!html.includes('Secret circle'), 'the closed list never surfaces');
  });
});

describe('activity: podcasts surface as cards', (t) => {
  t('a channel and its episode appear under the podcast filter, once each even after edits', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const ch = await A.use('podcasts').createChannel({ title: 'Night talks', category: 'TALK' });
    const ep = await A.use('podcasts').addEpisode(ch.key, { title: 'Pilot', media: '\n[audio:p.mp3](&p.sha256)' });
    await A.use('podcasts').updateEpisode(ep.key, { title: 'Pilot (fixed)' });
    const only = await A.use('activity').listFeed('podcast');
    eq(only.length, 2, 'one card for the channel and one for the episode');
    const { activityView } = require('../../../src/views/activity_view');
    const html = String(await activityView(only, 'podcast', A.keypair.id, '', {}));
    ok(html.includes('Night talks') && html.includes('/podcasts/episode/'), 'cards link to the channel and the episode');
  });
});

describe('activity: phone events stay in the phone module', (t) => {
  t('a voicemail left for you produces no activity card', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const share = { key: 'k', manifestBlobId: '&m.sha256' };
    await A.use('pm').sendPam(B.keypair.id, share, 5);
    const ssb = await A.cooler.open();
    await new Promise((res, rej) => ssb.publish({ type: 'pam', from: A.keypair.id, to: [A.keypair.id, B.keypair.id], share, durationSec: 5, sentAt: new Date().toISOString(), private: true }, (e, r) => e ? rej(e) : res(r)));
    B.setActor();
    const feed = await B.use('activity').listFeed('all');
    ok(!feed.some(a => a.type === 'pam'), 'no card for the voicemail, boxed or not');
    ok(!feed.some(a => a.content && a.content.private === true), 'nothing private ever becomes a card');
  });
});

describe('activity: versions republished by other inhabitants', (t) => {
  const pub = (P, content) => new Promise((res, rej) => P.node.publish(content, (e, m) => e ? rej(e) : res(m)));
  const raw = (net, key) => net.log.find(m => m.key === key).value.content;
  const offer = (A, title) => A.use('jobs').createJob({ title, description: 'd', location: 'remote', job_type: 'freelancer', job_time: 'partial', vacants: 1, salary: '', requirements: '', tags: [], status: 'OPEN' });
  const jobs = (feed, ...titles) => feed.filter(a => a.type === 'job' && titles.includes(a.content && a.content.title));

  t('a chain crossing other authors is one action, by its author, with its latest content', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net); const C = makePeer(net);
    A.setActor();
    const r = await offer(A, 'Baker');
    const b = await pub(B, { ...raw(net, r.key), replaces: r.key });
    const c = await pub(C, { ...raw(net, b.key), replaces: b.key });
    await pub(A, { ...raw(net, c.key), title: 'Baker II', replaces: c.key });
    A.use('activity').invalidateCache();
    const list = jobs(await A.use('activity').listFeed('all'), 'Baker', 'Baker II');
    eq(list.length, 1);
    eq(list[0].author, A.keypair.id);
    eq(list[0].content.title, 'Baker II');
  });

  t('a foreign copy whose original is gone stays hidden, an own version whose original is gone stays', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net); const C = makePeer(net);
    A.setActor();
    const missing = '%missing00000000000000000000000000000000000.sha256';
    const b = await pub(B, { type: 'job', title: 'Ghost', author: A.keypair.id, status: 'OPEN', replaces: missing, createdAt: new Date().toISOString() });
    await pub(C, { ...raw(net, b.key), replaces: b.key });
    await pub(A, { type: 'job', title: 'Lonely', author: A.keypair.id, status: 'OPEN', replaces: missing, createdAt: new Date().toISOString() });
    A.use('activity').invalidateCache();
    const feed = await A.use('activity').listFeed('all');
    eq(jobs(feed, 'Ghost').length, 0);
    eq(jobs(feed, 'Lonely').length, 1);
  });

  t('a foreign version never changes the action', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const r = await offer(A, 'Cook');
    await pub(B, { ...raw(net, r.key), title: 'Cook by B', replaces: r.key });
    A.use('activity').invalidateCache();
    const list = jobs(await A.use('activity').listFeed('all'), 'Cook', 'Cook by B');
    eq(list.length, 1);
    eq(list[0].content.title, 'Cook');
    eq(list[0].author, A.keypair.id);
  });
});

describe('activity: an inhabitant who updates the profile', (t) => {
  t('shows once per 24 hours with the latest profile, keeping the last picture, and ignores aliases set by others', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net); A.setActor();
    const ssb = await A.cooler.open();
    const pub = (c) => new Promise((res, rej) => ssb.publish(c, (e, m) => e ? rej(e) : res(m)));
    const id = A.keypair.id;
    const img = '&' + 'i'.repeat(43) + '=.sha256';
    await pub({ type: 'about', about: id, name: 'Ana', description: 'hola', image: img });
    await pub({ type: 'about', about: id, name: 'Ana', description: 'hola de nuevo' });
    await pub({ type: 'about', about: id, name: 'Ana2', description: 'otra' });
    B.setActor();
    const ssbB = await B.cooler.open();
    await new Promise((res, rej) => ssbB.publish({ type: 'about', about: id, name: 'Ana (alias)' }, (e, m) => e ? rej(e) : res(m)));
    A.setActor();
    const abouts = (await A.use('activity').listFeed('all')).filter(a => a.type === 'about' && (a.content.about || a.author) === id);
    eq(abouts.length, 1, 'a single card for the inhabitant');
    eq(abouts[0].content.name, 'Ana2', 'with the latest name');
    eq(abouts[0].content.image, img, 'and the last picture they published');
    eq(abouts[0].author, id, 'from their own profile, not from an alias');
  });
});
