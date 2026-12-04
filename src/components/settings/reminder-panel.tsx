import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { LumiMascot } from "@/components/lumi-mascot";
import {
  DEFAULT_REMINDER_HOUR,
  disablePushReminder,
  enablePushReminder,
  pushOnThisDevice,
  pushSupport,
  setReminderHour,
  subscribeReminderPrefs,
  type PushSupport,
  type ReminderPrefs,
} from "@/lib/push";
import { notificationPermission, requestNotificationPermission } from "@/lib/reading-reminder";

const HOURS = [7, 12, 18, 21, 22];

/** "Às 21h" / "Desligados" — for the row's value in Ajustes. */
export function useReminderLabel(uid: string): string {
  const [prefs, setPrefs] = useState<ReminderPrefs | null>(null);
  const [perm, setPerm] = useState<string>("default");
  useEffect(() => subscribeReminderPrefs(uid, setPrefs), [uid]);
  useEffect(() => setPerm(notificationPermission()), []);
  if (prefs?.enabled) return `Às ${prefs.hour}h`;
  return perm === "granted" ? "No app" : perm === "denied" ? "Bloqueados" : "Desligados";
}

/**
 * Lumi's daily reminder: on/off and the time of day. With push (FCM) it
 * arrives even with the app closed, only on days you haven't read yet.
 * Where push isn't available it explains why and keeps the in-app nudge.
 */
export function ReminderPanel({ uid }: { uid: string }) {
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [prefs, setPrefs] = useState<ReminderPrefs | null>(null);
  const [here, setHere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState<string>("default");

  useEffect(() => {
    void pushSupport().then(setSupport);
    setHere(pushOnThisDevice());
    setPerm(notificationPermission());
  }, []);
  useEffect(() => subscribeReminderPrefs(uid, setPrefs), [uid]);

  const on = !!prefs?.enabled && here;
  const hour = prefs?.hour ?? DEFAULT_REMINDER_HOUR;

  async function turnOn() {
    setBusy(true);
    const r = await enablePushReminder(uid, hour);
    setBusy(false);
    setPerm(notificationPermission());
    if (r === "ok") {
      setHere(true);
      toast.success(`Combinado! A Lumi te chama às ${hour}h nos dias sem leitura.`);
    } else if (r === "denied") {
      toast.error("Notificações bloqueadas. Libere para este site nas configurações do navegador.");
    } else {
      toast.error("Não deu para ativar o lembrete agora. Tente de novo em instantes.");
    }
  }

  async function turnOff() {
    setBusy(true);
    await disablePushReminder(uid).catch(() => {});
    setHere(false);
    setBusy(false);
    toast("Lembrete desligado neste aparelho.");
  }

  async function pickHour(h: number) {
    await setReminderHour(uid, h).catch(() =>
      toast.error("Não foi possível mudar o horário agora."),
    );
  }

  if (support === null) return <div className="h-16" />;

  if (support !== "ok") {
    const text =
      support === "install-first"
        ? "No iPhone e no iPad, o lembrete com o app fechado chega quando o BookVerse está na Tela de Início (Compartilhar → Adicionar à Tela de Início)."
        : perm === "granted"
          ? "Neste navegador a Lumi avisa no máximo uma vez por dia, enquanto o app estiver aberto."
          : perm === "denied"
            ? "Bloqueados no navegador. Libere notificações para este site e recarregue a página."
            : "Este navegador não recebe lembretes com o app fechado. Dá para ativar o aviso dentro do app.";
    return (
      <div className="pb-4 pt-1">
        <div className="flex items-center gap-3">
          <LumiMascot size={36} blink={false} />
          <p className="text-[13px] leading-snug text-muted-foreground">{text}</p>
        </div>
        {perm === "default" && support !== "install-first" && (
          <button
            type="button"
            onClick={() => void requestNotificationPermission().then(setPerm)}
            className="press mt-3 h-10 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background"
          >
            Ativar aviso no app
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="pb-4 pt-1">
      <div className="flex items-center gap-3">
        <LumiMascot size={36} blink={false} />
        <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
          {on
            ? `Todo dia às ${hour}h, só se você ainda não tiver lido. Chega mesmo com o app fechado.`
            : perm === "denied"
              ? "As notificações estão bloqueadas para este site. Libere nas configurações do navegador e tente de novo."
              : prefs?.enabled
                ? "Ativo em outro aparelho. Ative aqui também para receber neste."
                : "Um toque por dia, no horário que você escolher, mesmo com o app fechado."}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Lembrete diário da Lumi"
          disabled={busy}
          onClick={() => void (on ? turnOff() : turnOn())}
          className="relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors disabled:opacity-60"
          style={{ background: on ? "#2fbf71" : "var(--border)" }}
        >
          <motion.span
            className="absolute top-[3px] h-6 w-6 rounded-full bg-white shadow"
            animate={{ left: on ? 23 : 3 }}
            transition={{ type: "spring", stiffness: 600, damping: 36 }}
          />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Horário do lembrete">
        {HOURS.map((h) => (
          <button
            key={h}
            type="button"
            role="radio"
            aria-checked={hour === h}
            data-on={hour === h}
            onClick={() => void pickHour(h)}
            className="chip"
          >
            {String(h).padStart(2, "0")}h
          </button>
        ))}
      </div>
    </div>
  );
}
