"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendReadingReminders = void 0;
/**
 * Lumi's daily reading reminder, delivered as a push (Firebase Cloud
 * Messaging) so it arrives with the app closed.
 *
 * Each reader who turns it on has a `pushReminders/{uid}` document (written
 * by the app — see src/lib/push.ts): the local hour they chose, their time
 * zone and one FCM token per device. Every hour this function picks the
 * readers for whom it is now that hour, skips anyone who already read
 * today or got today's reminder, and sends a data-only message the service
 * worker (public/sw.js) turns into a notification. Tokens FCM reports as
 * dead are removed.
 */
const scheduler_1 = require("firebase-functions/v2/scheduler");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const messaging_1 = require("firebase-admin/messaging");
if ((0, app_1.getApps)().length === 0)
    (0, app_1.initializeApp)();
const DEAD_TOKEN = new Set([
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token",
    "messaging/invalid-argument",
]);
function localNow(date, timeZone) {
    try {
        const parts = new Intl.DateTimeFormat("en-US", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            hourCycle: "h23",
        }).formatToParts(date);
        const get = (t) => parts.find((p) => p.type === t)?.value ?? "00";
        return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
    }
    catch {
        return localNow(date, "America/Sao_Paulo");
    }
}
function message(streak, name) {
    const first = name.split(/\s+/)[0] || "";
    if (streak >= 2) {
        return {
            title: `${streak} dias seguidos 🔥`,
            body: `Não deixa a sequência apagar${first ? `, ${first}` : ""}: uma página já conta.`,
        };
    }
    const options = [
        "Um capítulo te espera. Que tal 10 minutinhos agora?",
        "Separei um trecho gostoso pra você continuar de onde parou.",
        "Hoje ainda dá tempo de ler uma página que seja. Eu te ajudo a voltar.",
    ];
    return {
        title: first ? `Oi, ${first}! 🦉` : "Lumi 🦉",
        body: options[new Date().getUTCDate() % options.length],
    };
}
exports.sendReadingReminders = (0, scheduler_1.onSchedule)({ schedule: "0 * * * *", timeZone: "Etc/UTC", maxInstances: 1, timeoutSeconds: 300 }, async () => {
    const db = (0, firestore_1.getFirestore)();
    const now = new Date();
    const due = await db.collection("pushReminders").where("enabled", "==", true).get();
    let sent = 0;
    for (const snap of due.docs) {
        const r = snap.data();
        const tokens = (r.tokens ?? []).filter((t) => typeof t === "string" && t).slice(0, 10);
        if (!tokens.length)
            continue;
        const local = localNow(now, r.tz || "America/Sao_Paulo");
        if (local.hour !== (r.hour ?? 21) || r.lastSentDay === local.day)
            continue;
        const user = (await db.doc(`users/${snap.id}`).get()).data() ?? {};
        // Already read today: nothing to remind.
        if (user.lastActiveDate === local.day) {
            await snap.ref.update({ lastSentDay: local.day });
            continue;
        }
        const { title, body } = message(Number(user.currentStreak ?? 0), String(user.displayName ?? ""));
        const res = await (0, messaging_1.getMessaging)().sendEachForMulticast({
            tokens,
            data: { title, body, url: "/" },
            webpush: { headers: { Urgency: "normal", TTL: String(4 * 60 * 60) } },
        });
        const dead = res.responses
            .map((x, i) => (!x.success && x.error && DEAD_TOKEN.has(x.error.code) ? tokens[i] : null))
            .filter((t) => !!t);
        await snap.ref.update({
            lastSentDay: local.day,
            ...(dead.length ? { tokens: firestore_1.FieldValue.arrayRemove(...dead) } : {}),
        });
        sent += res.successCount;
    }
    console.log(`[reminders] ${sent} reminder(s) sent`);
});
