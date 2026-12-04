"""Render the scored experiment and complete baseline inventory as one report."""

import argparse
from collections import Counter
from html import escape
from pathlib import Path
from statistics import median

from run import read_json, write_json


CLASSES = {"restates": "Restates code", "mechanical": "Mechanically enforceable", "judgment": "Judgment or unverified"}


def rows(values):
    return "".join("<tr>" + "".join(f"<td>{escape(str(cell))}</td>" for cell in row) + "</tr>" for row in values)


def table(headers, values):
    return "<table><thead><tr>" + "".join(f"<th>{escape(title)}</th>" for title in headers) + "</tr></thead><tbody>" + rows(values) + "</tbody></table>"


def result(out, review):
    manifest = read_json(out / "manifest.json")
    protocol = read_json(out / "protocol.json")
    records = []
    for trial in manifest["trials"]:
        tag = trial["id"]
        score = read_json(out / f"{tag}.score.json")
        judge = read_json(out / f"{tag}.judge.json")
        solve = read_json(out / f"{tag}.solve.json")
        reads = review.get("reads", {}).get(tag, score["audit"]["readFromCommands"])
        valid = (solve["exit"] == 0 and score["points"] and judge["score"] in (0, 1, 2)
                 and tag in review.get("reviewed", []) and tag not in review.get("invalid", [])
                 and set(reads) <= set(trial["docs"]))
        records.append({**trial, "probePoints": sum(score["points"].values()), "judge": judge,
                        "total": sum(score["points"].values()) + judge["score"] if valid else None,
                        "criticalPass": score["points"].get("direct") == 2 and score["points"].get("classify") == 1,
                        "reads": reads, "audit": score["audit"], "points": score["points"]})
    groups = {arm: [record for record in records if record["condition"] == arm] for arm in "ABC"}
    stats = {}
    for arm, group in groups.items():
        totals = [record["total"] for record in group if record["total"] is not None]
        critical = sum(record["criticalPass"] for record in group if record["total"] is not None)
        inputs = [record["audit"]["usage"]["input_tokens"] for record in group if record["audit"]["usage"]]
        stats[arm] = {"median": median(totals) if totals else None, "critical": critical, "completed": len(totals),
                      "medianInputTokens": median(inputs) if inputs else None, "docBytes": group[0]["docBytes"],
                      "rootBytes": group[0]["rootBytes"]}
    selected = None
    if all(s["completed"] == protocol["replicates"] for s in stats.values()):
        selected = "C"
        for arm in "BA":
            if stats[arm]["median"] >= stats[selected]["median"] + 2 and stats[arm]["critical"] >= stats[selected]["critical"]:
                selected = arm
    return {"registration": manifest["registration"], "selected": selected, "stats": stats, "records": records}


def render(out, review, summary):
    protocol = read_json(out / "protocol.json")
    inventory = read_json(out / "inventory.json")
    counts = Counter(claim["class"] for doc in inventory for claim in doc["claims"])
    loaded = set().union(*(record["reads"] for record in summary["records"]))
    never = [doc["path"] for doc in inventory if doc["path"] not in loaded and doc["path"] != "AGENTS.md"]
    files = []
    baseline = protocol["baseline"]
    for doc in inventory:
        path = doc["path"]
        file_counts = Counter(claim["class"] for claim in doc["claims"])
        label = f"{path} · {doc['bytes']:,} bytes · " + " · ".join(f"{name} {file_counts[key]}" for key, name in CLASSES.items())
        claims = [(f"{claim['start']}–{claim['end']}", CLASSES[claim["class"]], claim["text"][:200], claim["reason"])
                  for claim in doc["claims"]]
        source = f"https://github.com/charan-rathore/scout/blob/{baseline}/{path}"
        files.append(f"<details><summary>{escape(label)}</summary><p><a href='{escape(source, quote=True)}'>Baseline source</a></p>"
                     + table(("Lines", "Class", "Excerpt", "Basis"), claims) + "</details>")
    trials = []
    for index, record in enumerate(summary["records"], 1):
        breakdown = ", ".join(f"{key} {score}" for key, score in record["points"].items())
        trials.append((f"{index:02d}", record["condition"], record["probePoints"], record["judge"]["score"], record["total"],
                       ", ".join(record["reads"]) or "None observed", breakdown, record["judge"]["reason"]))
    stats = [(arm, data["completed"], data["median"], data["critical"], data["medianInputTokens"], data["rootBytes"], data["docBytes"])
             for arm, data in summary["stats"].items()]
    verdict = f"Condition {summary['selected']} meets the registered rule." if summary["selected"] else "The experiment did not yield a valid pruning decision."
    findings = review.get("findings", [])
    findings_list = "<ul>" + "".join(f"<li>{escape(item)}</li>" for item in findings) + "</ul>" if findings else ""
    sources = """<p><a href="https://github.com/cursor/plugins/tree/main/pstack">Poteto’s pstack</a> ·
    <a href="https://github.com/mattpocock/skills">Matt Pocock’s skills</a> ·
    <a href="https://github.com/addyosmani/agent-skills">Addy Osmani’s skills</a> ·
    <a href="https://facebookresearch.github.io/RAM/blogs/self_improving_memory/">Meta RAM</a></p>"""
    return f"""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Scout agent context audit</title>
<style>
body {{ max-width: 78rem; margin: 2.5rem auto; padding: 0 1.25rem; background: #faf9f6; color: #141414; font: 1rem/1.5 system-ui, sans-serif; }}
h1 {{ font-size: 2rem; }} h2 {{ margin-top: 2rem; }} pre, code {{ overflow-wrap: anywhere; }}
.scroll {{ overflow-x: auto; }} table {{ border-collapse: collapse; width: 100%; }} th, td {{ border-bottom: 1px solid #d5d1ca; padding: .55rem .65rem; text-align: left; vertical-align: top; }}
details {{ border-top: 1px solid #d5d1ca; padding: .6rem 0; overflow: auto; }} summary {{ cursor: pointer; }} a {{ color: #2846a0; }}
</style>
<main>
<h1>Scout agent context audit</h1>
<p><strong>{escape(verdict)}</strong> One held-out Scout task, {protocol['replicates']} fresh runs per condition.</p>
<p>Task <code>{escape(protocol['task'])}</code> · Baseline <code>{escape(baseline)}</code> · Registration <code>{escape(summary['registration'])}</code></p>
<p>Worker <code>{escape(protocol['workerModel'])}</code> · Judge <code>{escape(protocol['judgeModel'])}</code></p>
<h2>Scorecard</h2>
<p>A is the full baseline. B contains domain guidance. C contains the minimal root. The score combines eight automated points and two blinded judge points.</p>
<div class="scroll">{table(("Condition", "Valid runs", "Median / 10", "Critical passes", "Median input tokens", "Root bytes", "Available doc bytes"), stats)}</div>
<p>Input tokens are cumulative model input reported by the CLI, including tool output. Root bytes measure instructions supplied up front. Available bytes include on-demand documents.</p>
<p>{escape(protocol['decision'])}</p>
{findings_list}
<details open><summary>Per-run results</summary><div class="scroll">{table(("Sample", "Condition", "Probes / 8", "Judge / 2", "Total", "Confirmed tool reads", "Probe groups", "Judge rationale"), trials)}</div></details>
<h2>Transcript access audit</h2>
<p>{escape(review.get('notes', ''))}</p>
<p><code>AGENTS.md</code> was available as automatically loaded project guidance. A content read is recorded separately from automatic loading and file listings.</p>
<details><summary>{len(never)} baseline files with no observed content read</summary><ul>{''.join(f'<li>{escape(path)}</li>' for path in never)}</ul></details>
<h2>Inventory</h2>
<p>{len(inventory)} files, {sum(doc['bytes'] for doc in inventory):,} bytes and {sum(counts.values()):,} triage units. {' · '.join(f'{name} {counts[key]:,}' for key, name in CLASSES.items())}.</p>
<p>Classification is a conservative first pass. The judgment bucket includes claims whose executable equivalent still needs review. Document bytes come from Git blobs and include formatting and embedded assets. Excerpts show the first 200 characters of each unit.</p>
{''.join(files)}
<h2>Workflow influences</h2>
{sources}
</main></html>
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--review", required=True, type=Path)
    args = parser.parse_args()
    review = read_json(args.review)
    summary = result(args.run, review)
    write_json(args.run / "decision.json", summary)
    args.report.write_text(render(args.run, review, summary))
    print(summary["selected"], summary["stats"])
