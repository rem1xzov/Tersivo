// Display state and the actual regression tests remain untouched. Only condense
// the provider's copy; never drop assertion failures, fixed tests or review scope.
export function focusedReport(report: any) {
  if (!report || !Array.isArray(report.trace) || report.trace.length <= 5)
    return report;
  const trace = report.trace;
  const retained = trace.filter(
    (t, i) =>
      i === 0 ||
      i >= trace.length - 2 ||
      (t.route && t.route.status !== "reached") ||
      Object.values(t.checks ?? {}).some((v) => v === false),
  );
  return {
    ...report,
    trace: retained,
    omittedTraceSteps: trace.length - retained.length,
  };
}
export function repairTargets(rows: any[], test: any, report: any) {
  const wants = [test.expect, ...test.steps.map((s) => s.expect)].filter(
    Boolean,
  );
  const targets = (goals: any[]) => rows
    .filter((o) =>
      goals.some(
        (e) =>
          (e.objectAt?.name !== undefined && o.name === e.objectAt.name) ||
          (e.completedQuest !== undefined &&
            o.rpg?.chain?.id === e.completedQuest) ||
          (e.item !== undefined && o.rpg?.key === e.item.key),
      ),
    )
    .map((o) => o.id);
  // A failed checkpoint stops the run. Later assertions may be skipped or
  // evaluated early, so prefer the actual failing segment over the final goal.
  function failedFields(expected, checks) {
    if (!expected) return [];
    const keys = Object.keys(expected).filter(k => checks?.[k] === false);
    return keys.length ? [Object.fromEntries(keys.map(k => [k,expected[k]]))] : [];
  }
  const goalIds = goals => [
    ...goals.flatMap(e => [e.objectAt?.id, e.dialogue?.id]),
    ...targets(goals),
  ];
  const failedSteps = (report?.trace ?? []).flatMap(seg =>
    failedFields(test.steps[seg.step - 1]?.expect,seg.checks));
  const failedFinal = failedFields(test.expect,report?.checks);
  return [...new Set([
    report?.diagnostic?.objectId,
    ...(report?.trace?.flatMap((seg) =>
      seg.route && seg.route.status !== "reached"
        ? (seg.route.contactIds ?? [])
        : [],
    ) ?? []),
    ...goalIds(failedSteps),
    ...goalIds(failedFinal),
    ...goalIds(wants),
    report?.player?.id,
    ...(report?.rpg?.events?.map((e) => e.id) ?? []),
  ].filter(Number.isSafeInteger))];
}
