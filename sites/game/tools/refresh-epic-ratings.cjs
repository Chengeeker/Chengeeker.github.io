#!/usr/bin/env node
'use strict';

// Optional Epic rating refresh tool. It reads ONLY public text of Epic product
// pages through Jina Reader, and never bypasses a site's access controls.
// Unlike Hexo scripts/, tools/ isn't auto-executed by "hexo generate".
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const ratingsPath = path.join(root, 'source', '_data', 'epic-ratings.json');
const postsDir = path.join(root, 'source', '_posts');
const fullRefresh = process.argv.includes('--all');
const dryRun = process.argv.includes('--dry-run');
const selfTest = process.argv.includes('--self-test');
const slugArg = process.argv.find(x => /^--slug=[a-z0-9._-]+$/i.test(x));
const selectedSlug = slugArg ? slugArg.slice('--slug='.length).toLowerCase() : null;
const limitArg = process.argv.find(x => /^--max=\d+$/.test(x));
const max = limitArg ? Number(limitArg.split('=')[1]) : Infinity;
const apiKey = process.env.JINA_API_KEY || '';

function parseOfficialRating(text) {
  if (typeof text !== 'string') return null;
  // Match only the official Epic player-rating panel. Do not mistake
  // age ratings, sale percentages, critic scores or version numbers for votes.
  const normalized = text.replace(/\s+/g, ' ');
  const match = normalized.match(
    /Epic Player Ratings\s+Captured from players in the Epic Games ecosystem\.\s+([0-5](?:\.\d{1,2})?)(?![.\d])/i
  );
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value >= 1 && value <= 5 ? value : null;
}

if (selfTest) {
  const accepted = parseOfficialRating(
    'Discover Browse News Example 4.6 Overview Epic Player Ratings ' +
    'Captured from players in the Epic Games ecosystem. 4.6 Example System Requirements'
  );
  const rejected = parseOfficialRating(
    'Example Age Rating: 18+ Review Score: 4.9 System Requirements'
  );
  if (accepted !== 4.6 || rejected !== null) throw new Error('Score parser self-test failed');
  console.log('Epic rating parser self-test passed');
  process.exit(0);
}

function readPosts() {
  const slugs = new Map();
  for (const file of fs.readdirSync(postsDir).filter(f => f.endsWith('.md'))) {
    const contents = fs.readFileSync(path.join(postsDir, file), 'utf8');
    for (const urlMatch of contents.matchAll(/https?:\/\/store\.epicgames\.com\/[^\s<>"')]+/gi)) {
      try {
        const u = new URL(urlMatch[0]);
        const match = u.pathname.match(/\/p\/([a-z0-9][a-z0-9._-]*)(?:\/|$)/i);
        if (match) {
          const slug = match[1].toLowerCase();
          if (!slugs.has(slug)) slugs.set(slug, u.href);
        }
      } catch {}
    }
  }
  return slugs;
}

async function getPublicScore(slug) {
  const officialUrl = 'https://store.epicgames.com/p/' + slug + '?lang=en-US';
  const headers = {'X-Respond-With':'text', 'Accept':'text/plain'};
  if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
  const response = await fetch('https://r.jina.ai/' + officialUrl, {
    headers,
    signal: AbortSignal.timeout(28000)
  });
  if (response.status === 401) {
    const error = new Error('Jina Reader 返回 401，当前出口需要免费 API Key 或稍后再试');
    error.blocked = true;
    throw error;
  }
  if (response.status === 403 || response.status === 429) {
    const error = new Error('Jina Reader 返回 HTTP ' + response.status);
    error.blocked = true;
    throw error;
  }
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const text = await response.text();
  if (/^(?:\s*\{.*AuthenticationRequiredError|.*Just a moment)/is.test(text.slice(0,450))) {
    return null;
  }
  return parseOfficialRating(text);
}

async function main() {
  const snapshot = JSON.parse(fs.readFileSync(ratingsPath, 'utf8'));
  if (!snapshot || !snapshot.ratings || typeof snapshot.ratings !== 'object') {
    throw new Error('epic-ratings.json 不符合预期结构');
  }
  const sourceSlugs = readPosts();
  if (selectedSlug && !sourceSlugs.has(selectedSlug)) {
    throw new Error('该 Epic slug 没有出现在游戏文章的购买链接中：' + selectedSlug);
  }
  const candidates = [...sourceSlugs.keys()].filter(slug =>
    (!selectedSlug || slug === selectedSlug) &&
    (fullRefresh || selectedSlug || !Object.hasOwn(snapshot.ratings, slug))
  ).slice(0, max);
  console.log('Epic source links:', sourceSlugs.size,
    '| to check:', candidates.length, '| existing scores:', Object.keys(snapshot.ratings).length);
  if (!candidates.length) return;
  let updated = 0, unavailable = 0, errors = 0, blocked = false;
  for (const slug of candidates) {
    try {
      const rating = await getPublicScore(slug);
      if (rating === null) {
        console.log('[no verified score]', slug);
        unavailable++;
      } else {
        console.log('[Epic official]', slug, rating.toFixed(1) + '/5');
        if (!dryRun) {
          snapshot.ratings[slug] = {
            value: rating,
            sourceUrl: sourceSlugs.get(slug),
            checkedAt: new Date().toISOString().slice(0, 10)
          };
          updated++;
        }
      }
    } catch (err) {
      console.log('[failed]', slug, err.message);
      errors++;
      if (err.blocked) {
        console.log('Skipping remaining requests to respect API limits and access controls.');
        blocked = true;
        break;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 3500)); // anonymous limit <=20 rpm
  }
  if (updated && !dryRun) {
    const temp = ratingsPath + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    fs.renameSync(temp, ratingsPath);
  }
  console.log({updated, unavailable, errors, blocked, dryRun});
  if (blocked) process.exitCode = 2;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
