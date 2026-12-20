import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  Radio,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AdminKnowledgeResponse, AdminScriptsResponse } from '../types';

interface AdminContentPanelProps {
  scriptsData: AdminScriptsResponse | null;
  knowledgeData: AdminKnowledgeResponse | null;
  loading: boolean;
  isOwner: boolean;
  onOpenScript: (scriptId: string) => void;
  onRefresh: () => Promise<void> | void;
}

export function AdminContentPanel({
  scriptsData,
  knowledgeData,
  loading,
  isOwner,
  onOpenScript,
  onRefresh,
}: AdminContentPanelProps) {
  const [subTab, setSubTab] = useState<'scripts' | 'knowledge'>('scripts');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmItem, setConfirmItem] = useState<{
    kind: 'script' | 'doc' | 'drive';
    id: string;
    label: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  const filteredScripts = useMemo(() => {
    if (!scriptsData) return [];
    const q = search.trim().toLowerCase();
    if (!q) return scriptsData.scripts;
    return scriptsData.scripts.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.authorName.toLowerCase().includes(q) ||
        s.authorEmail.toLowerCase().includes(q)
    );
  }, [scriptsData, search]);

  const filteredDocs = useMemo(() => {
    if (!knowledgeData) return [];
    const q = search.trim().toLowerCase();
    if (!q) return knowledgeData.documents;
    return knowledgeData.documents.filter(
      (d) =>
        d.internalTitle.toLowerCase().includes(q) ||
        (d.ownerName || '').toLowerCase().includes(q) ||
        (d.ownerEmail || '').toLowerCase().includes(q)
    );
  }, [knowledgeData, search]);

  const filteredDrives = useMemo(() => {
    if (!knowledgeData) return [];
    const q = search.trim().toLowerCase();
    if (!q) return knowledgeData.driveFolders;
    return knowledgeData.driveFolders.filter(
      (f) =>
        f.folderName.toLowerCase().includes(q) ||
        f.ownerName.toLowerCase().includes(q) ||
        f.ownerEmail.toLowerCase().includes(q)
    );
  }, [knowledgeData, search]);

  const handleConfirmDelete = async () => {
    if (!confirmItem || !isOwner) return;
    const item = confirmItem;
    setConfirmItem(null);
    setBusyId(item.id);
    setFeedback(null);

    try {
      if (item.kind === 'script') {
        await apiFetch(`/api/admin/scripts/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        setFeedback({ tone: 'success', text: `Roteiro "${item.label}" removido da plataforma.` });
      } else if (item.kind === 'doc') {
        await apiFetch(`/api/admin/knowledge/documents/${encodeURIComponent(item.id)}`, {
          method: 'DELETE',
        });
        setFeedback({ tone: 'success', text: `Documento "${item.label}" removido do acervo.` });
      } else {
        await apiFetch(
          `/api/admin/knowledge/drives/${encodeURIComponent(item.id)}?removeDocs=true`,
          { method: 'DELETE' }
        );
        setFeedback({
          tone: 'success',
          text: `Pasta do Drive "${item.label}" desvinculada e documentos associados removidos.`,
        });
      }
      await onRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao executar a remoção.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !scriptsData && !knowledgeData) {
    return (
      <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-10 text-center text-sm text-[#78746A] dark:text-[#847F75] inline-flex items-center justify-center gap-2 w-full">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Carregando roteiros e acervo global da plataforma...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-md border text-xs flex items-center justify-between gap-3 ${
            feedback.tone === 'success'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20] text-xs">
          <button
            type="button"
            onClick={() => setSubTab('scripts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded font-medium transition-colors cursor-pointer ${
              subTab === 'scripts'
                ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Roteiros ({scriptsData?.totalScripts ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('knowledge')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded font-medium transition-colors cursor-pointer ${
              subTab === 'knowledge'
                ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>
              Acervo &amp; Drives ({knowledgeData?.documents.length ?? 0} docs ·{' '}
              {knowledgeData?.driveFolders.length ?? 0} pastas)
            </span>
          </button>
        </div>

        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#78746A]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subTab === 'scripts'
                ? 'Filtrar por título ou autor...'
                : 'Filtrar documentos ou pastas por nome/dono...'
            }
            className="w-full pl-9 pr-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
          />
        </div>
      </div>

      {subTab === 'scripts' ? (
        <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between text-xs">
            <span className="font-medium">Todos os roteiros da plataforma</span>
            <span className="text-[#78746A] dark:text-[#847F75] tabular-nums">
              {scriptsData?.activeRooms ?? 0} sala(s) ao vivo agora
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                <tr>
                  <th className="px-5 py-3 font-medium">Roteiro</th>
                  <th className="px-4 py-3 font-medium">Autor</th>
                  <th className="px-4 py-3 font-medium">Estrutura</th>
                  <th className="px-4 py-3 font-medium">Atualizado</th>
                  <th className="px-5 py-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                {filteredScripts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-8 text-center text-[#78746A] dark:text-[#847F75]"
                    >
                      Nenhum roteiro encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredScripts.map((s) => (
                    <tr
                      key={s.id}
                      className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                    >
                      <td className="px-5 py-3.5 align-top">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-[#141413] dark:text-[#F2EFE9]">
                            {s.title}
                          </span>
                          {s.activeParticipants > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
                              <Radio className="w-3 h-3" />
                              {s.activeParticipants} online
                            </span>
                          )}
                        </div>
                        {s.logline && (
                          <p className="text-[11px] text-[#78746A] dark:text-[#847F75] line-clamp-1 max-w-md mt-0.5">
                            {s.logline}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-medium">{s.authorName}</p>
                        <p className="text-[11px] font-mono text-[#78746A] dark:text-[#847F75]">
                          {s.authorEmail}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top font-mono tabular-nums text-[11px] text-[#54514A] dark:text-[#B0ABA1]">
                        <p>
                          {s.pageCount} pág · {s.sceneCount} cenas
                        </p>
                        <p>
                          {s.memberCount} membros · {s.snapshotCount} versões · {s.commentCount}{' '}
                          notas
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top font-mono tabular-nums text-[11px] text-[#78746A] dark:text-[#847F75] whitespace-nowrap">
                        {new Date(s.updatedAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-5 py-3.5 align-top text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenScript(s.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Abrir</span>
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() =>
                                setConfirmItem({ kind: 'script', id: s.id, label: s.title })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                              title="Excluir roteiro da plataforma"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Connected Drive folders */}
          <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DFD9CC] dark:border-[#24242B] text-xs font-medium">
              Pastas do Google Drive Vinculadas ({filteredDrives.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Pasta</th>
                    <th className="px-4 py-2.5 font-medium">Proprietário</th>
                    <th className="px-4 py-2.5 font-medium">Modo / Visibilidade</th>
                    <th className="px-4 py-2.5 font-medium">Docs</th>
                    {isOwner && <th className="px-5 py-2.5 font-medium text-right">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                  {filteredDrives.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isOwner ? 5 : 4}
                        className="px-5 py-6 text-center text-[#78746A] dark:text-[#847F75]"
                      >
                        Nenhuma pasta do Google Drive vinculada por usuários.
                      </td>
                    </tr>
                  ) : (
                    filteredDrives.map((f) => (
                      <tr key={f.id} className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D]">
                        <td className="px-5 py-3">
                          <p className="font-medium">{f.folderName}</p>
                          <p className="text-[10px] font-mono text-[#78746A]">{f.folderId}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p>{f.ownerName}</p>
                          <p className="text-[11px] font-mono text-[#78746A]">{f.ownerEmail}</p>
                        </td>
                        <td className="px-4 py-3 text-[11px]">
                          {f.driveMode} · {f.visibility}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">{f.docCount}</td>
                        {isOwner && (
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              disabled={busyId === f.id}
                              onClick={() =>
                                setConfirmItem({ kind: 'drive', id: f.id, label: f.folderName })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Desvincular</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Knowledge documents */}
          <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DFD9CC] dark:border-[#24242B] text-xs font-medium">
              Documentos Indexados na Pesquisa ({filteredDocs.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Documento</th>
                    <th className="px-4 py-2.5 font-medium">Origem / Visibilidade</th>
                    <th className="px-4 py-2.5 font-medium">Proprietário</th>
                    <th className="px-4 py-2.5 font-medium">Fragmentos</th>
                    {isOwner && <th className="px-5 py-2.5 font-medium text-right">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                  {filteredDocs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isOwner ? 5 : 4}
                        className="px-5 py-6 text-center text-[#78746A] dark:text-[#847F75]"
                      >
                        Nenhum documento indexado encontrado.
                      </td>
                    </tr>
                  ) : (
                    filteredDocs.map((d) => (
                      <tr key={d.id} className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D]">
                        <td className="px-5 py-3 font-medium">{d.internalTitle}</td>
                        <td className="px-4 py-3 text-[11px] font-mono">
                          {d.source.toUpperCase()} · {d.fileType.toUpperCase()} · {d.visibility}
                        </td>
                        <td className="px-4 py-3 text-[11px]">
                          {d.ownerName ? (
                            <>
                              <p>{d.ownerName}</p>
                              <p className="font-mono text-[#78746A]">{d.ownerEmail}</p>
                            </>
                          ) : (
                            <span className="text-[#78746A]">Acervo Global</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-[11px]">
                          {d.chunkCount} chunks · {Math.round(d.charCount / 1000)}k chars
                        </td>
                        {isOwner && (
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              disabled={busyId === d.id}
                              onClick={() =>
                                setConfirmItem({ kind: 'doc', id: d.id, label: d.internalTitle })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remover</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Inline delete confirmation modal */}
      {confirmItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-md w-full rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#131316] p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-xl font-semibold text-red-700 dark:text-red-300">
              Confirmar Remoção
            </h3>
            <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
              Deseja remover permanentemente{' '}
              <strong>&ldquo;{confirmItem.label}&rdquo;</strong>? Esta operação é registrada no log
              de auditoria e não pode ser desfeita.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmItem(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-red-700 hover:bg-red-800 text-white cursor-pointer"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
