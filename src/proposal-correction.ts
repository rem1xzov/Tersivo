import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { scenarioTests, singleStagePlan } from "./autonomous-plan";
import {lockActionFields,actionFieldHint,actionFieldsPreserved} from "./action-field-correction";
import {prepareFieldPatch,fieldPatchHint,applyFieldPatch,fullReplyMatchesPatch} from "./action-field-patch";
import { inputStep, playExpectation } from "./playtest-spec";

// An incomplete *schema*, not an incomplete provider turn. Only retain one
// independently valid section of a single-stage proposal with an exact envelope.
// The reassembled candidate still passes parseProposal, native preflight and Review.
type SectionCorrection = {
  replace: "actions" | "test";
  retained: unknown;
  suite?: boolean;
  message: string;
  hint: object;
  preserved?: any;
  locked?: LockedField[];
  patch?: ReturnType<typeof prepareFieldPatch>;
  actionFields?: ReturnType<typeof lockActionFields>;
};
// Null is a hole, not a default: a replacement must still supply the field,
// and the complete test must subsequently satisfy the unmodified schema.
type LockedField = { path: (string | number)[]; value: unknown };
// If a whole nested field is already valid, pin even its *absent* options:
// e.g. adding moveTo.run=true would change the approved input behavior.
function knownFields(
  raw: any,
  schema: z.ZodObject<any>,
  path: (string | number)[],
  locked: LockedField[],
) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return Object.fromEntries(
    Object.entries(schema.shape)
      .filter(([k]) => Object.hasOwn(raw, k))
      .map(([k, wrapped]) => {
        const field =
          wrapped instanceof z.ZodOptional ? wrapped.unwrap() : wrapped;
        const valid = (field as z.ZodType).safeParse(raw[k]);
        if (valid.success) {
          if (valid.data && typeof valid.data === "object")
            locked.push({ path: [...path, k], value: raw[k] });
          return [k, valid.data];
        }
        // A vector or key combination can itself be partly valid. Do not lose
        // measured coordinates or already specified keys while correcting a slot.
        if (
          (field instanceof z.ZodTuple || field instanceof z.ZodArray) &&
          Array.isArray(raw[k]) &&
          raw[k].length > 0 &&
          raw[k].length <= 16
        ) {
          const elements =
            field instanceof z.ZodTuple ? field.def.items : undefined;
          if (!elements || elements.length === raw[k].length)
            return [
              k,
              raw[k].map((v, i) => {
                const item = elements
                  ? elements[i]
                  : (field as z.ZodArray).element;
                const part = (item as z.ZodType).safeParse(v);
                return part.success ? part.data : null;
              }),
            ];
        }
        if (field instanceof z.ZodObject)
          return [k, knownFields(raw[k], field, [...path, k], locked)];
        return [k, null];
      }),
  );
}
function preservedTest(raw: any, locked: LockedField[]) {
  const shape: any = {};
  if (!raw || typeof raw !== "object") return shape;
  if (Object.hasOwn(raw, "expect"))
    shape.expect = knownFields(raw.expect, playExpectation, ["expect"], locked);
  if (Object.hasOwn(raw, "steps")) {
    if (!Array.isArray(raw.steps) || !raw.steps.length || raw.steps.length > 12)
      return;
    shape.steps = raw.steps.map((s, index) => {
      if (s && Object.hasOwn(s, "moveTo") && Object.hasOwn(s, "keys"))
        return false;
      return knownFields(
        s,
        inputStep.options[s && Object.hasOwn(s, "moveTo") ? 1 : 0],
        ["steps", index],
        locked,
      );
    });
    if (shape.steps.includes(false)) return;
  }
  return shape;
}
function preserves(expected: any, candidate: any): boolean {
  if (expected === null) return true;
  if (Array.isArray(expected))
    return (
      Array.isArray(candidate) &&
      expected.length === candidate.length &&
      expected.every((e, i) => preserves(e, candidate[i]))
    );
  if (expected && typeof expected === "object")
    return (
      !!candidate &&
      typeof candidate === "object" &&
      Object.keys(expected).every(
        (k) =>
          Object.hasOwn(candidate, k) && preserves(expected[k], candidate[k]),
      )
    );
  return isDeepStrictEqual(expected, candidate);
}
export function sectionCorrection(raw: any, structuralFailure = false): SectionCorrection | undefined {
  const { message, actions, test } = singleStagePlan.shape;
  // Preserve the complete independent suite locally on an invalid edit batch.
  // A full retry remains valid only if it echoes the unchanged suite. No
  // stage boundaries, mixed envelopes or incomplete tests are reconstructed.
  if (raw && typeof raw === "object" && !Array.isArray(raw) &&
      Object.keys(raw).length === 3 &&
      ["message","actions","tests"].every(k => Object.hasOwn(raw,k)) &&
      message.safeParse(raw.message).success && scenarioTests.safeParse(raw.tests).success &&
      (structuralFailure || !actions.safeParse(raw.actions).success)) {
    return {
      replace:"actions", suite:true, retained:structuredClone(raw.tests),
      message:raw.message, hint:{replace:"actions", retainedScenarios:true},
    };
  }
  if (
    !raw ||
    typeof raw !== "object" ||
    Object.keys(raw).length !== 3 ||
    !["message", "actions", "test"].every((k) => Object.hasOwn(raw, k)) ||
    !message.safeParse(raw.message).success
  )
    return;
  const goodActions = actions.safeParse(raw.actions),
    goodTest = test.safeParse(raw.test);
  if (goodActions.success === goodTest.success) return;
  if (goodTest.success) {
    const actionFields=lockActionFields(raw.actions);
    const patch=actionFields && prepareFieldPatch(raw.actions,actionFields);
    // A malformed operation or macro cannot be safely pinned field by field.
    // Keep an independently valid test anyway and require Review of all corrected edits.
    return {
      replace: "actions",
      retained: structuredClone(raw.test),
      message: raw.message,
      actionFields,patch,
      hint: { replace: "actions", fixedTest: goodTest.data, ...(patch?{patchSlots:fieldPatchHint(patch)}:actionFields?{actionFields:actionFieldHint(actionFields)}:{}) },
    };
  }
  if (!goodActions.success) return;
  const locked: LockedField[] = [];
  const preserved = preservedTest(raw.test, locked);
  if (!preserved) return;
  // The provider is stateless: give it the authored targets, never replay script
  // bodies, asset data, arbitrary provider fields or the prior response.
  const brief = goodActions.data
    .slice(0, 12)
    .map((a) =>
      Object.fromEntries(
        ["op", "id", "kind", "key", "name", "role", "p"]
          .filter((k) => Object.hasOwn(a, k))
          .map((k) => [k, a[k]]),
      ),
    );
  return {
    replace: "test",
    retained: structuredClone(raw.actions),
    message: raw.message,
    preserved,
    locked,
    hint: {
      replace: "test",
      preserve: preserved,
      authoredTargets: brief,
      omittedActions: goodActions.data.length - brief.length,
    },
  };
}
export function completeSection(c: SectionCorrection, reply: any) {
  if (c.patch && reply && typeof reply==="object" && !Array.isArray(reply) &&
      Object.keys(reply).length===1 && Object.hasOwn(reply,"patch"))
    reply={actions:applyFieldPatch(c.patch,reply.patch)};
  else if (c.patch && reply && Object.hasOwn(reply,"actions") && !fullReplyMatchesPatch(c.patch,reply.actions))
    throw Error("The full correction changed fields outside the permitted patch slots.");
  const fixed = c.replace === "test" ? "actions" : c.suite ? "tests" : "test";
  if (
    !reply ||
    typeof reply !== "object" ||
    Array.isArray(reply) ||
    !Object.hasOwn(reply, c.replace) ||
    Object.keys(reply).some(
      (k) => k !== "message" && k !== c.replace && k !== fixed,
    ) ||
    (Object.hasOwn(reply, fixed) &&
      !isDeepStrictEqual(reply[fixed], c.retained)) ||
    (c.actionFields && !actionFieldsPreserved(c.actionFields,reply.actions)) ||
    (c.preserved && !preserves(c.preserved, reply.test)) ||
    c.locked?.some(
      ({ path, value }) =>
        !isDeepStrictEqual(
          value,
          path.reduce((node, k) => node?.[k], reply.test),
        ),
    )
  )
    throw Error(
      "Return only the requested correction; do not change the retained part of the plan.",
    );
  return {
    message: Object.hasOwn(reply, "message") ? reply.message : c.message,
    [fixed]: c.retained,
    [c.replace]: reply[c.replace],
  };
}
