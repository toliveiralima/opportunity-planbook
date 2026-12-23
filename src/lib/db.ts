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

// Queue work synchronously. Request callbacks must abort on exceptions too,
// otherwise IndexedDB may commit earlier writes in the same transaction.
async function writeTransaction(
  stores: string | string[],
  failure: string,
  cancellation: string,
  queue: (tx: IDBTransaction, abort: (error: unknown) => void) => void,
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    const abort = (error: unknown) => {
      try {
        tx.abort();
      } catch {
        // The transaction may already be inactive.
      }
      reject(formatStorageError(error, failure));
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(formatStorageError(tx.error, failure));
    tx.onabort = () => reject(formatStorageError(tx.error, cancellation));
    try {
      queue(tx, abort);
    } catch (error) {
      abort(error);
    }
  });
}

export async function saveAllPlanbookData(data: PlanbookData): Promise<void> {
  await writeTransaction(
    [STORES.opportunities, STORES.applications, STORES.competencies, STORES.meta],
    'Falha ao gravar backup completo no IndexedDB.',
    'Gravação local cancelada para preservar integridade.',
    (tx) => {
      for (const name of [STORES.opportunities, STORES.applications, STORES.competencies]) {
        const store = tx.objectStore(name);
        store.clear();
        for (const item of data[name]) store.put(item);
      }
      const meta = tx.objectStore(STORES.meta);
      meta.put({ key: 'profile', value: data.profile });
      meta.put({ key: 'initialized', value: true });
    },
  );
}

async function upsertRecordChecked<T extends { id: string; updatedAt: string }>(
  storeName: CheckedStoreName,
  record: T,
  expectedUpdatedAt: string | null | undefined,
  options?: { force?: boolean },
): Promise<void> {
  await writeTransaction(
    storeName,
    `Erro ao validar e gravar registro local em ${storeName}.`,
    'Transação local abortada.',
    (tx, abort) => {
      const store = tx.objectStore(storeName);
      if (options?.force || expectedUpdatedAt === undefined) {
        store.put(record);
        return;
      }
      const request = store.get(record.id);
      request.onerror = () => abort(request.error);
      request.onsuccess = () => {
        try {
          const existing = (request.result as T | undefined) ?? null;
          if (hasVersionConflict(existing?.updatedAt ?? null, expectedUpdatedAt)) {
            abort(new RecordConflictError(storeName, record.id, record, existing));
            return;
          }
          store.put(record);
        } catch (error) {
          abort(error);
        }
      };
    },
  );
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

function writeOpportunityBatch(
  queue: (store: IDBObjectStore, abort: (error: unknown) => void) => void,
): Promise<void> {
  return writeTransaction(
    STORES.opportunities,
    'Falha ao atualizar oportunidades em lote no IndexedDB.',
    'Atualização em lote abortada.',
    (tx, abort) => queue(tx.objectStore(STORES.opportunities), abort),
  );
}

export async function bulkUpsertOpportunities(opps: Opportunity[]): Promise<void> {
  if (opps.length === 0) return;
  await writeOpportunityBatch((store) => {
    for (const opp of opps) store.put(opp);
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
  const updated: Opportunity[] = [];
  await writeOpportunityBatch((store, abort) => {
    for (const id of ids) {
      const req = store.get(id);
      req.onerror = () => abort(req.error);
      req.onsuccess = () => {
        const current = req.result as Opportunity | undefined;
        if (!current) return;
        try {
          const next = patchFn(current);
          if (next) {
            store.put(next);
            updated.push(next);
          }
        } catch (error) {
          abort(error);
        }
      };
    }
  });
  return updated;
}

export async function removeOpportunity(id: string): Promise<void> {
  await txPromise(STORES.opportunities, 'readwrite', (s) => s.delete(id));
}

async function writeOpportunityCascade(
  competencies: Competency[],
  failure: string,
  cancellation: string,
  write: (opportunities: IDBObjectStore, applications: IDBObjectStore) => void,
): Promise<void> {
  await writeTransaction(
    [STORES.opportunities, STORES.applications, STORES.competencies],
    failure,
    cancellation,
    (tx) => {
      write(tx.objectStore(STORES.opportunities), tx.objectStore(STORES.applications));
      const compStore = tx.objectStore(STORES.competencies);
      for (const comp of competencies) compStore.put(comp);
    },
  );
}

export async function deleteOpportunityCascade(
  oppId: string,
  linkedAppIds: string[],
  updatedCompetencies: Competency[],
): Promise<void> {
  await writeOpportunityCascade(
    updatedCompetencies,
    'Falha ao excluir oportunidade de forma atômica no IndexedDB.',
    'Exclusão local cancelada para preservar integridade.',
    (opportunities, applications) => {
      opportunities.delete(oppId);
      for (const id of linkedAppIds) applications.delete(id);
    },
  );
}

export async function restoreOpportunityCascade(
  opp: Opportunity,
  linkedApps: ApplicationItem[],
  affectedCompetencies: Competency[],
): Promise<void> {
  await writeOpportunityCascade(
    affectedCompetencies,
    'Falha ao restaurar oportunidade no IndexedDB.',
    'Restauração local cancelada para preservar integridade.',
    (opportunities, applications) => {
      opportunities.put(opp);
      for (const app of linkedApps) applications.put(app);
    },
  );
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
