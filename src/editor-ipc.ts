// Desktop renderer capabilities only. The local MCP server and native menu
// dispatch through their own entry points, never through this bridge.
const operations = new Set(
  `
new open save export import importAudio validateScript asset assets studioAsset
viewState state errors collisions report uiLanguage updater connect mcp mcpEvidence
mcpVerificationPrompt mcpTeam input characterLook gameUIInput play stop
create set delete undo redo apply_batch scene_query history_query playtest
selectionUpdate selectionSet project_state project_edit project_graph project_propose campaign_playtest
projectReview projectDecision projectLocal projectRollback projectRedo projectAgentPlan
ask apply dismissPlan cancelAgentTurn agentActivity chatState chatNew chatSelect chatDelete
autoPlan autoApprove autoStop autoStatus profilesInit profilesState profileSelect
profileTeam profileSave profileForget profileDelete profileKeyStatus key
profilerStart profilerStop profilerFrames runtime_profile
`
    .trim()
    .split(/\s+/),
);
export const windowPolicy = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
  webviewTag: false,
};
export function allowsEditorCall(
  event,
  contents,
  url: string,
  operation: unknown,
) {
  return (
    !!contents &&
    !contents.isDestroyed() &&
    event?.sender === contents &&
    !!event.senderFrame &&
    event.senderFrame === contents.mainFrame &&
    event.senderFrame.url === url &&
    typeof operation === "string" &&
    operations.has(operation)
  );
}
