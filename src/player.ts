import {bindCharacterLook} from "./character-look";
import {positionCharacterCamera} from "./character3d";
import { initLocale, t, diagnostic } from "./i18n";
import {GameUiSession} from "./game-ui";
import {mountGameUI} from "./game-ui-render";
import {SceneFeedback} from "./scene-feedback";
import * as T from "three";
import { Game, initialize, hud } from "./simulation";
import { makeNode, disposeNode, stepModel } from "./visuals";
import { sizeCamera2D, stepSprite } from "./render2d";
import { bindTouch, mobileInput } from "./touch-player";
import { createCampaignUI } from "./campaign-ui";
const data = JSON.parse(document.getElementById("data")!.textContent!),
  label = document.getElementById("hud")!;
initLocale();
document.title = data.title === "Tersivo Game" ? t(data.title) : data.title;
label.textContent = t("Loading…");
globalThis.call = async (op, id) => {
  if (op === "asset") return data.assets[id].data;
  label.textContent = diagnostic(id);
};
async function start() {
  await initialize();
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.05, 500),
    touchDevice = mobileInput(),
    renderer = new T.WebGLRenderer({ antialias: !touchDevice, powerPreference: touchDevice ? "low-power" : "default" });
  renderer.shadowMap.enabled = !touchDevice;
  const feedback = new SceneFeedback(world);
  const wantsSound = data.levels.some(l => l.rows.some(o => o.feedback?.sound && o.feedback.sound !== "none"));
  const unlock = () => { if (wantsSound) feedback.unlock(); };
  if (wantsSound) {
    window.addEventListener("pointerdown",unlock,{once:true});
    window.addEventListener("keydown",unlock,{once:true});
  }
  world.background = new T.Color(0x353c47);
  world.add(new T.HemisphereLight(0xfffaff, 0xb0c4ef, 1.35));
  document.body.append(renderer.domElement);
  camera.position.set(5, 4, 6);
  camera.lookAt(0, 0.6, 0);
  const levels = new Map(data.levels.map((l) => [l.id, l])),
    nodes = new Map();
  let active: any = camera,
    level: any,
    eventRows:any[] = [],
    game: Game | null = null,
    last = performance.now();
  const uiSession=new GameUiSession();
  const overlay=mountGameUI(document.body,cmd=>{if(game&&!ui.paused)uiSession.dispatch(data.ui||[],cmd,game);});
  const follow=camera.clone();
  bindCharacterLook(renderer.domElement,()=>!!game?.character && !ui.paused && !uiSession.menu,(dx,dy)=>game?.character?.look(dx,dy));
  const touch=bindTouch(()=>game && !ui.paused && !uiSession.menu ? game.keys : undefined,()=>{ if(game && !ui.paused && !uiSession.menu)enter(level.id); });
  function resize() {
    if(touchDevice)renderer.setPixelRatio(Math.min(1,1280/Math.max(1,innerWidth,innerHeight)));
    renderer.setSize(innerWidth, innerHeight);
    const aspect = innerWidth / Math.max(1, innerHeight);
    if (!sizeCamera2D(active, aspect)) {
      active.aspect = aspect;
      active.updateProjectionMatrix();
    }
  }
  function unload(keepSound=false) {
    uiSession.reset();
    feedback.reset(!keepSound);
    touch?.reset();
    game?.close();
    game = null;
    for (const n of nodes.values()) disposeNode(n);
    nodes.clear();
    active = camera;
  }
  function enter(id: string) {
    unload(true);
    level = levels.get(id);
    game = new Game(structuredClone(level.rows), level.code);
    eventRows=game.rows.filter(o=>o.feedback);
    let two: any = null;
    for (const o of level.rows) {
      const n = makeNode(o);
      n.userData.editorId = o.id;
      nodes.set(o.id, n);
    }
    for (const o of level.rows) {
      const n = nodes.get(o.id);
      (nodes.get(o.parent) || world).add(n);
      if (n.isCamera) {
        active = n;
        if (o.camera2d) two = n;
      }
    }
    if (two) active = two;
    resize();
    ui.setLevel(level);
    last = performance.now();
  }
  const ui = createCampaignUI(data, enter, () => {
    game?.keys.clear();
    last = performance.now();
  });
  window.onresize = resize;
  resize();
  if (data.menu) {
    ui.show(false);
    label.textContent = "";
  } else enter(data.start);
  window.onkeydown = (e) => {
    if (game && uiSession.menu) {
      if (e.code==="Escape" && !e.repeat) {e.preventDefault();uiSession.dispatch(data.ui||[],{dismiss:true},game);}
      return;
    }
    if (e.code === "Escape" && game && (data.menu || data.levels.length > 1)) {
      if (e.repeat) return;
      if (ui.paused) {
        ui.hide();
        last = performance.now();
      } else {
        game.keys.clear();
        ui.show(true);
      }
      return;
    }
    if (
      !game ||
      ui.paused ||
      (e.target instanceof HTMLButtonElement &&
        (e.code === "Space" || e.code === "Enter"))
    )
      return;
    if (e.code === "KeyR" && !e.repeat) enter(level.id);
    else game.keys.add(e.code);
  };
  window.onkeyup = (e) => game?.keys.delete(e.code);
  window.onblur = () => game?.keys.clear();
  function draw(now: number) {
    try {
      if(document.hidden){last=now;requestAnimationFrame(draw);return;}
      touch?.sync(!!game?.planar,!!game && !ui.paused && !uiSession.menu,!!game?.character,!!game?.player?.rpg);
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      if (game && !ui.paused) {
        uiSession.step(game,()=>{if(touch)touch.step(()=>game!.step(dt));else game!.step(dt);});
        feedback.mute(ui.muted);if(eventRows.length)feedback.sample(eventRows,game.hidden,game.result);feedback.step(dt);
        if (game.result === "You win" && level.next) enter(level.next);
        for(const id of game.rpg?.despawned??[]){
          const node=nodes.get(id);if(node){disposeNode(node);nodes.delete(id);}
        }
        for (const o of game.rows) {
          let n = nodes.get(o.id);
          if(!n){n=makeNode(o);n.userData.editorId=o.id;nodes.set(o.id,n);world.add(n);}
          n.visible = !game.hidden.has(o.id);
          n.position.fromArray(o.p);
          n.rotation.set(...o.r.map(T.MathUtils.degToRad), "YXZ");
          n.scale.fromArray(o.s);
          if(o.kind==="Model") stepModel(n,game.time,game.character && o.id===game.player.id?game.character.motion:undefined);
          if (o.sprite2d) stepSprite(n, o.sprite2d, game.time);
        }
        const gameStatus=game.status();
        overlay.render(data.ui||[],gameStatus,true,uiSession.menu);
        label.textContent =
          (data.levels.length > 1 ? level.name + "   ·   " : "") +
          hud({...gameStatus,player:touchDevice?null:game.player?.id}, t) +
          "     " +
          t(touchDevice ? "Use the arrows and Jump" : "R · Restart");
        let drawCamera=active;
        if(game.character){
          if(follow.aspect!==active.aspect){follow.aspect=active.aspect;follow.updateProjectionMatrix();}
          const character=game.character.status();
          positionCharacterCamera(follow,game.player,character);
          const avatar=nodes.get(game.player.id);
          if(character.view==="first" && avatar)avatar.visible=false;
          drawCamera=follow;
        }
        renderer.render(world, drawCamera);
      } else overlay.render([],null,false);
      requestAnimationFrame(draw);
    } catch (e) {
      label.textContent = diagnostic(e);
      unload();
      feedback.close();
      overlay.close();
      ui.close();
    }
  }
  requestAnimationFrame(draw);
}
start().catch((e) => (label.textContent = diagnostic(e)));
