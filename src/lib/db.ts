import type { ApplicationItem, Competency, EligibilityProfile, Opportunity, PlanbookData } from '../types';
import { createSeedData, DEFAULT_PROFILE } from './seedData';
import { hasVersionConflict } from './sync';

export type CheckedStoreName = 'opportunities' | 'applications' | 'competencies';

export class RecordConflictError<T = unknown> extends Error {
  readonly code = 'RECORD_CONFLICT';
  readonly storeName: CheckedStoreName;
  readonly recordId: string;
  readonly localRecord: T;
  readonly remoteRecord: T | null;

  constructor(storeName: CheckedStoreName, recordId: string, localRecord: T, remoteRecord: T | null) {
    super(
      remoteRecord
        ? 'Este registro foi alterado em outra aba. Escolha manter sua versão, salvar como cópia ou recarregar a versão mais recente.'
        : 'Este registro foi removido em outra aba. Você pode recarregar os dados mais recentes ou salvar como cópia.',
    );
    this.name = 'RecordConflictError';
    this.storeName = storeName;
    this.recordId = recordId;
    this.localRecord = localRecord;
    this.remoteRecord = remoteRecord;
  }
}

const DB_NAME = 'opportunity_planbook_db';
const DB_VERSION = 1;

const STORES = {
  opportunities: 'opportunities',
  applications: 'applications',
  competencies: 'competencies',
  meta: 'meta',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB indisponível neste navegador.'));
  }
  if (dbPromise) {
    return dbPromise;
  }
  const pending: Promise<IDBDatabase> = new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => {
      if (dbPromise === pending) dbPromise = null;
      reject(req.error || new Error('Falha ao abrir banco local IndexedDB.'));
    };
    req.onblocked = () => {
      blocked = true;
      reject(new Error('Banco local bloqueado. Feche as outras abas do aplicativo e tente novamente.'));
    };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.opportunities)) {
        const oppStore = db.createObjectStore(STORES.opportunities, { keyPath: 'id' });
        oppStore.createIndex('normalizedUrl', 'normalizedUrl', { unique: false });
        oppStore.createIndex('group', 'group', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.applications)) {
        db.createObjectStore(STORES.applications, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.competencies)) {
        db.createObjectStore(STORES.competencies, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        db.close();
        if (dbPromise === pending) dbPromise = null;
      };
      db.onclose = () => {
        if (dbPromise === pending) dbPromise = null;
      };
      resolve(db);
    };
  });
  dbPromise = pending;
  pending.catch(() => {
    if (dbPromise === pending) dbPromise = null;
  });
  return pending;
}

function formatStorageError(err: unknown, fallback: string): Error {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name || '');
    if (name === 'QuotaExceededError') {
      return new Error(
        'Limite de armazenamento local atingido neste navegador. Exporte um backup JSON e remova registros antigos antes de continuar.',
      );
    }
    if (name === 'AbortError' || name === 'InvalidStateError') {
      return new Error('Transação de armazenamento local interrompida. Tente novamente.');
    }
  }
  return err instanceof Error ? err : new Error(fallback);
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let settled = false;
        const fail = (err: unknown) => {
          if (settled) return;
          settled = true;
          reject(formatStorageError(err, `Erro de acesso à tabela local ${storeName}.`));
        };
        let req: IDBRequest<T>;
        try {
          req = executor(store);
        } catch (err) {
          try {
            tx.abort();
          } catch {
            // Transaction may already be inactive.
          }
          fail(err);
          return;
        }
        // A request may succeed before a later transaction abort.
        tx.oncomplete = () => {
          if (!settled) {
            settled = true;
            resolve(req.result);
          }
        };
        req.onerror = () => fail(req.error);
        tx.onerror = () => fail(tx.error);
        tx.onabort = () => fail(tx.error || new Error('Transação local abortada.'));
      }),
  );
}

export async function loadPlanbookData(): Promise<PlanbookData> {
  const initialized = await txPromise<{ key: string; value: boolean } | undefined>(
    STORES.meta,
    'readonly',
    (s) => s.get('initialized'),
  );

  if (!initialized) {
    const seed = createSeedData();
    await saveAllPlanbookData(seed);
    return seed;
  }

  const [opportunities, applications, competencies, profileRow] = await Promise.all([
    txPromise<Opportunity[]>(STORES.opportunities, 'readonly', (s) => s.getAll()),
    txPromise<ApplicationItem[]>(STORES.applications, 'readonly', (s) => s.getAll()),
    txPromise<Competency[]>(STORES.competencies, 'readonly', (s) => s.getAll()),
    txPromise<{ key: string; value: EligibilityProfile } | undefined>(
      STORES.meta,
      'readonly',
      (s) => s.get('profile'),
    ),
  ]);

  return {
    opportunities: opportunities || [],
    applications: applications || [],
    competencies: competencies || [],
    profile: profileRow?.value
      ? {
          ...DEFAULT_PROFILE,
          ...profileRow.value,
          weights: {
            ...DEFAULT_PROFILE.weights,
            ...(profileRow.value.weights || {}),
          },
        }
      : { ...DEFAULT_PROFILE, weights: { ...DEFAULT_PROFILE.weights } },
  };
}

export async function saveAllPlanbookData(data: PlanbookData): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const storeNames = [
      STORES.opportunities,
      STORES.applications,
      STORES.competencies,
      STORES.meta,
    ];
    const tx = db.transaction(storeNames, 'readwrite');
    const oppStore = tx.objectStore(STORES.opportunities);
    const appStore = tx.objectStore(STORES.applications);
    const compStore = tx.objectStore(STORES.competencies);
    const metaStore = tx.objectStore(STORES.meta);

    let settled = false;
    const fail = (err: unknown, fallback: string) => {
      if (settled) return;
      settled = true;
      reject(formatStorageError(err, fallback));
    };

    // A synchronous put() failure must also roll back the preceding clear() calls.
    try {
      oppStore.clear();
      for (const item of data.opportunities) oppStore.put(item);

      appStore.clear();
      for (const item of data.applications) appStore.put(item);

      compStore.clear();
      for (const item of data.competencies) compStore.put(item);

      metaStore.put({ key: 'profile', value: data.profile });
      metaStore.put({ key: 'initialized', value: true });
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be inactive.
      }
      fail(error, 'Falha ao gravar backup completo no IndexedDB.');
      return;
    }

    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () =>
      fail(tx.error, 'Falha ao gravar backup completo no IndexedDB.');
    tx.onabort = () =>
      fail(tx.error, 'Gravação local cancelada para preservar integridade.');
  });
}

async function upsertRecordChecked<T extends { id: string; updatedAt: string }>(
  storeName: CheckedStoreName,
  record: T,
  expectedUpdatedAt: string | null | undefined,
  options?: { force?: boolean },
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(
        err instanceof RecordConflictError
          ? err
          : formatStorageError(err, `Erro ao validar e gravar registro local em ${storeName}.`),
      );
    };

    if (options?.force || expectedUpdatedAt === undefined) {
      try {
        store.put(record);
      } catch (err) {
        try {
          tx.abort();
        } catch {
          // ignore
        }
        fail(err);
        return;
      }
    } else {
      const getReq = store.get(record.id);
      getReq.onerror = () => fail(getReq.error);
      getReq.onsuccess = () => {
        const existing = (getReq.result as T | undefined) || null;
        if (hasVersionConflict(existing?.updatedAt ?? null, expectedUpdatedAt)) {
          try {
            tx.abort();
          } catch {
            // ignore
          }
          fail(new RecordConflictError(storeName, record.id, record, existing));
          return;
        }
        try {
          store.put(record);
        } catch (err) {
          try {
            tx.abort();
          } catch {
            // ignore
          }
          fail(err);
        }
      };
    }

    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error || new Error('Transação local abortada.'));
  });
}

export async function upsertOpportunity(opp: Opportunity): Promise<void> {
  await txPromise(STORES.opportunities, 'readwrite', (s) => s.put(opp));
}

export async function upsertOpportunityChecked(
  opp: Opportunity,
  expectedUpdatedAt: string | null | undefined,
  options?: { force?: boolean },
): Promise<void> {
  await upsertRecordChecked(STORES.opportunities, opp, expectedUpdatedAt, options);
}

export async function bulkUpsertOpportunities(opps: Opportunity[]): Promise<void> {
  if (opps.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.opportunities, 'readwrite');
    const store = tx.objectStore(STORES.opportunities);
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(formatStorageError(err, 'Falha ao atualizar oportunidades em lote no IndexedDB.'));
    };
    try {
      for (const opp of opps) {
        store.put(opp);
      }
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // ignore
      }
      fail(err);
      return;
    }
    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error || new Error('Atualização em lote abortada.'));
  });
}

/**
 * Atomically reads each latest opportunity record inside a single readwrite transaction
 * and applies `patchFn(latest)` so concurrent bulk edits across tabs do not overwrite
 * unrelated fields modified by another tab.
 */
export async function bulkPatchOpportunities(
  ids: string[],
  patchFn: (current: Opportunity) => Opportunity | null,
): Promise<Opportunity[]> {
  if (ids.length === 0) return [];
  const db = await openDb();
  return new Promise<Opportunity[]>((resolve, reject) => {
    const tx = db.transaction(STORES.opportunities, 'readwrite');
    const store = tx.objectStore(STORES.opportunities);
    const updated: Opportunity[] = [];
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(formatStorageError(err, 'Falha ao atualizar oportunidades em lote no IndexedDB.'));
    };

    for (const id of ids) {
      const req = store.get(id);
      req.onerror = () => fail(req.error);
      req.onsuccess = () => {
        const current = req.result as Opportunity | undefined;
        if (!current) return;
        try {
          const next = patchFn(current);
          if (next) {
            store.put(next);
            updated.push(next);
          }
        } catch (err) {
          try {
            tx.abort();
          } catch {
            // ignore
          }
          fail(err);
        }
      };
    }

    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve(updated);
      }
    };
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error || new Error('Atualização em lote abortada.'));
  });
}

export async function removeOpportunity(id: string): Promise<void> {
  await txPromise(STORES.opportunities, 'readwrite', (s) => s.delete(id));
}

export async function deleteOpportunityCascade(
  oppId: string,
  linkedAppIds: string[],
  updatedCompetencies: Competency[],
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORES.opportunities, STORES.applications, STORES.competencies],
      'readwrite',
    );
    const oppStore = tx.objectStore(STORES.opportunities);
    const appStore = tx.objectStore(STORES.applications);
    const compStore = tx.objectStore(STORES.competencies);
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(formatStorageError(err, 'Falha ao excluir oportunidade de forma atômica no IndexedDB.'));
    };
    try {
      oppStore.delete(oppId);
      for (const appId of linkedAppIds) {
        appStore.delete(appId);
      }
      for (const comp of updatedCompetencies) {
        compStore.put(comp);
      }
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // ignore
      }
      fail(err);
      return;
    }
    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error || new Error('Exclusão local cancelada para preservar integridade.'));
  });
}

export async function restoreOpportunityCascade(
  opp: Opportunity,
  linkedApps: ApplicationItem[],
  affectedCompetencies: Competency[],
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORES.opportunities, STORES.applications, STORES.competencies],
      'readwrite',
    );
    const oppStore = tx.objectStore(STORES.opportunities);
    const appStore = tx.objectStore(STORES.applications);
    const compStore = tx.objectStore(STORES.competencies);
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(formatStorageError(err, 'Falha ao restaurar oportunidade no IndexedDB.'));
    };
    try {
      oppStore.put(opp);
      for (const app of linkedApps) {
        appStore.put(app);
      }
      for (const comp of affectedCompetencies) {
        compStore.put(comp);
      }
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // ignore
      }
      fail(err);
      return;
    }
    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error || new Error('Restauração local cancelada para preservar integridade.'));
  });
}

export async function upsertApplication(app: ApplicationItem): Promise<void> {
  await txPromise(STORES.applications, 'readwrite', (s) => s.put(app));
}

export async function upsertApplicationChecked(
  app: ApplicationItem,
  expectedUpdatedAt: string | null | undefined,
  options?: { force?: boolean },
): Promise<void> {
  await upsertRecordChecked(STORES.applications, app, expectedUpdatedAt, options);
}

export async function removeApplication(id: string): Promise<void> {
  await txPromise(STORES.applications, 'readwrite', (s) => s.delete(id));
}

export async function upsertCompetency(comp: Competency): Promise<void> {
  await txPromise(STORES.competencies, 'readwrite', (s) => s.put(comp));
}

export async function upsertCompetencyChecked(
  comp: Competency,
  expectedUpdatedAt: string | null | undefined,
  options?: { force?: boolean },
): Promise<void> {
  await upsertRecordChecked(STORES.competencies, comp, expectedUpdatedAt, options);
}

export async function removeCompetency(id: string): Promise<void> {
  await txPromise(STORES.competencies, 'readwrite', (s) => s.delete(id));
}

export async function saveProfile(profile: EligibilityProfile): Promise<void> {
  await txPromise(STORES.meta, 'readwrite', (s) => s.put({ key: 'profile', value: profile }));
}

export async function resetToSeedData(): Promise<PlanbookData> {
  const seed = createSeedData();
  await saveAllPlanbookData(seed);
  return seed;
}

export async function clearAllData(): Promise<PlanbookData> {
  const empty: PlanbookData = {
    opportunities: [],
    applications: [],
    competencies: [],
    profile: { ...DEFAULT_PROFILE, weights: { ...DEFAULT_PROFILE.weights } },
  };
  await saveAllPlanbookData(empty);
  return empty;
}

export async function estimateLocalStorage(): Promise<{
  usageBytes: number;
  quotaBytes: number;
} | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const estimate = await navigator.storage.estimate();
    if (typeof estimate.usage === 'number' && typeof estimate.quota === 'number') {
      return { usageBytes: estimate.usage, quotaBytes: estimate.quota };
    }
    return null;
  } catch {
    return null;
  }
}
