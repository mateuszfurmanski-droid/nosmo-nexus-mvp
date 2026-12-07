import { z } from "zod";

const id=z.string().uuid();
const timestamp=z.string().datetime({offset:true});
const site=z.string().trim().min(1).max(120);
const photoSchema=z.object({
  id,site,object:z.string().max(120),note:z.string().max(1000),recordedAt:timestamp,
  originalName:z.string().max(512),category:z.enum(["progress","before","after","defect","delivery"]).optional(),
  location:z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),accuracy:z.number().nonnegative(),measuredAt:timestamp}).optional(),
  bytes:z.number().int().positive().max(25*1024*1024),mimeType:z.string().max(120).startsWith("image/")
});
const safetySchema=z.object({
  id,site,kind:z.enum(["inspection","near-miss","toolbox-talk","rams-review"]),title:z.string().min(1).max(180),
  details:z.string().min(1).max(4000),action:z.string().max(1500),owner:z.string().max(120),
  status:z.literal("draft"),recordedAt:timestamp,updatedAt:timestamp.optional()
});
const register=z.discriminatedUnion("schema",[
  z.object({schema:z.literal("nosmo.site-evidence-register.v1"),exportedAt:timestamp,records:z.array(photoSchema).max(2000)}),
  z.object({schema:z.literal("nosmo.safety-drafts.v1"),records:z.array(safetySchema).max(2000)})
]);
export type FieldRecord =
  | {type:"photo";data:z.infer<typeof photoSchema>}
  | {type:"safety";data:z.infer<typeof safetySchema>};
export function parseWorkerRegister(text:string):FieldRecord[] {
  const payload=register.parse(JSON.parse(text));
  const rows:FieldRecord[]=payload.schema==="nosmo.site-evidence-register.v1"
    ? payload.records.map(data=>({type:"photo" as const,data}))
    : payload.records.map(data=>({type:"safety" as const,data}));
  return rows;
}
export function mergeWorkerRecords(existing:FieldRecord[],incoming:FieldRecord[]):{records:FieldRecord[];added:number;duplicates:number;conflicts:number} {
  const map=new Map(existing.map(row=>[row.type+":"+row.data.id,row]));
  let added=0,duplicates=0,conflicts=0;
  for(const row of incoming){
    const key=row.type+":"+row.data.id;
    const previous=map.get(key);
    if(previous){
      if(JSON.stringify(previous.data)===JSON.stringify(row.data))duplicates++;
      else conflicts++;
      continue;
    }
    map.set(key,row);added++;
  }
  return {records:[...map.values()],added,duplicates,conflicts};
}
