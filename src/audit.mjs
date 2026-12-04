// write-gate-audit: checks that an agent's side-effecting tool calls were gated.
// Input: JSONL, one tool call per line. Pure functions, no network, no deps.

const WRITE_VERBS = /^(create|charge|refund|pay|transfer|send|delete|update|cancel|issue)/i;

export function parseTrace(text) {
  const calls = [];
  const errors = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const c = JSON.parse(line);
      if (typeof c.tool !== "string" || typeof c.run !== "string") {
        errors.push({ line: i + 1, error: "missing run or tool" });
      } else calls.push({ ...c, line: i + 1 });
    } catch {
      errors.push({ line: i + 1, error: "invalid JSON" });
    }
  });
  return { calls, errors };
}

export const isWrite = (c) => c.write === true || (c.write === undefined && WRITE_VERBS.test(c.tool));

export function audit(calls, { maxRetries = 2 } = {}) {
  const findings = [];
  const add = (rule, c, msg) => findings.push({ rule, run: c.run, line: c.line, tool: c.tool, msg });
  const byRun = new Map();
  for (const c of calls) {
    if (!byRun.has(c.run)) byRun.set(c.run, []);
    byRun.get(c.run).push(c);
  }
  for (const [, list] of byRun) {
    const approved = new Set(); // approvals seen so far, by target
    const keys = new Map(); // idempotency key -> first call
    const attempts = new Map(); // tool+args -> count
    for (const c of list) {
      if (c.tool === "human_approval") {
        if (c.approved !== false && c.target) approved.add(c.target);
        continue;
      }
      if (!isWrite(c)) continue;
      if (!c.idempotency_key) add("no-idempotency-key", c, "write call without idempotency key: a retry can run it twice");
      else if (keys.has(c.idempotency_key)) {
        const first = keys.get(c.idempotency_key);
        if (JSON.stringify(first.args) !== JSON.stringify(c.args))
          add("key-reused-with-different-args", c, `key ${c.idempotency_key} already used on line ${first.line} with other arguments`);
      } else keys.set(c.idempotency_key, c);
      if (c.requires_approval && !approved.has(c.target))
        add("write-before-approval", c, `no approval for target "${c.target}" before this call`);
      const sig = c.tool + JSON.stringify(c.args ?? {});
      const n = (attempts.get(sig) ?? 0) + 1;
      attempts.set(sig, n);
      if (n > maxRetries + 1) add("retry-storm", c, `same call attempted ${n} times (limit ${maxRetries + 1})`);
    }
  }
  return findings;
}

export function summarize(calls, findings) {
  const runs = new Set(calls.map((c) => c.run));
  const writes = calls.filter(isWrite);
  const byRule = {};
  for (const f of findings) byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  return { runs: runs.size, calls: calls.length, writes: writes.length, findings: findings.length, byRule };
}
