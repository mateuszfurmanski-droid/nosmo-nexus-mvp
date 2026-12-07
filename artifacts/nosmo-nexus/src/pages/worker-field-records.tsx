import { useRef, useState } from "react";
import { Link } from "wouter";
import { parseWorkerRegister, mergeWorkerRecords, type FieldRecord } from "@/integrations/worker-field-register";

export default function WorkerFieldRecords() {
  const [rows,setRows]=useState<FieldRecord[]>([]);
  const [filter,setFilter]=useState("");
  const [type,setType]=useState<"all"|"photo"|"safety">("all");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function load(file:File|undefined) {
    if(!file||lock.current)return;
    setMessage("");setError("");
    if(file.size>5*1024*1024){setError("Register exceeds the 5 MB import limit.");return;}
    lock.current=true;setBusy(true);
    try{
      const incoming=parseWorkerRegister(await file.text());
      const result=mergeWorkerRecords(rows,incoming);
      if(result.records.length>5000)throw new Error("Session capacity reached");
      setRows(result.records);
      setMessage("Imported "+result.added+" records; "+result.duplicates+" duplicates ignored; "+result.conflicts+" conflicts retained as existing records. No project assignments or approvals changed.");
    }catch{setError("Import rejected. Select a valid NOSMO Worker JSON register within the supported limits. Existing records have not changed.");}
    finally{lock.current=false;setBusy(false);}
  }
  const sites=Array.from(new Set(rows.map(row=>row.data.site))).sort();
  const filtered=rows.filter(row=>(!filter||row.data.site===filter)&&(type==="all"||row.type===type));
  return <div className="mx-auto max-w-5xl space-y-4 pb-12">
    <Link href="/integrations" className="text-sm text-primary">Back to integrations</Link>
    <h1 className="text-2xl font-bold">Worker field records</h1>
    <p className="text-sm text-muted-foreground">Local session preview. Import Worker JSON metadata or safety drafts. Nothing is uploaded, linked to a live project, or approved. The preview is cleared on refresh. Photo originals remain in your Worker evidence ZIP.</p>
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <label className="block text-sm font-semibold">Import register
        <input aria-label="Import Worker register" type="file" accept=".json,application/json" disabled={busy} className="mt-2 block max-w-full text-sm" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";void load(f);}}/>
      </label>
      {busy&&<p role="status">Validating…</p>}
      {message&&<p role="status" className="text-sm">{message}</p>}
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">Site <select className="rounded border bg-background p-2" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All sites</option>{sites.map(site=><option key={site}>{site}</option>)}</select></label>
        <label className="text-sm">Type <select className="rounded border bg-background p-2" value={type} onChange={e=>setType(e.target.value as typeof type)}><option value="all">All records</option><option value="photo">Photos (metadata)</option><option value="safety">Safety drafts</option></select></label>
        <button type="button" disabled={!rows.length||busy} className="rounded border border-border px-3 py-2 text-sm" onClick={()=>{if(window.confirm("Clear this session preview?")){setRows([]);setFilter("");setMessage("Session cleared.");setError("");}}}>Clear preview</button>
      </div>
    </section>
    <h2 className="font-semibold">{filtered.length} of {rows.length} records</h2>
    <div className="grid gap-3 md:grid-cols-2">
      {filtered.map(row=><article key={row.type+":"+row.data.id} className="min-w-0 space-y-2 break-words rounded-xl border border-border bg-card p-4">
        <p className="text-xs font-semibold uppercase text-muted-foreground">{row.type==="photo"?"PHOTO METADATA — UNVERIFIED":"SAFETY DRAFT — NOT APPROVED"}</p>
        <h3 className="font-semibold">{row.type==="photo"?(row.data.object||row.data.originalName):row.data.title}</h3>
        <p className="text-sm">{row.data.site} · {row.data.recordedAt}</p>
        {row.type==="photo"?<>
          <p className="text-sm">Type: {row.data.category??"progress"}</p><p className="whitespace-pre-wrap text-sm">{row.data.note}</p>
          {row.data.location&&<p className="text-xs">GPS at tagging: {row.data.location.latitude}, {row.data.location.longitude} (accuracy {Math.round(row.data.location.accuracy)} m)</p>}
        </>:<>
          <p className="text-sm">Type: {row.data.kind}</p><p className="whitespace-pre-wrap text-sm">{row.data.details}</p>
          {row.data.action&&<p className="whitespace-pre-wrap text-sm">Follow-up: {row.data.action}</p>}
          {row.data.owner&&<p className="text-sm">Proposed owner: {row.data.owner}</p>}
        </>}
        <p className="text-xs text-muted-foreground">{row.data.id}</p>
      </article>)}
    </div>
  </div>;
}
