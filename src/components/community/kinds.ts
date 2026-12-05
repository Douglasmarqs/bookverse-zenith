import { HelpCircle, MessageCircle, Quote, Sparkles } from "lucide-react";

import type { PostKind } from "@/lib/community";

export const KIND_ICON: Record<PostKind, typeof Quote> = {
  comentario: MessageCircle,
  pergunta: HelpCircle,
  recomendacao: Sparkles,
  trecho: Quote,
};

export const KIND_TINT: Record<PostKind, string> = {
  comentario: "var(--sky)",
  pergunta: "var(--butter)",
  recomendacao: "var(--mint)",
  trecho: "var(--lilac)",
};
