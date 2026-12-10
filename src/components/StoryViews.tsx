import React, { useState } from 'react';
import { Sparkles, MapPin, Users, Clock, ArrowUpRight, Filter } from 'lucide-react';
import {
  formatDurationSeconds,
  type StoryIntelligenceReport,
  type SceneBreakdownCard,
  type SceneSettingType,
} from '../lib/storyIntelligence';

interface SceneCardsViewProps {
  report: StoryIntelligenceReport;
  activeSceneId: string;
  onJumpToScene: (pos: number) => void;
  onAnalyzeSceneCard: (card: SceneBreakdownCard) => void;
}

export function SceneCardsView({
  report,
  activeSceneId,
  onJumpToScene,
  onAnalyzeSceneCard,
}: SceneCardsViewProps) {
  const [settingFilter, setSettingFilter] = useState<'ALL' | SceneSettingType>('ALL');
  const [characterFilter, setCharacterFilter] = useState<string>('ALL');

  const filteredCards = report.sceneCards.filter((card) => {
    if (settingFilter !== 'ALL' && card.setting !== settingFilter) return false;
    if (characterFilter !== 'ALL' && !card.characters.includes(characterFilter)) return false;
    return true;
  });

  return (
    <div className="flex-1 overflow-y-auto px-6 py-7 studio-scroll">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header + Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DFD9CC] dark:border-[#24242B]">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
              Cartões de Cena (Escaleta)
            </h2>
            <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
              {filteredCards.length} de {report.sceneCards.length} cenas
              <span className="mx-1.5" aria-hidden="true">·</span>
              Duração estimada total: {formatDurationSeconds(report.summary.totalSeconds)}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {report.summary.uniqueLocations} locações
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-md bg-[#EAE5DA] dark:bg-[#191920]">
              {(['ALL', 'INT.', 'EXT.', 'INT./EXT.'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSettingFilter(opt)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    settingFilter === opt
                      ? 'bg-white dark:bg-[#262630] text-[#9A6B2F] dark:text-[#D4A862] shadow-xs'
                      : 'text-[#54514A] dark:text-[#B0ABA1]'
                  }`}
                >
                  {opt === 'ALL' ? 'Todas' : opt}
                </button>
              ))}
            </div>

            {report.characterReports.length > 0 && (
              <div className="relative inline-flex items-center">
                <Filter className="w-3.5 h-3.5 text-[#78746A] absolute left-2.5 pointer-events-none" />
                <select
                  value={characterFilter}
                  onChange={(e) => setCharacterFilter(e.target.value)}
                  className="pl-8 pr-6 py-1.5 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-white dark:bg-[#131316] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862] cursor-pointer"
                  aria-label="Filtrar cartões por personagem"
                >
                  <option value="ALL">Todos os personagens</option>
                  {report.characterReports.map((ch) => (
                    <option key={ch.name} value={ch.name}>
                      {ch.name} ({ch.sceneCount})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Scene Cards Grid */}
        {filteredCards.length === 0 ? (
          <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-10 text-center text-sm text-[#78746A] dark:text-[#847F75]">
            Nenhuma cena corresponde aos filtros selecionados.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredCards.map((card) => {
              const isActive = card.id === activeSceneId;
              return (
                <article
                  key={card.id}
                  className={`flex flex-col justify-between rounded-lg border p-5 transition-colors bg-white dark:bg-[#131316] ${
                    isActive
                      ? 'border-[#9A6B2F] dark:border-[#D4A862]'
                      : 'border-[#DFD9CC] dark:border-[#26262D] hover:border-[#9A6B2F]/60 dark:hover:border-[#D4A862]/60'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                      <span className="font-mono font-semibold text-[#141413] dark:text-[#F2EFE9]">
                        #{card.sceneNumber}
                      </span>
                      <span>
                        {card.setting} · {card.timeOfDay} · p.{card.page}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onJumpToScene(card.pos)}
                      className="text-left font-display text-lg font-semibold leading-snug hover:text-[#9A6B2F] dark:hover:text-[#D4A862] transition-colors cursor-pointer"
                    >
                      {card.location}
                    </button>

                    <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed line-clamp-3">
                      {card.synopsis}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#ECE8DE] dark:border-[#24242B] space-y-2.5">
                    {card.characters.length > 0 && (
                      <p className="text-[11px] text-[#78746A] dark:text-[#847F75] truncate">
                        Elenco: {card.characters.join(' · ')}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>~{formatDurationSeconds(card.estimatedSeconds)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{card.dialogueCount} falas</span>
                      </span>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onAnalyzeSceneCard(card)}
                          className="inline-flex items-center gap-1 font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                          title="Enviar esta cena para o Mentor IA"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Mentor</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToScene(card.pos)}
                          className="inline-flex items-center gap-0.5 font-medium text-[#141413] dark:text-[#F2EFE9] hover:text-[#9A6B2F] dark:hover:text-[#D4A862] cursor-pointer"
                        >
                          <span>Editar</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface StoryIntelligenceViewProps {
  report: StoryIntelligenceReport;
  onJumpToPos: (pos: number) => void;
}

export function StoryIntelligenceView({ report, onJumpToPos }: StoryIntelligenceViewProps) {
  const { summary, sceneCards, characterReports, locationReports, relationships } = report;
  const [selectedCharacterName, setSelectedCharacterName] = useState<string | null>(null);

  const selectedCharacter =
    characterReports.find((c) => c.name === selectedCharacterName) || null;
  const totalSecSafe = Math.max(1, summary.totalSeconds);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-7 studio-scroll">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Heading */}
        <div className="space-y-1 pb-5 border-b border-[#DFD9CC] dark:border-[#24242B]">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Inteligência Narrativa &amp; Breakdown de Produção
          </h2>
          <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
            Diagnóstico estrutural em tempo real · {summary.totalScenes} cenas ·{' '}
            {summary.totalWords} palavras · ~{summary.totalPages}{' '}
            {summary.totalPages === 1 ? 'página' : 'páginas'}
          </p>
        </div>

        {/* 4-Column Structural KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1">
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">Duração Estimada</p>
            <p className="font-display text-3xl font-semibold tabular-nums">
              {formatDurationSeconds(summary.totalSeconds)}
            </p>
            <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
              ~{summary.totalPages} pág. (1 min/pág.)
            </p>
          </div>

          <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1">
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">Ação vs. Diálogo</p>
            <p className="font-display text-3xl font-semibold tabular-nums">
              {summary.actionPercent}% / {summary.dialoguePercent}%
            </p>
            <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
              {summary.actionWords} ação · {summary.dialogueWords} falas
            </p>
          </div>

          <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1">
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">Internas vs. Externas</p>
            <p className="font-display text-3xl font-semibold tabular-nums">
              {summary.intCount} / {summary.extCount}
            </p>
            <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
              INT. {summary.intCount} · EXT. {summary.extCount}
              {summary.intExtCount > 0 ? ` · I/E ${summary.intExtCount}` : ''}
            </p>
          </div>

          <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1">
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">Dia vs. Noite</p>
            <p className="font-display text-3xl font-semibold tabular-nums">
              {summary.dayCount} / {summary.nightCount}
            </p>
            <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
              {summary.uniqueLocations} locações · {summary.uniqueCharacters} personagens
            </p>
          </div>
        </section>

        {/* Proportional Scene Pacing Timeline (Screenplay Timeline) */}
        {sceneCards.length > 0 && (
          <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                <h3 className="font-display text-lg font-semibold">
                  Linha do Tempo &amp; Ritmo de Cenas
                </h3>
              </div>
              <span className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                Bronze = Dia · Grafite = Noite/Madrugada (clique para saltar)
              </span>
            </div>

            <div className="flex items-stretch gap-1 h-10 w-full overflow-hidden rounded-md bg-[#F0ECE2] dark:bg-[#0E0E12] p-1">
              {sceneCards.map((sc) => {
                const widthPct = Math.max(3, (sc.estimatedSeconds / totalSecSafe) * 100);
                const isNight = sc.timeOfDay === 'NOITE' || sc.timeOfDay === 'MADRUGADA';
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onJumpToPos(sc.pos)}
                    style={{ width: `${widthPct}%` }}
                    title={`Cena #${sc.sceneNumber}: ${sc.heading} (~${formatDurationSeconds(
                      sc.estimatedSeconds
                    )})`}
                    className={`h-full rounded-xs transition-opacity hover:opacity-85 cursor-pointer flex items-center justify-center text-[10px] font-mono overflow-hidden ${
                      isNight
                        ? 'bg-[#2A2A32] dark:bg-[#3A3A46] text-[#F2EFE9]'
                        : 'bg-[#9A6B2F] dark:bg-[#D4A862] text-white dark:text-[#111110]'
                    }`}
                  >
                    <span className="truncate px-0.5 font-semibold">{sc.sceneNumber}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Character Dialogue Report + Interactive Dialogue Inspector */}
        <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
              <h3 className="font-display text-lg font-semibold">
                Relatório de Diálogos por Personagem
              </h3>
            </div>
            <span className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
              {characterReports.length} personagens · clique para ler as falas
            </span>
          </div>

          {characterReports.length === 0 ? (
            <p className="p-6 text-xs text-[#78746A] dark:text-[#847F75]">
              Adicione diálogos ao roteiro para visualizar a distribuição de voz.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                    <tr>
                      <th className="px-6 py-3 font-medium">Personagem</th>
                      <th className="px-4 py-3 font-medium text-right">Cenas</th>
                      <th className="px-4 py-3 font-medium text-right">Falas</th>
                      <th className="px-4 py-3 font-medium text-right">Palavras</th>
                      <th className="px-4 py-3 font-medium w-44">Participação</th>
                      <th className="px-6 py-3 font-medium">Mais contracena com</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                    {characterReports.map((ch) => {
                      const isSelected = selectedCharacterName === ch.name;
                      return (
                        <tr
                          key={ch.name}
                          onClick={() =>
                            setSelectedCharacterName(isSelected ? null : ch.name)
                          }
                          className={`transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#9A6B2F]/10 dark:bg-[#D4A862]/12'
                              : 'hover:bg-[#FAF8F4] dark:hover:bg-[#18181D]'
                          }`}
                        >
                          <td className="px-6 py-3 font-semibold">{ch.name}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{ch.sceneCount}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{ch.dialogueBlocks}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{ch.wordCount}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex-1 h-1.5 rounded-full bg-[#ECE8DE] dark:bg-[#23232A] overflow-hidden">
                                <div
                                  className="h-full bg-[#9A6B2F] dark:bg-[#D4A862] rounded-full"
                                  style={{
                                    width: `${Math.min(100, Math.max(4, ch.sharePercent))}%`,
                                  }}
                                />
                              </div>
                              <span className="font-mono tabular-nums w-8 text-right text-[#78746A] dark:text-[#847F75]">
                                {ch.sharePercent}%
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-3 text-[#54514A] dark:text-[#B0ABA1]">
                            {ch.partners.length > 0
                              ? ch.partners.map((p) => `${p.name} (${p.sharedScenes})`).join(' · ')
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {selectedCharacter && (
                <div className="border-t border-[#DFD9CC] dark:border-[#24242B] bg-[#FAF8F4] dark:bg-[#0F0F13] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold">
                      Falas de {selectedCharacter.name} ({selectedCharacter.dialogues.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpToPos(selectedCharacter.firstPos)}
                      className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                    >
                      Ir para primeira aparição
                    </button>
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-2 studio-scroll pr-1">
                    {selectedCharacter.dialogues.map((line, i) => (
                      <button
                        key={`${line.pos}-${i}`}
                        type="button"
                        onClick={() => onJumpToPos(line.pos)}
                        className="w-full text-left p-3 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] hover:border-[#9A6B2F]/60 dark:hover:border-[#D4A862]/60 transition-colors cursor-pointer space-y-1"
                      >
                        <p className="text-[10px] font-mono text-[#78746A] dark:text-[#847F75] truncate">
                          Cena #{line.sceneNumber} · {line.sceneHeading}
                        </p>
                        <p
                          className="text-xs text-[#141413] dark:text-[#EDE9E0] leading-relaxed"
                          style={{ fontFamily: 'var(--font-script)' }}
                        >
                          {line.text}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Bottom 2-column split: Locations Breakdown + Character Relationships */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                <h3 className="font-display text-lg font-semibold">Breakdown por Locação</h3>
              </div>
              <span className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                {locationReports.length} locações
              </span>
            </div>

            <div className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
              {locationReports.map((loc) => (
                <button
                  key={loc.location}
                  type="button"
                  onClick={() => onJumpToPos(loc.firstPos)}
                  className="w-full px-6 py-3.5 text-left hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] flex items-center justify-between gap-4 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-semibold truncate">{loc.location}</p>
                    <p className="text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                      {loc.setting} · Cenas #{loc.sceneNumbers.join(', #')}
                    </p>
                  </div>
                  <div className="text-right text-xs tabular-nums shrink-0">
                    <p className="font-medium">
                      {loc.sceneCount} {loc.sceneCount === 1 ? 'cena' : 'cenas'}
                    </p>
                    <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                      ~{formatDurationSeconds(loc.estimatedSeconds)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Conexões de Elenco</h3>
              <span className="text-xs text-[#78746A] dark:text-[#847F75]">Cenas compartilhadas</span>
            </div>

            {relationships.length === 0 ? (
              <p className="p-6 text-xs text-[#78746A] dark:text-[#847F75]">
                Escreva cenas com dois ou mais personagens dialogando para mapear relações.
              </p>
            ) : (
              <div className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                {relationships.map((rel) => (
                  <div
                    key={`${rel.characterA}-${rel.characterB}`}
                    className="px-6 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="truncate font-medium">
                      {rel.characterA}{' '}
                      <span className="text-[#78746A] font-normal">↔</span>{' '}
                      {rel.characterB}
                    </span>
                    <span className="font-mono tabular-nums text-[#9A6B2F] dark:text-[#D4A862] shrink-0">
                      {rel.sharedScenes} {rel.sharedScenes === 1 ? 'cena' : 'cenas'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
