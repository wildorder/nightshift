# Planning conversation: p29-server-side-starts

<!--
  Kept by `nightshift plan conversation`. The summary is the planning model's.
  The excerpts are copied word for word from the planning session, and only the
  exchanges that shaped the plan are kept. Cut anything you would rather not
  keep before committing; do not reword an excerpt, a story's quote is checked
  against it.
-->

## Summary

The owner is wiring Nightshift into another project's pipeline: a voice agent (foodfly's ops agent) runs deep dives in ECS with a scoped token, drafts plans, and emails the owner the results. The gap they named: deciding and running still needs the CLI on a laptop with a clone. They weighed replying to an email with decisions for small programs, and an interactive mobile Claude Code session for questioning a plan, and settled the long-term shape themselves: an authenticated Nightshift Studio view where they read the plan, decide, and run it remotely — the emailed plan carries a link there. Claude's exploration found the decide half already exists as person-only API routes with no UI, and the run half is the real gap: `run --remote` needs a local clone for the program branch, base SHA, carry-over ancestry, and the config merge, while `startLineRun` already starts line runs entirely server-side and is the template. The email-reply path was set aside rather than built: it would move a person-only act onto a bearer artifact, against A-74's intent. This program is the keystone they asked for: the plane carries out the whole start, the Studio becomes the decide-and-run surface, and the CLI converges on the same operation.

In the decision round the owner reversed A-15a's run prohibition outright ("yes reverse it"), took Studio cancel/pause/resume and the CLI convergence, and for the config merge asked first whether nightshift.config.json should move into the plane altogether; Claude's answer — the config must version with the code it describes, since a commit is verified by its own gates (A-65), while the plane already holds the org- and project-blast-radius knobs — settled it on reading the repository's config from GitHub at the base head. D-02 (who writes the program-branch ref) was answered after Claude explained why the API should mint a one-repository write token itself rather than teach the publisher a ref-create verb.

## Excerpts

<!-- nightshift:session claude aee2afc4-a59c-4756-a16e-41e49a3af9d7 6 -->
### Claude session `aee2afc4`

*Kept 3 of 6 messages; the rest led to nothing in the plan.*

<!-- nightshift:message 1 human 2026-12-12T16:16:23.359Z -->
**Human** · 2026-12-12 16:16 UTC

i'm integrating nightshift into another projects build pipeline. i have a voice agent that i can use to run deep dives. it spins up claude code in ecs, like nightshift does, and runs deep dives, and it has a nightshift token to create/read plans. the deep dive tool then calls me back to tell me the results and it emails me the results too along with the summary of any nightshift plan it builds. then i need to make decisions and get it running. I want to be able to do this asynchronously and away from my laptop. Ideally i open up claude code or codex on my mobile, ask a bunch of questions, make decisions, then run. but that session would be remote and nightshift cli would not be available to it (as i understand it). secondly, if it were a smaller program, I want to essentially reply to the email with my decisions and run it, but nightshift doesn't have a server-side run ability. The right long term approach is probably an actual nightshift view that lets me read the plan, decide, and run it remote from the studio. that way i authenticate into it. the plan emailed to me contains a link to the full plan on nightshift studio, i go there to review in depth, make decisions and run it remote. if i want to do a deeper dive more interactively to question the plan - that's where I'd use the claude code app. thoughts on how to get this done? the project driving this is foodfly btw, so if you want to explore how it's using nightshift c:\dev\foodfly ... it's the ops agent.

<!-- nightshift:message 3 human 2026-12-12T16:58:06.657Z -->
**Human** · 2026-12-12 16:58 UTC

1. yes reverse it. 
2. why your recommendation? explain more
3. should the config live in the plane not in a code config? if that's a dumb idea then yes, read the latest config from github
4. yes, seems reasonable. 
5. yes

<!-- nightshift:message 5 human 2026-12-12T17:02:10.392Z -->
**Human** · 2026-12-12 17:02 UTC

sounds good to me. what about my other question about where config lives
