import { createFileRoute } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { TopBar } from "@/components/shell/top-bar";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/contato")({
  head: () =>
    pageHead({
      name: "Contato",
      description:
        "Dúvidas, sugestões ou problemas técnicos? Escreva para contato@bookverse.online e a equipe do BookVerse responde por e-mail.",
      path: "/contato",
    }),
  component: () => (
    <div className="mx-auto max-w-3xl px-5 pb-16 md:px-8 lg:pt-16">
      <TopBar titleAs="p" title="Contato" className="mb-4" />
      <p className="text-[11px] uppercase tracking-[0.28em] text-gold">Contato</p>
      <h1 className="mt-2 font-display text-4xl font-medium md:text-5xl">Fale com a gente</h1>
      <p className="mt-6 max-w-lg text-muted-foreground leading-relaxed">
        Dúvidas, sugestões ou problemas técnicos? Mande um e-mail e respondemos o quanto antes.
      </p>
      <a
        href="mailto:contato@bookverse.online"
        className="mt-6 inline-flex items-center gap-2 rounded-full bg-gold px-6 py-3.5 text-sm font-medium text-primary-foreground"
      >
        <Mail className="h-4 w-4" /> contato@bookverse.online
      </a>
    </div>
  ),
});
