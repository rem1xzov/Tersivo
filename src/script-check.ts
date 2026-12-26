import ts from "typescript";
import es5 from "typescript/lib/lib.es5.d.ts";
import core from "typescript/lib/lib.es2015.core.d.ts";
import collection from "typescript/lib/lib.es2015.collection.d.ts";
import iterator from "typescript/lib/lib.es2015.iterable.d.ts";
import symbol from "typescript/lib/lib.es2015.symbol.d.ts";
import symbolKnown from "typescript/lib/lib.es2015.symbol.wellknown.d.ts";
import arrayIncludes from "typescript/lib/lib.es2016.array.include.d.ts";
import decorators from "typescript/lib/lib.decorators.d.ts";
import legacyDecorators from "typescript/lib/lib.decorators.legacy.d.ts";
import {compile} from "./compile";
import {Game} from "./simulation";

// TypeScript's actual compiler reads only these fixed library strings and the
// current body, via a virtual compiler host. Never resolve project imports,
// triple-slash file references, filesystem paths, plugins, or declarations.
const libraries:Record<string,string>={"lib.es5.d.ts":es5,"lib.es2015.core.d.ts":core,"lib.es2015.collection.d.ts":collection,"lib.es2015.iterable.d.ts":iterator,"lib.es2015.symbol.d.ts":symbol,"lib.es2015.symbol.wellknown.d.ts":symbolKnown,"lib.es2016.array.include.d.ts":arrayIncludes,"lib.decorators.d.ts":decorators,"lib.decorators.legacy.d.ts":legacyDecorators};
const dts=`type Vec3 = [number, number, number];
type Scalar = number | string | boolean | null;
interface ScriptObject {readonly id:number;readonly name:string;readonly kind:string;readonly parent:number|null;readonly role:string; readonly p:Readonly<Vec3>;readonly r:Readonly<Vec3>;readonly s:Readonly<Vec3>;readonly world:Readonly<Vec3>}
interface ScriptGame {
 readonly hp:number;readonly maxHp:number;readonly inventory:Readonly<Record<string,number>>;readonly playerId:number|null;
 readonly events:ReadonlyArray<{readonly seq:number;readonly type:string;readonly id:number;readonly detail?:string}>;readonly spawned:ReadonlyArray<number>;readonly time:number;
 readonly messages:ReadonlyArray<{readonly from:number;readonly key:string;readonly value:Scalar}>;readonly state:Record<string,unknown>;
 tagged(tag:string):readonly number[];sendTag(tag:string,key:string,value?:Scalar):void;
 pressed(key:string):boolean;object(id:number):ScriptObject|null;distance(id:number):number|null;
 damage(amount:number):void;heal(amount:number):void;give(key:string,amount?:number):void;take(key:string,amount?:number):void;
 emit(key:string):void;finish(result:"win"|"lose"):void;spawn(kind:"Cube"|"Sphere",name:string,position:Vec3):void;remove(id:number):void;
 send(id:number,key:string,value?:Scalar):void;broadcast(key:string,value?:Scalar):void;
 setPosition(id:number,p:Vec3):void;setRotation(id:number,r:Vec3):void;setScale(id:number,s:Vec3):void;
}
`;
const head="function update(self:{id:number;p:Vec3;r:Vec3;s:Vec3},dt:number,time:number,keys:string[],game:ScriptGame){\n";
export type DraftDiagnostic={stage:"compile"|"type"|"runtime";message:string;line?:number;column?:number;code?:number};
export function typeScriptDiagnostics(source:string):DraftDiagnostic[] {
  const files=new Map(Object.entries({...libraries,"api.d.ts":dts,"body.ts":head+source+"\n}"}));
  const options:ts.CompilerOptions={target:ts.ScriptTarget.ES2016,lib:Object.keys(libraries),noEmit:true,noResolve:true,types:[],strict:true,skipLibCheck:true};
  const host:ts.CompilerHost={getSourceFile:(f,l)=>files.has(f)?ts.createSourceFile(f,files.get(f)!,l,true):undefined,
    getDefaultLibFileName:()=>"lib.es5.d.ts",getDefaultLibLocation:()=>"",writeFile:()=>{},getCurrentDirectory:()=>"",getDirectories:()=>[],
    fileExists:f=>files.has(f),readFile:f=>files.get(f),getCanonicalFileName:f=>f,useCaseSensitiveFileNames:()=>true,getNewLine:()=>"\n",resolveModuleNames:n=>n.map(()=>undefined),resolveTypeReferenceDirectives:n=>n.map(()=>undefined)};
  const program=ts.createProgram([...files.keys()],options,host),body=program.getSourceFile("body.ts")!;
  return [...program.getSyntacticDiagnostics(body),...program.getSemanticDiagnostics(body)].slice(0,8).map(d=>{
    const pos=d.start===undefined?null:body.getLineAndCharacterOfPosition(d.start);
    return {stage:"type",code:d.code,message:ts.flattenDiagnosticMessageText(d.messageText," ").slice(0,240),...(pos?{line:Math.max(1,pos.line),column:pos.character+1}:{})};
  });
}
export function validateScriptDraft(rows:any[],id:number,source:unknown) {
  const row=rows.find(o=>o.id===id);
  if(!row)throw Error("Select an object");
  if(typeof source!=="string"||source.length>8000)throw Error("Script limit is 8000 characters");
  if(!source.trim())return {ok:true,diagnostics:[],checkedFrames:0};
  let code:any[], diagnostics:DraftDiagnostic[]=[];
  const trialRows=structuredClone(rows);const target=trialRows.find(o=>o.id===id);target.script=source;
  // Preserve other scripted objects for ID queries and messages, but execute ONLY
  // the proposed body during the isolated trial. Never run unrelated project code.
  try {code=compile([target]);}
  catch(e){return {ok:false,error:String(e.message).slice(0,240),diagnostics:[{stage:"compile",message:String(e.message).slice(0,240)}]};}
  diagnostics=typeScriptDiagnostics(source);
  let trial:Game|undefined;
  try {trial=new Game(trialRows,code!);trial.step(0.016);}
  catch(e){const message=String(e.message).slice(0,240);return {ok:false,error:message,diagnostics:[...diagnostics,{stage:"runtime",message}]};}
  finally {trial?.close();}
  return {ok:true,diagnostics,checkedFrames:1};
}
