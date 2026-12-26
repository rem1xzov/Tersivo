const terminal = value => value === "win" || value === "lose";

// Called only on freshly parsed proposals. A repeated event or another
// segment-specific observation is not equivalent to a frozen result/score.
export function prepareTerminalTest(test) {
  const index = test.steps.findIndex(s => terminal(s.expect?.result));
  if (index < 0) return;
  const end = test.steps[index].expect;
  if (test.expect?.result && test.expect.result !== end.result)
    throw Error("The final result contradicts a terminal checkpoint. Use separate playtests.");
  const tail = test.steps.slice(index + 1);
  if (!tail.length) return;
  const redundant = Object.keys(end).every(k => k === "result" || k === "minScore") &&
    tail.every(s => s.keys?.length === 0 && JSON.stringify(s.expect) === JSON.stringify(end));
  if (!redundant)
    throw Error("A required step follows a terminal checkpoint. Use separate playtests.");
  test.steps.length = index + 1;
}

// Keep every movement check intact. A wrong outcome, failed score, blocked
// route or missing player still needs the normal gameplay diagnostics.
export function terminalIssue(test,report) {
  if (!report.complete || !terminal(report.result) || report.passed !== false) return;
  const failed = Object.keys(report.checks).filter(k => report.checks[k] === false);
  if (failed.length !== 1) return;
  const last = report.trace?.at(-1);
  if (!last || last.route?.status !== "game_ended" || failed[0] !== "step"+last.step+".reached") return;
  const step = test.steps[last.step-1];
  if (!step?.moveTo || (step.expect?.result ?? test.expect?.result) !== report.result) return;
  return {
    code:"terminal_before_waypoint", step:last.step,
    distance:last.route.distance, tolerance:last.route.tolerance,
    message:"The expected ending occurred before the waypoint. The path check failed. Use movement keys for a contact goal or specify a reachable waypoint.",
  };
}
