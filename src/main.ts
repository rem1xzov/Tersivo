import {runtimeProfiler} from "./profiler-host";
import {rowDelta} from "./scene-delta";
import {checkScriptDraft} from "./script-check-client";
import {playInputKeys} from "./character3d";
import {createTurnActivity} from "./turn-activity";
import {teamRoster,consultTeam,compactTeamScene,adviceRule} from "./team-work";
import { worldCatalog,projectAssetDescriptors } from "./asset-registry";
import {publicToolSchema} from "./mcp-tools";
import { selectedAgent } from "./selection-agent";
import { campaignController } from "./campaign-api";
import {studioAsset} from "./studio-kit";
import { chatStore,visibleReply } from "./chat-memory";
import { createAutonomousAgent,idleAgentStatus } from "./autonomous-agent";
import { requestPlan, InvalidPlanResponse } from "./autonomous-provider";
import {saveProjectDocument} from "./project-io";
import { Project } from "./project";
import { platformerTemplate } from "./platformer2d";
import { createFileRequests } from "./project-files";
import { updateNativeMenu } from "./native-locale";
import { setLanguage, detectLanguage, language, t } from "./i18n";
import { evidenceTracker } from "./mcp-evidence";
import {externalTeam,teamReadOnlyTool} from "./external-team";
import {verificationPrompt} from "./mcp-verification-prompt";
import { sessionFile, ensureBridge, installPluginBridge } from "./platform";
import { queryScene, batch, playtest, previewPlaytest, editContext } from "./harness";
import { loadAsset, library } from "./assets";
let documentGeneration=0;
function catalog() {
  return projectAssetDescriptors(scene.assets);
}
import { createUpdates } from "./updates.cjs";
import { app, BrowserWindow, ipcMain, dialog, shell, clipboard } from "electron";
import { Scene } from "./scene";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { autoUpdater } from "electron-updater";
import { agent, endpoint } from "./agent";
import { vault } from "./vault";
import {createProfileStore} from "./profile-store";
let profileStore:ReturnType<typeof createProfileStore>;
function getProfiles(){return profileStore??=createProfileStore(app.getPath("userData"),vault);}
function profileKey(url:string,id?:string){return id?getProfiles().readKey(url,id):vault(url);}

import { pathToFileURL } from "node:url";
import { initialize } from "./simulation";
import { compile } from "./compile";
import { exportGame } from "./export";
import { connect } from "./connect";
const mcpEvidence = evidenceTracker();
let lastMcp = 0,
  askId = 0;
let core,
  pending,
  revision = 0,
  updates;
let studio: Project, scene,
  file = "",
  errors = [],
  dirty = false,
  win;
// Local editor-only history: never accessible to MCP, project export or game runtime.
const turnLog=createTurnActivity();
let chatFile="";
let book:any,manualTurn:any,autoTurn:any,projectTurn:any;
function memory(){book??=chatStore(path.join(app.getPath("userData"),"agent-chats-v1"));book.bind(studio.doc.id,chatFile);return book;}
function beginTurn(raw,scope){if(typeof raw?.prompt!=="string"||!raw.prompt.trim()||raw.prompt.length>2400)throw Error("Enter a request of at most 2400 characters.");
  const url=endpoint(raw.url), d=focus.identity();if(scope==="selection")focus.guard(raw.target);
  const secret=profileKey(url,raw.profileId)||"", ref=memory().begin(raw.conversation,{endpoint:JSON.stringify([url,raw.model,raw.format,...(raw.profileId?[raw.profileId]:[])]),scope,sceneId:d.sceneId,objectId:raw.target?.objectId,
  targetName:scope==="selection"?scene.rows().find(o=>o.id===raw.target?.objectId)?.name:undefined,prompt:raw.prompt},secret);
  const turn={...ref,secret,abort:new AbortController(),roster:[],lead:null};
  turnLog.start(turn,raw.runId);return turn;
}
function bindTeam(ref,raw){
  ref.roster=raw.teamEnabled===true?teamRoster(raw,getProfiles()):[];
  ref.lead=ref.roster.length?getProfiles().config(raw.profileId):null;
}
async function advice(ref,signal,rows,targetId?){
  if(!ref?.roster.length)return [];
  return consultTeam(ref.roster,ref.text,compactTeamScene(rows,targetId),signal,requestPlan,
    index=>turnLog.add(ref,'team_consult',(index+1)+'/'+ref.roster.length),profileKey,ref.lead);
}
function finishTurn(ref,status,text?){if(!ref)return;turnLog.finish(ref,status);try{book?.finish(ref,status,text,ref.secret,ref.audit?.events);}catch{error("Local chat history could not be updated; check available disk space and permissions.");}ref.secret="";}
function discardManual(){if(!manualTurn)return;manualTurn.abort.abort();finishTurn(manualTurn,pending?.chatRef===manualTurn?"dismissed":"cancelled");manualTurn=null;pending=null;askId++;}
function leaveChat(){discardManual();if(autoTurn){const st=autonomous.status();if(["planning","review","applying","testing","repairing"].includes(st.phase))autonomous.stop({id:st.id});autoTurn=null;}
 if(projectTurn){projectTurn.abort.abort();if(projectTurn.proposalId && campaigns.status(projectTurn.proposalId).status==="awaiting_user"){campaigns.decision(projectTurn.proposalId,false);finishTurn(projectTurn,"dismissed");}else finishTurn(projectTurn,"cancelled");projectTurn=null;}}
function syncReviewed(){if(manualTurn?.review && (!pending||pending.version!==revision))discardManual();
 if(projectTurn?.proposalId){const status=campaigns.status(projectTurn.proposalId).status;if(status!=="awaiting_user"){finishTurn(projectTurn,status==="committed"?"applied":status==="test_failed"||status==="failed"?"failed":"dismissed");projectTurn=null;}}}
const focus = selectedAgent({
  catalog,
  current(){ const d=studio.doc;return {scene,projectId:d.id,sceneId:studio.info().preview??d.current,revision}; },
  set(args){return run('set',args);},
});
const collaborators=externalTeam(()=>scene && !scene.backup ? {projectId:studio.doc.id,sceneId:studio.doc.current,revision}:null);
function nativeAgentBusy(){return !!(manualTurn?.roster?.length||projectTurn?.roster?.length||(autoTurn?.roster?.length&&["planning","review","applying","testing","repairing"].includes(autonomous.status().phase)));}
const campaigns=campaignController({
  get:()=>({p:studio,revision,dirty}),
  swap(next:Project,nextDirty=true){studio=next;scene=studio.active;revision++;dirty=nextDirty;pending=null;askId++;return revision;},
  async model(cfg,input,instructions,session){
    const signal=session?.abort.signal??new AbortController().signal;
    turnLog.add(session,'project_read');
    const notes=await advice(session,signal,scene.rows());
    session?.assert?.();turnLog.add(session,'model_request');
    return requestPlan(cfg,"project",notes.length?{...input,teamNotes:notes}:input,signal,()=>{},profileKey,instructions+(notes.length?"\n"+adviceRule:""),session?.history);
  }
});
const autonomous = createAutonomousAgent({
  capture() {
    if (!scene || scene.backup) throw Error("Stop live playback before starting the agent.");
    return {scene, revision, rows:scene.rows(), next:scene.next, assets:scene.assets};
  },
  unchanged(base) { return base.scene===scene && base.revision===revision && !scene.backup && updates?.state.phase!=="installing"; },
  context(rows,prompt,options) {
    // No original scripts, textures, models, filesystem paths or asset bytes leave the app.
    return editContext(rows,prompt,catalog(),[],false,{...focus.identity(),revision},options);
  },
  stage(base) { const staged=new Scene(core,base.rows,base.assets);staged.next=base.next;return staged; },
  test:playtest,
  async model(cfg,kind,input,signal,count) {
    const turn=autoTurn;
    const notes=kind==="plan"&&!input.rejectedPlan?await advice(turn,signal,scene.rows()):[];
    signal.throwIfAborted();turnLog.add(turn,kind==="plan"&&!input.rejectedPlan?'model_request':'repair_request');
    return requestPlan(cfg,kind,notes.length?{...input,teamNotes:notes}:input,signal,count,profileKey,undefined,kind==="plan"&&!input.rejectedPlan?cfg.history:[]);
  },
  observe(phase,state) { if(!autoTurn)return;
    if(phase==="planning")turnLog.add(autoTurn,'scene_read');
    if(phase==="testing")turnLog.add(autoTurn,'playtest');
    if(phase==="done")turnLog.add(autoTurn,'apply_edits');
    if(phase==="review")finishTurn(autoTurn,"proposed",state.proposal?.message);
    if(phase==="done")finishTurn(autoTurn,"applied");
    if(phase==="failed")finishTurn(autoTurn,"failed","The run did not complete.");
    if(phase==="stopped")finishTurn(autoTurn,"cancelled"); },
  commit(base, actions) {
    if(base.scene!==scene || revision!==base.revision || scene.backup) throw Error("Scene changed before commit.");
    scene.batch(actions);revision++;dirty=true;pending=null;askId++;
  },
});
function syncNativeMenu() {
  updateNativeMenu(()=>{
    if(win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send("editor:preferences");
  });
}
function error(e) {
  errors.push(String(e).slice(0, 300));
  errors = errors.slice(-10);
}
function readProfile(){
  runtimeProfiler.bind(studio.scene,studio.active.game);
  return runtimeProfiler.read(studio.scene);
}
function run(op, a) {
  try {
    if (
      updates?.state.phase === "installing" &&
      !["state", "errors"].includes(op)
    )
      throw Error("Editor is restarting");
    if (op === "runtime_profile") return readProfile();
    if (op === "project_state") return campaigns.state();
    if (["project_graph","campaign_playtest","project_propose"].includes(op))return campaigns.op(op,a);
    if(op==="external_project_edit")return campaigns.legacy(a);
    if (op === "project_edit") {
      if(a?.linked || ["copyObjects","updatePrefab"].includes(a?.op))throw Error("Use a project transaction.");
      const result = studio.edit(a); scene=studio.active; revision++; dirty=true; return {ok:true,...result};
    }
    if(op==="play" || op==="stop") {
      if(op==="play")studio.play();else studio.stop();
      scene=studio.active;revision++;return {ok:true};
    }
    if (op === "scene_query") return queryScene(scene.rows(), revision, a, focus.identity());
    if (op === "history_query") {
      const q=publicToolSchema(op).parse(a);
      if(q.revision!==revision||scene.backup)throw Error("Read scene_query again in Edit mode.");
      const plan=scene.historyPlan(q.prompt);
      return {revision,...focus.identity(),candidate:plan?{message:plan.message,actions:plan.actions,requiresReview:!!plan.requireReview}:null,applied:false};
    }
    if (op === "apply_batch") {
      const result = batch(scene, revision, a);
      revision++;
      dirty = true;
      return result;
    }
    if (op === "playtest") {
      if (scene.backup) throw Error("Stop live playback before a playtest");
      return previewPlaytest(scene, revision, a, () => { const staged=new Scene(core,scene.rows(),scene.assets);staged.next=scene.next;return staged; });
    }
    if (op === "characterLook"){
      if(!scene.game?.character || ![a?.yaw,a?.pitch].every(Number.isFinite))return {ok:false};
      const bound=(v:number)=>Math.max(-2*Math.PI,Math.min(2*Math.PI,v));
      scene.game.character.look(bound(a.yaw),bound(a.pitch));return {ok:true};
    }
    if (op === "input") {
      if (!Array.isArray(a?.keys)) throw Error("Expected keys array");
      if (!scene.game) return { ok: false };
      scene.game.keys = new Set(
        a.keys.filter((k) =>
          playInputKeys.includes(k),
        ),
      );
      return { ok: true };
    }
    if (op === "assets") return a?.includeCatalog===true ? {project:catalog(),catalog:worldCatalog} : catalog();
    if (op === "collisions") return scene.physics?.hits || [];
    if (op === "errors") return errors;
    if (op === "state")
      return {
        version: app.getVersion(),
        platform: process.platform,
        revision,
        game: scene.game?.status(),
        lastMcp,
        assets: catalog(),
        collisions: scene.physics?.hits || [],
        updateStatus: updates?.state,
        native: scene.world.hasCpp,
        count: scene.registry.entityCount(),
        undo: !!scene.past.length,
        redo: !!scene.future.length,
        project: path.basename(file) || "Untitled",
        documentGeneration, campaign: studio.info(),
        projectReview: campaigns.info(),
        dirty,
        playing: !!scene.backup,
        frame: scene.frame,
        objects: scene.rows(),
        errors,
      };
    if (op === "report") {
      error(a);
      return;
    }
    let id = scene.run(op, a);
    revision++;
    if (["set", "create", "delete", "undo", "redo"].includes(op)) dirty = true;
    return { ok: true, id };
  } catch (e) {
    error(e);
    return { error: String(e) };
  }
}
// Only this tightly scoped dispatcher is reachable from project_file. The MCP client
// never supplies filenames, URLs, dialog options, method names or output locations.
const requestFile = createFileRequests({
  context: () => !win || win.isDestroyed() || scene.backup || updates?.state.phase === "installing" ? null : JSON.stringify([file,revision]),
  confirm: async action => {
    const labels={new:"Create a new project?",open:"Open a project?",save:"Save the active project?",export_web:"Export the active project as HTML5?",export_win:"Export the active project for Windows?",export_android_project:"Export the active project as an Android project?"};
    const result = await dialog.showMessageBox(win,{type:"question",title:t("Tersivo plugin"),message:t(labels[action]),detail:t("A connected agent requested this action. You choose any file or destination."),buttons:[t("Cancel"),t("Continue")],defaultId:0,cancelId:0});
    return result.response===1;
  },
  perform: async action => {
    const result=action==="export_web" || action==="export_win" || action==="export_android_project"
      ? await editorCall(null,"export",action==="export_win"?"win":action==="export_android_project"?"android-project":"web")
      : await editorCall(null,action,undefined);
    return result?.error ? "failed" : result===true || result?.entry ? "done" : "cancelled";
  },
});
import {allowsEditorCall,windowPolicy} from "./editor-ipc";
const editorFile=path.join(__dirname,"../index.html");
const editorUrl=pathToFileURL(editorFile).href;
ipcMain.handle("call", (event,op,a)=>{
 if(!allowsEditorCall(event,win?.webContents,editorUrl,op))return {error:"Editor request denied."};
 return editorCall(event,op,a);
});
// Single commit gate for explicit review and opt-in per-turn Auto. No file,
 // project, plugin, shell or play/stop permission is inferred from this switch.
async function finaliseSceneReply(event,a,turn,result){
  if(turn.abort.signal.aborted||!memory().current(turn))throw Error("Conversation changed. Request a fresh plan.");
  const message=visibleReply(result.message,turn.secret);
  finishTurn(turn,result.actions.length?"proposed":"answered",message);
  let applied=false;
  if(a.autoApply===true && !result.requiresReview && !result.replace && pending?.historyNeedsReview!==true && result.actions.length && !result.actions.some(x=>["play","stop"].includes(x.op) || Object.hasOwn(x,"script"))){
    if(pending?.chatRef!==turn || pending.reviewId!==result.reviewId)throw Error("This review is no longer current.");
    const commit=await editorCall(event,"apply",{reviewId:result.reviewId});
    if(!commit?.ok)throw Error(commit?.error||"Scene changes could not be applied.");applied=true;
  }
  return {...result,message,applied,events:structuredClone(turn.audit.events)};
}
let lastView:any;
async function editorCall(event, op, a) {
  let thisTurn:any;
  try {
    if(["profilesInit","profilesState","profileSelect","profileTeam","profileSave","profileForget","profileDelete","profileKeyStatus","key"].includes(op)){
      if(!win||event?.sender!==win.webContents||event?.senderFrame!==win.webContents.mainFrame)throw Error("Model profiles require the editor window.");
      if(updates?.state.phase==="installing")throw Error("Editor is restarting");
      if(!["profilesInit","profilesState","profileKeyStatus"].includes(op)&&(op!=="key"||a?.key!==undefined)){
        syncReviewed();
        if(manualTurn||projectTurn||["planning","review","applying","testing","repairing"].includes(autonomous.status().phase))
          throw Error("Finish or dismiss the active request first.");
      }
      if(op!=="key")return getProfiles().action(op,a);
    }
    if(["ask","projectAgentPlan","autoPlan"].includes(op)){
      if(a?.profilesUnavailable)throw Error("Cannot access saved model profiles.");
      if(a?.profileId){
        if(!win||event?.sender!==win.webContents||event?.senderFrame!==win.webContents.mainFrame)throw Error("Model profiles require the editor window.");
        const store=getProfiles(),state=store.state();if(state.activeId!==a.profileId)throw Error("Model profile changed. Retry with the selected model.");
        a={...a,...store.config(state.activeId)};
      }
    }
    if(["chatState","chatNew","chatSelect","chatDelete","ask","apply","dismissPlan","cancelAgentTurn","agentActivity"].includes(op)){
      if(!win||event?.sender!==win.webContents||event?.senderFrame!==win.webContents.mainFrame)throw Error("Conversations require the editor window.");
      if(updates?.state.phase==="installing")throw Error("Editor is restarting");
      if(op==="agentActivity")return turnLog.read(a?.runId,r=>memory().current(r));
      if(op==="cancelAgentTurn"){
        if(!manualTurn || manualTurn.runId!==a?.runId || manualTurn.review || !memory().current(manualTurn))return {cancelled:false};
        discardManual();return {cancelled:true};
      }
      if(op==="chatState"){syncReviewed();return memory().state();}
      if(["chatNew","chatSelect","chatDelete"].includes(op)){const m=memory();m.validateNav(op,a);const active=m.state().activeId;
        if(op==="chatNew"||(op==="chatSelect" && a.id!==active)||(op==="chatDelete" && a.id===active))leaveChat();return m.nav(op,a);}
      if(op==="dismissPlan"){if(!pending || pending.reviewId!==a?.reviewId)throw Error("This review is no longer current.");discardManual();return {ok:true};}
    }

    if (['selectionUpdate','selectionSet'].includes(op) || ((['ask','delete','import','validateScript'].includes(op) && a?.target) || (op==='apply' && (a?.reviewId || pending?.target)))) {
      if(!win || event?.sender!==win.webContents || event?.senderFrame!==win.webContents.mainFrame)throw Error('Selection controls require the editor window.');
      if(updates?.state.phase==='installing')throw Error('Editor is restarting');
      if(op==='selectionUpdate')return focus.update(a);
      if(op==='selectionSet')return focus.set(a);
      if(['delete','import','validateScript'].includes(op) && a?.target){focus.guard(a.target);if(a.id!==a.target.objectId)throw Error('Selected object does not match the edit.');}

    }
    if(["projectReview","projectDecision","projectRollback","projectRedo","projectLocal","projectAgentPlan"].includes(op)) {
      if(!win || event?.sender!==win.webContents || event?.senderFrame!==win.webContents.mainFrame)throw Error("Project approval requires the editor window.");
      if(updates?.state.phase==="installing")throw Error("Editor is restarting");
      if(op==="projectReview")return campaigns.review();
      if(op==="projectAgentPlan"){
        syncReviewed();if(projectTurn||campaigns.info().pendingId)throw Error("Review or finish the current project plan first.");
        thisTurn=projectTurn=beginTurn(a,"campaign");bindTeam(thisTurn,a);thisTurn.assert=()=>{if(thisTurn.abort.signal.aborted||!memory().current(thisTurn))throw Error("Conversation changed. Request a fresh plan.");};
        const proposal=await campaigns.plan({...a,prompt:thisTurn.text},thisTurn);thisTurn.assert();thisTurn.proposalId=proposal.id;
        finishTurn(thisTurn,"proposed","Project plan: "+proposal.actionCount+" actions to review.");return proposal;
      }
      if(op==="projectLocal")return campaigns.local(a,focus.identity().selectedId);
      if(op==="projectRollback"||op==="projectRedo"){if(a?.revision!==revision)throw Error("Project revision changed.");return campaigns.revert(op==="projectRedo");}
      if(typeof a?.id!=="string"||typeof a.approve!=="boolean")throw Error("Invalid project decision");
      const result=campaigns.decision(a.id,a.approve);if(projectTurn?.proposalId===a.id){finishTurn(projectTurn,result.status==="committed"?"applied":result.status==="declined"?"dismissed":"failed");projectTurn=null;}return result;
    }
    if (["autoPlan","autoApprove","autoStop","autoStatus"].includes(op)) {
      if (!win || event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame) throw Error("Agent controls require the editor window.");
      if (op==="autoStatus") return autoTurn&&memory().current(autoTurn)?autonomous.status():idleAgentStatus();
      if (op==="autoStop") {if(!autoTurn||!memory().current(autoTurn))throw Error("No matching active run.");return autonomous.stop(a);}
      if (updates?.state.phase==="installing") throw Error("Editor is restarting");
      if(op==="autoPlan"){if(["planning","review","applying","testing","repairing"].includes(autonomous.status().phase))throw Error("Finish or stop the active run first.");thisTurn=autoTurn=beginTurn(a,"auto");bindTeam(thisTurn,a);return autonomous.start({...a,prompt:thisTurn.text},thisTurn.history);}
      if(!autoTurn||!memory().current(autoTurn))throw Error("No matching plan awaiting review.");return autonomous.approve(a);
    }
    if (["profilerStart","profilerStop","profilerFrames"].includes(op)) {
      if(!win || event?.sender!==win.webContents || event?.senderFrame!==win.webContents.mainFrame)
        throw Error("Profiler controls require the editor window.");
      if(op==="profilerStart"){
        const g=studio.active.game;if(!g)throw Error("Start Play before recording.");
        const level=studio.info().preview;
        return {captureId:runtimeProfiler.start(studio.scene,g,level)};
      }
      if(op==="profilerStop")return {ok:runtimeProfiler.stop(studio.scene,a?.captureId)};
      return {ok:runtimeProfiler.appendFrames(studio.scene,a?.captureId,a?.intervals)};
    }
    if (op === "uiLanguage") {
      if (a !== "en" && a !== "ru") return { ok:false };
      if (a !== language()) { setLanguage(a); syncNativeMenu(); }
      return { ok:true };
    }
    if (op === "updater") {
      if (
        !win ||
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame
      )
        throw Error("Update controls require the editor window");
      return await updates.act(a);
    }
    if (
      updates?.state.phase === "installing" &&
      !["state", "viewState", "errors"].includes(op)
    )
      throw Error("Editor is restarting");
    if(op==="mcpTeam"){
      if(!win||event?.sender!==win.webContents||event?.senderFrame!==win.webContents.mainFrame) throw Error("Team controls require the editor window.");
      if(a?.action==="start"){if(nativeAgentBusy())throw Error("Finish the current agent run first.");return collaborators.start(a.brief);}
      if(a?.action==="status")return collaborators.state();
      if(a?.action==="close")return collaborators.close(a.id);
      if(a?.action==="copy"){
        const s=collaborators.state();if(s.phase!=="open"||s.id!==a.id)throw Error("Team invitation is expired or unavailable.");
        const instruction=language()==="ru"?"Вызови только инструменты MCP Tersivo: team_brief с invitation ниже, при необходимости scene_query, затем team_contribute с той же invitation и коротким текстовым предложением в note. Ничего не изменяй.":"Use only Tersivo MCP: read team_brief with the invitation below, optionally scene_query, then team_contribute with the same invitation and short text advice in note. Do not modify the project.";
        const prompt=instruction+"\n"+JSON.stringify({invitation:s.id});let copied=false;try{clipboard.writeText(prompt);copied=true;}catch{}return {prompt,copied};
      }
      throw Error("Invalid team action.");
    }
    if (op === "gameUIInput") {
      if(!win || event?.sender!==win.webContents || event?.senderFrame!==win.webContents.mainFrame)
        throw Error("Game UI input requires the editor window.");
      if (!studio.gameUiInput(a)) return {ok:false};
      revision++;return {ok:true};
    }
    if (op === "mcpEvidence") return mcpEvidence.read();
    if(op==="mcpVerificationPrompt") {
      if(!win || event?.sender!==win.webContents || event?.senderFrame!==win.webContents.mainFrame) throw Error("Verification requires the editor window.");
      const prompt=verificationPrompt(mcpEvidence.issueProbe(),language());
      let copied=false;try {clipboard.writeText(prompt);copied=true;}catch {}
      return {prompt,copied};
    }
    if (op === "viewState") {
      const token = JSON.stringify([
        revision,
        scene.backup ? scene.frame : -1,
        campaigns.info().serial,
        lastMcp,
        dirty,
        path.basename(file),
        errors,
      ]);
      if(a===token)return { unchanged:true,token,updateStatus:updates?.state };
      const snapshot=run("state",{}) as any;
      const previous=lastView;
      lastView=snapshot.playing ? null : {scene,token,revision,objects:snapshot.objects};
      if(lastView && previous?.scene===scene && previous.token===a && previous.revision<revision){
        const delta=rowDelta(previous.objects,snapshot.objects);
        if(JSON.stringify(delta).length<JSON.stringify(snapshot.objects).length){
          delete snapshot.objects;
          snapshot.delta=delta;
          snapshot.baseRevision=previous.revision;
        }
      }
      return {token,revision,snapshot,updateStatus:updates?.state};
    }
    if (op === "asset") return scene.assets[a]?.data;
    if (op === "studioAsset") {
      if (scene.backup) throw Error("Stop playback first");
      const {id,...asset}=studioAsset(a?.key), previous=scene.assets[id];
      if (previous && (previous.type!==asset.type || previous.data!==asset.data)) throw Error("Asset ID already in use");
      if (!previous && (Object.keys(scene.assets).length>=1024 || Object.values(scene.assets).reduce((n,x)=>n+x.data.length,asset.data.length)>140000000)) throw Error("Project asset limit reached");
      if (!previous) scene.assets={...scene.assets,[id]:asset};
      const result=run("create",{kind:"Model",name:asset.name.replace(/[.]gltf$/,""),asset:id,p:[0,0,0]});
      if (result?.error && !previous) delete scene.assets[id];
      return result;
    }
    if(op==="importAudio"){
      if(scene.backup)throw Error("Stop playback first");
      const f=dialog.showOpenDialogSync(win,{title:t("Import level music"),properties:["openFile"],filters:[{name:"PCM WAV",extensions:["wav"]}]})?.[0];
      if(!f)return {};
      const value=loadAsset(f,"Audio"),id=randomUUID(),assets={...scene.assets,[id]:value};
      if(Object.keys(assets).length>1024 || Object.values(assets).reduce((n,x)=>n+x.data.length,0)>140000000)throw Error("Project asset limit reached");
      scene.assets=library.parse(assets);studio.edit({op:"music",id:studio.info().current,asset:id});revision++;dirty=true;return {ok:true,id};
    }
    if (op === "import") {
      if (scene.backup) return;
      const type = a.id ? "Texture" : "Model";
      const file = dialog.showOpenDialogSync(win, {
        title: t(a.id ? "Import texture" : "Import model"),
        buttonLabel: t("Import"),
        filters: [
          {
            name: t(type),
            extensions: a.id ? ["png", "jpg", "jpeg"] : ["glb", "gltf"],
          },
        ],
      })?.[0];
      if (!file) return;
      if(a?.target)focus.guard(a.target);
      const value = loadAsset(file, type);
      const id = randomUUID();
      const assets = { ...scene.assets, [id]: value };
      if (
        Object.values(assets).reduce((n, x) => n + x.data.length, 0) > 140000000
      )
        throw Error("Project asset limit reached");
      scene.assets = library.parse(assets);
      const result = a.id
        ? run("set", { id: a.id, texture: id })
        : run("create", {
            kind: "Model",
            name: value.name.slice(0, 64),
            asset: id,
            p: [0, 0, 0],
          });
      if (result.error) delete scene.assets[id];
      return result;
    }
    if (op === "validateScript") {
      if(scene.backup)throw Error("Stop playback first");
      return await checkScriptDraft(scene.rows(),a.id,a.script);
    }
    if (op === "connect"){
      const connection = await connect(
        a,
        path.join(app.isPackaged ? process.resourcesPath : __dirname, "mcp.js"),
      );
      mcpEvidence.registration(a,connection?.code);
      return connection;
    }
    if (op === "export") {
      if (scene.backup) throw Error("Stop playback before exporting");
      if (a === "win" && process.platform !== "win32")
        throw Error(
          "Windows games must be exported on Windows. Use HTML5 on Linux.",
        );
      if (!["web", "win", "android-project", "android-apk"].includes(a)) throw Error("Unknown target");
      const dir = dialog.showOpenDialogSync(win, {
        title: t("Choose parent folder"),
        buttonLabel: t("Choose folder"),
        properties: ["openDirectory", "createDirectory"],
      })?.[0];
      return dir ? await exportGame(dir, a, scene, studio.serialize()) : {};
    }
    if (op === "mcp") {
      const file = path.join(
        app.isPackaged ? process.resourcesPath : __dirname,
        "mcp.js",
      );
      return app.isPackaged && ["linux","win32"].includes(process.platform)
        ? ensureBridge(file)
        : file;
    }
    if (op === "key") {
      const url = endpoint(a.url);
      if (a.key !== undefined) vault(url, a.key);
      return { saved: !!vault(url) };
    }
    if (op === "ask") {
      memory().check(a?.conversation);discardManual();pending=null;thisTurn=manualTurn=beginTurn(a,a.target?"selection":a.design?"design":"scene");a={...a,prompt:thisTurn.text,teamNotes:[]};bindTeam(thisTurn,a);
      const version = revision,
        request = ++askId;
      turnLog.add(thisTurn,'scene_read');
      const snapshot = scene.rows();
      // Intercept explicit object recovery only in whole-scene edit mode. Neither raw
      // snapshots nor script bodies leave the app; model output cannot create restore IDs.
      const recovered=!a.target && !a.design ? scene.historyPlan(a.prompt) : null;
      if(recovered){
        const {restoreId,restoreMode,message,actions}=recovered;
        turnLog.add(thisTurn,'restore_object');
        if(restoreId!==undefined)turnLog.add(thisTurn,'plan_check');
        if(scene.backup)throw Error("Stop playback before editing.");
        const reviewId=randomUUID();
        if(restoreId!==undefined){thisTurn.review=true;pending={restoreId,restoreMode,historyNeedsReview:recovered.requireReview,actions,version,chatRef:thisTurn,reviewId,requireReviewId:true};}
        else manualTurn=null;
        return await finaliseSceneReply(event,a,thisTurn,{actions,message,reviewId,replace:false});
      }
      if(a.target){
        const selectionEpoch=focus.ticket(a.target);
        a.teamNotes=await advice(thisTurn,thisTurn.abort.signal,snapshot,a.target.objectId);
        focus.fence(a.target,selectionEpoch);
        if(thisTurn.abort.signal.aborted||revision!==version || askId!==request)throw Error("Scene or request changed. Request a fresh plan.");
        turnLog.add(thisTurn,'model_request');
        const result=await focus.ask(a,profileKey,thisTurn.history,thisTurn.abort.signal);
        if(revision!==version || askId!==request)throw Error('Scene or request changed. Request a fresh plan.');
        turnLog.add(thisTurn,'plan_check');
        if(result.actions.length){const preview=new Scene(core,snapshot,scene.assets);try{preview.next=scene.next;preview.batch(result.actions);}finally{preview.close();}}
        if(result.actions.length){thisTurn.review=true;pending={...result,version,chatRef:thisTurn};}else manualTurn=null;
        return await finaliseSceneReply(event,a,thisTurn,{message:result.message,actions:result.actions,reviewId:result.reviewId,target:result.target,requiresReview:result.requiresReview});
      }
      // The dry-run validates edits on a disposable scene. Never execute scripts or play before approval.
      const context = a.design && a.starterTemplate===true
        ? null
        : editContext(
            snapshot,
            a.prompt,
            catalog(),
            scene.physics?.hits || [],
            !!scene.backup,{...focus.identity(),revision},
          );
      a.teamNotes=await advice(thisTurn,thisTurn.abort.signal,snapshot);
      if(thisTurn.abort.signal.aborted||revision!==version||askId!==request)throw Error("Scene or request changed. Request a fresh plan.");
      let feedback;
      for (
        let attempt = 0;
        attempt < (a.repairOnce === true ? 2 : 1);
        attempt++
      ) {
        let result;
        try {
          turnLog.add(thisTurn,attempt?'repair_request':'model_request');
          result = await agent(a, context, feedback,thisTurn.history,thisTurn.abort.signal,profileKey);
          if (revision !== version || askId !== request)
            throw Error("Scene or request changed. Request a fresh plan.");
          turnLog.add(thisTurn,'plan_check');
          const controls = result.actions.filter(
            (x) => x.op === "play" || x.op === "stop",
          );
          if (controls.length && result.actions.length !== 1)
            throw Error("Request play or stop separately from edits.");
          if (!controls.length && result.actions.length) {
            if (scene.backup) throw Error("Stop playback before editing.");
            const preview = new Scene(
              core,
              result.replace ? [] : snapshot,
              scene.assets,
            );
            try {
              preview.next = scene.next;
              preview.batch(result.actions);
              compile(preview.rows());
            } finally {
              preview.close();
            }
          }
        } catch (e) {
          if (
            revision !== version ||
            askId !== request ||
            attempt !== 0 ||
            !a.repairOnce ||
            (!result && !(e instanceof InvalidPlanResponse))
          )
            throw e;
          feedback = {
            diagnostic: String(e.message).slice(0, 400),
            previous: result?.actions,
          };
          continue;
        }
        const reviewId=randomUUID();
        if(result.actions.length){thisTurn.review=true;pending={ version, actions: result.actions, replace: result.replace,reviewId,chatRef:thisTurn,requireReviewId:!!a.conversation };}else manualTurn=null;
        return await finaliseSceneReply(event,a,thisTurn,{...result,reviewId,repaired:attempt===1});
      }
    }
    if (op === "apply") {
      const plan = pending;
      if((a?.reviewId || plan?.target || plan?.requireReviewId) && a?.reviewId!==plan?.reviewId)throw Error('This review is no longer current. Request a fresh plan.');
      if(plan?.chatRef && !memory().current(plan.chatRef))throw Error("This chat is no longer active.");
      thisTurn=plan?.chatRef;
      if(plan?.target)focus.fence(plan.target,plan.stamp);
      pending = null;
      if (!plan || revision !== plan.version)
        throw Error("Scene changed. Request a fresh plan.");
      if (!plan.actions.length) return { ok: true };
      if (
        plan.actions.length === 1 &&
        ["play", "stop"].includes(plan.actions[0].op)
      ) {
        const result=run(plan.actions[0].op, {});finishTurn(thisTurn,result?.error?"failed":"applied");manualTurn=null;return result;
      }
      if(scene.backup)throw Error("Stop playback before editing.");
      if(thisTurn?.abort.signal.aborted)throw Error("Request stopped.");
      if(plan.restoreId!==undefined){
        if(plan.restoreMode==="edit")scene.restorePreviousEdit(plan.restoreId);
        else scene.restoreDeleted(plan.restoreId);
      }
      else scene.batch(plan.actions, plan.replace);
      turnLog.add(thisTurn,'apply_edits');
      finishTurn(thisTurn,"applied");manualTurn=null;
      dirty = true;
      revision++;
      return { ok: true };
    }
  } catch (e) {
    if(thisTurn){finishTurn(thisTurn,thisTurn.abort?.signal.aborted?"cancelled":"failed");
      if(projectTurn===thisTurn)projectTurn=null;if(autoTurn===thisTurn)autoTurn=null;if(manualTurn===thisTurn){manualTurn=null;pending=null;}}
    return thisTurn?.abort?.signal.aborted?{cancelled:true,events:structuredClone(thisTurn.audit?.events||[])}:{ error: String(e.message).slice(0, 200) };
  }
  if (!["new", "open", "save"].includes(op)) return run(op, a);
  if (scene.backup) return error("Stop playback first");
  try {
    if (
      op !== "save" &&
      dirty &&
      dialog.showMessageBoxSync(win, {
        message: t("Discard unsaved changes?"),
        buttons: [t("Cancel"), t("Discard")],
        defaultId: 0, cancelId: 0,
      }) !== 1
    )
      return;
    if (op === "new") {
      const next=new Project(core,undefined,platformerTemplate); leaveChat();studio.close(); documentGeneration++;studio=next;scene=studio.active;
      revision++;
      file = "";chatFile="";
      dirty = false;
      return true;
    }
    const filters = [{ name: t("Tersivo project"), extensions: ["tersivo"] }];
    if (op === "open") {
      const f = dialog.showOpenDialogSync(win, { title:t("Open project"), buttonLabel:t("Open"), filters })?.[0];
      if (!f) return;
      if (fs.statSync(f).size > 160000000)
        throw Error("Project exceeds 160 MB");
      const project = JSON.parse(fs.readFileSync(f, "utf8"));
      const next=new Project(core,project,platformerTemplate);
      leaveChat();studio.close();documentGeneration++;studio=next;scene=studio.active;
      revision++;
      file = f;chatFile=project.version===3&&project.id===studio.doc.id?f:"";
    } else {
      const f =
        file ||
        dialog.showSaveDialogSync(win, {
          filters,
          title:t("Save project"), buttonLabel:t("Save"),
          defaultPath: "Studio.tersivo",
        });
      if (!f) return;
      saveProjectDocument(f, studio.serialize());
      if(!chatFile)try{book?.saved(studio.doc.id,f);chatFile=f;}catch{error("Project saved, but chat history is still temporary. Save again to retry.");}
      file = f;
    }
    dirty = false;
    return true;
  } catch (e) {
    error(e);
    return {error:"Project file operation failed."};
  }
}
app.setAppUserModelId("io.github.rem1xzov.tersivo");
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(async () => {
    setLanguage(detectLanguage(app.getLocale()));
    syncNativeMenu();
    await initialize();
    const factory = (
      await import(pathToFileURL(path.join(__dirname, "esengine.mjs")).href)
    ).default;
    core = await factory({
      wasmBinary: fs.readFileSync(path.join(__dirname, "esengine.wasm")),
    });
    studio = new Project(core,undefined,platformerTemplate); scene=studio.active;
    if (["linux","win32"].includes(process.platform)) {
      // AppImage mount paths are ephemeral. Refresh the bridge at its stable profile path.
      try {
        installPluginBridge(path.join(app.isPackaged ? process.resourcesPath : __dirname, "mcp.js"));
      } catch (e) {
        error("Could not refresh the local MCP bridge: " + e.message);
      }
    }

    const updateMode = !app.isPackaged
      ? "off"
      : process.platform === "win32"
        ? "native"
        : process.platform === "linux"
          ? "manual"
          : "off";
    updates = createUpdates({
      mode: updateMode,
      version: app.getVersion(),
      backend: updateMode === "native" ? autoUpdater : undefined,
      openRelease: (url) => shell.openExternal(url),
      editRevision: () => revision,
      blocked: () => (dirty ? "dirty" : scene.backup ? "playing" : null),
    });
    win = new BrowserWindow({
      icon: path.join(__dirname, "tersivo.ico"),
      width: 1420,
      height: 920,
      minWidth: 940,
      minHeight: 600,
      autoHideMenuBar: true,
      webPreferences: { ...windowPolicy, preload: path.join(__dirname, "../preload.js") },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.loadFile(editorFile);
    win.on("closed", () => app.quit());
    let last = performance.now();
    setInterval(() => {
      let now = performance.now();
      try {
        const activeGame=studio.active.game;
        const probe=runtimeProfiler.bind(studio.scene,activeGame);
        if(activeGame)activeGame.profiler=probe;
        if(studio.tick(Math.min(0.1, (now - last) / 1000))){scene=studio.active;revision++;}
      } catch (e) {
        error(e);
        studio.stop();scene=studio.active;revision++;
      }
      last = now;
    }, 16);
    const token = randomUUID();
    const server = http.createServer((req, res) => {
      if (
        req.headers.authorization !== "Bearer " + token ||
        req.headers.origin ||
        req.method !== "POST"
      )
        return res.writeHead(403).end();
      let body = "";
      req.on("data", (d) => {
        body += d;
        if (body.length > 32768) req.destroy();
      });
      req.on("end", () => {
        try {
          const { op, a, peer, peerVersion, peerSession } = JSON.parse(body);
          const origin={version:peerVersion, session:peerSession};
          if (op === "mcp_handshake") {
            mcpEvidence.observe(peer,undefined,origin);
            return res.end(JSON.stringify({ok:true}));
          }
          // Verify against the same registry advertised by the stdio bridge.
          // Editor-only IPC operations must never be reached via the local HTTP port.
          const parsed = publicToolSchema(op).safeParse(a ?? {});
          if(!parsed.success) return res.end(JSON.stringify({error:"Invalid MCP tool input."}));
          const checked=parsed.data;
          let result;
          if(op==="team_brief" || op==="team_contribute"){
            try{result=collaborators.remote(op,checked,peerSession,peer);}catch(e){result={error:e instanceof Error?e.message:"External team request failed."};}
          } else if((collaborators.active()||nativeAgentBusy())&&!teamReadOnlyTool(op)){
            result={error:"External edits are paused while a team is active."};
          } else result=op==="project_file"?requestFile(checked):op==="project_edit"&&checked?.op!=="switchScene"?run("external_project_edit",checked):run(op,checked);
          // Count completed editor reads separately from attempts, self-checks
          // and client-side tools/list. Do not retain request or result contents.
          if(typeof op==="string")mcpEvidence.observe(peer,op,{...origin,ok:!result?.error&&result?.ok!==false,
            proofName:op==="scene_query"&&a?.limit===1&&Object.keys(a).length===2?a.name:undefined,
            readRevision:op==="scene_query"&&Array.isArray(result?.objects)?result.revision:undefined});
          lastMcp=Date.now();res.end(JSON.stringify(result));
        } catch {
          res.writeHead(400).end();
        }
      });
    });
    if (process.platform === "linux")
      fs.mkdirSync(path.dirname(sessionFile()), {
        recursive: true,
        mode: 0o700,
      });
    server.listen(0, "127.0.0.1", () =>
      fs.writeFileSync(
        process.platform === "linux"
          ? sessionFile()
          : path.join(app.getPath("userData"), "session.json"),
        JSON.stringify({ token, port: server.address().port }),
        { mode: 0o600 },
      ),
    );
    if (updateMode !== "off") {
      const check = () => {
        void updates.check(false);
      };
      const startup = setTimeout(check, 5000);
      const periodic = setInterval(check, 6 * 3600000);
      app.once("before-quit", () => {
        void updates.act("defer");
        clearTimeout(startup);
        clearInterval(periodic);
      });
    }
  });
