# Scout skater

[Original character model sheet](model-sheet.png) for WEB-10. The cream work shirt, ink trousers and helmet keep the silhouette readable on Scout's paper and rani sections. The deck uses rani, haldi wheels, an ink contour and a thin cream ply highlight.

`scene.rml` is the first editable Rive study. It contains the board, truck assemblies, front and rear foot contact nodes and three timelines. The two foot contact nodes move with the deck so the leg rig can use them as targets. The board study's `previewTrick` value selects cruise (0), ollie (1), or kickflip (2).

The second artboard combines the original [cutout atlas](cutout-atlas.png) with shoulder and elbow chains and two-bone IK for each leg. The board pivot carries the ankle targets through the ollie. Each leg retains its deck contact through the crouch, and the push moves the rear ankle target while the front stays planted. Character art is based on generated original references.

## Local preview

Verified with Rive CLI 1.9.2. Run from the repository root.

```sh
rive docs/assets/art/skater --verify
rive docs/assets/art/skater --screenshot=/tmp/scout-board-cruise.png --advance=1
rive docs/assets/art/skater --screenshot=/tmp/scout-board-ollie.png --data=previewTrick=1 --advance=21
rive docs/assets/art/skater --screenshot=/tmp/scout-board-kickflip.png --data=previewTrick=2 --advance=20
rive docs/assets/art/skater --artboard="Scout character" --screenshot=/tmp/scout-push.png --data=push=true --advance=24
rive docs/assets/art/skater --artboard="Scout character" --screenshot=/tmp/scout-ollie.png --data=ollie=true --advance=40
rive docs/assets/art/skater --artboard="Scout character" --screenshot=/tmp/scout-kickflip.png --data=kickflip=true --advance=27
rive docs/assets/art/skater --artboard="Scout character" --screenshot=/tmp/scout-grind.png --data=grind=true --advance=27
rive docs/assets/art/skater --artboard="Scout character" --screenshot=/tmp/scout-point.png --data=point=true --advance=30
```

## Character and web integration

- Polish the cutout seams or skin the joint layers. The full character now has local standing, crouch, push, ollie, kickflip, grind and pointing previews.
- Connect the web sound toggle to the rig’s frame events. The character ollie emits `pop` at frame 7 and `land` at frame 35. The kickflip emits them at frames 6 and 41.
- Keep the viewport route and sound separate from the rig. Reuse the existing Catmull–Rom and damping functions, take anchors from the ask box, numbers rule, story, receipt edge, FAQ and closing button, and measure text exclusions during layout updates. The workspace uses completed searches, cache hits and revision changes as events.
- Add the final export to `apps/web/public/skater.riv` after reviewing the full rig. Verify a static pointing pose for reduced motion, playback suspension off-screen, text clearance, desktop and phone-width recordings, and frame times on a mid-range Android device.
