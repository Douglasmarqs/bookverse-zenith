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

function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16 md:px-8 lg:pt-16">
      <TopBar titleAs="p" title="Privacidade" className="mb-4" />
      <p className="text-[11px] uppercase tracking-[0.28em] text-gold">Privacidade</p>
      <h1 className="mt-2 font-display text-4xl font-medium md:text-5xl">
        Política de privacidade
      </h1>
      <p className="mt-3 text-[13px] text-faint">Atualizada em 22 de dezembro de 2026.</p>

      <div className="mt-8 space-y-8 leading-relaxed text-muted-foreground">
        <p>
          O BookVerse guarda só o necessário para você ler, sincronizar entre aparelhos e conversar
          sobre livros. Não vendemos dados, não mostramos anúncios e não usamos rastreadores de
          publicidade.
        </p>

        <Section title="Quem cuida dos seus dados">
          <p>
            O BookVerse é o controlador dos dados tratados no app.{" "}
            <Revisar>
              Nome completo ou razão social do responsável, CPF ou CNPJ e endereço para
              correspondência.
            </Revisar>
          </p>
          <p>
            Encarregado pelo tratamento de dados (LGPD, art. 41):{" "}
            <Revisar>nome e canal de contato do encarregado.</Revisar> Enquanto isso, pedidos sobre
            dados pessoais chegam pelo{" "}
            <Link to="/contato" className="text-gold underline-offset-2 hover:underline">
              Fale com a gente
            </Link>
            .
          </p>
        </Section>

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
              <b className="text-foreground">Perfil, se você quiser:</b> identificador, bio e foto
              escolhida por você. Nada disso é obrigatório. Não pedimos documento, telefone,
              endereço, data de nascimento nem dados de pagamento (o app é gratuito).
            </li>
            <li>
              <b className="text-foreground">Pontos e sequência:</b> o servidor registra cada marco
              de leitura (capítulo, livro, resenha) para calcular XP e ranking sem que o navegador
              possa inventar pontos.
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

        <Section title="Para que usamos e com qual base legal">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <b className="text-foreground">Prestar o serviço que você pediu</b> (conta,
              biblioteca, sincronização, comunidade, Lumi, vozes): execução de contrato (LGPD, art.
              7º, V).
            </li>
            <li>
              <b className="text-foreground">Lembretes por notificação</b> e voz natural nos
              arquivos que você importa: consentimento, que você dá e retira nos Ajustes e no leitor
              (art. 7º, I).
            </li>
            <li>
              <b className="text-foreground">
                Segurança, limites de uso, prevenção de abuso e denúncias:
              </b>{" "}
              legítimo interesse (art. 7º, IX) e cumprimento de obrigação legal (art. 7º, II).
            </li>
          </ul>
          <p>
            <Revisar>Confirmar as bases legais acima com um advogado.</Revisar> Não usamos seus
            dados para publicidade, não vendemos dados e não traçamos perfil para terceiros.
          </p>
        </Section>

        <Section title="Serviços que usamos">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <b className="text-foreground">Google Firebase:</b> conta, banco de dados, arquivos,
              funções no servidor e notificações.
            </li>
            <li>
              <b className="text-foreground">Vercel:</b> hospedagem do app e do nosso servidor. Como
              todo site, a hospedagem registra cada acesso (endereço IP, data e hora, endereço da
              página pedida e navegador) para funcionar, medir erros e barrar abuso.
            </li>
            <li>
              <b className="text-foreground">Lumi (IA):</b> sua pergunta, o trecho do livro em
              questão e, quando você pede ajuda numa página de PDF escaneado, a imagem daquela
              página vão a provedores de modelos de linguagem (Anthropic, OpenAI ou Groq, pela
              Vercel AI Gateway ou pelo Firebase) só para gerar a resposta. Não usamos suas
              conversas para treinar modelos. O histórico da conversa fica na sua conta por 24 horas
              e depois é apagado.
            </li>
            <li>
              <b className="text-foreground">Vozes naturais (Ouvir):</b> o trecho em leitura vai a
              um provedor de voz (ElevenLabs, OpenAI ou Google, pela Vercel AI Gateway) para virar
              áudio. Nos livros de domínio público do catálogo, esse áudio fica em cache para tocar
              mais rápido. Nos arquivos que você importa (EPUB, PDF), a voz natural só é usada se
              você permitir para aquele livro, o texto não vai no endereço da requisição e o áudio
              não é guardado em cache. A voz do aparelho lê sem enviar nada.
            </li>
            <li>
              <b className="text-foreground">Catálogos públicos:</b> as buscas vão a fontes de
              domínio público e de informações de livros (Project Gutenberg, Wikisource, Standard
              Ebooks, Internet Archive, Open Library, Google Books). Capas e algumas buscas são
              carregadas direto pelo seu navegador nesses serviços, que então recebem o seu endereço
              IP, como em qualquer site. Links que você cola são baixados pelo nosso servidor, que
              recusa endereços internos.
            </li>
          </ul>
          <p>
            Vários desses provedores ficam fora do Brasil (principalmente nos Estados Unidos), então
            há transferência internacional de dados para prestar o serviço (LGPD, art. 33).{" "}
            <Revisar>
              Indicar o mecanismo do art. 33 usado (por exemplo, cláusulas contratuais dos
              provedores).
            </Revisar>
          </p>
        </Section>

        <Section title="Por quanto tempo guardamos">
          <ul className="list-disc space-y-2 pl-5">
            <li>Dados da conta, leitura e publicações: até você apagar ou excluir a conta.</li>
            <li>Conversas com a Lumi: 24 horas.</li>
            <li>
              Registros de acesso da hospedagem: pelo prazo do provedor.{" "}
              <Revisar>
                Definir o prazo e conferir a guarda de registros do Marco Civil da Internet (art.
                15).
              </Revisar>
            </li>
            <li>Denúncias: o tempo necessário para a moderação.</li>
          </ul>
        </Section>

        <Section title="Cookies e armazenamento no aparelho">
          <p>
            O BookVerse não usa cookies de publicidade nem de análise, e não coloca rastreadores de
            terceiros. Para funcionar, usa só o armazenamento do próprio navegador:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <b className="text-foreground">Sessão de login</b> (Firebase Authentication, no
              IndexedDB do navegador), para você continuar conectado.
            </li>
            <li>
              <b className="text-foreground">Preferências</b> (tema, tamanho da letra, avisos já
              vistos) e uma cópia do progresso, no armazenamento local (localStorage).
            </li>
            <li>
              <b className="text-foreground">Livros baixados</b> para ler sem internet, no
              IndexedDB.
            </li>
            <li>
              <b className="text-foreground">Service worker</b>: guarda os arquivos do próprio app
              para abrir rápido e funcionar offline.
            </li>
          </ul>
          <p>
            Tudo isso é essencial ao funcionamento e fica só neste aparelho. Sai quando você limpa
            os dados do site no navegador ou apaga em Downloads e arquivos.
          </p>
        </Section>

        <Section title="Crianças e adolescentes">
          <p>
            <Revisar>
              Definir a idade mínima para criar conta e como fica o consentimento dos pais ou
              responsáveis (LGPD, art. 14).
            </Revisar>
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
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <b className="text-foreground">Ver e corrigir:</b> em Ajustes, Editar perfil.
            </li>
            <li>
              <b className="text-foreground">Baixar uma cópia:</b> em Ajustes, Baixar meus dados.
              Você recebe um arquivo JSON com perfil, biblioteca, progresso, destaques e notas,
              diário, metas, preferências, conversas com a Lumi, resenhas, publicações, respostas e
              indicações. Os arquivos de livro que você importou já estão com você e não entram no
              arquivo.
            </li>
            <li>
              <b className="text-foreground">Excluir tudo:</b> em Ajustes, Excluir minha conta. A
              exclusão apaga perfil, biblioteca, progresso, anotações, diário, metas, conversas com
              a Lumi, resenhas, arquivos, lembretes, seus comentários, suas publicações e respostas
              na comunidade e as indicações que você criou, e tira você das conversas de que
              participa. Curtidas que você deu ficam só como número, sem nome. Denúncias que você
              enviou ficam guardadas para moderação.
            </li>
            <li>
              <b className="text-foreground">Retirar consentimentos:</b> desligue os lembretes e a
              voz natural a qualquer momento.
            </li>
          </ul>
          <p>
            Para outros pedidos (por exemplo, saber com quem compartilhamos, revisar uma decisão ou
            reclamar), use{" "}
            <Link to="/contato" className="text-gold underline-offset-2 hover:underline">
              Fale com a gente
            </Link>
            . Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).
          </p>
        </Section>
      </div>
    </div>
  );
}
