import { useEffect, useRef, useState } from "react";
import {
  accessDoorReview,
  DOOR_REVIEW_ASSIGNEE,
  importDoorReview,
  MAX_REVIEW_FILE,
  parseDoorReview,
  updateDoorReview,
  type DoorReview,
} from "@/integrations/door-review";

const buttonClass = "rounded border border-border px-3 py-2 text-sm disabled:opacity-50";

export default function DoorReviewCard() {
  const [review, setReview] = useState<DoorReview>();
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  useEffect(() => {
    let active = true;
    accessDoorReview().then(saved => {
      if (active) {
        setReview(saved);
        setReady(true);
      }
    }).catch(() => { if (active) setError("Local review storage is unavailable."); });
    return () => { active = false; };
  }, []);

  async function run(operation: () => Promise<DoorReview | undefined>, success: string) {
    if (!ready || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setReview(await operation());
      setNote("");
      setMessage(success);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The D-01 record could not be saved.");
      await accessDoorReview().then(setReview).catch(() => {});
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function importFile(file: File) {
    void run(async () => {
      if (!file.size || file.size > MAX_REVIEW_FILE) throw new Error("Choose a D-01 review file up to 1.5 MB.");
      let evidence;
      try {
        evidence = parseDoorReview(await file.text());
        const image = new Image();
        image.src = evidence.photo;
        await image.decode();
        if (Math.max(image.naturalWidth, image.naturalHeight) > 1200) throw new Error("Image dimensions");
      } catch {
        throw new Error("Choose a valid D-01 snag export from Worker with a readable photo.");
      }
      return accessDoorReview(current => importDoorReview(current, evidence, new Date().toISOString()));
    }, "D-01 snag available on this card.");
  }

  function advance(action: Parameters<typeof updateDoorReview>[1]) {
    if (!review) return;
    void run(() => accessDoorReview(current => {
      if (!current || current.history.length !== review.history.length) {
        throw new Error("The snag changed in another tab. Check the current history before continuing.");
      }
      return updateDoorReview(current, action, note, new Date().toISOString());
    }), "D-01 history updated.");
  }

  const stage = review?.history.at(-1)?.action;
  const workerStep = stage === "assigned" || stage === "returned";
  const supervisorStep = stage === "ready for review";
  return <section id="d-01" aria-labelledby="d-01-heading" className="space-y-3 rounded-xl border border-border bg-card p-4">
    <div>
      <h2 id="d-01-heading" className="text-lg font-semibold">Door D-01</h2>
      <p className="text-sm text-muted-foreground">Demo Site 01 · Local demo. Use a test photo. Both roles and all history stay in this browser.</p>
    </div>
    <label className="block text-sm font-semibold">Import D-01 snag with photo
      <input type="file" accept=".json,application/json" disabled={!ready || busy} className="mt-2 block max-w-full text-sm" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) importFile(file);
      }} />
    </label>
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {review && <>
      <img src={review.evidence.photo} alt="D-01 snag from Worker" className="max-h-72 max-w-full rounded-lg object-contain" />
      <p className="text-sm">Photo recorded {new Date(review.evidence.recordedAt).toLocaleString()}</p>
      {stage !== "reported" && <p className="text-sm">Assigned to {DOOR_REVIEW_ASSIGNEE}</p>}
      {stage === "reported" && <button className={buttonClass} disabled={busy} onClick={() => advance("assigned")}>Assign to demo supervisor</button>}
      {(workerStep || supervisorStep) && <div className="space-y-2">
        <label className="block text-sm">{workerStep ? "Work completed" : "Supervisor decision note"}
          <textarea className="mt-1 block w-full rounded border border-border bg-background p-2" rows={2} value={note} maxLength={1000} onChange={event => setNote(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          {workerStep ? <button className={buttonClass} disabled={busy || !note.trim()} onClick={() => advance("ready for review")}>Send for review</button> : <>
            <button className={buttonClass} disabled={busy || !note.trim()} onClick={() => advance("accepted")}>Accept repair</button>
            <button className={buttonClass} disabled={busy || !note.trim()} onClick={() => advance("returned")}>Return for rework</button>
          </>}
        </div>
      </div>}
      <h3 className="font-semibold">Door history</h3>
      <ol className="space-y-2 text-sm">
        {review.history.map((event, index) => <li key={index} className="break-words rounded border border-border p-2">
          <strong className="capitalize">{event.action}</strong> · <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
          {event.note && <p className="whitespace-pre-wrap">{event.note}</p>}
        </li>)}
      </ol>
    </>}
  </section>;
}
