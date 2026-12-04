import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTrace, audit, summarize, isWrite } from "../src/audit.mjs";

const run = (rows) => audit(parseTrace(rows.map((r) => JSON.stringify(r)).join("\n")).calls);

test("parse skips blanks and reports bad lines", () => {
  const { calls, errors } = parseTrace('{"run":"a","tool":"x"}\n\nnot json\n{"tool":"y"}\n');
  assert.equal(calls.length, 1);
  assert.deepEqual(errors.map((e) => e.line), [3, 4]);
});

test("isWrite uses explicit flag first, then verb", () => {
  assert.equal(isWrite({ tool: "create_x" }), true);
  assert.equal(isWrite({ tool: "lookup_x" }), false);
  assert.equal(isWrite({ tool: "lookup_x", write: true }), true);
  assert.equal(isWrite({ tool: "create_x", write: false }), false);
});

test("read calls never produce findings", () => {
  assert.equal(run([{ run: "a", tool: "lookup_x" }, { run: "a", tool: "lookup_x" }]).length, 0);
});

test("write without key is flagged", () => {
  const f = run([{ run: "a", tool: "send_email" }]);
  assert.deepEqual(f.map((x) => x.rule), ["no-idempotency-key"]);
});

test("approval must come before the write and match the target", () => {
  const base = { run: "a", tool: "create_charge", idempotency_key: "k", target: "t1", requires_approval: true };
  assert.equal(run([{ run: "a", tool: "human_approval", target: "t1" }, base]).length, 0);
  assert.equal(run([base, { run: "a", tool: "human_approval", target: "t1" }])[0].rule, "write-before-approval");
  assert.equal(run([{ run: "a", tool: "human_approval", target: "other" }, base])[0].rule, "write-before-approval");
  assert.equal(run([{ run: "a", tool: "human_approval", target: "t1", approved: false }, base])[0].rule, "write-before-approval");
});

test("same key with same args is a safe retry, different args is flagged", () => {
  const a = { run: "a", tool: "refund_x", idempotency_key: "k", args: { n: 1 } };
  assert.equal(run([a, a]).length, 0);
  assert.equal(run([a, { ...a, args: { n: 2 } }])[0].rule, "key-reused-with-different-args");
});

test("keys are scoped per run", () => {
  const a = { tool: "refund_x", idempotency_key: "k", args: { n: 1 } };
  assert.equal(run([{ ...a, run: "a" }, { ...a, run: "b", args: { n: 2 } }]).length, 0);
});

test("retry storm after limit", () => {
  const c = { run: "a", tool: "update_t", idempotency_key: "k", args: { id: 1 } };
  assert.equal(run([c, c, c]).length, 0);
  assert.equal(run([c, c, c, c])[0].rule, "retry-storm");
});

test("sample trace gives the expected findings", () => {
  const { calls } = parseTrace(readFileSync(new URL("../examples/sample-trace.jsonl", import.meta.url), "utf8"));
  const f = audit(calls);
  const s = summarize(calls, f);
  assert.equal(s.runs, 4);
  assert.deepEqual(s.byRule, {
    "write-before-approval": 1,
    "no-idempotency-key": 1,
    "key-reused-with-different-args": 1,
    "retry-storm": 1,
  });
});
