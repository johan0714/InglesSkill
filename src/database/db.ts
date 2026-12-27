export const DB_NAME = 'ingles_estudio_db';
export const DB_VERSION = 1;

export const STORES = {
  TEXTS: 'texts',
  SENTENCES: 'sentences',
  VERBS: 'verbs',
  DIFFICULT_WORDS: 'difficultWords',
  SETTINGS: 'settings',
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

let dbPromise: Promise<IDBDatabase> | null = null;

function formatIndexedDbError(error: DOMException | null | undefined, fallback: string): Error {
  if (!error) return new Error(fallback);
  if (error.name === 'QuotaExceededError') {
    return new Error(
      'No hay espacio de almacenamiento suficiente en el navegador para guardar los datos.'
    );
  }
  if (error.name === 'VersionError') {
    return new Error('La base de datos local tiene una versión más reciente que esta aplicación.');
  }
  if (error.name === 'ConstraintError') {
    return new Error('Ya existe un registro idéntico en el almacenamiento local.');
  }
  return new Error(`${fallback} (${error.message || error.name}).`);
}

export function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Este navegador no soporta almacenamiento local IndexedDB.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const oldVersion = event.oldVersion;

      if (oldVersion < 1) {
        if (!db.objectStoreNames.contains(STORES.TEXTS)) {
          const textsStore = db.createObjectStore(STORES.TEXTS, { keyPath: 'id' });
          textsStore.createIndex('by_titulo_norm', 'tituloNormalizado', { unique: false });
          textsStore.createIndex('by_importadoEn', 'importadoEn', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.SENTENCES)) {
          const sentencesStore = db.createObjectStore(STORES.SENTENCES, { keyPath: 'id' });
          sentencesStore.createIndex('by_textoId', 'textoId', { unique: false });
          sentencesStore.createIndex('by_texto_orden', ['textoId', 'parrafo', 'orden'], {
            unique: false,
          });
        }

        if (!db.objectStoreNames.contains(STORES.VERBS)) {
          const verbsStore = db.createObjectStore(STORES.VERBS, { keyPath: 'id' });
          verbsStore.createIndex('by_textoId', 'textoId', { unique: false });
          verbsStore.createIndex('by_nivel', 'nivel', { unique: false });
          verbsStore.createIndex('by_tipo', 'tipo', { unique: false });
          verbsStore.createIndex('by_texto_verbo_norm', ['textoId', 'verboNormalizado'], {
            unique: true,
          });
        }

        if (!db.objectStoreNames.contains(STORES.DIFFICULT_WORDS)) {
          const diffStore = db.createObjectStore(STORES.DIFFICULT_WORDS, { keyPath: 'id' });
          diffStore.createIndex('by_textoId', 'textoId', { unique: false });
          diffStore.createIndex('by_guardadaEn', 'guardadaEn', { unique: false });
          diffStore.createIndex('by_dedupeKey', 'dedupeKey', { unique: true });
        }

        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
        }
      }
    };

    request.onblocked = () => {
      reject(
        new Error(
          'La base de datos local está bloqueada por otra pestaña abierta. Ciérrala y vuelve a intentarlo.'
        )
      );
    };

    request.onerror = () => {
      dbPromise = null;
      reject(formatIndexedDbError(request.error, 'No se pudo abrir la base de datos local'));
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
  });

  return dbPromise;
}

export function closeDatabaseConnection(): void {
  if (!dbPromise) return;
  dbPromise
    .then((db) => db.close())
    .catch(() => {
      // ignore close errors
    });
  dbPromise = null;
}

export function promisifyRequest<T>(request: IDBRequest<T>, errorMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(formatIndexedDbError(request.error, errorMessage));
  });
}

export function runTransaction<T>(
  storeNames: StoreName[],
  mode: IDBTransactionMode,
  executor: (tx: IDBTransaction) => Promise<T> | T,
  errorMessage = 'Error al operar con la base de datos local'
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let resultValue: T;
        let settled = false;

        tx.oncomplete = () => {
          if (!settled) {
            settled = true;
            resolve(resultValue);
          }
        };

        tx.onerror = () => {
          if (!settled) {
            settled = true;
            reject(formatIndexedDbError(tx.error, errorMessage));
          }
        };

        tx.onabort = () => {
          if (!settled) {
            settled = true;
            reject(formatIndexedDbError(tx.error, `${errorMessage} (operación cancelada)`));
          }
        };

        Promise.resolve()
          .then(() => executor(tx))
          .then((val) => {
            resultValue = val;
          })
          .catch((err) => {
            if (!settled) {
              settled = true;
              try {
                tx.abort();
              } catch {
                // tx may already be finished
              }
              reject(err instanceof Error ? err : new Error(errorMessage));
            }
          });
      })
  );
}
