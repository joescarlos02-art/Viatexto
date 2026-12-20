import { eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { platformSettings, users } from '../src/db/schema.ts';
import { logAdminEvent } from './db.ts';

export type AnnouncementTone = 'info' | 'warning' | 'success';

export interface PlatformSettingsState {
  allowNewSignups: boolean;
  mentorAiEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcementBanner: string;
  announcementTone: AnnouncementTone;
  defaultFreeTrialDays: number;
  updatedAt: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
}

export interface PublicPlatformStatus {
  allowNewSignups: boolean;
  mentorAiEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcementBanner: string;
  announcementTone: AnnouncementTone;
}

const DEFAULT_SETTINGS: PlatformSettingsState = {
  allowNewSignups: true,
  mentorAiEnabled: true,
  maintenanceMode: false,
  maintenanceMessage:
    'A plataforma Via_texto está passando por manutenção programada. Voltaremos em breve.',
  announcementBanner: '',
  announcementTone: 'info',
  defaultFreeTrialDays: 30,
  updatedAt: null,
  updatedBy: null,
  updatedByName: null,
};

const CACHE_TTL_MS = 15_000;
let cachedSettings: PlatformSettingsState | null = null;
let cachedAt = 0;

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function normalizeTone(raw: unknown): AnnouncementTone {
  if (raw === 'warning' || raw === 'success' || raw === 'info') return raw;
  return 'info';
}

function clampTrialDays(raw: unknown, fallback = 30): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(365, Math.round(num)));
}

export function invalidatePlatformSettingsCache(): void {
  cachedSettings = null;
  cachedAt = 0;
}

export async function getPlatformSettings(forceFresh = false): Promise<PlatformSettingsState> {
  if (!forceFresh && cachedSettings && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedSettings;
  }

  try {
    const rows = await db.select().from(platformSettings);
    const map = new Map<string, { value: string; updatedAt: string; updatedBy: string | null }>();
    let latestUpdatedAt: string | null = null;
    let latestUpdatedBy: string | null = null;

    for (const row of rows) {
      map.set(row.key, {
        value: row.value,
        updatedAt: row.updatedAt,
        updatedBy: row.updatedBy,
      });
      if (!latestUpdatedAt || row.updatedAt > latestUpdatedAt) {
        latestUpdatedAt = row.updatedAt;
        latestUpdatedBy = row.updatedBy;
      }
    }

    let updatedByName: string | null = null;
    if (latestUpdatedBy) {
      const actorRows = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, latestUpdatedBy))
        .limit(1);
      updatedByName = actorRows[0]?.name ?? null;
    }

    const state: PlatformSettingsState = {
      allowNewSignups: parseBoolean(
        map.get('allowNewSignups')?.value,
        DEFAULT_SETTINGS.allowNewSignups
      ),
      mentorAiEnabled: parseBoolean(
        map.get('mentorAiEnabled')?.value,
        DEFAULT_SETTINGS.mentorAiEnabled
      ),
      maintenanceMode: parseBoolean(
        map.get('maintenanceMode')?.value,
        DEFAULT_SETTINGS.maintenanceMode
      ),
      maintenanceMessage:
        map.get('maintenanceMessage')?.value || DEFAULT_SETTINGS.maintenanceMessage,
      announcementBanner: map.get('announcementBanner')?.value ?? DEFAULT_SETTINGS.announcementBanner,
      announcementTone: normalizeTone(map.get('announcementTone')?.value),
      defaultFreeTrialDays: clampTrialDays(
        map.get('defaultFreeTrialDays')?.value,
        DEFAULT_SETTINGS.defaultFreeTrialDays
      ),
      updatedAt: latestUpdatedAt,
      updatedBy: latestUpdatedBy,
      updatedByName,
    };

    cachedSettings = state;
    cachedAt = Date.now();
    return state;
  } catch (err) {
    console.error('[Via_texto Settings] Failed to load platform_settings:', err);
    return { ...DEFAULT_SETTINGS };
  }
}

export async function getPublicPlatformStatus(): Promise<PublicPlatformStatus> {
  const s = await getPlatformSettings();
  return {
    allowNewSignups: s.allowNewSignups,
    mentorAiEnabled: s.mentorAiEnabled,
    maintenanceMode: s.maintenanceMode,
    maintenanceMessage: s.maintenanceMessage,
    announcementBanner: s.announcementBanner,
    announcementTone: s.announcementTone,
  };
}

export interface PlatformSettingsUpdateInput {
  allowNewSignups?: boolean;
  mentorAiEnabled?: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  announcementBanner?: string;
  announcementTone?: AnnouncementTone;
  defaultFreeTrialDays?: number;
}

export async function updatePlatformSettings(
  actorUserId: string,
  input: PlatformSettingsUpdateInput
): Promise<PlatformSettingsState> {
  const current = await getPlatformSettings(true);
  const next: PlatformSettingsState = {
    ...current,
    allowNewSignups:
      typeof input.allowNewSignups === 'boolean' ? input.allowNewSignups : current.allowNewSignups,
    mentorAiEnabled:
      typeof input.mentorAiEnabled === 'boolean' ? input.mentorAiEnabled : current.mentorAiEnabled,
    maintenanceMode:
      typeof input.maintenanceMode === 'boolean' ? input.maintenanceMode : current.maintenanceMode,
    maintenanceMessage:
      typeof input.maintenanceMessage === 'string'
        ? input.maintenanceMessage.trim().slice(0, 280) || DEFAULT_SETTINGS.maintenanceMessage
        : current.maintenanceMessage,
    announcementBanner:
      typeof input.announcementBanner === 'string'
        ? input.announcementBanner.trim().slice(0, 240)
        : current.announcementBanner,
    announcementTone:
      input.announcementTone !== undefined
        ? normalizeTone(input.announcementTone)
        : current.announcementTone,
    defaultFreeTrialDays:
      input.defaultFreeTrialDays !== undefined
        ? clampTrialDays(input.defaultFreeTrialDays, current.defaultFreeTrialDays)
        : current.defaultFreeTrialDays,
  };

  const now = new Date().toISOString();
  const entries: Array<[string, string]> = [
    ['allowNewSignups', String(next.allowNewSignups)],
    ['mentorAiEnabled', String(next.mentorAiEnabled)],
    ['maintenanceMode', String(next.maintenanceMode)],
    ['maintenanceMessage', next.maintenanceMessage],
    ['announcementBanner', next.announcementBanner],
    ['announcementTone', next.announcementTone],
    ['defaultFreeTrialDays', String(next.defaultFreeTrialDays)],
  ];

  await db.transaction(async (tx) => {
    for (const [key, value] of entries) {
      await tx
        .insert(platformSettings)
        .values({
          key,
          value,
          updatedAt: now,
          updatedBy: actorUserId,
        })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: {
            value,
            updatedAt: now,
            updatedBy: actorUserId,
          },
        });
    }
  });

  invalidatePlatformSettingsCache();

  const summaryParts: string[] = [
    `cadastros=${next.allowNewSignups ? 'ativos' : 'pausados'}`,
    `mentorIA=${next.mentorAiEnabled ? 'ativo' : 'desativado'}`,
    `manutencao=${next.maintenanceMode ? 'ativa' : 'inativa'}`,
    `trialPadrao=${next.defaultFreeTrialDays}d`,
  ];
  if (next.announcementBanner) {
    summaryParts.push(`aviso="${next.announcementBanner.slice(0, 60)}"`);
  }

  await logAdminEvent(
    'platform_settings_updated',
    `Configurações globais atualizadas pelo proprietário: ${summaryParts.join(' · ')}`,
    actorUserId
  );

  return getPlatformSettings(true);
}
