# Working in this repository

All games, including Pool, must satisfy [portrait-first REQ-31](docs/PRD.md#req-31).

Use the [living PRD](docs/PRD.md) for product requirements and
[GitHub Issues](https://github.com/Ercenk/videocastsandbox/issues) for tasks,
checklists and history. Do not maintain a parallel task file.

1. **Before work**, search open and closed issues. Reuse the matching task or
   create one with scope, dependencies, observable `- [ ]` acceptance criteria
   and a link to its requirement, for example
   [REQ-05](https://github.com/Ercenk/videocastsandbox/blob/main/docs/PRD.md#req-05).
   Link the actual issue back from that PRD section. A requirement can have
   multiple issues; avoid duplicate tracking.
2. **When scope changes**, update the PRD and issue together. Keep `### REQ-NN`
   headings stable so links survive title changes. Assign the next unused ID
   to a new requirement; never renumber or reuse IDs. Preserve superseded
   decisions with links to their replacements.
3. **As work completes**, check only verified criteria and record the evidence
   in the issue: what was checked, where, the result and the relevant revision.
   Distinguish local or synthetic checks, publication and operator-confirmed
   deployment. Keep prior descriptions, comments and closure history intact.
4. **Before closing**, verify both links and the acceptance results. Record the
   commit or PR link for delivered changes, or the decision and supporting
   evidence for discovery. Keep unmet criteria open; if scope is explicitly
   deferred, link a follow-up with its own unchecked criteria and dependency.
   Never check a deferred item as delivered.

Keep credentials, account identifiers, personal data and private notes out of
the repository and issues. Use sanitized evidence. [Local checks](README.md#checks)
and [operator verification](HOSTING.md#verify-before-broadcasting) are distinct.
Tracking a task is not permission to publish code or change live services.
