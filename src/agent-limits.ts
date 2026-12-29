export const LIMITS = Object.freeze({
  calls: 5, // physical requests, including at most two read-only lookups
  workCalls: 3,
  contextQueries: 2,
  actions: 25,
  stages: 3,
  frames: 240,
  outputPerCall: 1800,
  outputTotal: 9000,
  inputBytesPerCall: 24000,
  timeoutMs: 45000,
  reviewTimeoutMs: 600000,
  objects: 256,
});
