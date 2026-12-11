#!/usr/bin/env node
// Claude Code hooks that keep design guidance on while Claude works on UI.
//   taste-hook.mjs prompt  (UserPromptSubmit) — when a prompt is about UI, inject the project's design rules.
//   taste-hook.mjs post    (PostToolUse on Edit|Write|MultiEdit) — lint the edited file against git HEAD and
//                          tell Claude about anything that got worse, before it moves on.
// It never blocks and never fails the tool call: on any error it prints {} and exits 0.

import { readFileSync, existsSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { ratchet, loadConfig, atRevision, RULES } from "./taste-lint.mjs";

const OK = (obj = {}) => { process.stdout.write(JSON.stringify(obj)); process.exit(0); };
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

const UI_WORDS = /\b(ui|ux|design|redesign|landing|hero|page|screen|layout|css|style|styles|styling|button|card|modal|sheet|nav|navbar|animation|animate|motion|transition|hover|font|type|typography|colou?r|palette|spacing|responsive|mobile|polish|pretty|ugly|look|looks|feel|visual|component|section|copy|headline)\b/i;

function designRules() {
  const p = join(root, "docs/design/DESIGN.md");
  if (!existsSync(p)) return null;
  const md = readFileSync(p, "utf8");
  // the story (Overview) and the Do's and Don'ts are what an agent most often forgets
  const pick = (name, max) => {
    const m = md.match(new RegExp(`^## ${name}[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m"));
    if (!m) return "";
    return m[1].split("\n").filter((l) => l.trim() && !l.trim().startsWith("<!--")).slice(0, max).join("\n");
  };
  const overview = pick("Overview", 8);
  const dos = pick("Do's and Don'ts", 14);
  return { overview, dos };
}

function onPrompt(payload) {
  const prompt = String(payload?.prompt || "");
  if (!UI_WORDS.test(prompt)) return OK();
  const r = designRules();
  if (!r) return OK();
  const ctx = [
    "Design guidance is on for this request (taste hook).",
    "Read docs/design/DESIGN.md before changing UI, and keep the page's one story. Key rules:",
    r.overview && `Story:\n${r.overview}`,
    r.dos && `Do's and Don'ts:\n${r.dos}`,
    "Precedence when rules clash: 1 accessibility and honesty, 2 the user's stated taste in docs/design/DESIGN.md, 3 the page's story and its one action, 4 performance and layout stability, 5 motion and polish.",
    "Ask: is this a 10 for someone, or a safe 7 for everyone? Cut one thing before adding one.",
    "Check with screenshots at 1440 and 390 px and scripts/taste-lint.mjs before calling it done; a fresh-context review gets the last word on big changes.",
  ].filter(Boolean).join("\n\n");
  return OK({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: ctx } });
}

function onPost(payload) {
  const file = payload?.tool_input?.file_path;
  if (typeof file !== "string" || !/\.(css|scss|jsx|tsx|html|vue|svelte|astro)$/.test(file)) return OK();
  if (!existsSync(file)) return OK();
  const src = readFileSync(file, "utf8");
  const cfg = loadConfig(root);
  const findings = ratchet(file, src, atRevision(root, "HEAD", file), cfg);
  if (!findings.length) return OK();
  const name = relative(root, file);
  const lines = findings.slice(0, 8).map((x) => `- ${x.rule} (${RULES[x.rule].tier}) line ${x.line}: ${x.evidence} -> ${RULES[x.rule].fix}`);
  const more = findings.length > 8 ? `\n(+${findings.length - 8} more)` : "";
  const ctx = `taste-lint on ${name}: this edit added ${findings.length} design regression${findings.length === 1 ? "" : "s"} compared with HEAD.\n${lines.join("\n")}${more}\nFix them now, or keep one deliberately with a \`taste-allow <rule>: <reason>\` comment on that line.`;
  return OK({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: ctx } });
}

try {
  const mode = process.argv[2];
  let payload = {};
  try { payload = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { payload = {}; }
  if (mode === "prompt") onPrompt(payload);
  else if (mode === "post") onPost(payload);
  else OK();
} catch { OK(); }
