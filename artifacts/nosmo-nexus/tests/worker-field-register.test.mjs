import assert from "node:assert/strict";
import test from "node:test";
import {parseWorkerRegister,mergeWorkerRecords} from "../src/integrations/worker-field-register.ts";
const id="550e8400-e29b-41d4-a716-446655440000";
const stamp="2026-12-07T12:00:00.000Z";
const photo={id,site:"QA Site",object:"Door D-017",note:"Photo",recordedAt:stamp,originalName:"door.jpg",category:"after",bytes:1024,mimeType:"image/jpeg"};
const safety={id,site:"QA Site",kind:"inspection",title:"Door inspection",details:"Observe",action:"Review",owner:"Manager",status:"draft",recordedAt:stamp};
const parsePhoto=(row=photo)=>parseWorkerRegister(JSON.stringify({schema:"nosmo.site-evidence-register.v1",exportedAt:stamp,records:[row]}));
const parseSafety=(row=safety)=>parseWorkerRegister(JSON.stringify({schema:"nosmo.safety-drafts.v1",records:[row]}));
test("accepts supported Worker exports and keeps safety status draft",()=>{assert.equal(parsePhoto()[0].type,"photo");assert.equal(parseSafety()[0].data.status,"draft");assert.throws(()=>parseSafety({...safety,status:"approved"}));});
test("rejects unknown schema, out-of-range GPS, nonimage metadata",()=>{assert.throws(()=>parseWorkerRegister('{"schema":"unknown","records":[]}'));assert.throws(()=>parsePhoto({...photo,location:{latitude:100,longitude:0,accuracy:1,measuredAt:stamp}}));assert.throws(()=>parsePhoto({...photo,mimeType:"text/html"}));});
test("same-type duplicates ignored, conflicting records preserved, different types distinct",()=>{const base=parsePhoto();const r=mergeWorkerRecords(base,[...parsePhoto(),...parsePhoto({...photo,note:"different"}),...parseSafety()]);assert.equal(r.added,1);assert.equal(r.duplicates,1);assert.equal(r.conflicts,1);assert.equal(r.records.length,2);assert.equal(r.records[0].data.note,"Photo");});

const tracking={dueDate:"2026-12-31",state:"reported-done",completionNote:"Reported repair by worker"};
const parseV2=(row={...safety,tracking})=>parseWorkerRegister(JSON.stringify({schema:"nosmo.safety-drafts.v2",records:[row]}));
test("v2 retains action tracking without granting approval and accepts legacy drafts",()=>{
  const row=parseV2()[0].data;
  assert.deepEqual(row.tracking,tracking);assert.equal(row.status,"draft");
  assert.equal(parseV2(safety)[0].data.tracking,undefined);
  assert.throws(()=>parseV2({...safety,status:"approved",tracking}));
});
test("v2 rejects invalid date, missing completion, actionless tracking and unknown states",()=>{
  for(const t of [{...tracking,dueDate:"2026-02-30"},{...tracking,completionNote:" "},{...tracking,state:"verified"},{...tracking,state:"open"}]){
    assert.throws(()=>parseV2({...safety,tracking:t}));
  }
  assert.throws(()=>parseV2({...safety,action:"",tracking}));
  assert.doesNotThrow(()=>parseV2({...safety,action:"",tracking:{dueDate:"",state:"open",completionNote:""}}));
});
test("matching v1 projection is enriched by v2; inverse import cannot erase tracking",()=>{
  const r=mergeWorkerRecords(parseSafety(),parseV2());
  assert.equal(r.enriched,1);assert.equal(r.added,0);assert.equal(r.conflicts,0);assert.deepEqual(r.records[0].data.tracking,tracking);
  const inverse=mergeWorkerRecords(r.records,parseSafety());
  assert.equal(inverse.duplicates,1);assert.deepEqual(inverse.records[0].data.tracking,tracking);
});
test("conflicting base fields and conflicting tracking revisions stay untouched",()=>{
  const a=mergeWorkerRecords(parseSafety(),parseV2({...safety,title:"Changed",tracking}));
  assert.equal(a.conflicts,1);assert.equal(a.enriched,0);assert.equal(a.records[0].data.tracking,undefined);
  const b=mergeWorkerRecords(parseV2(),parseV2({...safety,tracking:{...tracking,dueDate:"2027-01-01"}}));
  assert.equal(b.conflicts,1);assert.deepEqual(b.records[0].data.tracking,tracking);
});
