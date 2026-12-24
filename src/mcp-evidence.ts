import {randomUUID} from "node:crypto";
// Memory-only observations. MCP clientInfo.name is self-reported, not an identity proof.
export const SELF_NAME = "tersivo-editor-self-check";
export const TOOL_NAMES = [
  "state",
  "errors",
  "input",
  "assets",
  "collisions",
  "play",
  "stop",
  "undo",
  "redo",
  "create",
  "set",
  "delete",
  "scene_query",
  "apply_batch",
  "team_brief",
  "team_contribute",
  "project_graph",
  "project_propose",
  "campaign_playtest",
  "project_state",
  "project_edit",
  "project_file",
  "playtest",
];
const FRESH_MS = 5 * 60_000;
const registrationCodes = new Set(["registered", "existing", "repaired"]);
const clients = ["codex", "claude", "opencode"];
const clean = (x:unknown,max:number) => typeof x === "string" ? x.replace(/[^\p{L}\p{N}._ @()/-]/gu,"").trim().slice(0,max) : "";
type PeerObservation = {
  session?: unknown; version?:unknown; ok?:boolean; proofName?:string;
  readRevision?:number;
};
type Row = {
  name:string; version:string; connectedAt:number|null; lastTool:string|null;
  toolAt:number|null; toolOk:boolean|null; readAt:number|null;
};
type Proof = {
  name:string; startedAt:number; expiresAt:number; passedAt?:number; client?:string; revision?:number;
};
export function evidenceTracker(now=Date.now, newId=()=>randomUUID()) {
  const rows=new Map<string,Row>();
  const registrations=new Map<string,number>();
  let proof:Proof|null=null;
  function proofState(time:number) {
    if(!proof)return {phase:"idle"};
    const {name,...observable}=proof;
    if(proof.passedAt!==undefined) return {phase:"passed",...observable,recent:time-proof.passedAt < FRESH_MS};
    return {phase:time>=proof.expiresAt?"expired":"waiting",...observable};
  }
  return {
    registration(mode:unknown,code:unknown) {
      if(typeof mode!=="string")return;
      const client=mode.split("-repair:")[0];if(!clients.includes(client))return;
      if(registrationCodes.has(String(code)))registrations.set(client,now()); else registrations.delete(client);
    },
    issueProbe() {
      const t=now();
      if(!proof||proof.passedAt!==undefined||t>=proof.expiresAt) {
        proof={name:"tersivo-check-"+newId().replace(/-/g,"").slice(0,20),startedAt:t,expiresAt:t+FRESH_MS};
      }
      return proof.name;
    },
    observe(raw:unknown,op?:string,meta:PeerObservation={}) {
      const name=clean(raw,64);if(!name||(op!==undefined&&!TOOL_NAMES.includes(op)))return;
      const sid=typeof meta.session==="string"&&/^[a-f0-9-]{36}$/i.test(meta.session)?meta.session:"legacy";
      const key=name+":"+sid,t=now(),v=clean(meta.version,32);
      const row=rows.get(key)||{name,version:v,connectedAt:null,lastTool:null,toolAt:null,toolOk:null,readAt:null};
      if(v)row.version=v;
      if(op) {
        row.lastTool=op;row.toolAt=t;row.toolOk=typeof meta.ok==="boolean"?meta.ok:null;
        if(op==="scene_query" && meta.ok===true && Number.isSafeInteger(meta.readRevision)){
          row.readAt=t;
          if(name!==SELF_NAME && proof && proof.passedAt===undefined && t<proof.expiresAt && meta.proofName===proof.name) {
            proof={...proof,passedAt:t,client:name,revision:meta.readRevision};
          }
        }
      } else row.connectedAt=t;
      rows.delete(key);rows.set(key,row);
      if(rows.size>20) rows.delete(rows.keys().next().value!);
    },
    read() {
      const t=now(),all=[...rows.values()].reverse();
      const decorate=(r:Row)=>({...r,recent:t-Math.max(r.connectedAt??0,r.toolAt??0)<FRESH_MS});
      return {external:all.filter(r=>r.name!==SELF_NAME).map(decorate),
        self:all.find(r=>r.name===SELF_NAME)?decorate(all.find(r=>r.name===SELF_NAME)!):null,
        registrations:[...registrations].map(([client,at])=>({client,at})),
        proof:proofState(t)};
    },
  };
}
