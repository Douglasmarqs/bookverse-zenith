/**
 * Server-side guarantee for "Excluir minha conta". The app erases the
 * account's data from the browser before deleting the Auth record, but a
 * closed tab, a lost connection or an old app version can stop halfway.
 * When the Auth user is gone, this sweeps whatever is left: the whole
 * users/{uid} tree (including chunks and server-only history), the push
 * reminder, the private files in Storage and the public posts, replies and
 * reviews found through the account's own indexes.
 *
 * Idempotent: everything already erased by the app is simply not found.
 */
import * as functionsV1 from "firebase-functions/v1";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

if (getApps().length === 0) initializeApp();

export const purgeDeletedAccount = functionsV1
  .runWith({ timeoutSeconds: 300, memory: "256MB" })
  .auth.user()
  .onDelete(async (user) => {
    const uid = user.uid;
    if (!uid) return;
    const db = getFirestore();
    const profile = db.doc(`users/${uid}`);

    // Public content first, while the indexes under users/{uid} still exist.
    const [reviewIndex, replyIndex, posts] = await Promise.all([
      profile.collection("reviewIndex").get(),
      profile.collection("communityReplies").get(),
      db.collection("posts").where("uid", "==", uid).limit(1000).get(),
    ]);
    await Promise.all(
      reviewIndex.docs.map((r) => db.recursiveDelete(db.doc(`books/${r.id}/reviews/${uid}`))),
    );
    await Promise.all(
      replyIndex.docs.map(async (r) => {
        const postId = String(r.get("postId") ?? "");
        if (!postId) return;
        const reply = db.doc(`posts/${postId}/replies/${r.id}`);
        const snap = await reply.get();
        if (!snap.exists) return;
        await reply.delete();
        await db
          .doc(`posts/${postId}`)
          .update({ replies: FieldValue.increment(-1) })
          .catch(() => {});
      }),
    );
    await Promise.all(
      posts.docs.map(async (p) => {
        const workKey = String(p.get("workKey") ?? "");
        const text = String(p.get("text") ?? "").slice(0, 140);
        await db.recursiveDelete(p.ref);
        if (workKey) {
          const work = db.doc(`works/${workKey}`);
          const snap = await work.get();
          if (!snap.exists) return;
          // "Última atividade" may still quote this person: clear it.
          const quotesMe = snap.get("lastText") === text || snap.get("lastName") === p.get("name");
          await work
            .update({
              posts: FieldValue.increment(-1),
              ...(quotesMe ? { lastText: "", lastName: "" } : {}),
            })
            .catch(() => {});
        }
      }),
    );

    // Private data: the whole tree, then the reminder and the files.
    await db.recursiveDelete(profile);
    await db.doc(`pushReminders/${uid}`).delete();
    await getStorage()
      .bucket()
      .deleteFiles({ prefix: `users/${uid}/`, force: true });
    console.log("[purgeDeletedAccount] done", {
      uid,
      reviews: reviewIndex.size,
      replies: replyIndex.size,
      posts: posts.size,
    });
  });
