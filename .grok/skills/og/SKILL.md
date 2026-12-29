# Share card

Brand assets for the live app. The parent must never wait_tasks on this pass, and must never get_task_output from it.

Keep `/workspace/.grok/og-pending` fresh while the pass runs. The marker is stale after 10 minutes.

## Brand-asset pass:

The parent must never wait_tasks for this pass. The parent must never get_task_output from this pass. Check the card with `node scripts/brand-check.mjs` or `node scripts/brand-check.mjs --placeholder-ok`.

Hand the finished files over with:

```bash
node scripts/write-atomic.mjs /workspace/.grok/og.jpg.tmp public/og.jpg
node scripts/write-atomic.mjs /workspace/.grok/site.json.tmp src/lib/og/site.json
```

## Done

Remove the pending marker after the card is in place.
