#!/usr/bin/env node
// Seeds the Firestore emulator with a small, deterministic library.
//
// The e2e suite asserts on real tale cards, which used to require production
// credentials. This script runs before Playwright inside `emulators:exec` and
// writes through the emulator's admin bypass, so no rules or auth are needed.

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-taletranscend';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const COLLECTION = 'v1/taletranscend/projects/v1/public/data/tales';
const SEED_COUNT = 25;

const now = Date.now();

function timestamp(offsetMs) {
  return new Date(now - offsetMs).toISOString();
}

function taleFields(index) {
  const publishedAt = timestamp(index * 60_000);
  return {
    title: { stringValue: `Ember Archive Tale ${String(index).padStart(2, '0')}` },
    authorId: { stringValue: 'seed-author' },
    authorName: { stringValue: 'Ember Scribe' },
    description: { stringValue: `Seeded tale ${index} for the CI archive.` },
    synopsis: { stringValue: `Seeded tale ${index} for the CI archive.` },
    coverUrl: { stringValue: '' },
    era: { stringValue: 'Second Age' },
    tags: { arrayValue: { values: [{ stringValue: 'ember' }, { stringValue: 'seed' }] } },
    tone: { stringValue: 'Mythic' },
    language: { stringValue: 'English' },
    audience: { stringValue: 'General' },
    visibility: { stringValue: 'public' },
    contentWarnings: { arrayValue: { values: [] } },
    chapterCount: { integerValue: '1' },
    wordCount: { integerValue: '1200' },
    estimatedReadMins: { integerValue: '6' },
    readCount: { integerValue: '0' },
    commentCount: { integerValue: '0' },
    reactionCount: { integerValue: '0' },
    bookmarkCount: { integerValue: '0' },
    status: { stringValue: 'published' },
    isFeatured: { booleanValue: false },
    isEditorsPick: { booleanValue: false },
    publishedAt: { timestampValue: publishedAt },
    createdAt: { timestampValue: publishedAt },
    updatedAt: { timestampValue: publishedAt },
  };
}

async function main() {
  const base = `http://${HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${COLLECTION}`;

  for (let index = 1; index <= SEED_COUNT; index += 1) {
    const id = `seed-tale-${String(index).padStart(2, '0')}`;
    // PATCH creates the document when absent and replaces it when present, so
    // re-running the script on a warm emulator is idempotent.
    const res = await fetch(`${base}/${id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields: taleFields(index) }),
    });
    if (!res.ok) {
      throw new Error(`seed ${id} failed: ${res.status} ${await res.text()}`);
    }
  }

  // One chapter and one comment on the first seeded tale, so pages that render
  // chapter lists, chapter bodies and comment threads have something populated
  // to measure (e2e/specs/contrast.spec.js). Kept on seed-tale-01 only.
  const chapterBody =
    'The archive breathed slowly beneath the vaulted ceiling, and the embers of ' +
    'twenty-five lanterns marked the passage of a second age of reading. ' +
    'Every chronicle left upon the long table carried a margin note in a hand ' +
    'no scribe in the hall could name.';
  const chapterRes = await fetch(`${base}/seed-tale-01/chapters/0`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        chapterNum: { integerValue: '1' },
        title: { stringValue: 'The First Ember' },
        content: { stringValue: chapterBody },
        wordCount: { integerValue: '1200' },
        estimatedReadMins: { integerValue: '6' },
      },
    }),
  });
  if (!chapterRes.ok) throw new Error(`seed chapter failed: ${chapterRes.status}`);

  const commentRes = await fetch(`${base}/seed-tale-01/comments/seed-comment-01`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        text: { stringValue: 'A seeded echo for the contrast harness.' },
        type: { stringValue: 'general' },
        authorId: { stringValue: 'seed-author' },
        authorName: { stringValue: 'Ember Scribe' },
        likeCount: { integerValue: '3' },
        replyCount: { integerValue: '0' },
        depth: { integerValue: '0' },
        createdAt: { timestampValue: new Date(now).toISOString() },
      },
    }),
  });
  if (!commentRes.ok) throw new Error(`seed comment failed: ${commentRes.status}`);

  console.log(`seeded ${SEED_COUNT} published tales into ${PROJECT_ID}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
