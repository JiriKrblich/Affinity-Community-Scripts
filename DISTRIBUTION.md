# Community script distribution

Keep the existing RAW URLs in registry.json. Each script needs a unique stable
ID and a numeric version such as 1.2.3. Increase the version whenever the
script bytes change. A description or preview change alone needs no new asset.
Run `node --test tools/*.test.cjs` with Node 22 before submitting changes.
Validation compiles the JavaScript without running it. It cannot certify that
a script is safe. Continue reviewing each contribution.

Two pre-existing malformed revisions are excluded by exact SHA-256 in
tools/catalog.cjs. A corrected revision must pass syntax validation.

## Publishing

The main branch workflow creates a draft for new versions, validates GitHub's
SHA-256 digests and publishes the batch. It never replaces existing assets.
Re-run a failed job against the same commit to resume an interrupted batch.
Do not delete historical releases or the distribution branch. The branch holds
distribution.json with the current entries, version history and daily counts.
The workflow uses the built-in job token. A pull request gets read access only.

A scheduled run every six hours reconciles the catalog and counters. Missing
assets, mismatched digests or decreasing counts stop the refresh. The previous
index stays available. If a scheduled run is disabled, use the manual workflow
on main to resume updates.

## Interpreting the numbers

Counts are GitHub release asset downloads across published versions. They
include direct downloads, retries and updates. They do not measure unique users
or successful installs. RAW access and the pilot release are excluded.
Seven- and thirty-day changes use the first available UTC sample for each
baseline day. Early values cover the available history. GitHub may delay
reporting. The client does not send analytics events or credentials.
