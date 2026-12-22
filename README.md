# Settlement restore drill

Can a backup pass a checksum and still be unsuitable for recovery? Run the unbalanced case to see it happen.

Use Node.js 24 with built-in SQLite. Run from this directory.

~~~sh
node drill.mjs
node drill.mjs unbalanced
node drill.mjs corrupt
node drill.mjs stale
node --test test.mjs
~~~

Each run retains a new run-* directory with three synthetic SQLite files. The primary posts a debit and credit each simulated minute. It continues writing after the online backup. Recovery copies only the backup into a separate file and opens it read-only after checksum verification.

| Scenario | Expected outcome |
|---|---|
| normal | 110 entries recovered out of 120, zero net paise, five minutes lost |
| unbalanced | Missing credit at minute 55. Reject despite valid file integrity |
| corrupt | Reject before opening SQLite. Retrieve another copy |
| stale | Thirty minutes lost. Escalate and look for a newer recovery point |

Exit 1 means a failed drill. Save JSON output with the drill record. Check failures before considering any cutover. A zero total cannot detect every missing pair. Reconcile individual postings against an independent journal in a real recovery.

The lab allows ten simulated minutes of data loss (RPO) and five real seconds to copy and validate the database (RTO). This timer excludes detection, provisioning and application restart. The in-memory reference hash detects accidental changes during the exercise. It provides no independent proof of origin.
