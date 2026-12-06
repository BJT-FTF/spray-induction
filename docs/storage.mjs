import { mergePerson, mergeProduct, nameKey, peopleFrom } from "./model.mjs";

const stores = ["people", "products", "draft", "history"];
let database;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("future-drone-tech-spray-induction", 1);
    request.onupgradeneeded = () => {
      for (const store of stores) request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      const connection = request.result;
      connection.onversionchange = () => {
        connection.close();
        database = undefined;
      };
      resolve(connection);
    };
    request.onerror = () => reject(request.error);
  });
}

function transaction(names, mode, run) {
  database ??= openDatabase().catch((error) => {
    database = undefined;
    throw error;
  });
  return database.then((connection) => new Promise((resolve, reject) => {
    const tx = connection.transaction(names, mode);
    let result;
    let failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || new Error("Device storage was interrupted."));
    const setResult = (value) => { result = value; };
    const fail = (error) => {
      failure = error;
      tx.abort();
    };
    try {
      run(tx, setResult, fail);
    } catch (error) {
      fail(error);
    }
  }));
}

export function readStorage() {
  return transaction(stores, "readonly", (tx, resolve) => {
    const state = {};
    for (const name of stores) {
      const store = tx.objectStore(name);
      const request = name === "draft" ? store.get("current") : store.getAll();
      request.onsuccess = () => { state[name] = request.result; };
    }
    resolve(state);
  });
}

function draftConflict() {
  const error = new Error("The draft changed in another tab. Reopen the app to load the latest saved copy.");
  error.name = "DraftConflictError";
  return error;
}

export function saveDraft(draft, { create = false, expectedVersion } = {}) {
  const snapshot = structuredClone(draft);
  return transaction(["draft"], "readwrite", (tx, resolve, fail) => {
    const store = tx.objectStore("draft");
    const current = store.get("current");
    current.onsuccess = () => {
      const existing = current.result;
      if (create ? existing : existing?.id !== snapshot.id || existing?.version !== expectedVersion) {
        fail(draftConflict());
        return;
      }
      snapshot.version = crypto.randomUUID();
      store.put(snapshot, "current");
      resolve(snapshot.version);
    };
  });
}

export function discardDraft(id, version) {
  return transaction(["draft"], "readwrite", (tx, resolve, fail) => {
    const store = tx.objectStore("draft");
    const current = store.get("current");
    current.onsuccess = () => {
      if (current.result?.id === id && current.result.version === version) store.delete("current");
      else fail(draftConflict());
    };
  });
}

function updateDirectory(store, records, field, merge) {
  const request = store.getAll();
  request.onsuccess = () => {
    const existing = new Map(request.result.map((record) => [nameKey(record[field]), record]));
    const changed = new Set();
    for (const record of records) {
      const key = nameKey(record[field]);
      if (!key) continue;
      existing.set(key, merge(existing.get(key), record));
      changed.add(key);
    }
    for (const key of changed) store.put(existing.get(key), key);
  };
}

export function completeInduction(record, expectedVersion) {
  return transaction(stores, "readwrite", (tx, resolve, fail) => {
    const drafts = tx.objectStore("draft");
    const current = drafts.get("current");
    current.onsuccess = () => {
      if (current.result?.id !== record.id || current.result.version !== expectedVersion) {
        fail(draftConflict());
        return;
      }
      tx.objectStore("history").add(record, record.id);
      updateDirectory(tx.objectStore("people"), peopleFrom(record), "name", mergePerson);
      updateDirectory(tx.objectStore("products"), record.products, "product", mergeProduct);
      drafts.delete("current");
    };
  });
}

export function importDirectory({ people, products }) {
  return transaction(["people", "products"], "readwrite", (tx) => {
    updateDirectory(tx.objectStore("people"), people, "name", mergePerson);
    updateDirectory(tx.objectStore("products"), products, "product", mergeProduct);
  });
}

export function editDirectoryEntry(collection, previousKey, key, entry) {
  return transaction([collection], "readwrite", (tx, resolve, fail) => {
    const store = tx.objectStore(collection);
    const request = store.get(key);
    request.onsuccess = () => {
      if (request.result && previousKey !== key) {
        fail(new Error("That name is already saved. Open the existing entry to edit it."));
        return;
      }
      store.put(entry, key);
      if (previousKey && previousKey !== key) store.delete(previousKey);
    };
  });
}

export function removeDirectoryEntry(collection, key) {
  return transaction([collection], "readwrite", (tx) => tx.objectStore(collection).delete(key));
}
