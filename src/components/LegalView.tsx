import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Moon, Sun, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import type { AuthUser } from '../types';

export type LegalDocumentType = 'terms' | 'privacy';

interface LegalViewProps {
  docType: LegalDocumentType;
  user: AuthUser | null;
  standaloneLocal?: boolean;
  darkMode: boolean;
  onToggleTheme: () => void;
  onSwitchDoc: (next: LegalDocumentType) => void;
  onNavigate: (
    view: 'dashboard' | 'knowledge' | 'admin' | 'pricing' | 'presentation' | 'terms' | 'privacy'
  ) => void;
  onRequestAuth?: () => void;
  onTermsAccepted?: (acceptedAt: string) => void;
}

const LAST_UPDATED = 'Dezembro de 2026';

export function LegalView({
  docType,
  user,
  standaloneLocal = false,
  darkMode,
  onToggleTheme,
  onSwitchDoc,
  onNavigate,
  onRequestAuth,
  onTermsAccepted,
}: LegalViewProps) {
  const [accepting, setAccepting] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState<string | null>(user?.termsAcceptedAt || null);
  const [error, setError] = useState<string | null>(null);

  const handleAcceptTerms = async () => {
    if (!user || standaloneLocal || accepting) return;
    setAccepting(true);
    setError(null);
    try {
      const res = await apiFetch<{ ok: boolean; termsAcceptedAt: string }>(
        '/api/billing/accept-terms',
        { method: 'POST' }
      );
      setAcceptedAt(res.termsAcceptedAt);
      onTermsAccepted?.(res.termsAcceptedAt);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível registrar seu aceite agora.');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9] transition-colors">
      {/* Strict 3-zone Architectural Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 lg:px-14 py-[18.5px] border-b border-[#DFD9CC] dark:border-[#24242B] bg-[#F5F2EB]/92 dark:bg-[#0B0B0D]/92 backdrop-blur-md">
        <button
          type="button"
          onClick={() => (user ? onNavigate('dashboard') : onRequestAuth?.())}
          aria-label="Via_texto — Início"
          className="inline-flex items-center shrink-0 cursor-pointer"
        >
          <BrandLogo className="h-12 sm:h-14 w-auto object-contain" />
        </button>

        <nav className="flex items-center gap-7 text-[12pt] font-medium">
          <button
            type="button"
            onClick={() => (user ? onNavigate('dashboard') : onRequestAuth?.())}
            className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? 'Roteiros' : 'Estúdio'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pricing')}
            className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Planos
          </button>
          <button
            type="button"
            onClick={() => onSwitchDoc('terms')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              docType === 'terms'
                ? 'text-[#9A6B2F] dark:text-[#D4A862]'
                : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
            }`}
          >
            Termos de Uso
          </button>
          <button
            type="button"
            onClick={() => onSwitchDoc('privacy')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              docType === 'privacy'
                ? 'text-[#9A6B2F] dark:text-[#D4A862]'
                : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
            }`}
          >
            Privacidade (LGPD)
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Claro' : 'Escuro'}</span>
          </button>
          {!user && (
            <button
              type="button"
              onClick={() => onRequestAuth?.()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Abrir Estúdio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 lg:px-14 py-12 space-y-10">
        {/* Document Switcher & Title */}
        <section className="space-y-5 pb-8 border-b border-[#DFD9CC] dark:border-[#24242B]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
              Documentação Legal · viatexto.app.br · Atualizado em {LAST_UPDATED}
            </p>
            <div className="inline-flex items-center gap-1 p-1 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] text-xs">
              <button
                type="button"
                onClick={() => onSwitchDoc('terms')}
                className={`px-3 py-1.5 rounded-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  docType === 'terms'
                    ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110]'
                    : 'text-[#54514A] dark:text-[#B0ABA1]'
                }`}
              >
                Termos de Uso
              </button>
              <button
                type="button"
                onClick={() => onSwitchDoc('privacy')}
                className={`px-3 py-1.5 rounded-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  docType === 'privacy'
                    ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110]'
                    : 'text-[#54514A] dark:text-[#B0ABA1]'
                }`}
              >
                Política de Privacidade
              </button>
            </div>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.08] [text-wrap:balance]">
            {docType === 'terms'
              ? 'Termos de Uso do Via_texto'
              : 'Política de Privacidade e Proteção de Dados (LGPD)'}
          </h1>
          <p className="text-sm sm:text-base text-[#54514A] dark:text-[#B0ABA1] leading-relaxed max-w-2xl">
            {docType === 'terms'
              ? 'Estes termos regulam o acesso e o uso comercial do estúdio colaborativo de roteiros Via_texto, garantindo transparência sobre propriedade intelectual, planos mensais, cancelamento e uso de recursos de inteligência artificial.'
              : 'Esta política descreve como o Via_texto coleta, utiliza, armazena e protege seus dados pessoais e documentos, em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD) e com a Política de Dados de Usuário dos Serviços de API do Google.'}
          </p>
        </section>

        {docType === 'terms' ? (
          <article className="space-y-8 text-sm sm:text-[15px] text-[#32302B] dark:text-[#D5D1C8] leading-relaxed">
            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                01. Objeto e Aceitação
              </h2>
              <p>
                O <strong>Via_texto</strong> (acessível em <strong>https://viatexto.app.br</strong>)
                é uma plataforma de escrita colaborativa de roteiros audiovisuais que oferece edição
                no padrão cinematográfico US Letter, sincronização em tempo real, modo offline-first,
                base de conhecimento integrada ao Google Drive e mentoria dramatúrgica assistida por
                inteligência artificial. Ao criar uma conta ou assinar qualquer plano, você declara
                ter lido e concordado com estes Termos e com nossa Política de Privacidade.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                02. Propriedade Intelectual Integral do Autor
              </h2>
              <p>
                Todos os roteiros, sinopses, escaletas, diálogos, personagens, comentários, manuais e
                arquivos enviados ou produzidos por você no Via_texto pertencem{' '}
                <strong>100% exclusivamente a você ou à sua produtora</strong>. O Via_texto não
                reivindica titularidade, cessão de direitos autorais ou licença comercial sobre sua
                obra.
              </p>
              <p>
                Seus roteiros e documentos privados da Base de Conhecimento são processados
                exclusivamente para prestar as funcionalidades contratadas (armazenamento,
                colaboração, exportação e mentoria dramatúrgica sob demanda) e{' '}
                <strong>não são utilizados para treinar modelos públicos de IA</strong>.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                03. Período Gratuito de 30 Dias, Planos Mensais e Cancelamento Sem Fidelidade
              </h2>
              <p>
                O Via_texto oferece o plano <strong>Livre (R$ 0,00) limitado a 30 dias corridos</strong>{' '}
                de uso gratuito a partir da data de criação da conta, sem exigência de cartão de
                crédito. Encerrado o período de 30 dias, a continuidade da criação, edição de
                roteiros e uso dos recursos de IA requer uma assinatura mensal ativa nos planos{' '}
                <strong>Roteirista (R$ 25,00/mês)</strong>, <strong>Pro (R$ 45,00/mês)</strong> ou{' '}
                <strong>Estúdio — 5 assentos (R$ 85,00/mês)</strong>. Não comercializamos licenças
                vitalícias nem exigimos fidelidade anual.
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-[#54514A] dark:text-[#B0ABA1]">
                <li>
                  As cobranças recorrentes por cartão de crédito são processadas de forma segura via
                  Stripe; ativações corporativas ou via Pix podem ser confirmadas pelo suporte
                  comercial.
                </li>
                <li>
                  Você pode cancelar sua assinatura mensal a qualquer momento pelo Portal de
                  Assinatura em <strong>Planos</strong> ou por e-mail. O acesso permanece ativo até o
                  fim do ciclo já pago, sem multas.
                </li>
                <li>
                  Após o término do período gratuito de 30 dias ou em caso de cancelamento de plano
                  pago, seus roteiros já criados permanecem acessíveis para leitura e exportação
                  integral em <strong>.fdx, .fountain, .pdf e .docx</strong>.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                04. Uso Aceitável, Cotas e Recursos de Inteligência Artificial
              </h2>
              <p>
                Cada plano mensal estabelece cotas transparentes de roteiros na nuvem, consultas ao
                Mentor Dramatúrgico IA, documentos indexados na Base de Conhecimento e acesso ao
                Mentor por Voz ao Vivo (disponível nos planos Pro e Estúdio). É proibido contornar
                limites técnicos, automatizar requisições abusivas ou compartilhar credenciais fora
                dos assentos contratados.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                05. Conteúdos Enviados pelo Usuário, Síntese por IA, Marcas de Terceiros e Canal de Direitos Autorais
              </h2>
              <p>
                Em conformidade com a <strong>Lei nº 9.610/1998 (Lei de Direitos Autorais)</strong>{' '}
                e com a <strong>Lei nº 9.279/1996 (Lei da Propriedade Industrial)</strong>, o uso
                dos recursos de importação, Base de Conhecimento e Mentoria IA obedece às seguintes
                diretrizes:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-[#54514A] dark:text-[#B0ABA1]">
                <li>
                  <strong>Responsabilidade pelos arquivos enviados:</strong> ao importar roteiros ou
                  indexar arquivos (PDF, DOCX, TXT ou pastas do Google Drive) na Base de
                  Conhecimento, você declara ser titular dos direitos correspondentes ou possuir
                  autorização legal para seu uso e consulta técnica, assumindo exclusiva
                  responsabilidade civil e autoral pelo conteúdo inserido.
                </li>
                <li>
                  <strong>Síntese técnica do Mentor IA:</strong> o Mentor Dramatúrgico e a Base de
                  Conhecimento geram orientações analíticas e sínteses técnicas originais, sem
                  reproduzir trechos literais de obras protegidas de terceiros. Cabe ao autor a
                  revisão editorial final e a originalidade da obra publicada.
                </li>
                <li>
                  <strong>Marcas e formatos de terceiros:</strong> eventuais referências a formatos
                  de interoperabilidade e serviços de terceiros (como <strong>.FDX</strong> / Final
                  Draft, <strong>.DOCX</strong>, Google Drive e Stripe) pertencem exclusivamente aos
                  seus respectivos titulares e são mencionadas apenas para indicar compatibilidade
                  técnica, sem qualquer vínculo societário, patrocínio ou endosso.
                </li>
                <li>
                  <strong>Canal de Notificação e Retirada (Notice &amp; Takedown):</strong> caso
                  qualquer titular identifique indício de violação de direito autoral ou de marca na
                  plataforma, basta enviar notificação fundamentada para{' '}
                  <a
                    href="mailto:contato@viatexto.app.br?subject=Notifica%C3%A7%C3%A3o%20de%20Direitos%20Autorais%20-%20Via_texto"
                    className="text-[#9A6B2F] dark:text-[#D4A862] underline underline-offset-2"
                  >
                    contato@viatexto.app.br
                  </a>{' '}
                  com identificação da obra e do material questionado, para análise prioritária e
                  pronta remoção quando cabível.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                06. Disponibilidade, Backups e Responsabilidade
              </h2>
              <p>
                Empregamos infraestrutura em nuvem com arquitetura offline-first para proteger seu
                trabalho contra quedas de conexão. Ainda assim, recomendamos utilizar periodicamente
                os recursos nativos de exportação e backup (.json / .fountain / .fdx). O serviço é
                fornecido conforme disponibilidade técnica, observadas as garantias do Código de
                Defesa do Consumidor brasileiro.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                07. Contato e Foro
              </h2>
              <p>
                Dúvidas contratuais, solicitações de reembolso nos termos legais (direito de
                arrependimento em até 7 dias corridos), notificações de propriedade intelectual ou
                propostas corporativas devem ser enviadas para{' '}
                <a
                  href="mailto:contato@viatexto.app.br"
                  className="text-[#9A6B2F] dark:text-[#D4A862] underline underline-offset-2"
                >
                  contato@viatexto.app.br
                </a>
                . Estes termos são regidos pelas leis da República Federativa do Brasil.
              </p>
            </section>
          </article>
        ) : (
          <article className="space-y-8 text-sm sm:text-[15px] text-[#32302B] dark:text-[#D5D1C8] leading-relaxed">
            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                01. Controlador e Compromisso com a LGPD
              </h2>
              <p>
                O <strong>Via_texto</strong> (<strong>viatexto.app.br</strong>) trata dados pessoais
                em estrita conformidade com a <strong>Lei nº 13.709/2018 (LGPD)</strong>, guiado
                pelos princípios da finalidade, adequação, necessidade, transparência e segurança.
                Nosso canal direto de Privacidade e Encarregado pelo Tratamento de Dados (DPO) é{' '}
                <a
                  href="mailto:contato@viatexto.app.br"
                  className="text-[#9A6B2F] dark:text-[#D4A862] underline underline-offset-2"
                >
                  contato@viatexto.app.br
                </a>
                .
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                02. Quais Dados Coletamos e Para Quê
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-[#54514A] dark:text-[#B0ABA1]">
                <li>
                  <strong>Autenticação Google (Firebase Auth):</strong> nome, e-mail e identificador
                  único da conta para autenticar seu acesso e associar seus roteiros e planos.
                </li>
                <li>
                  <strong>Conteúdo Criativo:</strong> roteiros, versões (snapshots), comentários e
                  documentos que você opta por salvar na plataforma ou sincronizar no modo offline.
                </li>
                <li>
                  <strong>Dados de Assinatura e Cobrança:</strong> identificador de cliente/assinatura
                  no gateway Stripe, status do plano mensal e histórico de eventos de faturamento.
                  O Via_texto <strong>nunca armazena números completos de cartão de crédito</strong>.
                </li>
                <li>
                  <strong>Registros Técnicos de Segurança:</strong> logs de auditoria e métricas de
                  consumo de consultas ao Mentor IA para controle de cotas e prevenção a fraudes.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                03. Uso de Dados do Google Drive (Google API Limited Use)
              </h2>
              <p>
                A conexão com o Google Drive é totalmente opcional e acionada somente por autorização
                explícita do usuário. Quando conectada, o Via_texto lê apenas os arquivos das pastas
                escolhidas por você (PDFs, DOCX e Google Docs) ou salva cópias de backup dos seus
                roteiros quando solicitado.
              </p>
              <p>
                O uso e a transferência de informações recebidas das APIs do Google para qualquer
                outro aplicativo pelo Via_texto seguem integralmente a{' '}
                <strong>Google API Services User Data Policy</strong>, incluindo os requisitos de{' '}
                <strong>Uso Limitado (Limited Use)</strong>. Nunca vendemos dados do Google Drive,
                nunca exibimos anúncios baseados em seus arquivos e você pode revogar o acesso a
                qualquer instante nas configurações da sua conta Google ou na aba Base de
                Conhecimento.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                04. Compartilhamento com Suboperadores
              </h2>
              <p>
                Utilizamos provedores de infraestrutura estritamente necessários à operação do
                serviço: <strong>Google Cloud / Firebase</strong> (autenticação, banco relacional
                Cloud SQL e API Gemini para o Mentor IA sob demanda) e <strong>Stripe</strong>{' '}
                (processamento de pagamentos mensais). Não comercializamos nem cedemos dados
                pessoais a corretores de dados ou redes de publicidade.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
                05. Segurança, Retenção e Seus Direitos (Art. 18 da LGPD)
              </h2>
              <p>
                Adotamos criptografia TLS em trânsito, isolamento lógico por usuário/obra, verificação
                criptográfica de webhooks de pagamento e autenticação multifator (2FA TOTP) para
                acessos administrativos. Você pode, a qualquer momento:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-[#54514A] dark:text-[#B0ABA1]">
                <li>Confirmar a existência de tratamento e acessar seus dados pessoais;</li>
                <li>Exportar seus roteiros em formatos abertos (portabilidade completa);</li>
                <li>Revogar consentimentos de integração com o Google Drive;</li>
                <li>
                  Solicitar a exclusão definitiva da conta e dos roteiros armazenados através do
                  e-mail <strong>contato@viatexto.app.br</strong> (atendimento em até 15 dias).
                </li>
              </ul>
            </section>
          </article>
        )}

        {/* Logged-in Acceptance Card */}
        {user && !standaloneLocal && (
          <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {acceptedAt
                  ? 'Aceite registrado em sua conta'
                  : 'Registre sua ciência dos Termos e Política de Privacidade'}
              </p>
              <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                {acceptedAt
                  ? `Confirmado em ${new Date(acceptedAt).toLocaleString('pt-BR')} para ${user.email}.`
                  : 'O registro fica salvo no seu perfil para comprovação de conformidade LGPD.'}
              </p>
              {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            </div>

            {acceptedAt ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                <span>Aceito</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleAcceptTerms}
                disabled={accepting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {accepting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Li e aceito os Termos e a Privacidade</span>
              </button>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-[#DFD9CC] dark:border-[#24242B] px-6 lg:px-14 py-7">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#78746A] dark:text-[#847F75]">
          <span>Via_texto · Estúdio Colaborativo de Roteiros · viatexto.app.br</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onSwitchDoc('terms')}
              className="hover:text-[#141413] dark:hover:text-white cursor-pointer"
            >
              Termos de Uso
            </button>
            <button
              type="button"
              onClick={() => onSwitchDoc('privacy')}
              className="hover:text-[#141413] dark:hover:text-white cursor-pointer"
            >
              Política de Privacidade (LGPD)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="hover:text-[#141413] dark:hover:text-white cursor-pointer"
            >
              Planos Mensais
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
