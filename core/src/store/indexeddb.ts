/**
 * @fileoverview IndexedDB Local Storage Layer
 * Manages persistent client-side storage for Context Bundles and extension settings.
 * Incorporates robust connection lifecycle management, transaction error/abort handlers,
 * auto-recovery on schema upgrades/eviction, and defensive schema validation.
 */

import { ContextBundle, ContextField } from "../types";

/** Primary database namespace for the ContxtAI client storage. */
const DB_NAME = "ContxtAI_DB";

/** Schema version. Upgraded to 2 to support the settings store alongside bundles. */
const DB_VERSION = 2;

/** Object store name housing ContextBundle records indexed by UUID. */
const STORE_BUNDLES = "bundles";

/** Object store name housing key-value configuration state (e.g. active profile pointer). */
const STORE_SETTINGS = "settings";

/**
 * Singleton cached promise resolving to the active IDBDatabase instance.
 * Cleared on connection errors, version upgrades, or closures to ensure automatic reconnection.
 */
let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Resets the cached database connection singleton so subsequent operations
 * establish a fresh IDB connection. Useful after connection closures, tab dormancy,
 * or unit test teardown.
 */
export function resetDBConnection(): void {
  dbPromise = null;
}

/**
 * Opens or reuses an existing IndexedDB database connection.
 * Handles schema upgrades and binds lifecycle listeners for connection recovery.
 *
 * @returns A promise resolving to the open IDBDatabase handle.
 * @internal
 */
function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  
  dbPromise = new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error("Failed to open IndexedDB"));
      };

      request.onblocked = () => {
        console.warn("ContxtAI: IndexedDB connection blocked by another active tab or window.");
      };

      request.onsuccess = () => {
        const db = request.result;

        // Auto-recover when a schema upgrade or connection close occurs in another tab
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };

        db.onclose = () => {
          dbPromise = null;
        };

        resolve(db);
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_BUNDLES)) {
          db.createObjectStore(STORE_BUNDLES, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: "key" });
        }
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });
  
  return dbPromise;
}

/**
 * Validates the minimum required structure and field types of a ContextBundle.
 *
 * @param bundle - Partial bundle object to validate.
 * @throws {Error} If required attributes (`id`, `name`, `fields`) are missing or ill-typed.
 * @internal
 */
function validateBundleStructure(bundle: Partial<ContextBundle>): asserts bundle is ContextBundle {
  if (!bundle || typeof bundle !== "object") {
    throw new Error("Invalid bundle: must be an object");
  }
  if (!bundle.id || typeof bundle.id !== "string") {
    throw new Error("Invalid bundle: missing string id");
  }
  if (!bundle.name || typeof bundle.name !== "string") {
    throw new Error("Invalid bundle: missing string name");
  }
  if (!Array.isArray(bundle.fields)) {
    throw new Error("Invalid bundle: fields must be an array");
  }
}

/**
 * Loads a ContextBundle from IndexedDB by its unique ID.
 *
 * @param id - UUID string of the bundle to retrieve.
 * @returns A promise resolving to the ContextBundle.
 * @throws {Error} If the bundle is not found or if the IDB transaction aborts.
 *
 * @example
 * ```typescript
 * const bundle = await loadBundle("c63f6b70-136a-4d2a-89aa-56a9e1d7a312");
 * console.log(`Loaded bundle: ${bundle.name}`);
 * ```
 */
export async function loadBundle(id: string): Promise<ContextBundle> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_BUNDLES, "readonly");
    const store = transaction.objectStore(STORE_BUNDLES);
    const request = store.get(id);

    transaction.onabort = () => reject(transaction.error || new Error(`Transaction aborted reading bundle ${id}`));
    transaction.onerror = () => reject(transaction.error || new Error(`Transaction error reading bundle ${id}`));

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (request.result) {
        resolve(request.result as ContextBundle);
      } else {
        reject(new Error(`Bundle with id ${id} not found`));
      }
    };
  });
}

/**
 * Saves or updates a ContextBundle record in IndexedDB after validating its schema.
 *
 * @param bundle - The ContextBundle instance to persist.
 * @returns A promise resolving when the write transaction completes successfully.
 * @throws {Error} If schema validation fails or the write transaction aborts.
 *
 * @example
 * ```typescript
 * await saveBundle(myBundle);
 * ```
 */
export async function saveBundle(bundle: ContextBundle): Promise<void> {
  validateBundleStructure(bundle);
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_BUNDLES, "readwrite");
    const store = transaction.objectStore(STORE_BUNDLES);
    const request = store.put(bundle);

    transaction.onabort = () => reject(transaction.error || new Error("Transaction aborted writing bundle"));
    transaction.onerror = () => reject(transaction.error || new Error("Transaction error writing bundle"));

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}

/**
 * Retrieves all ContextBundles currently stored in IndexedDB.
 * Used to populate the profile switcher and bundle selector UI.
 *
 * @returns A promise resolving to an array of all saved ContextBundles.
 *
 * @example
 * ```typescript
 * const allProfiles = await getAllBundles();
 * ```
 */
export async function getAllBundles(): Promise<ContextBundle[]> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_BUNDLES, "readonly");
    const store = transaction.objectStore(STORE_BUNDLES);
    const request = store.getAll();

    transaction.onabort = () => reject(transaction.error || new Error("Transaction aborted fetching bundles"));
    transaction.onerror = () => reject(transaction.error || new Error("Transaction error fetching bundles"));

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result as ContextBundle[]);
  });
}

/**
 * Permanently deletes a bundle and its context fields from IndexedDB.
 *
 * @param id - UUID string of the bundle to delete.
 * @returns A promise resolving when deletion is finalized.
 *
 * @example
 * ```typescript
 * await deleteBundle(bundleId);
 * ```
 */
export async function deleteBundle(id: string): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_BUNDLES, "readwrite");
    const store = transaction.objectStore(STORE_BUNDLES);
    const request = store.delete(id);

    transaction.onabort = () => reject(transaction.error || new Error(`Transaction aborted deleting bundle ${id}`));
    transaction.onerror = () => reject(transaction.error || new Error(`Transaction error deleting bundle ${id}`));

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}

/**
 * Instantiates and saves a new bundle record with generated UUID and ISO timestamps.
 *
 * @param partial - Partial bundle properties to initialize (e.g. name, initial fields).
 * @returns A promise resolving to the newly initialized and persisted ContextBundle.
 *
 * @example
 * ```typescript
 * const newBundle = await createBundle({ name: "Work Context", fields: [] });
 * ```
 */
export async function createBundle(partial: Partial<ContextBundle>): Promise<ContextBundle> {
  const bundle: ContextBundle = {
    id: partial.id || crypto.randomUUID(),
    version: partial.version || "1.0",
    name: partial.name?.trim() || "New Bundle",
    description: partial.description || "",
    createdAt: partial.createdAt || new Date().toISOString(),
    updatedAt: partial.updatedAt || new Date().toISOString(),
    identity: partial.identity || {},
    fields: partial.fields || [],
  };
  await saveBundle(bundle);
  return bundle;
}

/**
 * Modifies an individual ContextField within a bundle and updates the bundle's `updatedAt` timestamp.
 *
 * @param bundleId - UUID of the target parent bundle.
 * @param fieldId - UUID of the field to modify.
 * @param update - Subset of ContextField properties to overwrite.
 * @returns A promise resolving to the updated ContextBundle.
 * @throws {Error} If the field or bundle is not found.
 *
 * @example
 * ```typescript
 * await updateField(bundleId, fieldId, { content: "Updated guidelines", weight: 9 });
 * ```
 */
export async function updateField(
  bundleId: string,
  fieldId: string,
  update: Partial<ContextField>
): Promise<ContextBundle> {
  const bundle = await loadBundle(bundleId);
  const fieldIndex = bundle.fields.findIndex(f => f.id === fieldId);
  
  if (fieldIndex === -1) {
    throw new Error(`Field ${fieldId} not found in bundle ${bundleId}`);
  }

  bundle.fields[fieldIndex] = { ...bundle.fields[fieldIndex], ...update };
  bundle.updatedAt = new Date().toISOString();
  await saveBundle(bundle);
  return bundle;
}

/**
 * Retrieves the UUID of the currently active profile bundle from the settings store.
 *
 * @returns A promise resolving to the active bundle ID, or null if none is selected.
 *
 * @example
 * ```typescript
 * const activeId = await getActiveBundleId();
 * ```
 */
export async function getActiveBundleId(): Promise<string | null> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_SETTINGS, "readonly");
    const store = transaction.objectStore(STORE_SETTINGS);
    const request = store.get("activeBundleId");

    transaction.onabort = () => reject(transaction.error || new Error("Transaction aborted reading active bundle"));
    transaction.onerror = () => reject(transaction.error || new Error("Transaction error reading active bundle"));

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      resolve(request.result ? request.result.value : null);
    };
  });
}

/**
 * Stores the UUID of the globally active context bundle in the settings store.
 *
 * @param id - UUID string of the bundle to mark active.
 * @returns A promise resolving when the setting is written.
 *
 * @example
 * ```typescript
 * await setActiveBundleId(bundle.id);
 * ```
 */
export async function setActiveBundleId(id: string): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_SETTINGS, "readwrite");
    const store = transaction.objectStore(STORE_SETTINGS);
    const request = store.put({ key: "activeBundleId", value: id });

    transaction.onabort = () => reject(transaction.error || new Error("Transaction aborted setting active bundle"));
    transaction.onerror = () => reject(transaction.error || new Error("Transaction error setting active bundle"));

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}
