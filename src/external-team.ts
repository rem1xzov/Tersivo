import {randomUUID} from "node:crypto";
import {z} from "zod";
import {externalShareGuard} from "./external-share-text";

// The invitation is a transient capability for peers using the local stdio bridge.
// No prompt polling, client startup, filesystem access or API credentials here.
const ticket = z.string().uuid();
const prose = (limit:number)=>z.string().trim().min(1).max(limit).refine(
  s=>!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u.test(s)
);
const briefInput = z.object({invitation:ticket}).strict();
const noteInput = z.object({invitation:ticket,note:prose(350)}).strict();
export const collabShapes={team_brief:briefInput.shape,team_contribute:noteInput.shape};
export const collabDocs={
  team_brief:"Read only a user-created external team brief using the invitation from the editor. No active invitation discovery. Includes scene ID/revision to fence optional scene_query pages. Do not edit the project.",
  team_contribute:"Offer up to 350 characters of plain text advice for an invitation you read with team_brief on this bridge connection. Your next note replaces your previous one. Advice does not change the scene or run an agent. The owner chooses whether to share it.",
};
const ttl=10*60_000, limit=4;
// Allowlist rather than excluding today's mutation tools. New tools default to paused.
const sideEffectFree=new Set(["scene_query","runtime_profile","assets","project_graph","project_state","mcp_handshake","team_brief","team_contribute"]);
export function teamReadOnlyTool(op:unknown){return typeof op==="string"&&sideEffectFree.has(op);}
type Scope = {projectId:string,sceneId:string,revision:number};
type Guest = {name:string,note:string};
const same=(a:Scope,b:Scope|null)=>b!==null&&a.projectId===b.projectId&&a.sceneId===b.sceneId&&a.revision===b.revision;
export function externalTeam(current:()=>Scope|null,now=Date.now,uuid=()=>randomUUID()){
  let open:null|{id:string;brief:string;scope:Scope;expires:number;peers:Map<string,Guest>}=null;
  let ended="idle";
  function active(){if(open&&(open.expires<=now()||!same(open.scope,current()))){ended="expired";open=null;}return open;}
  function ownerState(){const s=active();return s?{phase:"open",id:s.id,brief:s.brief,...s.scope,expires:s.expires,notes:[...s.peers.values()].filter(x=>x.note).map(x=>({...x})),readers:s.peers.size}:{phase:ended};}
  function ticketFor(id:unknown){const s=active();if(!s||id!==s.id)throw Error("Team invitation is expired or unavailable.");return s;}
  return {
    active:()=>!!active(),
    state:ownerState,
    start(brief:string){const b=prose(500).safeParse(brief),scope=current();if(!b.success||!scope)throw Error("Use a brief of 1–500 characters in Edit mode.");if(active())throw Error("Close the current invitation first.");if(externalShareGuard.privateText(b.data))throw Error("Remove credentials from the brief or note before sharing.");open={id:uuid(),brief:b.data,scope:{...scope},expires:now()+ttl,peers:new Map()};return ownerState();},
    close(id:unknown){ticketFor(id);open=null;ended="idle";return ownerState();},
    remote(op:string,input:unknown,session:unknown,peer:unknown){
      if(typeof session!=="string"||!ticket.safeParse(session).success||typeof peer!=="string"||!peer.trim()||peer==="tersivo-editor-self-check") throw Error("A connected external MCP session is required.");
      const row=(op==="team_brief"?briefInput:op==="team_contribute"?noteInput:null)?.safeParse(input);
      if(!row?.success)throw Error("Invalid external team request.");
      const s=ticketFor(row.data.invitation);const guest=s.peers.get(session);
      if(op==="team_brief"){
        if(!guest&&s.peers.size>=limit)throw Error("Team already has four external sessions.");
        if(!guest)s.peers.set(session,{name:externalShareGuard.privateText(peer.slice(0,64))?"MCP":peer.replace(/[^\p{L}\p{N}_. @()-]/gu,"").trim().slice(0,40)||"MCP",note:""});
        return {brief:externalShareGuard.privateText(s.brief)?"[redacted]":s.brief,...s.scope,maxNoteChars:350,expires:s.expires};
      }
      if(!guest)throw Error("Read the invitation with team_brief first.");
      const note=(row.data as {note:string}).note;
      // Do not return a key-match oracle to an external process. A blocked note is never
      // offered to the workspace and receives the same receipt as any syntactically valid note.
      guest.note=externalShareGuard.privateText(note)?"":note;
      return {accepted:true,applied:false};
    },
  };
}
