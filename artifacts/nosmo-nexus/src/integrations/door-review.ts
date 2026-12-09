import { z } from "zod";

export const MAX_REVIEW_FILE = 1_500_000;
export const DOOR_REVIEW_ASSIGNEE = "Demo site supervisor";

const transferSchema = z.strictObject({
  schema: z.literal("nosmo.door-defect-review.v1"),
  id: z.string().uuid(),
  site: z.literal("Demo Site 01"),
  object: z.literal("D-01"),
  note: z.string().max(1000),
  recordedAt: z.string().datetime({ offset: true }),
  photo: z.string().max(MAX_REVIEW_FILE).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/),
});

type Transfer = z.infer<typeof transferSchema>;
type Action = "assigned" | "ready for review" | "returned" | "accepted";
type Event = { action: "reported" | Action; at: string; note: string };

export type DoorReview = {
  evidence: Transfer;
  history: Event[];
};

export function parseDoorReview(text: string): Transfer {
  return transferSchema.parse(JSON.parse(text));
}

export function importDoorReview(current: DoorReview | undefined, evidence: Transfer, at: string): DoorReview {
  if (!current) return { evidence, history: [{ action: "reported", at, note: evidence.note }] };
  if (JSON.stringify(current.evidence) === JSON.stringify(evidence)) return current;
  throw new Error("This demo card already has a snag. The saved photo and history were preserved.");
}

export function updateDoorReview(current: DoorReview, action: Action, note: string, at: string): DoorReview {
  const previous = current.history.at(-1)?.action;
  const allowed =
    (action === "assigned" && previous === "reported") ||
    (action === "ready for review" && (previous === "assigned" || previous === "returned")) ||
    ((action === "accepted" || action === "returned") && previous === "ready for review");
  if (!allowed) throw new Error("This step is unavailable. The snag may have changed in another tab.");
  const detail = action === "assigned" ? DOOR_REVIEW_ASSIGNEE : note.trim();
  if (!detail || detail.length > 1000) throw new Error("Enter a note of 1–1000 characters.");
  return { ...current, history: [...current.history, { action, note: detail, at }] };
}

export async function accessDoorReview(update?: (current: DoorReview | undefined) => DoorReview): Promise<DoorReview | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("nosmo-demo-door-review", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("reviews");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Local review storage is unavailable."));
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = update
        ? db.transaction("reviews", "readwrite", { durability: "strict" })
        : db.transaction("reviews", "readonly");
      const store = tx.objectStore("reviews");
      const request = store.get("Demo Site 01/D-01");
      let review: DoorReview | undefined;
      let failure: unknown;
      request.onsuccess = () => {
        try {
          review = request.result;
          if (update) {
            const next = update(review);
            if (next !== review) store.put(next, "Demo Site 01/D-01");
            review = next;
          }
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(review);
      tx.onabort = () => reject(failure ?? new Error("Local review storage could not be updated."));
    });
  } finally {
    db.close();
  }
}
