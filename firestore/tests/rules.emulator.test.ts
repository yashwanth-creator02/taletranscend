// firestore/tests/rules.emulator.test.ts
//
// Emulator-backed tests for firestore.rules. These run against a REAL
// Firestore emulator (not mocks), which is the only way to actually verify
// rule behavior — see docs/MIGRATION_PLAN.md Phase 2 and the audit's
// Critical Findings #1 and #2, both of which a suite like this would have
// caught before they ever shipped.
//
// Run with: npm run test:rules
// (wraps this in `firebase emulators:exec`, which starts a local Firestore
// emulator, runs this file against it, then shuts the emulator down)
//
// Requires: firebase-tools (devDependency, already added) and a local Java
// runtime (the emulator itself is a JVM process — install a JRE if
// `npm run test:rules` fails with a Java-related error).

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { setDoc, doc, updateDoc, writeBatch, increment, serverTimestamp } from 'firebase/firestore';

const PROJECT_ID = 'taletranscend-rules-test';
const ROOT = 'v1/taletranscend/projects/v1';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      // Read the SAME file the deploy config ships (firebase.json: "firestore.rules"),
      // so these tests always describe the deployed ruleset.
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

/** Seeds a published tale authored by `authorUid`, bypassing rules (admin SDK context). */
async function seedTale(
  authorUid: string,
  taleId: string,
  overrides: Record<string, unknown> = {}
) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `${ROOT}/public/data/tales/${taleId}`), {
      authorId: authorUid,
      title: 'A Test Tale',
      synopsis: '',
      description: '',
      coverUrl: '',
      era: '',
      tone: '',
      language: 'en',
      audience: '',
      worldSetting: '',
      authorNotes: '',
      chapterCount: 1,
      wordCount: 100,
      estimatedReadMins: 1,
      status: 'published',
      visibility: 'public',
      tags: [],
      contentWarnings: [],
      searchKeywords: [],
      isFeatured: false,
      isEditorsPick: false,
      readCount: 0,
      commentCount: 0,
      reactionCount: 0,
      bookmarkCount: 0,
      submittedAt: new Date(),
      publishedAt: new Date(),
      createdAt: new Date(),
      // Seeded 10s in the past, not "now": respectsCooldown() requires 5s
      // since the last update, and tests that seed then immediately update
      // in the same run would otherwise be correctly rejected by that same
      // rule — this isn't a rules bug, it's a test-data bug.
      updatedAt: new Date(Date.now() - 10_000),
      ...overrides,
    });
  });
}

describe('tales/{taleId} — reactionCount permission (Critical Finding #2)', () => {
  it('a non-author CANNOT do a full update of someone else’s tale', async () => {
    await seedTale('author-1', 'tale-1');
    const readerCtx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(readerCtx.firestore(), `${ROOT}/public/data/tales/tale-1`), {
        title: 'Hijacked title',
      })
    );
  });

  it('a non-author CANNOT increment reactionCount without creating their own reaction', async () => {
    await seedTale('author-1', 'tale-1');
    const readerCtx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(readerCtx.firestore(), `${ROOT}/public/data/tales/tale-1`), {
        reactionCount: increment(1),
      })
    );
  });

  it('a non-author CAN add a resonance atomically with their reaction doc', async () => {
    await seedTale('author-1', 'tale-1');
    const readerCtx = testEnv.authenticatedContext('reader-1');
    const readerDb = readerCtx.firestore();
    const batch = writeBatch(readerDb);
    batch.set(doc(readerDb, `${ROOT}/public/data/tales/tale-1/reactions/reader-1`), {
      userId: 'reader-1',
      taleId: 'tale-1',
      type: 'like',
      createdAt: serverTimestamp(),
      reactedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(readerDb, `${ROOT}/public/data/tales/tale-1`), {
      reactionCount: increment(1),
    });
    await assertSucceeds(batch.commit());
  });

  it('a non-author CANNOT sneak other field changes in alongside reactionCount', async () => {
    await seedTale('author-1', 'tale-1');
    const readerCtx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(readerCtx.firestore(), `${ROOT}/public/data/tales/tale-1`), {
        reactionCount: increment(1),
        title: 'Sneaky rename',
      })
    );
  });

  it('the author CAN still do a full update, including reactionCount', async () => {
    await seedTale('author-1', 'tale-1');
    const authorCtx = testEnv.authenticatedContext('author-1');
    await assertSucceeds(
      updateDoc(doc(authorCtx.firestore(), `${ROOT}/public/data/tales/tale-1`), {
        title: 'A Test Tale',
        synopsis: '',
        description: '',
        coverUrl: '',
        era: '',
        tone: '',
        language: 'en',
        audience: '',
        worldSetting: '',
        authorNotes: '',
        chapterCount: 1,
        wordCount: 100,
        estimatedReadMins: 1,
        status: 'published',
        visibility: 'public',
        tags: [],
        contentWarnings: [],
        searchKeywords: [],
        isFeatured: false,
        isEditorsPick: false,
        readCount: 0,
        commentCount: 0,
        reactionCount: 1,
        bookmarkCount: 0,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('an unauthenticated user cannot react at all', async () => {
    await seedTale('author-1', 'tale-1');
    const anonCtx = testEnv.unauthenticatedContext();
    await assertFails(
      updateDoc(doc(anonCtx.firestore(), `${ROOT}/public/data/tales/tale-1`), {
        reactionCount: increment(1),
      })
    );
  });
});

describe('users/{userId}/progress/{taleId} — subcollection model (Phase 2 schema fix)', () => {
  it('the owner CAN write the real shape cloudProgress.service.js sends (lastReadAt only)', async () => {
    const uid = 'reader-1';
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/tale-1`),
        { lastReadAt: serverTimestamp() },
        { merge: true }
      )
    );
  });

  it('the owner CAN also include the optional totalReadTimeMs field', async () => {
    const uid = 'reader-1';
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/tale-1`),
        { lastReadAt: serverTimestamp(), totalReadTimeMs: 42000 },
        { merge: true }
      )
    );
  });

  it('a DIFFERENT user cannot write to someone else’s progress doc', async () => {
    const ctx = testEnv.authenticatedContext('attacker');
    await assertFails(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/reader-1/readerProgress/tale-1`),
        { lastReadAt: serverTimestamp() },
        { merge: true }
      )
    );
  });

  it('the owner CAN write chapter-level scroll progress to the chapters subcollection', async () => {
    const uid = 'reader-1';
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/tale-1/chapters/0`),
        {
          scrollPercent: 42,
          lastCharacterOffset: 1200,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
    );
  });
});

describe('users/{userId}/drafts/{draftId} — authoring write contract (P0 regression)', () => {
  const uid = 'author-1';

  /** Seeds a draft bypassing rules (admin SDK context). */
  async function seedDraft(draftId: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/${draftId}`), {
        authorId: uid,
        title: 'A Draft',
        status: 'draft',
        createdAt: new Date(),
        updatedAt: new Date(Date.now() - 10_000),
      });
    });
  }

  it('the owner CAN create a draft with the shape cloud.js sends', async () => {
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1`), {
        authorId: uid,
        title: 'Legend of the Roots',
        synopsis: '',
        status: 'draft',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('a draft WITHOUT authorId is denied (the bug this suite now guards)', async () => {
    const ctx = testEnv.authenticatedContext(uid);
    await assertFails(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1`), {
        title: 'Legend of the Roots',
        status: 'draft',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('a draft WITHOUT status is denied', async () => {
    const ctx = testEnv.authenticatedContext(uid);
    await assertFails(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1`), {
        authorId: uid,
        title: 'Legend of the Roots',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('the owner CAN update their own draft after the cooldown', async () => {
    await seedDraft('draft-1');
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1`), {
        authorId: uid,
        title: 'A Revised Draft',
        status: 'draft',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('the owner CANNOT reassign a draft to another author', async () => {
    await seedDraft('draft-1');
    const ctx = testEnv.authenticatedContext(uid);
    await assertFails(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1`), {
        authorId: 'author-2',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('the owner CAN still update a legacy draft that has no authorId', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/legacy-1`), {
        title: 'Legacy Draft',
        status: 'draft',
        createdAt: new Date(),
        updatedAt: new Date(Date.now() - 10_000),
      });
    });
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/legacy-1`), {
        title: 'Legacy Draft Revised',
        status: 'draft',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('the owner CAN create a draft chapter with index and createdAt', async () => {
    await seedDraft('draft-1');
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1/chapters/0`), {
        chapterNum: 1,
        title: 'The Beginning',
        content: 'Once upon a time...',
        wordCount: 4,
        index: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('a draft chapter WITHOUT index is denied', async () => {
    await seedDraft('draft-1');
    const ctx = testEnv.authenticatedContext(uid);
    await assertFails(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1/chapters/0`), {
        chapterNum: 1,
        title: 'The Beginning',
        content: 'Once upon a time...',
        wordCount: 4,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('the owner CAN update a draft chapter (respecting the 5s cooldown)', async () => {
    await seedDraft('draft-1');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1/chapters/0`), {
        chapterNum: 1,
        title: 'The Beginning',
        content: 'Once upon a time...',
        wordCount: 4,
        index: 0,
        createdAt: new Date(),
        updatedAt: new Date(Date.now() - 10_000),
      });
    });
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/drafts/draft-1/chapters/0`), {
        chapterNum: 1,
        title: 'The Beginning, Revised',
        content: 'Once upon a time, again...',
        wordCount: 5,
        index: 0,
        updatedAt: serverTimestamp(),
      })
    );
  });
});

describe('users/{userId}/followers/{followerUid} — cross-user write (proactive fix)', () => {
  it('user A CAN create a "followers" entry under user B (A is the follower)', async () => {
    const ctxA = testEnv.authenticatedContext('user-a');
    await assertSucceeds(
      setDoc(doc(ctxA.firestore(), `${ROOT}/users/user-b/followers/user-a`), {
        followedAt: serverTimestamp(),
      })
    );
  });

  it('user A CANNOT create a followers entry claiming to be someone else (user C)', async () => {
    const ctxA = testEnv.authenticatedContext('user-a');
    await assertFails(
      setDoc(doc(ctxA.firestore(), `${ROOT}/users/user-b/followers/user-c`), {
        followedAt: serverTimestamp(),
      })
    );
  });
});

describe('inquiries/{inquiryId} — author reply/report/block allowance', () => {
  /** Seeds an inquiry sent by `senderUid` to `authorUid`, bypassing rules (admin SDK context). */
  async function seedInquiry(inquiryId: string, authorUid: string, senderUid: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${ROOT}/inquiries/${inquiryId}`), {
        authorId: authorUid,
        senderId: senderUid,
        taleId: 'tale-1',
        message: 'A question about the second fragment.',
        status: 'sent',
        createdAt: new Date(),
      });
    });
  }

  it('the author CAN mark an inquiry replied (the replyToMissive flow)', async () => {
    await seedInquiry('inq-1', 'author-1', 'reader-1');
    const authorCtx = testEnv.authenticatedContext('author-1');
    await assertSucceeds(
      updateDoc(doc(authorCtx.firestore(), `${ROOT}/inquiries/inq-1`), {
        status: 'replied',
        replyText: 'Thank you for asking.',
        replyAuthorName: 'author-1',
        repliedAt: serverTimestamp(),
      })
    );
  });

  it('a different user CANNOT update someone else’s inquiry', async () => {
    await seedInquiry('inq-1', 'author-1', 'reader-1');
    const otherCtx = testEnv.authenticatedContext('reader-2');
    await assertFails(
      updateDoc(doc(otherCtx.firestore(), `${ROOT}/inquiries/inq-1`), {
        status: 'blocked',
      })
    );
  });

  it('the sender CANNOT update their own inquiry', async () => {
    await seedInquiry('inq-1', 'author-1', 'reader-1');
    const senderCtx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(senderCtx.firestore(), `${ROOT}/inquiries/inq-1`), {
        status: 'blocked',
      })
    );
  });

  it('an admin CAN update any inquiry', async () => {
    await seedInquiry('inq-1', 'author-1', 'reader-1');
    const adminCtx = testEnv.authenticatedContext('admin-1', { admin: true });
    await assertSucceeds(
      updateDoc(doc(adminCtx.firestore(), `${ROOT}/inquiries/inq-1`), {
        status: 'reported',
        isReported: true,
      })
    );
  });
});

describe('users/{userId}/notifications/{notificationId} — read/pin allowance', () => {
  /** Seeds a notification for `ownerUid`, bypassing rules (admin SDK context). */
  async function seedNotification(
    ownerUid: string,
    notificationId: string,
    overrides: Record<string, unknown> = {}
  ) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${ownerUid}/notifications/${notificationId}`),
        {
          type: 'new_chapter',
          title: 'A Test Notice',
          body: '',
          isRead: false,
          createdAt: new Date(),
          ...overrides,
        }
      );
    });
  }

  it('the owner CAN pin a notice (the floating-trigger pin control)', async () => {
    await seedNotification('reader-1', 'n1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), { isPinned: true })
    );
  });

  it('the owner CAN unpin a notice again', async () => {
    await seedNotification('reader-1', 'n1', { isPinned: true });
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        isPinned: false,
      })
    );
  });

  it('the owner CAN still mark a notice read alongside the pin allowlist', async () => {
    await seedNotification('reader-1', 'n1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        isRead: true,
        readAt: serverTimestamp(),
      })
    );
  });

  it('the owner CANNOT smuggle content edits through the pin update path', async () => {
    await seedNotification('reader-1', 'n1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        isPinned: true,
        title: 'Tampered',
      })
    );
  });

  it('a DIFFERENT user CANNOT pin someone else’s notice', async () => {
    await seedNotification('reader-1', 'n1');
    const ctx = testEnv.authenticatedContext('attacker');
    await assertFails(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), { isPinned: true })
    );
  });

  it('rejects a non-boolean read state', async () => {
    await seedNotification('reader-1', 'n1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        isRead: 'true',
      })
    );
  });

  it('rejects a non-boolean pin state', async () => {
    await seedNotification('reader-1', 'n1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        isPinned: 'yes',
      })
    );
  });

  it('rejects a non-timestamp read timestamp', async () => {
    await seedNotification('reader-1', 'n1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        isRead: true,
        readAt: 'yesterday',
      })
    );
  });
});

describe('Global fallback — deny-all for unmatched paths (Critical Finding #1 regression guard)', () => {
  it('denies reads/writes to a path outside the v1/taletranscend/projects/v1 prefix', async () => {
    const ctx = testEnv.authenticatedContext('someone');
    // A flat/unprefixed path (the shape Phase 1 would have used, and the
    // shape a future accidental regression might reintroduce) should never
    // be reachable — it must fall through to the deny-all fallback.
    await assertFails(setDoc(doc(ctx.firestore(), 'tales/tale-1'), { title: 'wrong prefix' }));
  });

  it('denies a write to the correct collection name under the WRONG prefix', async () => {
    const ctx = testEnv.authenticatedContext('someone');
    await assertFails(
      setDoc(doc(ctx.firestore(), 'v2/taletranscend/projects/v1/public/data/tales/tale-1'), {
        title: 'wrong version segment',
      })
    );
  });
});

describe('users/{userId}/readerProgress — key allowlist (unbounded-field hardening)', () => {
  it('the owner CAN write the documented tale-level fields', async () => {
    const uid = 'reader-1';
    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/tale-1`),
        {
          status: 'finished',
          finishedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
          taleTitle: 'A Tale',
          coverUrl: '',
          chapterCount: 3,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
    );
  });

  it('the owner CANNOT smuggle an unlisted field into tale-level progress', async () => {
    const uid = 'reader-1';
    const ctx = testEnv.authenticatedContext(uid);
    await assertFails(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/tale-1`),
        { lastReadAt: serverTimestamp(), secretBlob: 'x'.repeat(100) },
        { merge: true }
      )
    );
  });

  it('the owner CANNOT smuggle an unlisted field into chapter progress', async () => {
    const uid = 'reader-1';
    const ctx = testEnv.authenticatedContext(uid);
    await assertFails(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/tale-1/chapters/0`),
        { scrollPercent: 10, updatedAt: serverTimestamp(), extra: 'nope' },
        { merge: true }
      )
    );
  });
});

describe('users/{userId}/notifications — claims are the only admin authority', () => {
  it('a non-admin CANNOT create a notification for another user', async () => {
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/author-1/notifications/n1`), {
        type: 'system',
        title: 'Hello',
        body: 'Body',
        isRead: false,
        createdAt: serverTimestamp(),
      })
    );
  });

  it('a user whose profile doc says role: admin still CANNOT create one', async () => {
    // The client gate (admin.service.js) is claims-only, so the rules must be
    // too. A role field in the profile document grants nothing.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1`), {
        name: 'Reader',
        role: 'admin',
        joinedAt: new Date(),
        updatedAt: new Date(),
      });
    });
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      setDoc(doc(ctx.firestore(), `${ROOT}/users/author-1/notifications/n1`), {
        type: 'system',
        title: 'Hello',
        body: 'Body',
        isRead: false,
        createdAt: serverTimestamp(),
      })
    );
  });

  it('an admin CAN create a notification for another user', async () => {
    const adminCtx = testEnv.authenticatedContext('admin-1', { admin: true });
    await assertSucceeds(
      setDoc(doc(adminCtx.firestore(), `${ROOT}/users/author-1/notifications/n1`), {
        type: 'system',
        title: 'Hello',
        body: 'Body',
        actionUrl: '/library',
        isRead: false,
        createdAt: serverTimestamp(),
      })
    );
  });

  it('the owner CAN mark a notification read with isRead + readAt', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        type: 'system',
        title: 'Hello',
        body: 'Body',
        isRead: false,
        createdAt: new Date(),
      });
    });
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), `${ROOT}/users/reader-1/notifications/n1`), {
        isRead: true,
        readAt: serverTimestamp(),
      })
    );
  });
});

describe('public/data/tales — publish payload contract (P0 regression)', () => {
  const authorUid = 'author-1';

  /**
   * The exact tale payload publish.js Step 3 sends. Kept literal rather than
   * imported so a change to the client contract has to be mirrored here
   * deliberately — and a mismatch then fails loudly instead of silently.
   */
  const publishTalePayload = () => ({
    title: 'A Published Tale',
    authorId: authorUid,
    authorName: 'Scribe',
    authorEmail: 'scribe@example.com',
    description: 'Desc',
    synopsis: '',
    coverUrl: '',
    era: '',
    tags: [],
    tone: 'Mythic',
    language: 'English',
    visibility: 'public',
    audience: 'General',
    publicationStatus: 'ongoing',
    contentWarnings: [],
    worldSetting: '',
    authorNotes: '',
    chapterCount: 1,
    wordCount: 100,
    estimatedReadMins: 1,
    readCount: 0,
    commentCount: 0,
    reactionCount: 0,
    bookmarkCount: 0,
    status: 'published',
    isFeatured: false,
    isEditorsPick: false,
    searchKeywords: [],
    submittedAt: serverTimestamp(),
    reviewedAt: serverTimestamp(),
    reviewedBy: 'auto-approve',
    rejectionReason: null,
    moderationNotes: null,
    publishedAt: serverTimestamp(),
    lastChapterAddedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  });

  it('the author CAN create a tale already published, exactly as publish.js sends it', async () => {
    const ctx = testEnv.authenticatedContext(authorUid);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), `${ROOT}/public/data/tales/new-tale`), publishTalePayload())
    );
  });

  it("status 'pending' — what publish.js used to send — is DENIED", async () => {
    const ctx = testEnv.authenticatedContext(authorUid);
    await assertFails(
      setDoc(doc(ctx.firestore(), `${ROOT}/public/data/tales/new-tale`), {
        ...publishTalePayload(),
        status: 'pending',
      })
    );
  });

  it("visibility 'unlisted' — an option the editor offers — is accepted", async () => {
    const ctx = testEnv.authenticatedContext(authorUid);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), `${ROOT}/public/data/tales/new-tale`), {
        ...publishTalePayload(),
        visibility: 'unlisted',
      })
    );
  });

  it('the payload stays within the 40-field cap the create rule enforces', async () => {
    expect(Object.keys(publishTalePayload()).length).toBeLessThanOrEqual(40);
  });

  it('the author CAN create a chapter with index + createdAt, as publish.js sends it', async () => {
    await seedTale(authorUid, 'new-tale');
    const ctx = testEnv.authenticatedContext(authorUid);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), `${ROOT}/public/data/tales/new-tale/chapters/0`), {
        chapterNum: 1,
        title: 'The Beginning',
        content: 'Once upon a time...',
        wordCount: 4,
        index: 0,
        estimatedReadMins: 1,
        createdAt: serverTimestamp(),
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('a chapter WITHOUT index is denied — the exact defect the publish payload had', async () => {
    await seedTale(authorUid, 'new-tale');
    const ctx = testEnv.authenticatedContext(authorUid);
    await assertFails(
      setDoc(doc(ctx.firestore(), `${ROOT}/public/data/tales/new-tale/chapters/0`), {
        chapterNum: 1,
        title: 'The Beginning',
        content: 'Once upon a time...',
        wordCount: 4,
        estimatedReadMins: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });
});

describe('users/{userId}/readerProgress — legacy documents keep syncing', () => {
  it('the owner CAN still update a progress doc carrying a legacy extra field', async () => {
    const uid = 'reader-1';
    // Documents written by an earlier app version could carry an inline
    // `scrollPercent` / `lastChapterIndex` / `chapters` map — the pre-Phase-2
    // rule required them. A WHOLE-document key allowlist is evaluated against
    // the merged result, so it would reject every future update to such a
    // document, permanently and silently (every progress writer swallows
    // errors). Update therefore uses diff().affectedKeys().hasOnly(...).
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/legacy-tale`), {
        lastReadAt: new Date(),
        totalReadTimeMs: 1000,
        scrollPercent: 42,
        lastChapterIndex: 3,
        chapters: { 0: { scrollPercent: 42 } },
        updatedAt: new Date(),
      });
    });

    const ctx = testEnv.authenticatedContext(uid);
    await assertSucceeds(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/legacy-tale`),
        { lastReadAt: serverTimestamp(), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  });

  it('the owner CANNOT introduce a NEW unlisted field', async () => {
    const uid = 'reader-1';
    const ctx = testEnv.authenticatedContext(uid);
    await assertFails(
      setDoc(
        doc(ctx.firestore(), `${ROOT}/users/${uid}/readerProgress/tale-1`),
        { lastReadAt: serverTimestamp(), junk: 'x' },
        { merge: true }
      )
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PROPOSED (docs/audits/2026-12-14-*): ownership, moderation and counter hardening.
// ─────────────────────────────────────────────────────────────────────────────
const TALE = (id: string) => `${ROOT}/public/data/tales/${id}`;

describe('tales — ownership and moderation cannot be edited around', () => {
  it('the author CANNOT reassign authorId to someone else', async () => {
    await seedTale('author-1', 'tale-1');
    const ctx = testEnv.authenticatedContext('author-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), TALE('tale-1')), {
        authorId: 'victim-1',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('the author CANNOT flip a rejected tale back to published', async () => {
    await seedTale('author-1', 'tale-1', {
      status: 'rejected',
      visibility: 'private',
    });
    const ctx = testEnv.authenticatedContext('author-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), TALE('tale-1')), {
        status: 'published',
        visibility: 'public',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('an admin CAN lift a rejection', async () => {
    await seedTale('author-1', 'tale-1', {
      status: 'rejected',
      visibility: 'private',
    });
    const ctx = testEnv.authenticatedContext('admin-1', { admin: true });
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), TALE('tale-1')), {
        status: 'published',
        visibility: 'public',
        updatedAt: serverTimestamp(),
      })
    );
  });
});

describe('tales — engagement counters', () => {
  it('a reader CAN add one resonance and remove one atomically', async () => {
    await seedTale('author-1', 'tale-1', { reactionCount: 5 });
    const ctx = testEnv.authenticatedContext('reader-1');
    const readerDb = ctx.firestore();
    const reactionRef = doc(readerDb, `${ROOT}/public/data/tales/tale-1/reactions/reader-1`);
    const taleRef = doc(readerDb, `${ROOT}/public/data/tales/tale-1`);

    const addBatch = writeBatch(readerDb);
    addBatch.set(reactionRef, {
      userId: 'reader-1',
      taleId: 'tale-1',
      type: 'like',
      createdAt: serverTimestamp(),
      reactedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    addBatch.update(taleRef, { reactionCount: increment(1) });
    await assertSucceeds(addBatch.commit());

    const removeBatch = writeBatch(readerDb);
    removeBatch.delete(reactionRef);
    removeBatch.update(taleRef, { reactionCount: increment(-1) });
    await assertSucceeds(removeBatch.commit());
  });

  it('a reader CANNOT decrement reactionCount without an existing reaction to remove', async () => {
    await seedTale('author-1', 'tale-1', { reactionCount: 5 });
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), TALE('tale-1')), {
        reactionCount: increment(-1),
      })
    );
  });

  it('a reader CANNOT jump reactionCount by more than one', async () => {
    await seedTale('author-1', 'tale-1', { reactionCount: 5 });
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), TALE('tale-1')), {
        reactionCount: 1000000,
      })
    );
  });

  it('a reader CANNOT write commentCount or bookmarkCount (no client writes them)', async () => {
    await seedTale('author-1', 'tale-1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(updateDoc(doc(ctx.firestore(), TALE('tale-1')), { commentCount: 999 }));
    await assertFails(updateDoc(doc(ctx.firestore(), TALE('tale-1')), { bookmarkCount: 999 }));
  });
});

describe('tales/{taleId}/reactions — one per user, keyed by uid', () => {
  const reaction = (uid: string) => ({
    userId: uid,
    taleId: 'tale-1',
    type: 'like',
    createdAt: serverTimestamp(),
    reactedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  it('a user CAN create the reaction document named after their uid', async () => {
    await seedTale('author-1', 'tale-1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), `${TALE('tale-1')}/reactions/reader-1`), reaction('reader-1'))
    );
  });

  it('a user CANNOT create additional reaction documents under other ids', async () => {
    await seedTale('author-1', 'tale-1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      setDoc(doc(ctx.firestore(), `${TALE('tale-1')}/reactions/extra-1`), reaction('reader-1'))
    );
  });
});

describe('comments — moderation fields are not author-controlled', () => {
  const base = (uid: string) => ({
    text: 'An echo.',
    taleId: 'tale-1',
    authorId: uid,
    authorName: 'Reader',
    type: 'general',
    depth: 0,
    chapterIndex: null,
    parentId: null,
    replyCount: 0,
    likeCount: 0,
    isEdited: false,
    editedAt: null,
    isDeleted: false,
    deletedAt: null,
    isPinned: false,
    isHidden: false,
    reportCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const COMMENT = `${TALE('tale-1')}/comments/c1`;

  it('a normal comment (exactly what comments.js sends) CAN be created', async () => {
    await seedTale('author-1', 'tale-1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertSucceeds(setDoc(doc(ctx.firestore(), COMMENT), base('reader-1')));
  });

  it('a comment CANNOT be created already pinned', async () => {
    await seedTale('author-1', 'tale-1');
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      setDoc(doc(ctx.firestore(), COMMENT), {
        ...base('reader-1'),
        isPinned: true,
      })
    );
  });

  it('an author editing their comment CANNOT un-hide it in the same write', async () => {
    await seedTale('author-1', 'tale-1');
    await testEnv.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), COMMENT), {
        ...base('reader-1'),
        isHidden: true,
        createdAt: new Date(),
        updatedAt: new Date(Date.now() - 10_000),
      });
    });
    const ctx = testEnv.authenticatedContext('reader-1');
    await assertFails(
      updateDoc(doc(ctx.firestore(), COMMENT), {
        text: 'Edited.',
        isEdited: true,
        editedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        isHidden: false,
      })
    );
  });
});
