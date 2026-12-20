import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";

/** Run fn over items with at most `limit` in flight. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** Stable JSON of a document without bookkeeping fields, for change detection. */
function fingerprint(data: FirebaseFirestore.DocumentData | undefined): string {
  if (!data) return "";
  const norm = (v: unknown): unknown => {
    if (v === undefined) return null;
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === "object" && v.constructor === Object) {
      return Object.fromEntries(
        Object.keys(v as object)
          .filter((k) => k !== "updatedAt")
          .sort()
          .map((k) => [k, norm((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(norm(data));
}

/**
 * Write only documents whose content differs from what is stored (keeps daily re-runs
 * within the Firestore free-tier write quota). Returns the paths that were written.
 */
export async function writeChanged(
  db: Firestore,
  writer: FirebaseFirestore.BulkWriter,
  docs: Map<string, FirebaseFirestore.DocumentData>, // path -> data (without updatedAt)
): Promise<Set<string>> {
  const paths = [...docs.keys()];
  const written = new Set<string>();
  for (let i = 0; i < paths.length; i += 300) {
    const chunk = paths.slice(i, i + 300);
    const snaps = await db.getAll(...chunk.map((p) => db.doc(p)));
    snaps.forEach((snap, j) => {
      const data = docs.get(chunk[j])!;
      if (fingerprint(snap.data()) === fingerprint(data)) return;
      writer.set(snap.ref, { ...data, updatedAt: FieldValue.serverTimestamp() });
      written.add(chunk[j]);
    });
  }
  await writer.flush();
  return written;
}
