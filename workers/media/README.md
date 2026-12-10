# scout-media (Python worker)

Media Fingerprint: decode a clip once, align speech (WhisperX), segment it and keep timestamps, so reels can cut from the owner's own footage. Only process media you own, licensed, or a consented sample.

```sh
cd workers/media && pip install -e . && pytest
```
