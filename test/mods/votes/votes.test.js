const { eq, ok, throwsAsync } = require('../../helpers/assert');
const { makeNetwork, makePeer } = require('../../helpers/setup');

const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

describe('votes: create + cast + list', (t) => {
  t('A proposes a vote', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('votes').createVote('Should we?', nextYear, ['YES', 'NO'], ['gov']);
    ok(r);
    const list = await A.use('votes').listAll('all');
    ok(list.length >= 1);
    const vote = list.find(v => v.question === 'Should we?');
    ok(vote);
  });

  t('A cannot vote on own proposal', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('votes').createVote('Q?', nextYear, ['YES', 'NO']);
    let rejected = false;
    try { await A.use('votes').voteOnVote(r.key, 'YES'); } catch (e) { rejected = true; }
    ok(rejected, 'creator self-vote is rejected');
    const v = await A.use('votes').getVoteById(r.key);
    ok(Number(v.totalVotes) === 0, 'no votes counted');
  });

  t('a deleted or unknown vote is not found, and no declared counts are shown for it', async () => {
    const net = makeNetwork(); const A = makePeer(net); const S = makePeer(net); A.setActor();
    const r = await A.use('votes').createVote('Gone?', nextYear, ['YES', 'NO']);
    await A.use('votes').deleteVoteById(r.key);
    let missing = false;
    try { await A.use('votes').getVoteById(r.key); } catch (_) { missing = true; }
    ok(missing, 'a deleted vote is not returned');
    const ssbS = await S.cooler.open();
    const forged = await new Promise((res, rej) => ssbS.publish({ type: 'tombstone', target: '%' + 'x'.repeat(43) + '=.sha256', deletedAt: new Date().toISOString() }, (e, m) => e ? rej(e) : res(m)));
    let unknown = false;
    try { await A.use('votes').getVoteById(forged.key); } catch (_) { unknown = true; }
    ok(unknown, 'an id that is not a vote is not returned as one');
  });

  t('A casts opinion on vote', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('votes').createVote('Q?', nextYear, ['YES', 'NO']);
    await A.use('votes').createOpinion(r.key, 'interesting');
  });

  t('B can vote on A proposal', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const r = await A.use('votes').createVote('Q?', nextYear, ['YES', 'NO']);
    B.setActor();
    await B.use('votes').voteOnVote(r.key, 'NO');
    const v = await B.use('votes').getVoteById(r.key);
    ok(v.totalVotes >= 1);
  });
});

describe('votes: results cannot be tampered with', (t) => {
  t('the author can withdraw a vote nobody has used yet', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('votes').createVote('Empty?', '2050-12-31', ['YES', 'NO']);
    await A.use('votes').deleteVoteById(r.key);
    ok(!(await A.use('votes').listAll('all')).some(v => v.id === r.key), 'gone');
  });

  t('once someone has voted, the author can neither edit nor delete it', async () => {
    const net = makeNetwork(); const A = makePeer(net); const B = makePeer(net);
    A.setActor();
    const r = await A.use('votes').createVote('Locked?', '2050-12-31', ['YES', 'NO']);
    B.setActor();
    await B.use('votes').voteOnVote(r.key, 'YES');
    A.setActor();
    await throwsAsync(() => A.use('votes').deleteVoteById(r.key), 'Vote locked');
    await throwsAsync(() => A.use('votes').updateVoteById(r.key, { question: 'Changed?', options: ['NO', 'YES'] }), 'Vote locked');
    eq((await A.use('votes').getVoteById(r.key)).question, 'Locked?', 'the question is unchanged');
  });

  t('a Parliament or Courts vote can never be removed by whoever opened it', async () => {
    const net = makeNetwork(); const A = makePeer(net); A.setActor();
    const r = await A.use('votes').createVote('Law?', '2050-12-31', ['YES', 'NO', 'ABSTENTION'], ['gov:term1', 'govMethod:DEMOCRACY', 'proposal']);
    await throwsAsync(() => A.use('votes').deleteVoteById(r.key), 'Vote locked');
  });
});

