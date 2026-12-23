import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { TopBar } from "@/components/shell/top-bar";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/termos")({
  head: () =>
    pageHead({
      name: "Termos de uso",
      description:
        "Termos de uso do BookVerse: livros e direitos autorais, conduta, comunidade e comentários, a Lumi e as vozes, e a sua conta.",
      path: "/termos",
    }),
  component: TermsPage,
});

/** Trecho que ainda precisa de revisão jurídica antes de valer como texto final. */
function Revisar({ children }: { children: ReactNode }) {
  return (
    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[0.9em] font-semibold text-foreground">
      [REVISAR] {children}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-[21px] font-medium text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16 md:px-8 lg:pt-16">
      <TopBar titleAs="p" title="Termos de uso" className="mb-4" />
      <p className="text-[11px] uppercase tracking-[0.28em] text-gold">Termos</p>
      <h1 className="mt-2 font-display text-4xl font-medium md:text-5xl">Termos de uso</h1>
      <p className="mt-3 text-[13px] text-faint">Atualizados em 22 de dezembro de 2026.</p>

      <div className="mt-8 space-y-8 leading-relaxed text-muted-foreground">
        <Section title="Quem oferece o BookVerse">
          <p>
            O BookVerse é um app gratuito de leitura.{" "}
            <Revisar>Nome completo ou razão social do responsável, CPF ou CNPJ e endereço.</Revisar>{" "}
            Ao criar uma conta ou usar o app, você concorda com estes termos e com a{" "}
            <Link to="/privacidade" className="text-gold underline-offset-2 hover:underline">
              Política de privacidade
            </Link>
            .
          </p>
          <p>
            <Revisar>Idade mínima para criar conta e regra para menores de idade.</Revisar>
          </p>
        </Section>

        <Section title="Livros e direitos autorais">
          <p>
            O catálogo do BookVerse traz apenas obras em domínio público ou de distribuição livre,
            vindas de fontes como Project Gutenberg, Wikisource, Standard Ebooks e Internet Archive.
            Informações e capas de outros livros (por exemplo, do Google Books) servem só para
            descoberta e pertencem aos seus autores e editoras.
          </p>
          <p>
            Ao importar um arquivo ou colar um link, você declara ter o direito de ler aquela cópia.
            Os arquivos importados ficam na sua área privada e não são compartilhados.
          </p>
          <p>
            Capas, sinopses e dados de outros livros vêm de serviços públicos (Open Library, Google
            Books, Project Gutenberg), só para ajudar você a encontrar o que ler.
          </p>
          <p>
            Se você é titular de direitos e acha que algo no BookVerse viola uma obra sua, escreva
            pelo{" "}
            <Link to="/contato" className="text-gold underline-offset-2 hover:underline">
              Fale com a gente
            </Link>{" "}
            dizendo qual é a obra, onde ela aparece e como comprovar a titularidade. Analisamos e
            removemos o que for indevido.{" "}
            <Revisar>Prazo de resposta e procedimento de notificação.</Revisar>
          </p>
        </Section>

        <Section title="O que você publica">
          <p>
            Resenhas, publicações, respostas e comentários continuam sendo seus. Ao publicar, você
            autoriza o BookVerse a guardar e mostrar esse conteúdo dentro do app, para as pessoas
            previstas na Política de privacidade, enquanto ele estiver publicado. Ao apagar o
            conteúdo ou a conta, ele sai do app.
          </p>
        </Section>

        <Section title="Conduta">
          <p>Ao usar o BookVerse, você concorda em não:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              publicar em resenhas, indicações, na comunidade ou em comentários conteúdo ilegal,
              ofensivo, com assédio, discurso de ódio, spam ou dados pessoais de terceiros;
            </li>
            <li>se passar por outra pessoa;</li>
            <li>
              usar automação para inflar XP ou o ranking, burlar limites da IA e das vozes ou
              sobrecarregar o serviço;
            </li>
            <li>tentar acessar dados de outras contas ou explorar falhas.</li>
          </ul>
          <p>
            Conteúdo que viole estes termos pode ser removido, e a conta, suspensa. Achou uma falha
            de segurança? Conte para a gente antes de divulgar.
          </p>
        </Section>

        <Section title="Comunidade, indicações e comentários">
          <p>
            O link de uma indicação funciona como um convite: quem o recebe e está logado pode
            entrar na conversa. Compartilhe só com quem você quer. Você é responsável pelo que
            escreve, e cada pessoa pode apagar os próprios comentários.
          </p>
          <p>
            Na comunidade, as conversas são abertas a quem tem conta. Não publique trechos longos de
            livros protegidos por direitos autorais: prefira citações curtas e marque spoilers.
            Publicações denunciadas podem ser revisadas e removidas.
          </p>
        </Section>

        <Section title="Lumi e vozes">
          <p>
            As respostas da Lumi são geradas por IA e podem conter erros. Confira o que for
            importante. Elas não substituem orientação profissional. Os recursos de IA e de voz têm
            limites de uso e podem ficar indisponíveis temporariamente.
          </p>
        </Section>

        <Section title="Serviço gratuito">
          <p>
            O BookVerse não cobra nada e não tem compras dentro do app. O serviço é oferecido como
            está e pode mudar, ficar fora do ar ou ser encerrado. Avisaremos com antecedência
            razoável antes de encerrar, para você baixar seus dados.{" "}
            <Revisar>
              Limitação de responsabilidade compatível com o Código de Defesa do Consumidor.
            </Revisar>
          </p>
        </Section>

        <Section title="Sua conta">
          <p>
            Mantenha sua senha em segurança. Você pode baixar uma cópia dos seus dados e excluir a
            conta quando quiser, em Ajustes. O que acontece com seus dados está na{" "}
            <Link to="/privacidade" className="text-gold underline-offset-2 hover:underline">
              Política de privacidade
            </Link>
            .
          </p>
        </Section>

        <Section title="Lei e foro">
          <p>
            Estes termos seguem as leis do Brasil.{" "}
            <Revisar>Foro competente (em relação de consumo, o do domicílio do usuário).</Revisar>
          </p>
        </Section>

        <Section title="Mudanças">
          <p>
            O BookVerse está em evolução: recursos podem mudar. Quando estes termos mudarem de forma
            relevante, avisaremos no app. Dúvidas?{" "}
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
