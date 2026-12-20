# Event Horizon cloud sync (Cloudflare Worker)

One small Worker plus one KV namespace. Free plan is plenty (the app pushes at most every 5 minutes: well under 1000 writes a day).

## Set it up (about 5 minutes, all in the Cloudflare dashboard, no tools to install)
1. Sign in at dash.cloudflare.com (a free account is fine).
2. **Storage & databases > KV > Create a namespace**, name it `EH_SAVES`.
3. **Workers & Pages > Create > Create Worker**, name it `event-horizon-sync`, **Deploy** (the hello-world one), then **Edit code**.
4. Delete everything in the editor, paste all of `worker.js`, **Deploy**.
5. On the Worker page: **Settings > Bindings > Add > KV namespace**. Variable name `EH_SAVES`, pick the `EH_SAVES` namespace, **Deploy**.
6. Copy the Worker address (looks like `https://event-horizon-sync.YOURNAME.workers.dev`).
7. In the game: More > Cloud sync > paste the address > Create sync. Then copy the **link code** and paste it on your other device (More > Cloud sync > Link this device). Done.

## How it works
- Your sync code is made on your device. Only a SHA-256 hash of it reaches the Worker, and the hash is the storage key. Anyone with the link code can read and write that save, so treat it like a password. It is not stored anywhere else.
- The latest save and the one before it are kept (`GET /v1/save?prev=1` returns the older one: a safety net).
- If two devices disagree, the one with more total progress wins and the other is kept on that device with a "Swap" button in More.
- Saves from a newer game version are never overwritten by an older app (it asks you to update first).
