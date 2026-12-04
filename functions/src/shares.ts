/**
 * Indicações (shares/{id}) — server side:
 *  - a new comment pings the other participants by push (only those who
 *    turned Lumi's notifications on, see reminders.ts / src/lib/push.ts);
 *  - deleting an indicação takes its conversation with it;
 *  - a deleted account takes its server-only history with it.
 */
import { onDocumentCreated, onDocumentDeleted } from "firebase-functions/v2/firestore";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

if (getApps().length === 0) initializeApp();

export const notifyShareComment = onDocumentCreated(
  { document: "shares/{shareId}/comments/{commentId}", maxInstances: 5 },
  async (event) => {
    const comment = event.data?.data();
    if (!comment) return;
    const db = getFirestore();
    const share = (await db.doc(`shares/${event.params.shareId}`).get()).data();
    if (!share) return;
    const others = ((share.participants as string[]) ?? []).filter((u) => u !== comment.uid);
    if (!others.length) return;
    const prefs = await db.getAll(...others.map((u) => db.doc(`pushReminders/${u}`)));
    const tokens = prefs
      .filter((p) => p.exists && p.get("enabled") === true)
      .flatMap((p) => (p.get("tokens") as string[] | undefined) ?? [])
      .slice(0, 100);
    if (!tokens.length) return;
    const title = `${String(comment.name || "Alguém").split(/\s+/)[0]} comentou em “${String(share.book?.title ?? "uma indicação").slice(0, 60)}”`;
    const text = String(comment.text ?? "");
    await getMessaging().sendEachForMulticast({
      tokens,
      data: {
        title,
        body: text.length > 140 ? `${text.slice(0, 139)}…` : text,
        url: `/indicacao/${event.params.shareId}`,
        tag: `share-${event.params.shareId}`,
      },
      webpush: { headers: { Urgency: "normal", TTL: String(24 * 60 * 60) } },
    });
  },
);

export const cleanupShare = onDocumentDeleted(
  { document: "shares/{shareId}", maxInstances: 5 },
  async (event) => {
    const db = getFirestore();
    await db.recursiveDelete(db.collection(`shares/${event.params.shareId}/comments`));
  },
);

/**
 * Account deletion removes users/{uid} last; its server-only history
 * (gamificationEvents, which the browser cannot touch) goes with it.
 */
export const cleanupDeletedProfile = onDocumentDeleted(
  { document: "users/{uid}", maxInstances: 5 },
  async (event) => {
    const db = getFirestore();
    await db.recursiveDelete(db.collection(`users/${event.params.uid}/gamificationEvents`));
  },
);
