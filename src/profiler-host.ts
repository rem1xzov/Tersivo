import { RuntimeProfiler } from "./runtime-profiler";
import { freemem, totalmem } from "node:os";
import { memoryUsage } from "node:process";
export const runtimeProfiler = new RuntimeProfiler(
  () => performance.now(),
  () => {
    const m = memoryUsage();
    return {
      rssBytes: m.rss,
      heapUsedBytes: m.heapUsed,
      heapTotalBytes: m.heapTotal,
    };
  },
  () => ({ freeBytes: freemem(), totalBytes: totalmem() }),
);
