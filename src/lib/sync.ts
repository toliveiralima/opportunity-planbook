import { randomSuffix } from './randomSuffix';
import type { PlanbookData } from '../types';

export type SyncStoreName = 'opportunities' | 'applications' | 'competencies' | 'profile' | 'all';

export interface PlanbookSyncMessage {
  tabId: string;
  store: SyncStoreName;
  id?: string;
  at: string;
  reason?: string;
}

const CHANNEL_NAME = 'opportunity_planbook_sync_v1';
const STORAGE_PING_KEY = 'op_sync_ping_v1';

const TAB_ID = `tab-${Date.now().toString(36)}-${randomSuffix()}`;

/**
 * Pure persistence conflict check: returns true when the stored record
 * differs from the version the caller originally read.
 * Used inside an IndexedDB readwrite transaction so conflict detection
 * does NOT rely solely on BroadcastChannel delivery.
 */
export function hasVersionConflict(
  existingUpdatedAt: string | null | undefined,
  expectedUpdatedAt: string | null | undefined,
): boolean {
  // Caller didn't request optimistic concurrency checking.
  if (expectedUpdatedAt === undefined) return false;
  // Caller expected a brand new record, but one already exists with the same ID.
  if (expectedUpdatedAt === null) return Boolean(existingUpdatedAt);
  // Existing record was deleted by another tab or updated to a different timestamp.
  if (!existingUpdatedAt) return true;
  return existingUpdatedAt !== expectedUpdatedAt;
}

function mergeRecordListByConcurrency<T extends { id: string; updatedAt: string }>(
  latest: T[],
  baseSnapshot: T[],
  mergedBackup: T[],
): T[] {
  const baseById = new Map(baseSnapshot.map((r) => [r.id, r]));
  const mergedById = new Map(mergedBackup.map((r) => [r.id, r]));
  const result = mergedBackup.map((item) => {
    const latestItem = latest.find((l) => l.id === item.id);
    const baseItem = baseById.get(item.id);
    // If another tab updated this record after baseSnapshot was captured, preserve latest version.
    if (latestItem && baseItem && latestItem.updatedAt !== baseItem.updatedAt && item.updatedAt === baseItem.updatedAt) {
      return latestItem;
    }
    return item;
  });
  // Preserve brand-new records added by another tab after baseSnapshot was captured.
  for (const latestItem of latest) {
    if (!baseById.has(latestItem.id) && !mergedById.has(latestItem.id)) {
      result.unshift(latestItem);
    }
  }
  return result;
}

/**
 * Preserves records added or modified concurrently in another tab while the user
 * previewed and confirmed a backup restore.
 */
export function mergeConcurrentLocalState(
  latest: PlanbookData,
  baseSnapshot: PlanbookData | null,
  mergedBackup: PlanbookData,
): PlanbookData {
  if (!baseSnapshot) return mergedBackup;
  return {
    ...mergedBackup,
    opportunities: mergeRecordListByConcurrency(
      latest.opportunities,
      baseSnapshot.opportunities,
      mergedBackup.opportunities,
    ),
    applications: mergeRecordListByConcurrency(
      latest.applications,
      baseSnapshot.applications,
      mergedBackup.applications,
    ),
    competencies: mergeRecordListByConcurrency(
      latest.competencies,
      baseSnapshot.competencies,
      mergedBackup.competencies,
    ),
  };
}

let sharedSendChannel: BroadcastChannel | null = null;

function getSendChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (sharedSendChannel) return sharedSendChannel;
  try {
    sharedSendChannel = new BroadcastChannel(CHANNEL_NAME);
    return sharedSendChannel;
  } catch {
    return null;
  }
}

/**
 * Sends a lightweight invalidation ping to other open tabs via BroadcastChannel
 * with a localStorage fallback for browsers without BroadcastChannel support.
 */
export function broadcastPlanbookSync(store: SyncStoreName, _id?: string, _reason?: string): void {
  // Receivers reload IndexedDB. Never persist record IDs or user-entered fields in pings.
  const payload = {
    tabId: TAB_ID,
    store,
    at: new Date().toISOString(),
    nonce: randomSuffix(),
  };

  const ch = getSendChannel();
  if (ch) {
    try {
      ch.postMessage(payload);
    } catch {
      sharedSendChannel = null;
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_PING_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota/privacy errors on non-critical ping.
    }
  }
}

export function subscribePlanbookSync(handler: (msg: PlanbookSyncMessage) => void): () => void {
  let channel: BroadcastChannel | null = null;
  let lastSeenAt = '';

  const deliver = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as Partial<PlanbookSyncMessage> & { nonce?: unknown };
    if (typeof msg.tabId !== 'string' || typeof msg.at !== 'string') return;

    if (msg.tabId === TAB_ID) return;
    if (typeof msg.store !== 'string' || !Number.isFinite(Date.parse(msg.at))) return;
    if (!['opportunities', 'applications', 'competencies', 'profile', 'all'].includes(msg.store)) return;
    const dedupeKey = `${msg.tabId}:${msg.store}:${typeof msg.nonce === 'string' ? msg.nonce : msg.at}`;
    if (dedupeKey === lastSeenAt) return;
    lastSeenAt = dedupeKey;
    handler({
      tabId: msg.tabId || 'other',
      store: msg.store as SyncStoreName,
      at: msg.at,
    });
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.addEventListener('message', (event) => deliver(event.data));
    } catch {
      channel = null;
    }
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_PING_KEY || !event.newValue) return;
    try {
      deliver(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed ping.
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return () => {
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore close errors.
      }
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}
