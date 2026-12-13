"""Inventory tracked prose and record an explicit basis for each triage label."""

from pathlib import PurePosixPath
import re
import subprocess


DOC_SUFFIXES = {".md", ".mdc", ".mdx", ".rst", ".adoc", ".txt"}
RULE_FILES = {".cursorrules", ".windsurfrules", ".clinerules", "README", "LICENSE"}
RULE_DIRS = (
    ".cursor/rules/", ".agents/skills/", ".claude/skills/", ".claude/rules/",
    ".codex/skills/", ".github/agents/", ".github/instructions/", ".github/prompts/",
)


def git(repo, *args):
    return subprocess.check_output(["git", *args], cwd=repo)


def document(path):
    parts = PurePosixPath(path)
    return (
        parts.suffix.lower() in DOC_SUFFIXES
        or parts.name in RULE_FILES
        or any(f"/{prefix}" in f"/{path}" for prefix in RULE_DIRS)
        or (path.startswith("docs/") and parts.suffix == ".html")
    )


def tracked_documents(repo, revision):
    return [
        name for name in git(repo, "ls-tree", "-r", "-z", "--name-only", revision).decode().split("\0")
        if name and document(name)
    ]


# Cite the executable implementation only when the match is specific enough to
# be reviewed. A claim with no confirmed counterpart stays a judgment candidate.
RULES = (
    (r"contract.{0,120}(bump|CONTRACTS_VERSION)|bump.{0,45}CONTRACTS_VERSION", "mechanical", ".github/workflows/pr-hygiene.yml", "PR contract-version gate"),
    (r"plan\.md.{0,100}(must|updated|touched|run.log)|every pull request updates it", "mechanical", ".github/workflows/pr-hygiene.yml", "PR plan gate; status and run-log content require their own check"),
    (r"warns? above 600|fails? above 1500|PR size|lean PR size", "restates", ".github/workflows/pr-hygiene.yml", "PR-size thresholds are encoded"),
    (r"`pnpm (check|test|typecheck|build|dev|demo:replay)` (passes|runs|performs)|^pnpm (check|test|typecheck|build|dev|demo:replay)\b", "restates", "package.json", "Executable package script"),
    (r"(?:run|passes).{0,12}`pnpm check`|media worker tests|pytest", "mechanical", ".github/workflows/ci.yml", "CI executes the Node and Python checks"),
    (r"GPL|AGPL|dependency.{0,30}(licen[cs]e|vulnerabilit)", "mechanical", ".github/workflows/pr-hygiene.yml", "Dependency review checks severity and license"),
    (r"never commit.{0,60}(credentials|secrets)|commit secrets|\.env\.example placeholders", "mechanical", "apps/api/test/privacy.test.ts", "Some file patterns are enforceable; credential and consent judgment is broader"),
    (r"only counts and sums|stats.{0,55}counts only|no text, ids or URLs", "restates", "apps/api/test/api.test.ts", "Aggregate-only response test"),
    (r"TASK_DEPENDENCIES|cache key.*(?:sha256|priceMax)", "restates", "packages/rewind/src/plan.ts", "Task dependency projection and cache key"),
    (r"TypeScript strict|strict TypeScript", "restates", "config/tsconfig.base.json", "TypeScript compiler configuration"),
    (r"Devanagari.{0,120}(untouched|transliterat)|normalizeSpeech.{0,50}extract", "restates", "packages/compiler/src/speech.ts", "Speech normalization behavior and known limits"),
    (r"synthetic\|captured|fixture.{0,30}label|live.{0,10}replay provenance", "mechanical", "packages/contracts/src/index.ts", "Typed evidence/fixture provenance; claims in prose still require review"),
    (r"mutat(?:e|es|ing) a committed revision|accept results for a closed run", "mechanical", "packages/rewind/src/engine.ts", "State invariants can be expressed as cross-store tests"),
)

EDITORIAL = (
    r"\b(?:proposed|hypothesis|planned|future work|trade.off|rationale|why|"
    r"pilot|requires approval|do not assume|not verified|consent|current provider)\b"
)


def classification(path, claim, paths):
    if path.startswith("docs/") and re.search(EDITORIAL, claim, re.I):
        return "judgment", "Product intent, rationale, uncertainty or an external precondition"
    for pattern, label, implementation, reason in RULES:
        if implementation in paths and re.search(pattern, claim, re.I):
            return label, f"{implementation} — {reason}"
    return "judgment", "Review candidate. No verified executable equivalent in this pass"


def claim_units(text):
    """Yield paragraphs, list items, table rows and examples with source lines."""
    pending = []
    start = 1
    fenced = False
    for line_number, line in enumerate(text.splitlines(), 1):
        fence = bool(re.match(r"^\s*(?:```|~~~)", line))
        new_item = re.match(r"^\s*(?:#{1,6}\s|[-+*]\s|\d+\.\s|\|)", line)
        if (not fenced and (not line.strip() or new_item or fence)) and pending:
            yield start, line_number - 1, "\n".join(pending)
            pending = []
        if fence:
            fenced = not fenced
        if line.strip() or fenced:
            if not pending:
                start = line_number
            pending.append(line)
    if pending:
        yield start, line_number, "\n".join(pending)


def inventory(repo, revision):
    paths = set(git(repo, "ls-tree", "-r", "-z", "--name-only", revision).decode().rstrip("\0").split("\0"))
    result = []
    for path in sorted(filter(document, paths)):
        content = git(repo, "show", f"{revision}:{path}")
        claims = []
        for start, end, claim in claim_units(content.decode("utf-8", "replace")):
            if re.fullmatch(r"[| :\-]+", claim):
                continue
            label, reason = classification(path, claim, paths)
            claims.append({"start": start, "end": end, "text": claim, "class": label, "reason": reason})
        result.append({"path": path, "bytes": len(content), "claims": claims})
    return result
