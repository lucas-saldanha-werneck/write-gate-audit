#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseTrace, audit, summarize } from "./audit.mjs";

const file = process.argv[2];
if (!file) {
  console.error("uso: node src/cli.mjs <trace.jsonl>");
  process.exit(2);
}
const { calls, errors } = parseTrace(readFileSync(file, "utf8"));
const findings = audit(calls);
const s = summarize(calls, findings);
console.log(`${s.runs} execuções, ${s.calls} chamadas, ${s.writes} escritas, ${s.findings} achados`);
for (const f of findings) console.log(`[${f.rule}] run=${f.run} linha=${f.line} ${f.tool}: ${f.msg}`);
for (const e of errors) console.log(`[entrada-invalida] linha=${e.line}: ${e.error}`);
process.exit(findings.length || errors.length ? 1 : 0);
