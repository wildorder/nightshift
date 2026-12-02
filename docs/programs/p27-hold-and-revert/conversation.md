# Planning conversation: p27-hold-and-revert

<!--
  Kept by `nightshift plan conversation`. The summary is the planning model's.
  The excerpts are copied word for word from the planning session, and only the
  exchanges that shaped the plan are kept. Cut anything you would rather not
  keep before committing; do not reword an excerpt, a story's quote is checked
  against it.
-->

## Summary

The owner asked where the Pipkin project stood and whether it was time for its next milestone. He has been running a development line on foodfly that promotes to main by one pull request, and it works well. While auditing that line he found that work he was only trying out and work that must ship were wrapped in the same pull request.

He first wanted targeted releases: hotfixes, features and larger work shipping independently from the line. Research showed that picking selected changes off a moving line only works for changes that do not depend on what stays behind, and resolves conflicts a second time, which is the failure that killed the earlier candidate design. He weighed a separate landing for speculative work and ruled it out as too complex, and ruled out feature flags because the code still reaches main.

What changed his mind was the "always-releasable line" model: the line holds only accepted work, and the decision is made at its door. He observed that building is now cheap enough that the decision often comes after the build, so finished work needs a place to wait. That place is the program's own branch: a program is planned to hold or to flow, held work is accepted or discarded, and a program already on the line can be reverted off it.

He ratified that direction on 2 December 2026 and asked for hold, accept and revert to be planned first. On a revert that conflicts or fails its checks he chose repair-and-report over my leaning to refuse, because the answer arrives long after the command. He chose to bring a reverted program back the same way a held one is accepted.

## Excerpts

<!-- nightshift:session claude 489137b9-2d4c-4d6c-a36e-68f8a693857c 40 -->
### Claude session `489137b9`

*Kept 29 of 40 messages; the rest led to nothing in the plan.*

<!-- nightshift:message 5 human 2026-11-24T06:36:45.419Z -->
**Human** · 2026-11-24 06:36 UTC

ok but WHY did we go with the moving PR over teh candidate design. I think it's because we were stuck between milestones. I wanted candidate releases, i wanted to be able to ship features independently, but we didn't have that mechanism built yet so it was super frustrating because we had a shadow-line that always needed to be rebased

<!-- nightshift:message 6 assistant 2026-11-24T06:37:02.071Z -->
**Claude** · 2026-11-24 06:37 UTC

Your memory matches the record on the pain, but the record gives a narrower cause than "between milestones", and one part of what you wanted isn't in M2 either.

**What the record says killed it (A-69, from foodfly on 31 Oct):** the line was a shadow branch beside main, and work reached main through its own PRs. Every cross-program conflict was resolved twice, once on the line and once on main, and the two resolutions diverged. Main then had to be merged back into the line, which is the stall you remember as constant rebasing. The fix was to make the line the branch that ships, so each conflict is resolved once.

**Why the moving PR rather than pinned candidates (A-70, 12 Nov):** a PR pinned to each qualified head would be closed and replaced on every line move, and the review would be buried in churn. That was the stated reason for rejecting the pinned commit.

**Where your "between milestones" reading holds:** the 4 Nov candidate design was built in a coding session ahead of M2. It had candidate PRs but no snapshots, no verification bound to a commit, and no eligibility computation behind them. So a candidate was just a branch cut from the shadow line, not a proven, immutable thing. The record doesn't say that is why it failed, though; the shadow line is what it blames.

**The part M2 doesn't give you:** a candidate in PK-5 is a snapshot of the line, so it contains everything that landed before it. It lets you ship a proven point while development continues, not feature A without feature B. Today independent shipping is handled by A-69's rule that an unfinished program's user-facing work stays unrouted or behind a flag until the program completes.

<!-- nightshift:message 9 human 2026-11-24T06:44:38.538Z -->
**Human** · 2026-11-24 06:44 UTC

why does a PR per candidate fail? what would make it succeed? anything?

<!-- nightshift:message 10 assistant 2026-11-24T06:44:55.357Z -->
**Claude** · 2026-11-24 06:44 UTC

Yes, it can succeed, and I overstated it: it failed once in practice and was rejected once on paper, for two different reasons, neither of which is inherent to a PR per candidate.

**Why it failed:**

- **4 Nov build:** the candidates were cut from a shadow line that sat beside main, and main had to be merged back into it. The shadow line caused the pain; the per-candidate PRs just carried it.
- **A-70 rejection:** that design made a candidate of every qualified head. On an active line each move closes the last PR and opens a new one, so the review restarts constantly and closed PRs pile up.

**What makes it succeed:**

1. **A candidate is cut on request, not on every line move.** PK-5 already says this ("explicit request first; triggers later"). A PR then exists because you asked for a release, so there are few of them and each one holds still while it is reviewed.
2. **A candidate is a commit on the line itself.** Main moves only by merging candidates with a merge commit, so the line and main share history and nothing needs rebasing.
3. **Nothing lands on main directly.** A hotfix goes through the line; otherwise the two diverge and the double conflict resolution returns.
4. **Evidence is bound to that commit.** This is what PK-4 and PK-2 provide, and what the 4 Nov build lacked.

With those four, a PR per candidate and the fast-forward branch I recommended are the same mechanism. The only difference is who moves the pin: the fast-forward branch advances automatically on each qualified head, a candidate advances when you cut one.

The per-candidate form is the better one if you want the reviewed thing to never change under you, or more than one candidate alive at once (one in QA while the next is cut). That is closer to the candidate releases you originally asked for, so I'd now take that over my automatic branch.

<!-- nightshift:message 11 human 2026-11-24T06:49:27.421Z -->
**Human** · 2026-11-24 06:49 UTC

yeah.. i kinda need this honestly. i'm actually going through an audit now on a bunch of nightshift work on foodfly to figure out if there's any speculative work we'd be shipping to main. i need to have hotfixes, features, and larger bodies of work landing on the line and have them ship off independently. today, they're all wrapped together, which I just found out is kind of problematic

<!-- nightshift:message 12 human 2026-11-24T06:50:52.194Z -->
**Human** · 2026-11-24 06:50 UTC

hold - i should say problematic only when the line is part of your pipeline. my line is dev branch, which is where I doing testing in a dev environment. so there's some crazy stuff I'm just trying out, but other stuff that's mission critical. they're all landing in one PR

<!-- nightshift:message 13 assistant 2026-11-24T06:51:18.189Z -->
**Claude** · 2026-11-24 06:51 UTC

That changes my answer. I said independent shipping should stay out of M2 and be left to flags, and that doesn't hold for a dev line where experiments and mission-critical work sit together.

**Why what we discussed doesn't solve it:** a candidate cut as a point on the line contains everything that landed before it. Pinning a commit only chooses *when* you ship the lot, not *which* work ships. Flags don't help either, because the speculative code still reaches main, which is exactly what your audit is checking for.

**What the need actually is:** the unit you ship has to be a selection of contributions (this hotfix, that feature), not a position on the line. That means a candidate is composed from the chosen programs' commits onto main's head, then verified as that exact commit. Evidence from the line doesn't carry over, because it is a different commit. M2's pieces still apply: PK-4 records what each contribution is, and PK-2 verifies the composed commit.

**The two hard parts, both from the 31 Oct failure:**

- **Dependencies.** Every program starts from the line, so a feature may quietly rely on an experiment that landed before it. If the candidate resolved that conflict itself, we'd be back to two diverging resolutions. The candidate has to refuse and name what the feature depends on.
- **Shared history.** Once main receives a selection, the line and main no longer share history, so "what the line holds that main lacks" can't be read from git. It has to come from the record of which contributions have shipped.

This is a bigger design than M2 as written, and it amends A-69 and A-70.

For the audit you're doing now, I can list what foodfly's dev line holds that main lacks, grouped by program, read-only.

<!-- nightshift:message 14 human 2026-11-24T06:54:41.669Z -->
**Human** · 2026-11-24 06:54 UTC

OR, speculative work needs a separate landing

<!-- nightshift:message 15 assistant 2026-11-24T06:55:00.374Z -->
**Claude** · 2026-11-24 06:55 UTC

Yes, and I think that's the better answer, because it removes the cause instead of sorting things out afterwards. The problem is that work not meant to ship lands on the branch that ships. A second line that never promotes fixes that, and A-69, A-70 and your moving PR all stay as they are.

**What it settles:** everything on dev is then intended for main, so the promotion PR is honest again and the audit you're doing now stops being necessary.

**What it doesn't settle:** hotfixes, features and larger work on dev still ship together, in the order they landed. That is less of a problem once nothing speculative is among them, since a half-finished program already lands with its user-facing parts unrouted. If a hotfix stuck behind a big body of work turns out to hurt, that is where the selective candidate would still earn its place.

**What it costs:**

- **You choose at plan time.** A program names which line it lands on. Work that turns out to be speculative after it reaches dev still has to be reverted.
- **The experiment line has to take dev in, one way only.** Otherwise it drifts. It never feeds dev, so its conflict resolutions are throwaway and can't diverge from what ships.
- **Graduating an experiment is a new landing on dev.** It gets re-planned or re-composed onto dev and proven there; the experiment line's evidence doesn't carry.
- **Your dev environment follows one branch.** Trying an experiment live needs a second environment, or a way to point dev at the experiment line.

I haven't checked how far the code is from this. The line owner is already keyed by project and branch, but the config names a single `line.branch`, so I'd expect the gap to be in the config and plan check, not the composer.

<!-- nightshift:message 16 human 2026-12-01T21:25:49.682Z -->
**Human** · 2026-12-01 21:25 UTC

I think i don't want to introduce the complexity of the expimental... if we can deliver a super reliable tool for continuous improvement... devs have their own local machines and cna clone main to run experiments off the main line. what do you recommend we do next in this pipkin project? i'm bummed we havne't moved it forward in a while, but it's also working quite nicely

<!-- nightshift:message 17 assistant 2026-12-01T21:26:07.541Z -->
**Claude** · 2026-12-01 21:26 UTC

**Do M2 next, as one Nightshift program, after bringing the board in line with what's built.** Pipkin did move: P24–P26 were Pipkin work done outside the PK issues, which is why the board looks stalled while the tool works.

1. **Reconcile the board first.** This is small, and it stops us planning against specs written before the line existed.
   - Rewrite PK-5 as the explicit-cut candidate we worked out.
   - Retire PK-6.
   - Mark the half of PK-8 that P26 already delivered.
   - File the one known reliability gap: a line record outlives its config when `line.branch` changes.

2. **Then build M2 in dependency order.**
   - **PK-4, snapshots:** every landing on dev becomes a permanent, named point. PK-2, PK-5, PK-7 and PK-14 all depend on it.
   - **PK-2, verify on demand:** the full gates can run against any of those points.
   - **PK-5, candidates:** `nightshift candidate cut` pins a proven commit of dev and opens a PR to main that holds still. The moving PR stays as the default; a candidate is what you cut when you want a release that can't change under review.

With experiments kept off the line, this gives you the candidate releases you wanted: you ship a proven point while dev keeps moving.

It does not let a hotfix jump ahead of work that landed before it. I'd leave that until it hurts on foodfly, because the fix is the selective candidate, which is a much bigger design.

I'd put PK-7 (continuous landing) after M2. It is the throughput step, and it needs snapshots and on-demand verification underneath it.

If you want, I'll do the board reconciliation now and then start the M2 plan with you.

<!-- nightshift:message 20 human 2026-12-01T23:31:48.832Z -->
**Human** · 2026-12-01 23:31 UTC

i really do need targeted releases... that seems super hard to do with an ever-moving line... can you research how we might do this?

<!-- nightshift:message 21 assistant 2026-12-01T23:36:18.303Z -->
**Claude** · 2026-12-01 23:36 UTC

Research is back; here is what it says.

**Targeted release from a moving line is doable, but only for work that doesn't depend on what stays behind.** Every approach I found either ships the whole line, or picks selected changes onto a fresh branch cut from what is already shipped and re-verifies that. Nothing avoids that choice.

## What others do

| Approach | Ships one change alone? | The catch |
|---|---|---|
| Flags | No, all code ships dark | Fails your audit concern |
| Always-green line plus revert | No, ships the whole line | Selects what enters, not what leaves |
| Long-lived environment branches | Yes, by pick | Conflicts resolved twice, forever; this is what you killed on 31 Oct |
| Release branch plus picks (Chromium, Firefox, Kubernetes, Linux stable) | Yes | Change must land on trunk first; prerequisites picked with it; branch is thrown away after |
| Patch theory (Darcs, Pijul) | Yes, if it commutes | States the rule: a change is extractable only if it applies without the changes left behind |

The web findings come from search summaries, not full reads of the sources.

The release-branch family is the one that fits. It differs from your failed shadow line in one way: the pick branch is short-lived and discarded, so a second resolution can't accumulate.

## What our code has today

- **Each program reaches the line as one merge commit** with a recognisable subject, so contributions are identifiable.
- **A program branch forks from the line**, so it contains everything that landed before it. Merging it to main drags all of that along; only its own commits can be picked.
- **The fork point is printed, never stored.** The composer computes each range's changed paths and then discards them.
- **Nothing compares two programs' files**, and nothing on the line can revert.
- **The promotion PR reads git ancestry**, so it would misreport after a selective ship.

## How we might do it

A targeted release would be cut from main's head by replaying the chosen programs' own commits onto it:

1. If they don't apply cleanly, it refuses and names the programs they depend on. It never resolves a conflict itself, which is what prevents the two-resolutions failure.
2. The full gates run on that exact commit, because a clean pick can still be broken in ways git can't see.
3. It opens a PR to main that holds still.
4. After the merge, main is composed back onto the line.

Whether this is useful depends on how often it would refuse. I can measure that read-only on foodfly's dev line: for each program merged there, check whether its commits apply to main without the others.

<!-- nightshift:message 22 human 2026-12-01T23:53:16.407Z -->
**Human** · 2026-12-01 23:53 UTC

explain the "always-green line plus revert" "select what enters not what leaves" ..

<!-- nightshift:message 23 assistant 2026-12-01T23:53:32.886Z -->
**Claude** · 2026-12-01 23:53 UTC

It is a model where the branch is kept permanently releasable, so a release is just "ship the head", and the only decisions are made at the door.

**How it works:**

- **Gate at entry.** A merge queue tests each change combined with everything ahead of it before it is allowed onto the branch. Bors, GitHub's merge queue, Zuul and Shopify's queue all do this.
- **Revert on breakage.** If something gets through and breaks the branch, it is found and backed out automatically, and the author re-lands it later. Google does this at scale.
- **Release anything, any time.** Because the head always passes, nobody selects what goes into a release. The release is the whole branch as it stands.

**"Selects what enters, not what leaves":** the only control you have is whether a change gets onto the line. Once it is there, it ships with everything else at the next release. There is no step where you say "this one yes, that one not yet". If you don't want something to ship, your two options are to never land it or to revert it off the line.

**Where that leaves you:**

- **Nightshift is already most of this.** Landings are verified before they reach the line, and the promotion PR ships the head. The missing piece is revert; nothing on the line can back a program out today.
- **"Green" means tests pass, not "meant to ship".** Your experiments pass their tests, so this model would call the line shippable while your audit says otherwise.
- **Revert costs you the dev environment.** Backing a program out of the line to keep it out of main also removes it from dev, where you were trying it.
- **A hotfix still ships with whatever landed before it.** The model's answer is that everything before it is green, so that is fine.

It works for teams whose line holds only finished, intended work. That is the position you'd be in after deciding experiments stay off the line, and it is why it covers your speculative-work problem but not targeted releases.

<!-- nightshift:message 24 human 2026-12-01T23:55:57.583Z -->
**Human** · 2026-12-01 23:55 UTC

maybe that is better?

<!-- nightshift:message 25 assistant 2026-12-01T23:56:15.560Z -->
**Claude** · 2026-12-01 23:56 UTC

I think so, with one condition that decides it.

**Why it's better:**

- **It's what already works for you.** One branch, each conflict resolved once, one PR, and merging it publishes everything.
- **Targeted release is expensive and may refuse often.** Picking only works for changes that don't depend on what stays behind, and on a line where every program forks from the one before, I don't know how often that holds.
- **A hotfix is fast anyway.** If the head is always shippable, a hotfix lands and ships with the next merge of the promotion PR. Nothing needs to jump a queue.

**The condition:** the line has to hold only work you'd be willing to ship the moment it lands. That is true if your dev environment is where you *confirm* work that is already accepted. It is false if dev is where you *decide* whether to accept it, because then the head always contains undecided work and "ship the head" is never safe. You've moved experiments off the line, but a feature sitting in dev for two weeks awaiting your verdict is the same problem.

**What it would still need from us:**

- **Revert a program off the line.** This is the escape hatch for "that shouldn't ship", and it doesn't exist today. Each program is one merge commit, so it is a contained piece of work.
- **Make "unfinished work is unreachable" real.** A half-landed program is only shippable if its user-facing parts are switched off, and today that rule is prose in the skills with nothing checking it.
- **M2's candidate pin.** You'd still want this, so a release can hold still while the line moves.

That is much less to build than selective picks, and none of it reopens the shadow-line problem.

So which is dev for you: confirming work you've already accepted, or deciding whether to accept it?

<!-- nightshift:message 26 human 2026-12-02T00:04:04.516Z -->
**Human** · 2026-12-02 00:04 UTC

previously you'd never invest developer time buidling something you weren't committed to shipping... so no problem right? but now the cost of building something speculative is so low, that I think more "build first, test and see or iterate" will prevail.. so somewhere, and maybe it's local branches, or maybe it's a sandbox aws account with ephemeral testing link, but somewhere, there will be nightshift work that is spun up in order to see and make a decision - not after a decision.. but maybe i'm wrong, maybe it's stupid to even commit tokens to something you aren't committed to shipping, but I think the timing of it might still be important. but maybe thats where feature flags come into play

<!-- nightshift:message 27 assistant 2026-12-02T00:04:22.279Z -->
**Claude** · 2026-12-02 00:04 UTC

You're not wrong, and I think the timing point is the important one: when building is cheap, the decision moves to after the build, so there has to be a place where finished work waits for a verdict.

**That place should be before the line, not on it.** The line stays "everything here is accepted", which keeps the always-green model intact. The decision becomes the gate at the door, which is the one thing that model is good at.

**Nightshift already has most of that place: the program branch.** A program runs and lands on its own branch first, forked from the line. So the branch is exactly "the line plus this one thing", which is the right thing to look at when deciding. What's missing is the hold. From what I've read, a published program branch is queued to the line automatically, in parts, as it lands. A build-to-decide program would need to wait there until you say yes, and be discardable if you say no.

**The ephemeral link is how you look at it.** A sandbox deploy of that branch gives you the thing to judge without it touching dev. That part is each project's own deploy, though Nightshift could trigger it and put the link in the report.

**Staleness is handled at entry.** While the work waits, the line moves on. When you accept it, the composer merges it and repairs any conflict once, on the line, as it does today.

**Flags answer a different question.** They are for work you've committed to ship but aren't ready to expose. For work you might reject, a flag still puts the code in main, which is what your audit is objecting to, and a rejected experiment leaves dead code someone has to remove.

So the picture would be: build on a branch, look at it in a sandbox, decide, and only then does it enter the line and ship with everything else.

<!-- nightshift:message 28 human 2026-12-02T00:19:37.415Z -->
**Human** · 2026-12-02 00:19 UTC

so does that mean when we create/plan the program we need to specify whether it holds or not?

<!-- nightshift:message 29 assistant 2026-12-02T00:19:47.627Z -->
**Claude** · 2026-12-02 00:19 UTC

Yes, it has to be known before the run starts, because work reaches the line in parts while the run is still going. Plan time is the natural place: it would be one field in the contract, which `run` ratifies along with everything else.

- **The choice is only binding in one direction.** A held program can be released to the line at any point, during the run or after it. A program that flowed onto the line can't be taken back without a revert. So "hold" is the choice you can change your mind about.
- **It doesn't need to be asked every time.** A project could set its default in the config, and a plan would only say something when it differs. For foodfly that might be "flow" for hotfixes and committed work, "hold" for anything exploratory.
- **A held program is still a normal run.** It builds, verifies and publishes its branch the same way. The only difference is that nothing is queued to the line until you accept it.

<!-- nightshift:message 32 human 2026-12-02T17:40:03.467Z -->
**Human** · 2026-12-02 17:40 UTC

ok, so recap our direction

<!-- nightshift:message 33 assistant 2026-12-02T17:40:19.996Z -->
**Claude** · 2026-12-02 17:40 UTC

**The line stays one always-releasable branch, and the decision about what ships is made at its door.** Nothing here is ratified yet; this is where the conversation has landed.

**The model**

- **The line holds only accepted work.** Shipping is "merge the promotion PR", as it works for you on foodfly today.
- **Build-to-decide work waits on its program branch.** A program is marked hold or flow when it is planned, with a project default. A held program builds and verifies normally but reaches the line only when you accept it, and can be discarded.
- **You judge held work in a sandbox.** An ephemeral deploy of the program branch shows "the line plus this one thing" without touching dev.
- **Conflicts are resolved once, on the line**, when the work enters.

**What we set aside**

- **Targeted release by picking programs off the line.** It is expensive, and it only works for changes that don't depend on what stays behind.
- **A separate experimental line.** You didn't want the complexity.
- **Flags for speculative work.** The code still reaches main.
- **A PR per qualified head, and PK-6 as written.**

**What it needs built**

1. **Hold and accept** on a program.
2. **Revert a program off the line**, as the escape hatch when something accepted shouldn't ship.
3. **A real check that unfinished work is unreachable.** Today that rule is prose only.
4. **M2: snapshots, verify on demand, and an explicit-cut candidate**, so a release can hold still while the line moves.
5. **Continuous landing inside the program branch**, with full verification staying at entry to the line. This comes after M2.

**Still open**

- **Hotfix behind unfinished work.** The model's answer is that it ships with the head, which relies on item 3.
- **The Linear board.** It still describes the pre-line design; nothing has been rewritten.
- **The specs.** PK-2, PK-4, PK-5 and PK-7 were written against program branches and need re-pointing at the line.

<!-- nightshift:message 34 human 2026-12-02T17:42:54.617Z -->
**Human** · 2026-12-02 17:42 UTC

ok, and next step

<!-- nightshift:message 35 assistant 2026-12-02T17:43:01.231Z -->
**Claude** · 2026-12-02 17:43 UTC

Rewrite the Linear board to this direction, then plan the first program with you.

**The board:** rewrite PK-5 as the explicit-cut candidate, retire PK-6, mark what P24–P26 already delivered, re-point PK-2, PK-4 and PK-7 at the line, and file new issues for hold and accept, program revert, the unreachable-work check, and the stale line record.

**The first program:** I'd make it hold and accept plus program revert, ahead of M2. It is the smaller piece, and it is the one that addresses what your foodfly audit is turning up now: hold stops undecided work reaching dev, and revert gets out what is already there. M2 follows it.

Say the word and I'll do the board now; it takes your yes on the direction as the ratification.

<!-- nightshift:message 36 human 2026-12-02T17:43:37.681Z -->
**Human** · 2026-12-02 17:43 UTC

great. do the board. then let's plan the hold/accept/revert

<!-- nightshift:message 37 assistant 2026-12-02T17:44:51.288Z -->
**Claude** · 2026-12-02 17:44 UTC

Existing issues are amended and PK-6 is cancelled; now filing the four new issues, then I'll start the plan.

You revert a program off the line and git takes it out cleanly, but the line's checks then fail because later work quietly relied on it. What should Nightshift do?
- Refuse and report (Recommended): The revert is not pushed. Nightshift says which checks failed and which later programs touched the same area, and you decide: revert those too, or leave it. Nothing is changed that you did not ask for.
- Repair on the line: A line repair job edits the remaining work until the checks pass, as it does for an entry conflict. The revert always completes, but an agent rewrites other programs' work to live without the reverted one, and that change lands without your review.

A reverted program's work is kept on its branch. How should you bring it back to the line later?
- Same as a held program (Recommended): A reverted program sits in the same waiting state as a held one and shows in the same list. `nightshift line accept <program>` brings it back, with any newer work on its branch. One concept: work waiting at the door.
- A separate restore command: `nightshift line restore <program>` is its own verb with its own state, kept apart from held programs that never reached the line.

<!-- nightshift:message 38 human 2026-12-02T18:53:29.537Z -->
**Human** · 2026-12-02 18:53 UTC

Failed revert: Repair on the line

lets walk through the revert experience. a dev either reverts command line / agent session, I assume it will take a while to figure out if something downstream impacts it... so.. should the entire revert be refused 20 min after the command? I don't think so.. I think we'd prefer to have it repaired automatically, then a report provided on what happened.

Bring back: Same as a held program (Recommended)

<!-- nightshift:message 39 assistant 2026-12-02T18:54:11.226Z -->
**Claude** · 2026-12-02 18:54 UTC

Your two answers are in (repair and report; bring back with `accept`), PK-22 is updated to match, and I'm writing the plan and contract now.

The board is done and the plan is drafted, but it is not stored yet: the CLI's sign-in has expired and I can't run `nightshift login` myself. Once you've run it, I'll store the draft, keep the conversation and run the check.

## The board

- **Project description:** the direction is written at the top, with what was set aside and why.
- **PK-5:** rewritten as a candidate cut on request, with its own pull request that holds still beside the moving one.
- **PK-6:** cancelled, with the reason in a comment.
- **PK-2, PK-4, PK-7, PK-8:** each carries an amendment for the line.
- **New:** PK-21 hold and accept (PIP-33), PK-22 revert (PIP-34), PK-23 the unreachable-work check (PIP-35), and a follow-up for retiring a line its project no longer names (PIP-36).

## The plan: `p27-hold-and-revert`

The draft is in `/tmp/p27.AfI7` (`plan.md`, `contract.json`). The offline check passes except for the kept conversation, which needs the sign-in.

**Stories**
- **US-01:** work you build in order to decide waits on its own branch, and reaches the line only when you accept it.
- **US-02:** a program already on the line that shouldn't ship can be taken off with one command.

**Strands**
- **S-01 The door:** hold, `line accept`, `line discard`.
- **S-02 Revert, and coming back:** depends on S-01.
- **S-03 Saying it:** architecture rows A-72 and A-73, the skills, AGENTS.md.

**Decisions recorded as yours**
- **D-01:** a revert that conflicts or fails its checks is repaired on the line and reported, not refused. I've applied this to both cases, a git conflict and failing checks; say so if you meant only the second.
- **D-02:** a reverted program comes back with `line accept`, the same as a held one.
- **D-03:** hold is chosen per program at plan time with a project default, and a project that says nothing flows as it does today.

There are no prerequisites.

## The revert experience, as planned

1. You run `nightshift line revert <program> --reason "…"`, from a terminal or an agent session. It records the request, starts the line's run and returns at once.
2. The line's run takes every merge of that program off the line as one new commit. It never rewrites the line or touches the program's branch.
3. It runs the line's checks on the result.
   - If git took it out cleanly and the checks pass, it pushes.
   - If there is a conflict, or the checks fail, a line repair job fixes the line, the checks run again, and it pushes.
4. `nightshift line status` shows the revert as queued, in progress, done or parked while this happens.
5. The line run's report says what was taken out, and for a repair, which files it changed and whose work those were. The promotion pull request stops listing the program and gains a "reverted off the line" section.
6. The program now waits at the door. `nightshift line accept <program>` brings it back, with any newer work on its branch.

The only case where a revert does not complete is three failed repairs. It is then parked with the reason, and `nightshift line requeue` retries it.

Two consequences of holding:

- **Building on held work:** a new program starts from the line, so it can't build on held work until that work is accepted. Iterating on a held program is a new run of the same program.
- **Sandbox deploys:** deploying a held branch to a sandbox stays the project's job. The report names the branch to deploy.
