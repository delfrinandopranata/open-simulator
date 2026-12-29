/** Runs in a page: empties what its site keeps besides cookies. */
export async function emptyStores() {
  const done = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  // Each store can be closed to this page, for example in a frame, and the others still count.
  const empties = [
    async () => localStorage.clear(),
    async () => sessionStorage.clear(),
    async () => Promise.all((await caches.keys()).map((name) => caches.delete(name))),
    // The page has its databases open, and nobody can delete them then. Without entries they are as good as new.
    async () => {
      for (const { name } of await indexedDB.databases()) {
        const base = await done(indexedDB.open(name));
        const stores = [...base.objectStoreNames];
        if (stores.length) {
          const work = base.transaction(stores, 'readwrite');
          await Promise.all(stores.map((store) => done(work.objectStore(store).clear())));
        }
        base.close();
      }
    },
  ];
  await Promise.all(empties.map((empty) => empty().catch(() => {})));
}
