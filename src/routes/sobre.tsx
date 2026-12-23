import { createFileRoute } from "@tanstack/react-router";
import { TopBar } from "@/components/shell/top-bar";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/sobre")({
  head: () =>
    pageHead({
      name: "Sobre",
      description:
        "O que é o BookVerse: biblioteca digital com clássicos em domínio público, seus EPUBs e PDFs, progresso sincronizado, leitura em voz alta e a Lumi.",
      path: "/sobre",
    }),
  component: () => (
    <div className="mx-auto max-w-3xl px-5 pb-16 md:px-8 lg:pt-16">
      <TopBar titleAs="p" title="Sobre" className="mb-4" />
      <p className="text-[11px] uppercase tracking-[0.28em] text-gold">Sobre</p>
      <h1 className="mt-2 font-display text-4xl font-medium md:text-5xl">O que é o BookVerse</h1>
      <div className="mt-6 space-y-4 text-muted-foreground leading-relaxed">
        <p>
          BookVerse é uma biblioteca digital pensada para leitores exigentes: um leitor imersivo,
          progresso sincronizado entre dispositivos, uma companhia de leitura com IA (a Lumi) e um
          ranking para quem gosta de transformar leitura em hábito com metas.
        </p>
        <p>
          O projeto está em desenvolvimento contínuo: novas funcionalidades chegam com frequência
          conforme a biblioteca de títulos e a experiência de leitura evoluem.
        </p>
      </div>
    </div>
  ),
});
