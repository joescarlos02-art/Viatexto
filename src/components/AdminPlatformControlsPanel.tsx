import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  Loader2,
  Megaphone,
  Save,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AdminSettingsResponse, AnnouncementTone, PlatformSettingsState } from '../types';

interface AdminPlatformControlsPanelProps {
  data: AdminSettingsResponse | null;
  loading: boolean;
  onUpdated: (updated: PlatformSettingsState) => void;
}

export function AdminPlatformControlsPanel({
  data,
  loading,
  onUpdated,
}: AdminPlatformControlsPanelProps) {
  const [allowNewSignups, setAllowNewSignups] = useState(true);
  const [mentorAiEnabled, setMentorAiEnabled] = useState(true);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [announcementBanner, setAnnouncementBanner] = useState('');
  const [announcementTone, setAnnouncementTone] = useState<AnnouncementTone>('info');
  const [defaultFreeTrialDays, setDefaultFreeTrialDays] = useState(30);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setAllowNewSignups(data.settings.allowNewSignups);
    setMentorAiEnabled(data.settings.mentorAiEnabled);
    setMaintenanceMode(data.settings.maintenanceMode);
    setMaintenanceMessage(data.settings.maintenanceMessage);
    setAnnouncementBanner(data.settings.announcementBanner);
    setAnnouncementTone(data.settings.announcementTone);
    setDefaultFreeTrialDays(data.settings.defaultFreeTrialDays);
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{ ok: boolean; settings: PlatformSettingsState }>(
        '/api/admin/settings',
        {
          method: 'PUT',
          body: {
            allowNewSignups,
            mentorAiEnabled,
            maintenanceMode,
            maintenanceMessage,
            announcementBanner,
            announcementTone,
            defaultFreeTrialDays,
          },
        }
      );
      onUpdated(res.settings);
      setNotice('Controles globais da plataforma aplicados e registrados em auditoria.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar controles da plataforma.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-10 text-center text-sm text-[#78746A] dark:text-[#847F75] inline-flex items-center justify-center gap-2 w-full">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Carregando controles do proprietário...</span>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Owner Authority Card */}
      <section className="rounded-lg border border-[#9A6B2F]/40 dark:border-[#D4A862]/40 bg-white dark:bg-[#131316] p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A6B2F] dark:text-[#D4A862]">
              <Crown className="w-4 h-4" />
              <span>Conta Proprietária da Plataforma (Controle Total)</span>
            </div>
            <h2 className="font-display text-2xl font-semibold">{data.owner.name}</h2>
            <p className="text-xs font-mono text-[#54514A] dark:text-[#B0ABA1]">
              {data.owner.email}
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              {data.owner.mfaEnabled
                ? '2FA TOTP ativo e verificado'
                : 'Aguardando ativação de 2FA'}
            </span>
            <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
              Proteção contra rebaixamento, suspensão e bloqueio por manutenção ativa no servidor.
            </p>
            {data.settings.updatedAt && (
              <p className="text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                Última alteração: {new Date(data.settings.updatedAt).toLocaleString('pt-BR')}
                {data.settings.updatedByName ? ` por ${data.settings.updatedByName}` : ''}
              </p>
            )}
          </div>
        </div>
      </section>

      {notice && (
        <div className="p-3.5 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Operational Switches */}
        <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] divide-y divide-[#ECE8DE] dark:divide-[#202027]">
          <div className="p-5 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                <h3 className="text-sm font-semibold">Permitir novos cadastros</h3>
              </div>
              <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                Quando desativado, novas contas Google não conseguem se registrar. Usuários já
                cadastrados e a conta proprietária continuam entrando normalmente.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowNewSignups}
              onClick={() => setAllowNewSignups((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                allowNewSignups
                  ? 'bg-emerald-600'
                  : 'bg-[#CDC6B6] dark:bg-[#2E2E37]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                  allowNewSignups ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="p-5 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                <h3 className="text-sm font-semibold">Mentor IA &amp; Pesquisa IA globais</h3>
              </div>
              <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                Permite pausar instantaneamente todas as chamadas de IA para usuários comuns (útil
                para controle de custos ou manutenção de modelos). Administradores continuam com
                acesso livre.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={mentorAiEnabled}
              onClick={() => setMentorAiEnabled((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                mentorAiEnabled
                  ? 'bg-emerald-600'
                  : 'bg-[#CDC6B6] dark:bg-[#2E2E37]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                  mentorAiEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <h3 className="text-sm font-semibold">Modo de Manutenção da Plataforma</h3>
                </div>
                <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                  Bloqueia o acesso operacional para roteiristas e exibe o aviso de manutenção abaixo.
                  O proprietário e administradores mantêm acesso total ao estúdio e ao painel.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={maintenanceMode}
                onClick={() => setMaintenanceMode((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                  maintenanceMode
                    ? 'bg-amber-600'
                    : 'bg-[#CDC6B6] dark:bg-[#2E2E37]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                    maintenanceMode ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {maintenanceMode && (
              <div className="p-3 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Atenção: ao salvar com o Modo de Manutenção ligado, roteiristas verão apenas a
                  mensagem de manutenção até você desativá-lo.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                Mensagem exibida em Modo de Manutenção
              </label>
              <input
                type="text"
                maxLength={280}
                value={maintenanceMessage}
                onChange={(e) => setMaintenanceMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>
          </div>
        </section>

        {/* Global Announcement Banner & Trial Config */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
              <h3 className="font-display text-xl font-semibold">
                Aviso Global no Topo da Plataforma
              </h3>
            </div>
            <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
              Deixe em branco para ocultar. Ideal para comunicar atualizações, novidades ou janelas
              de manutenção agendadas a todos os usuários conectados.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3 space-y-1">
                <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                  Texto do comunicado (máx. 240 caracteres)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={announcementBanner}
                  onChange={(e) => setAnnouncementBanner(e.target.value)}
                  placeholder="Ex.: Nova atualização da aba Pesquisa disponível para todos os planos."
                  className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                  Tom visual
                </label>
                <select
                  value={announcementTone}
                  onChange={(e) => setAnnouncementTone(e.target.value as AnnouncementTone)}
                  className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                >
                  <option value="info">Informativo</option>
                  <option value="warning">Alerta</option>
                  <option value="success">Novidade</option>
                </select>
              </div>
            </div>

            {announcementBanner.trim() && (
              <div className="space-y-1 pt-1">
                <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">Pré-visualização:</p>
                <div
                  className={`px-4 py-2.5 rounded-md border text-xs ${
                    announcementTone === 'warning'
                      ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                      : announcementTone === 'success'
                        ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                        : 'border-[#DFD9CC] dark:border-[#2A2A34] bg-[#FAF8F4] dark:bg-[#17171D] text-[#141413] dark:text-[#F2EFE9]'
                  }`}
                >
                  {announcementBanner.trim()}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <h3 className="font-display text-xl font-semibold">Política de Teste Grátis</h3>
              <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                Referência de dias do plano Via_texto Livre para novos roteiristas.
              </p>
              <div className="space-y-1 pt-2">
                <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                  Duração padrão (dias)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={defaultFreeTrialDays}
                  onChange={(e) => setDefaultFreeTrialDays(Number(e.target.value) || 30)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{saving ? 'Aplicando alterações...' : 'Salvar Controles da Plataforma'}</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
