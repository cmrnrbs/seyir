export type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

/** A most-recent-first list of addresses, used for favourites and recent pages. */
export function createList(storage: KeyValue, key: string, limit: number) {
  const all = (): string[] => {
    try {
      const value: unknown = JSON.parse(storage.getItem(key) ?? '[]');
      return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
    } catch {
      return [];
    }
  };
  const save = (items: string[]) => storage.setItem(key, JSON.stringify(items.slice(0, limit)));
  return {
    all,
    add: (url: string) => save([url, ...all().filter((item) => item !== url)]),
    remove: (url: string) => save(all().filter((item) => item !== url)),
  };
}
