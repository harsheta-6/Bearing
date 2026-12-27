import { createContext, useContext, useState } from "react";
import type { SetStateAction } from "react";

type DraftValue = string | number | boolean | null;
export type Drafts = Record<string, DraftValue>;
export const draftRecordId = "mobile-drafts-v1";
export const DraftContext = createContext({
  read: (_key: string): DraftValue | undefined => undefined,
  write: (_key: string, _value: DraftValue | undefined) => {},
});

export function useDraftField<T extends DraftValue | undefined>(key: string, initial: T) {
  const drafts = useContext(DraftContext);
  function read(): T {
    const saved = drafts.read(key);
    if (saved === undefined) return initial;
    if (saved === null && initial !== null) return undefined as T;
    return saved as T;
  }
  const [value, setValue] = useState(read);
  function update(next: SetStateAction<T>) {
    const resolved = typeof next === "function" ? next(read()) : next;
    drafts.write(key, resolved === initial ? undefined : resolved ?? null);
    setValue(resolved);
  }
  return [value, update] as const;
}

export function readDrafts(raw: string | undefined): Drafts {
  const parsed: unknown = raw ? JSON.parse(raw) : {};
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed).filter(([key, value]) =>
    /^[a-zA-Z0-9:._-]{1,140}$/.test(key) &&
    (typeof value === "string" || typeof value === "boolean" || typeof value === "number" || value === null)));
}
