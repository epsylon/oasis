const fs = require('fs');
const { eq, ok } = require('../../helpers/assert');

const VECTORS_FILE = require('../../../src/configs/state-manager').statePath('AI-routes-vectors.json');
const removeVectors = () => { try { if (fs.existsSync(VECTORS_FILE)) fs.unlinkSync(VECTORS_FILE); } catch (_) {} };
removeVectors();
process.on('exit', removeVectors);
const routesIndexPath = require.resolve('../../../src/AI/routes_index');
delete require.cache[routesIndexPath];
const routesIndex = require('../../../src/AI/routes_index');

const fakeEmbed = async (text) => {
  const t = String(text || '').toLowerCase();
  return [
    /(market|shop|buy|sell|product|store|vendor)/.test(t) ? 1 : 0,
    /(tribe|group|community|room|sub-tribe)/.test(t) ? 1 : 0,
    /(chat|message|messaging|pm|encrypted)/.test(t) ? 1 : 0,
    /(transfer|payment|wallet|money|eco|banking)/.test(t) ? 1 : 0,
    /(video|audio|image|document|file)/.test(t) ? 1 : 0
  ];
};

describe('ai: routes_index.resolve', (t) => {
  t('returns up to three options sorted by descending score', async () => {
    const found = await routesIndex.resolve('I want to buy something at a shop', { embed: fakeEmbed });
    ok(Array.isArray(found.options));
    ok(found.options.length <= 3);
    ok(found.options.length > 0);
    for (let i = 1; i < found.options.length; i++) ok(found.options[i].score <= found.options[i - 1].score, 'descending');
  });

  t('options expose path, key, score, mod', async () => {
    const found = await routesIndex.resolve('buy shop product', { embed: fakeEmbed });
    ok(found.options.length > 0);
    const it = found.options[0];
    ok(typeof it.path === 'string' && it.path.startsWith('/'));
    ok(typeof it.key === 'string' && it.path.startsWith('/' + it.key));
    ok(typeof it.score === 'number');
    ok('mod' in it, 'mod key present (may be null)');
  });

  t('isModuleEnabled filter excludes disabled mods', async () => {
    const allEnabled = await routesIndex.resolve('shops', { isModuleEnabled: () => true });
    ok(allEnabled.options.find(r => r.key === 'shops'));
    const shopsDisabled = await routesIndex.resolve('shops', { isModuleEnabled: (m) => m !== 'shopsMod' });
    ok(!shopsDisabled.options.find(r => r.key === 'shops'));
  });

  t('a query that matches nothing gives no jump and no options', async () => {
    const found = await routesIndex.resolve('zzz qqq xxx', { embed: fakeEmbed });
    eq(found.jump, null);
    eq(found.options.length, 0);
  });

  t('shop-related query offers /shops or /market', async () => {
    const found = await routesIndex.resolve('buy and sell products');
    const keys = found.options.map(r => r.key);
    ok(keys.includes('shops') || keys.includes('market'), `expected shops or market, got ${keys.join(',')}`);
  });

  t('the name of a place jumps to it, in the language of the viewer', async () => {
    const places = [{ key: 'shops', name: 'Tiendas', about: 'Descubre y gestiona tiendas en la red.' }];
    eq((await routesIndex.resolve('tiendas', { places })).jump, '/shops');
    eq((await routesIndex.resolve('shops', { places })).jump, '/shops');
  });
});

describe('ai: the suggestion follows the module you are in', (t) => {
  const state = require('../../../src/configs/shared-state');
  const m = (href, kind) => ({ href, title: href, kind, score: 0.5 });
  state.setMatchPool([m('/videos/v1', 'videos'), m('/forum/f1', 'forum'), m('/wiki/w1', 'wiki')]);
  state.setSectionMatches(new Map([['videos', [m('/videos/v1', 'videos'), m('/videos/v2', 'videos')]], ['tribes', [m('/tribe/t1', 'tribes')]], ['tribe', [m('/tribe/t1', 'tribes')]]]));

  t('a module page gets its own best match, other pages keep rotating', () => {
    eq(state.getSectionMatch('videos').href, '/videos/v1');
    eq(state.getSectionMatch('tribe').href, '/tribe/t1', 'detail pages of a module share its match');
    eq(state.getSectionMatch('activity'), null, 'pages without matches of their own fall back to the rotation');
    const seen = new Set([state.nextBestMatch().href, state.nextBestMatch().href, state.nextBestMatch().href]);
    eq(seen.size, 3, 'the rotation shows a different suggestion each time');
  });

  t('dismissing a module match moves to the next one of that module, then to the rotation', () => {
    state.dismissSuggestion('/videos/v1');
    eq(state.getSectionMatch('videos').href, '/videos/v2');
    state.dismissSuggestion('/videos/v2');
    eq(state.getSectionMatch('videos'), null);
    ok(!['/videos/v1', '/videos/v2'].includes(state.nextBestMatch().href), 'dismissed suggestions leave the rotation too');
  });

  t('only real suggestions can be dismissed', () => {
    ok(state.isKnownSuggestion('/tribe/t1'));
    ok(!state.isKnownSuggestion('/anything/else'), 'arbitrary links are ignored');
  });
});
