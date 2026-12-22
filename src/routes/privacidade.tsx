import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { TopBar } from "@/components/shell/top-bar";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/privacidade")({
  head: () =>
    pageHead({
      name: "Privacidade",
      description:
        "Como o BookVerse trata seus dados: o que guardamos, o que outras pessoas veem, os serviços que usamos e seus direitos pela LGPD. Sem anúncios nem rastreadores.",
      path: "/privacidade",
    }),
  component: PrivacyPage,
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-[21px] font-medium text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16 md:px-8 lg:pt-16">
      <TopBar title="Privacidade" className="mb-4" />
      <p className="text-[11px] uppercase tracking-[0.28em] text-gold">Privacidade</p>
      <h1 className="mt-2 font-display text-4xl font-medium md:text-5xl">
        Política de privacidade
      </h1>
      <p className="mt-3 text-[13px] text-faint">Atualizada em 5 de dezembro de 2026.</p>

      <div className="mt-8 space-y-8 leading-relaxed text-muted-foreground">
        <p>
          O BookVerse guarda só o necessário para você ler, sincronizar entre aparelhos e conversar
          sobre livros. Não vendemos dados, não mostramos anúncios e não usamos rastreadores de
          publicidade.
        </p>

        <Section title="O que guardamos">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <b className="text-foreground">Conta:</b> nome, foto e e-mail ficam no Firebase
              Authentication. O e-mail nunca vai para o seu perfil público.
            </li>
            <li>
              <b className="text-foreground">Leitura:</b> biblioteca, progresso, marcadores,
              destaques, diário, metas e conversas com a Lumi, salvos na sua conta para sincronizar
              entre aparelhos.
            </li>
            <li>
              <b className="text-foreground">Arquivos importados</b> (EPUB, PDF e outros): numa área
              privada, acessível só pela sua conta.
            </li>
            <li>
              <b className="text-foreground">Lembretes:</b> se você ativar, um identificador do
              aparelho para notificações (token do Firebase Cloud Messaging), o horário escolhido e
              o fuso horário.
            </li>
          </ul>
        </Section>

        <Section title="O que outras pessoas podem ver">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <b className="text-foreground">Perfil público</b> (para quem está logado): nome,
              identificador, bio, foto, XP, sequência e totais de leitura, usados no ranking.
            </li>
            <li>
              <b className="text-foreground">Resenhas e curtidas:</b> com seu nome e foto, para
              leitores logados.
            </li>
            <li>
              <b className="text-foreground">Indicações:</b> quem recebe o link e entra na conversa
              vê o livro, o recado, os nomes de quem participa e os comentários. Só participantes
              leem a conversa. Você pode sair dela ou apagar seus comentários a qualquer momento.
              Quem indicou pode apagar a indicação inteira.
            </li>
            <li>
              <b className="text-foreground">Comunidade:</b> suas publicações e respostas aparecem
              com seu nome e foto para leitores logados, junto do livro e, se você escolher, do
              formato e do quanto já leu. Você apaga as suas quando quiser; quem publicou pode
              apagar respostas na própria publicação. Denúncias ficam guardadas para moderação.
            </li>
          </ul>
          <p>Biblioteca, progresso, anotações, diário e arquivos nunca são públicos.</p>
        </Section>

        <Section title="Notificações">
          <p>
            Com os lembretes ativos, a Lumi manda no máximo um lembrete por dia, só se você ainda
            não leu, e avisa quando alguém comenta numa indicação sua. O aviso pode mostrar um
            trecho do comentário na tela de bloqueio. Ao desligar em Ajustes → Lembretes da Lumi, o
            identificador deste aparelho é apagado.
          </p>
        </Section>

        <Section title="Serviços que usamos">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <b className="text-foreground">Google Firebase:</b> conta, banco de dados, arquivos,
              funções no servidor e notificações.
            </li>
            <li>
              <b className="text-foreground">Vercel:</b> hospedagem do app.
            </li>
            <li>
              <b className="text-foreground">Lumi (IA):</b> sua pergunta e o trecho do livro em
              questão vão a provedores de modelos de linguagem (por exemplo Anthropic, OpenAI ou
              Groq) só para gerar a resposta. Não usamos suas conversas para treinar modelos.
            </li>
            <li>
              <b className="text-foreground">Vozes naturais (Ouvir):</b> o trecho em leitura vai a
              um provedor de voz (ElevenLabs ou OpenAI, pela Vercel) para virar áudio. Nos livros de
              domínio público do catálogo, esse áudio fica em cache para tocar mais rápido. Nos
              arquivos que você importa (EPUB, PDF), a voz natural só é usada se você permitir para
              aquele livro, o texto não vai no endereço da requisição e o áudio não é guardado em
              cache. A voz do aparelho lê sem enviar nada.
            </li>
            <li>
              <b className="text-foreground">Catálogos públicos:</b> as buscas vão a fontes de
              domínio público e de informações de livros (Project Gutenberg, Wikisource, Standard
              Ebooks, Internet Archive, Open Library, Google Books). Links que você cola são
              baixados pelo nosso servidor, que recusa endereços internos.
            </li>
          </ul>
        </Section>

        <Section title="No seu aparelho">
          <p>
            Preferências de leitura, livros baixados para ler offline e uma cópia do progresso ficam
            no armazenamento do navegador deste aparelho. Eles saem quando você limpa os dados do
            site ou apaga em Downloads e arquivos.
          </p>
        </Section>

        <Section title="Segurança">
          <p>
            Todo acesso é por HTTPS. As regras do banco e do armazenamento só deixam cada conta ler
            e escrever os próprios dados (com as exceções públicas acima), e o servidor limita o uso
            da IA e das vozes. Nenhum sistema é infalível. Se encontrar uma falha,{" "}
            <Link to="/contato" className="text-gold underline-offset-2 hover:underline">
              fale com a gente
            </Link>
            .
          </p>
        </Section>

        <Section title="Seus direitos (LGPD)">
          <p>
            Você pode ver e corrigir seus dados no app (Ajustes → Editar perfil) e excluir tudo em
            Ajustes → Excluir minha conta. A exclusão apaga perfil, biblioteca, progresso,
            anotações, diário, metas, conversas com a Lumi, resenhas, arquivos, lembretes, seus
            comentários, suas publicações e respostas na comunidade e as indicações que você criou.
            Também tira você das conversas de que participa. Para outros pedidos, use{" "}
            <Link to="/contato" className="text-gold underline-offset-2 hover:underline">
              Fale com a gente
            </Link>
            .
          </p>
        </Section>
      </div>
    </div>
  );
}
