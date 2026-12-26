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
  const targetIds = rows
    .filter((o) =>
      wants.some(
        (e) =>
          (e.objectAt?.name !== undefined && o.name === e.objectAt.name) ||
          (e.completedQuest !== undefined &&
            o.rpg?.chain?.id === e.completedQuest) ||
          (e.item !== undefined && o.rpg?.key === e.item.key),
      ),
    )
    .map((o) => o.id);
  return [
    report?.diagnostic?.objectId,
    ...(report?.trace?.flatMap((seg) =>
      seg.route && seg.route.status !== "reached"
        ? (seg.route.contactIds ?? [])
        : [],
    ) ?? []),
    ...wants.flatMap((e) => [e.objectAt?.id, e.dialogue?.id]),
    ...targetIds,
    report?.player?.id,
    ...(report?.rpg?.events?.map((e) => e.id) ?? []),
  ].filter(Number.isSafeInteger);
}
