import React, { useState } from 'react';
import { Moon, Sun, ArrowRight, FolderOpen } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import HERO_IMAGE from '../assets/images/home_writers_room_hero_1795894961658.jpg';
import DESK_IMAGE from '../assets/images/home_story_cards_desk_1795894964128.jpg';
import { BrandLogo } from './BrandLogo';
import type { AuthUser } from '../types';

interface AuthViewProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (user: AuthUser, initialScriptId?: string) => void;
  onEnterOfflineMode: () => void;
  onOpenPricing?: () => void;
  onOpenPresentation?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
}

export function AuthView({
  darkMode,
  onToggleTheme,
  onAuthenticated,
  onEnterOfflineMode,
  onOpenPricing,
  onOpenPresentation,
  onOpenTerms,
  onOpenPrivacy,
}: AuthViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroImgBroken, setHeroImgBroken] = useState(false);
  const [deskImgBroken, setDeskImgBroken] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const [{ signInWithPopup, browserPopupRedirectResolver }, { auth, googleAuthProvider }] =
        await Promise.all([import('firebase/auth'), import('../lib/firebase')]);
      const credential = await signInWithPopup(
        auth,
        googleAuthProvider,
        browserPopupRedirectResolver
      );
      const idToken = await credential.user.getIdToken();
      setAuthToken(idToken);

      const res = await apiFetch<{ user: AuthUser; sampleScriptId?: string }>('/api/auth/me');
      onAuthenticated(res.user, res.sampleScriptId);
    } catch (err: any) {
      const code = typeof err?.code === 'string' ? err.code : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Login cancelado. Clique novamente para entrar com sua conta Google.');
      } else if (code === 'auth/popup-blocked') {
        setError('O navegador bloqueou a janela de login. Permita pop-ups e tente novamente.');
      } else if (code === 'auth/network-request-failed') {
        setError('Sem conexão com a internet. Verifique sua rede ou entre no Modo Local Offline.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('O acesso com conta Google ainda está sendo habilitado neste endereço. Tente novamente em breve ou use o Modo Local Offline.');
      } else {
        setError('Não foi possível entrar com sua conta Google no momento. Tente novamente em instantes.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9] transition-colors">
      {/* Strict 3-zone Architectural Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 lg:px-14 py-[18.5px] border-b border-[#DFD9CC] dark:border-[#24242B] bg-[#F5F2EB]/92 dark:bg-[#0B0B0D]/92 backdrop-blur-md">
        <a
          href="#inicio"
          aria-label="Via_texto — Início"
          className="inline-flex items-center shrink-0"
        >
          <BrandLogo className="h-12 sm:h-14 w-auto object-contain" darkMode={darkMode} />
        </a>

        <nav className="hidden md:flex items-center gap-8 text-[12pt] font-medium text-[#54514A] dark:text-[#B0ABA1]">
          <a
            href="#inicio"
            className="hover:text-[#141413] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Estúdio
          </a>
          <a
            href="#arquitetura"
            className="hover:text-[#141413] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Fluxo Editorial
          </a>
          {onOpenPricing && (
            <button
              type="button"
              onClick={onOpenPricing}
              className="hover:text-[#141413] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Planos
            </button>
          )}
        </nav>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <span>{loading ? 'Entrando...' : 'Abrir Estúdio'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </header>

      <main id="inicio" className="flex-1">
        {/* ===================================================================
            ABOVE-THE-FOLD HERO: EDITORIAL SPLIT + GOOGLE SIGN-IN STUDIO CARD
            =================================================================== */}
        <section className="max-w-6xl w-full mx-auto px-6 lg:px-14 pt-12 pb-16 lg:pt-16 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          {/* Left 7 cols: Cormorant Garamond Statement + Studio Photography */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-9">
            <div className="space-y-5">
              <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
                Estúdio Colaborativo de Roteiros
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-semibold tracking-tight leading-[1.05] [text-wrap:balance]">
                Onde salas de roteiro escrevem, estruturam e dirigem cada cena.
              </h1>
              <p className="text-sm sm:text-base text-[#54514A] dark:text-[#B0ABA1] max-w-xl leading-relaxed">
                Formatação cinematográfica automática, painéis modulares dimensionáveis, pastas
                conectadas ao Google Drive e mentoria dramatúrgica em texto no mesmo espaço de
                trabalho.
              </p>
            </div>

            <div className="relative overflow-hidden rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-[#E8E2D6] dark:bg-[#15151A] aspect-[16/10]">
              {!heroImgBroken ? (
                <img
                  src={HERO_IMAGE}
                  alt="Mesa de roteirista iluminada com pasta de linho aberta contendo páginas de roteiro"
                  fetchPriority="high"
                  decoding="async"
                  onError={() => setHeroImgBroken(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 font-display text-xl text-[#54514A] dark:text-[#B0ABA1]">
                  Via_texto · Sala de Roteiro
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-6 py-5 text-white">
                <p
                  className="text-xs tracking-wide uppercase font-bold opacity-95"
                  style={{ fontFamily: 'var(--font-script)' }}
                >
                  INT. SEDE DA COMPANHIA DAS ÍNDIAS OCIDENTAIS - DIA #1#
                </p>
                <p className="text-xs text-white/80 mt-1">
                  Projeto exemplo Terra Batávica pronto para abrir assim que você entra.
                </p>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Architectural Entry Card */}
          <div className="lg:col-span-5 flex flex-col justify-between">
            <div className="h-full rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-8 sm:p-10 flex flex-col justify-between gap-8">
              <div className="space-y-7">
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
                    Acesso ao Ateliê
                  </p>
                  <h2 className="font-display text-3xl font-semibold tracking-tight leading-tight">
                    Entre com sua conta Google
                  </h2>
                  <p className="text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    Seus roteiros, notas por cena, versões arquivadas e pastas do Google Drive ficam
                    sincronizados com segurança na sua conta.
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                    className="gsi-material-button w-full !h-12 !text-sm !font-medium"
                  >
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
                          <path
                            fill="#EA4335"
                            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                          />
                          <path
                            fill="#4285F4"
                            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                          />
                          <path
                            fill="#34A853"
                            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                          />
                        </svg>
                      </div>
                      <span>{loading ? 'Conectando sua conta...' : 'Continuar com Google'}</span>
                    </div>
                  </button>

                  <div className="relative py-1 flex items-center gap-3 text-[11px] text-[#78746A] dark:text-[#847F75]">
                    <span className="flex-1 h-px bg-[#ECE8DE] dark:bg-[#24242B]" />
                    <span>ou trabalhe localmente</span>
                    <span className="flex-1 h-px bg-[#ECE8DE] dark:bg-[#24242B]" />
                  </div>

                  <button
                    type="button"
                    onClick={onEnterOfflineMode}
                    className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#19191E] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] text-xs font-medium text-[#141413] dark:text-[#F2EFE9] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862] shrink-0" />
                    <span>Entrar no Modo Local Offline (sem internet)</span>
                  </button>

                  {error && (
                    <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                      {error}
                    </div>
                  )}
                </div>

                {/* Quiet Editorial Capabilities List */}
                <div className="pt-6 border-t border-[#ECE8DE] dark:border-[#24242B] space-y-3.5">
                  <p className="text-xs font-medium text-[#78746A] dark:text-[#847F75]">
                    Recursos do Estúdio
                  </p>
                  <ul className="space-y-3 text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1]">
                    <li className="flex items-baseline gap-3">
                      <span className="font-mono text-[11px] text-[#9A6B2F] dark:text-[#D4A862]">
                        01
                      </span>
                      <span>Escrita colaborativa ao vivo com painéis dimensionáveis e sumário</span>
                    </li>
                    <li className="flex items-baseline gap-3">
                      <span className="font-mono text-[11px] text-[#9A6B2F] dark:text-[#D4A862]">
                        02
                      </span>
                      <span>Base de Conhecimento conectada às suas pastas no Google Drive</span>
                    </li>
                    <li className="flex items-baseline gap-3">
                      <span className="font-mono text-[11px] text-[#9A6B2F] dark:text-[#D4A862]">
                        03
                      </span>
                      <span>Mentor dramatúrgico em texto com análise direta da cena ativa</span>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="pt-5 border-t border-[#ECE8DE] dark:border-[#24242B] flex items-center justify-between gap-3 text-xs text-[#78746A] dark:text-[#847F75]">
                <span>Aparência</span>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#CDC6B6] dark:border-[#32323C] text-[#141413] dark:text-[#F2EFE9] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{darkMode ? 'Tema Claro' : 'Tema Escuro'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ===================================================================
            EDITORIAL ARCHITECTURE SECTION
            =================================================================== */}
        <section
          id="arquitetura"
          className="border-t border-[#DFD9CC] dark:border-[#24242B] bg-white dark:bg-[#111114]"
        >
          <div className="max-w-6xl mx-auto px-6 lg:px-14 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-[#E8E2D6] dark:bg-[#15151A] aspect-[4/3]">
                {!deskImgBroken ? (
                  <img
                    src={DESK_IMAGE}
                    alt="Cartões de cena organizados ao lado de uma pasta de roteiro em linho"
                    loading="lazy"
                    decoding="async"
                    onError={() => setDeskImgBroken(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-6 text-sm text-[#78746A]">
                    Cartões de cena e pasta do projeto
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-8">
              <div className="space-y-3">
                <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
                  Da premissa ao roteiro de produção
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.1] [text-wrap:balance]">
                  Organização tátil de sala de roteiro com precisão tipográfica.
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                {[
                  {
                    title: '01. Sumário e Escaleta',
                    body: 'Navegue por cenas, atos ou locações, acompanhe duração estimada e alterne entre roteiro, cartões e breakdown narrativo.',
                  },
                  {
                    title: '02. Pastas do Google Drive',
                    body: 'Conecte pastas pessoais ou compartilhadas com PDFs, DOCX e Google Docs para sustentar sua Base de Conhecimento.',
                  },
                  {
                    title: '03. Mentoria Dramatúrgica',
                    body: 'Analise conflito, ritmo e subtexto da cena ativa por texto sem interromper a concentração na escrita.',
                  },
                  {
                    title: '04. Exportação Profissional',
                    body: 'Importe e exporte no formato .FDX (compatível com Final Draft), Fountain, PDF cinematográfico e .DOCX com ajustes reunidos nas configurações do projeto.',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="pt-4 border-t border-[#ECE8DE] dark:border-[#24242B] space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-[#141413] dark:text-[#F2EFE9]">
                      {item.title}
                    </p>
                    <p className="text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#DFD9CC] dark:border-[#24242B] px-6 lg:px-14 py-7 bg-[#F5F2EB] dark:bg-[#0B0B0D]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#78746A] dark:text-[#847F75]">
          <div className="flex items-center gap-2">
            <span className="font-display text-base font-semibold text-[#141413] dark:text-[#F2EFE9]">
              Via_texto
            </span>
            <span>· Estúdio Colaborativo de Roteiros · viatexto.app.br</span>
          </div>
          <div className="flex items-center gap-5">
            {onOpenTerms && (
              <button
                type="button"
                onClick={onOpenTerms}
                className="hover:text-[#141413] dark:hover:text-white hover:underline underline-offset-4 transition-colors cursor-pointer"
              >
                Termos de Uso
              </button>
            )}
            {onOpenPrivacy && (
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="hover:text-[#141413] dark:hover:text-white hover:underline underline-offset-4 transition-colors cursor-pointer"
              >
                Política de Privacidade (LGPD)
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
