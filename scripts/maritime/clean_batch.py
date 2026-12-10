"""Clean many raw clips at once on Maritime VMs (https://maritime.sh), one small VM per clip.

Each VM installs FFmpeg and Scout's media worker, downloads one clip, runs the deterministic cleaner
(`python -m scout_media.clean`: cut black, frozen, blurred, shaky and silent spans, crossfade jump cuts, 9:16,
-14 LUFS), uploads the cut if you gave a pre-signed PUT URL, prints the plan (every cut and its reason) and ends.

Nothing costs money until you pass --go. Without it the script prints what it would start and the most it can cost.

    export MARITIME_API_KEY=mk_...        # never in code, git or chat
    pip install maritime
    python scripts/maritime/clean_batch.py --smoke --go              # one VM, checks the image, about $0.001
    python scripts/maritime/clean_batch.py jobs.jsonl                 # dry run: plan and worst-case cost
    python scripts/maritime/clean_batch.py jobs.jsonl --go -o out.jsonl

jobs.jsonl has one clip per line: {"id": "meera-1", "url": "https://.../raw.mp4", "put": "https://...signed-put..."}
("put" is optional; without it only the plan comes back).

Pricing used for the cap (Maritime, Dec 2026): small VM (2 vCPU, 4 GB) $0.022 an hour, billed per second.
Growth plan: at most 25 machines awake at once, so --machines defaults to 20.
"""
from __future__ import annotations

import argparse
import json
import os
import shlex
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

RATE_PER_HOUR = {"small": 0.022, "medium": 0.044, "large": 0.088}
REPO = "https://github.com/charan-rathore/scout"

SETUP = " && ".join([
    "set -e",
    "(command -v ffmpeg >/dev/null || (sudo -n apt-get update -qq && sudo -n apt-get install -y -qq ffmpeg git) "
    "|| (apt-get update -qq && apt-get install -y -qq ffmpeg git))",
    "(python3 -m pip install -q --break-system-packages opencv-python-headless numpy "
    "|| python3 -m pip install -q opencv-python-headless numpy)",
])


def install_worker(ref: str) -> str:
    spec = f"git+{REPO}@{ref}#subdirectory=workers/media"
    return f"(python3 -m pip install -q --break-system-packages {shlex.quote(spec)} || python3 -m pip install -q {shlex.quote(spec)})"


def job_command(job: dict, ref: str) -> str:
    steps = [SETUP, install_worker(ref), "cd /tmp", f"curl -fsSL {shlex.quote(job['url'])} -o in.mp4",
             "python3 -m scout_media.clean in.mp4 out.mp4 --plan-json plan.json > /dev/null",
             "echo SCOUT_PLAN_START && cat plan.json && echo SCOUT_PLAN_END"]
    if job.get("put"):
        steps.append(f"curl -fsS -X PUT -H 'Content-Type: video/mp4' --upload-file out.mp4 {shlex.quote(job['put'])}")
    return " && ".join(steps)


def output_of(result) -> tuple[int, str, str]:
    """The SDK's run() result as (exit code, stdout, stderr), whichever shape it comes in."""
    get = (lambda k: result.get(k)) if isinstance(result, dict) else (lambda k: getattr(result, k, None))
    code = get("exit_code")
    if code is None:
        code = get("exitCode")
    return int(code or 0), str(get("stdout") or ""), str(get("stderr") or "")


def run_one(client, job: dict, ref: str, size: str, time_limit: int) -> dict:
    started = time.time()
    box = client.ephemeral.create_ephemeral(idle_minutes=5, time_limit_minutes=time_limit, size=size)
    box_id = box["id"] if isinstance(box, dict) else box.id
    try:
        sandbox = client.sandboxes.connect(box_id)
        script = job_command(job, ref) if job.get("url") else (
            f"uname -a && {SETUP} && ffmpeg -version | head -1 && python3 -c 'import cv2; print(\"opencv\", cv2.__version__)'")
        # The SDK returns a Command (exit_code, stdout, stderr); a nonzero exit is a normal result, not an exception.
        code, out, err = output_of(sandbox.run(["bash", "-lc", script], timeout_seconds=max(60, time_limit * 60 - 30)))
        plan = None
        if "SCOUT_PLAN_START" in out:
            plan = json.loads(out.split("SCOUT_PLAN_START", 1)[1].split("SCOUT_PLAN_END", 1)[0])
        return {"id": job.get("id"), "vm": box_id, "ok": code == 0, "exit": code, "seconds": round(time.time() - started, 1),
                "plan": plan, "log": (out if plan is None else "")[-2000:], "stderr": err[-2000:]}
    finally:
        client.ephemeral.kill_ephemeral(box_id)  # end it now, don't wait for the idle timer


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("jobs", nargs="?", help="JSON Lines file, one clip per line")
    ap.add_argument("--smoke", action="store_true", help="start one VM and check FFmpeg and OpenCV install")
    ap.add_argument("--go", action="store_true", help="actually start VMs (costs money)")
    ap.add_argument("--machines", type=int, default=20, help="VMs at once (Growth plan allows 25 awake)")
    ap.add_argument("--size", choices=sorted(RATE_PER_HOUR), default="small")
    ap.add_argument("--time-limit", type=int, default=20, help="minutes before a VM is ended regardless")
    ap.add_argument("--max-usd", type=float, default=2.0, help="refuse to start if the worst case is above this")
    ap.add_argument("--ref", default="main", help="git ref of the scout repo to install the worker from")
    ap.add_argument("-o", "--out", help="write one result per line here")
    a = ap.parse_args()

    if a.smoke:
        jobs = [{"id": "smoke"}]
    elif a.jobs:
        with open(a.jobs) as f:
            jobs = [json.loads(line) for line in f if line.strip()]
    else:
        ap.error("give a jobs file or --smoke")
    machines = max(1, min(a.machines, len(jobs), 25))
    worst = len(jobs) * RATE_PER_HOUR[a.size] * a.time_limit / 60
    print(f"{len(jobs)} clip(s) on {machines} {a.size} VM(s) at a time, each ended within {a.time_limit} min.")
    print(f"Worst case ${worst:.3f} (every VM runs to its limit); usually far less, billed per second.")
    if worst > a.max_usd:
        print(f"Above --max-usd {a.max_usd}. Raise it or split the batch.", file=sys.stderr)
        return 2
    if not a.go:
        print("Dry run. Add --go to start.")
        return 0
    if not os.environ.get("MARITIME_API_KEY"):
        print("Set MARITIME_API_KEY first (never paste it into code or chat).", file=sys.stderr)
        return 2

    from maritime import Maritime

    client = Maritime()
    results = []
    with ThreadPoolExecutor(max_workers=machines) as pool:
        futures = {pool.submit(run_one, client, job, a.ref, a.size, a.time_limit): job for job in jobs}
        for done in as_completed(futures):
            try:
                r = done.result()
            except Exception as e:  # one failed VM must not stop the batch
                r = {"id": futures[done].get("id"), "ok": False, "error": str(e)}
            results.append(r)
            kept = r.get("plan", {}) and r["plan"].get("kept_seconds")
            print(f"{'ok ' if r.get('ok') else 'ERR'} {r.get('id')} {r.get('seconds', '-')}s kept={kept} {r.get('error', '')}")
    if a.out:
        with open(a.out, "w") as f:
            f.writelines(json.dumps(r) + "\n" for r in results)
    print(f"{sum(r.get('ok', False) for r in results)}/{len(results)} succeeded.")
    return 0 if all(r.get("ok") for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
