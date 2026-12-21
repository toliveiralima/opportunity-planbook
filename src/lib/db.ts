import type { ApplicationItem, Competency, EligibilityProfile, Opportunity, PlanbookData } from '../types';
import { createSeedData, DEFAULT_PROFILE } from './seedData';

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
        const req = executor(store);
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
    profile: profileRow?.value ? { ...DEFAULT_PROFILE, ...profileRow.value } : { ...DEFAULT_PROFILE },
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
      tx.abort();
      throw error;
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(formatStorageError(tx.error, 'Falha ao gravar backup completo no IndexedDB.'));
    tx.onabort = () =>
      reject(formatStorageError(tx.error, 'Gravação local cancelada para preservar integridade.'));
  });
}

export async function upsertOpportunity(opp: Opportunity): Promise<void> {
  await txPromise(STORES.opportunities, 'readwrite', (s) => s.put(opp));
}

export async function removeOpportunity(id: string): Promise<void> {
  await txPromise(STORES.opportunities, 'readwrite', (s) => s.delete(id));
}

export async function upsertApplication(app: ApplicationItem): Promise<void> {
  await txPromise(STORES.applications, 'readwrite', (s) => s.put(app));
}

export async function removeApplication(id: string): Promise<void> {
  await txPromise(STORES.applications, 'readwrite', (s) => s.delete(id));
}

export async function upsertCompetency(comp: Competency): Promise<void> {
  await txPromise(STORES.competencies, 'readwrite', (s) => s.put(comp));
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
    profile: { ...DEFAULT_PROFILE },
  };
  await saveAllPlanbookData(empty);
  return empty;
}
