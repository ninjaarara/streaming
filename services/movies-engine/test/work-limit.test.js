import test from "node:test";
import assert from "node:assert/strict";
import { createWorkLimit } from "../src/core/work-limit.js";

test("limits active work and rejects a full queue", async () => {
  const run = createWorkLimit(1, 1);
  let release;
  const first = run(() => new Promise(resolve => { release = resolve; }));
  const second = run(async () => "second");
  await assert.rejects(run(async () => "third"), { code: "WORK_BUSY" });
  release("first");
  assert.deepEqual(await Promise.all([first, second]), ["first", "second"]);
  assert.equal(await run(async () => "available"), "available");
});

test("releases capacity after a failure", async () => {
  const run = createWorkLimit(1, 0);
  await assert.rejects(run(async () => { throw new Error("failed"); }));
  assert.equal(await run(async () => "ok"), "ok");
});
