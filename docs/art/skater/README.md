# Scout skater

[Original character model sheet](model-sheet.png) for WEB-10. The cream work shirt, ink trousers and helmet keep the silhouette readable on Scout's paper and rani sections. The deck uses rani, haldi wheels, an ink contour and a thin cream ply highlight.

`scene.rml` is the first editable Rive study. It contains the board, truck assemblies, front and rear foot contact nodes and three timelines. The two foot contact nodes move with the deck so the leg rig can use them as targets. The board study's `previewTrick` value selects cruise (0), ollie (1), or kickflip (2).

## Local preview

Verified with Rive CLI 1.9.2. Run from the repository root.

```sh
rive docs/art/skater --verify
rive docs/art/skater --screenshot=/tmp/scout-board-cruise.png --advance=1
rive docs/art/skater --screenshot=/tmp/scout-board-ollie.png --data=previewTrick=1 --advance=21
rive docs/art/skater --screenshot=/tmp/scout-board-kickflip.png --data=previewTrick=2 --advance=20
```

## Character and web integration

- Build skin and cloth layers for the pelvis, torso, head and limbs from the model sheet. Drive the legs with IK targets on the board during cruise and landing. Release the rear foot to push, then blend it onto its board target before a trick.
- Use tail contact and wheel contact keyframes for the pop and land cues. Store them as animation-fired signals so the web sound toggle controls playback. The board study uses frame 7 and 33 for the ollie and frame 6 and 36 for the kickflip.
- Keep the viewport route and sound separate from the rig. Reuse the existing Catmull–Rom and damping functions, take anchors from the ask box, numbers rule, story, receipt edge, FAQ and closing button, and measure text exclusions during layout updates. The workspace uses completed searches, cache hits and revision changes as events.
- Add the final export to `apps/web/public/skater.riv` after reviewing the full rig. Verify a static pointing pose for reduced motion, playback suspension off-screen, text clearance, desktop and phone-width recordings, and frame times on a mid-range Android device.
