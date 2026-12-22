---
description: "Use when operating the Tryllestavsprojekt GitHub issue tracker."
applyTo: "**"
---

# Issue tracker

Issues and specifications live in GitHub Issues. Use the `gh` CLI for all issue-tracker operations. `gh` infers the repository from the current checkout remote, so do not hard-code a repository unless a command requires it.

## Common commands

- Create: `gh issue create --title "..." --body "..."` (use a heredoc for multi-line bodies).
- Read: `gh issue view <number> --comments`. For structured triage, pass `--json number,title,body,labels,comments` and filter with `--jq`.
- List: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'`, adding `--label` and `--state` filters as needed.
- Comment: `gh issue comment <number> --body "..."`.
- Edit labels: `gh issue edit <number> --add-label "..."` or `--remove-label "..."`.
- Close: `gh issue close <number> --comment "..."`.

When a skill asks to publish to the issue tracker, create a GitHub issue. When it asks to fetch a ticket, run `gh issue view <number> --comments`.

## Pull requests as triage

Pull requests are not a feature-request channel in this repository. Do not triage an external pull request as a feature request unless this policy changes here.

If that policy changes, apply the same issue labels and states to external pull requests:

- Read with `gh pr view <number> --comments` and `gh pr diff <number>`.
- List with `gh api graphql -f query='query($owner:String!,$repo:String!){repository(owner:$owner,name:$repo){pullRequests(states:OPEN,first:100){nodes{number title body author{login} authorAssociation labels(first:100){nodes{name}} comments(first:100){nodes{body}}}}}}' -F owner='<owner>' -F repo='<repo>' --jq '.data.repository.pullRequests.nodes[] | select(.authorAssociation == "CONTRIBUTOR" or .authorAssociation == "FIRST_TIME_CONTRIBUTOR" or .authorAssociation == "NONE")'`, keeping only `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, and `NONE` authors and dropping `OWNER`, `MEMBER`, and `COLLABORATOR`. `authorAssociation` requires this GraphQL query rather than `gh pr list --json`.
- Comment, label, or close with `gh pr comment`, `gh pr edit --add-label` or `--remove-label`, and `gh pr close`.

## Wayfinding

Wayfinding uses one map issue labelled `wayfinder:map` with `Notes`, `Decisions-so-far`, and `Fog` sections. Create it with `gh issue create --label wayfinder:map`.

Child tickets are GitHub sub-issues linked to the map. If sub-issues are unavailable, list the child in a task list in the map body and add `Part of #<map>` at the top of the child body. Label each child with one of `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or `wayfinder:task`. Record blockers near the top using native issue dependencies where available, or `Blocked by: #<n>, #<n>`.

The frontier is the map's open children after omitting children with open blockers or an assignee. The first remaining child in map order wins. Claim it with `gh issue edit <number> --add-assignee @me` as the session's first write. Resolve it by posting the answer, closing the child, and appending a pointer to the map's `Decisions-so-far`.
