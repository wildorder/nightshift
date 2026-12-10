# Planning conversation: p28-scoped-tokens

<!--
  Kept by `nightshift plan conversation`. The summary is the planning model's.
  The excerpts are copied word for word from the planning session, and only the
  exchanges that shaped the plan are kept. Cut anything you would rather not
  keep before committing; do not reword an excerpt, a story's quote is checked
  against it.
-->

## Summary

The owner has a deep-dive agent outside Nightshift (a Claude Code harness in ECS, reached by phone through a voice front end) with access to their AWS logs and data, which Nightshift does not have. They asked whether Nightshift should do the deep dive itself or issue a token so that agent can plan programs for them to review, and check running and past programs. The answer they accepted was that the agent is a client of Nightshift holding a token Nightshift issues, and that the token must not be able to run, because running ratifies.

In planning they decided four things. The token plans and reads everything in its projects, transcripts and logs included, and does nothing else. Its creator chooses its expiry, with never as an option and 90 days when none is given. Tokens are managed from the CLI and from a Studio page (the leaning had been the CLI alone). And when the latest version of a plan was written by a token, approving it means naming the version read: they expect to read a deep diver's plan and approve it straight away, and said they should have to read it first.

Two things were left out on purpose. The owner thought aloud about a written plan delivered to them with a way to question, decide, approve and run from the page; they said this was not definitive, and the program only leaves the pieces in place (the draft is marked as awaiting its owner, and the agent is given the Studio address to pass on). How a phone conversation reaches a plan as the owner's own words is unknown on their side, so it waits for the voice path to be settled.

## Excerpts

<!-- nightshift:session claude cfdc5597-309c-45d1-8cf7-830aafe65af7 8 -->
### Claude session `cfdc5597`

*Kept 7 of 8 messages; the rest led to nothing in the plan.*

<!-- nightshift:message 1 human 2026-12-10T05:08:57.349Z -->
**Human** · 2026-12-10 05:08 UTC

i've got this interesting use-case I want us to think about. I have an agent that is able to do deep dives via phone. it's on aws agent core runtime, harness, and bedrock using nova sonic. anyway... i want my deep dive agent (which runs claude code harness in ecs), to be able to write nightshift programs that I can review. first of all... should nightshift itself be doing the deep dive since it has access to github? but nightshift does NOT have access to the aws account to look at logs or query data during deep dives. Or, should nightshift just issue a token scoped to a set of projects/repos so that deep dive agent can run the plan-program skill. the deep diver could also check running program, or past program documentation... essentially i'd have a voice agent over the top of nightshift. i'm curious whwere that should live... on the client side, or in nightshift itself?

<!-- nightshift:message 2 assistant 2026-12-10T05:09:10.513Z -->
**Claude** · 2026-12-10 05:09 UTC

**Client side.** The deep dive agent should be a client of Nightshift, holding a token Nightshift issues. Nightshift itself shouldn't do the deep dive.

- **The evidence is on the other side.** A deep dive is mostly logs and data in the AWS account. To do it, Nightshift would need access to every account it investigates, which is a much bigger trust boundary than a token going the other way. The deep diver needs only repo read plus the Nightshift API.
- **Planning is already a client activity.** plan-program runs in a session and talks to the control plane through `nightshift plan put` and `plan check`. The deep diver in ECS is just another session running that skill, and the phone transcript is the planning conversation it keeps.
- **Voice is a front end.** Checking a running program or reading past program docs are reads against the same API the CLI and Studio use. Putting voice inside Nightshift would tie the product to one interaction mode.

Nightshift's part is the credential: a non-human principal scoped to a set of projects, able to write and check plans and read status and docs. It should not be able to `run`, because run is what ratifies (A-58). Withholding it is what keeps your review as the gate.

I haven't checked whether Nightshift's tokens can express that scope today (project set, plan-write without run); I can look if you want.

<!-- nightshift:message 3 human 2026-12-10T05:09:59.728Z -->
**Human** · 2026-12-10 05:09 UTC

great, can we /plan-program to issue scoped tokens

<!-- nightshift:message 4 assistant 2026-12-10T05:12:35.790Z -->
**Claude** · 2026-12-10 05:12 UTC

What may a scoped token do inside the projects it is issued for? (Today a signed-in user can do anything in the org, and an agent's token reaches only its own run; nothing sits between.)
- Plan and read everything (Recommended): Reads all of its projects' records: plans, status, reports, decisions, and job transcripts and verification logs. Writes plan versions and marks a draft ready for you. Never ratifies, runs, answers a decision, touches the line, secrets or org settings.
- Plan and read, no transcripts or logs: Same, but it cannot open job transcripts or verification logs. The deep diver sees status, reports and decisions only, so it cannot dig into why a job failed.
- Two roles: reader and planner: As the first option, plus a second read-only role for callers that should never write a plan. One more role to keep in every authorization table.

How long does a scoped token live? It sits in the deep diver's ECS secrets, and you can revoke one at any time in every option.
- Always expires, 90 days default (Recommended): Every token has an expiry you can set at creation, up to a year. A leaked or forgotten token dies on its own; you rotate the ECS secret a few times a year.
- No expiry unless you set one: A token works until revoked. Nothing to rotate, but a forgotten token is valid forever.
- Short-lived only, a day at most: Smallest exposure, but the deep diver then needs something long-lived to fetch fresh tokens with, which is the same problem one step back.

Where do you create, list and revoke scoped tokens?
- CLI only (Recommended): `nightshift token create|list|revoke`. The Studio only shows a token's name where it authored a plan version. A Studio page for managing tokens is left for later.
- CLI and a Studio page: The same commands plus a Studio page listing an org's tokens with create and revoke. More surface in this program, including showing a secret once in the browser.

On a phone deep dive, how do your spoken words reach the deep diver's Claude Code session in ECS? The plan's story quotes and kept conversation treat that session's user messages as your own words.
- Relayed by the voice model: Nova Sonic hears you and writes its own request to the deep diver. The session's user messages are a model's wording, so plans from it should carry no quotes of you and keep no conversation as yours.
- Verbatim transcript: Your transcribed speech is passed through as the session's user messages, so quotes and the kept conversation are honestly yours.
- Not sure yet: Treat it as relayed for now: plans written under a scoped token carry no quotes, and this can be revisited when the voice path is settled.

<!-- nightshift:message 5 human 2026-12-10T05:33:53.430Z -->
**Human** · 2026-12-10 05:33 UTC

Reach: Plan and read everything (Recommended)

Lifetime: Always expires, 90 days default (Recommended)

i want no expiry as an option. fairly typical to be able to choose your expiry with "never" as an option

Managing: CLI and a Studio page

Your words: Verbatim transcript

i'm not sure actually... i believe it shoudl pass along our conversation as context to the deep diver. whether the deep diver will pass that along to nightshift? idk, this is unknown, but seems like it should pass the convo along to be used in the plan

<!-- nightshift:message 6 assistant 2026-12-10T05:34:40.693Z -->
**Claude** · 2026-12-10 05:34 UTC

Tim's answers are in; I'm checking one last thing in the code (what `nightshift run` ratifies when an agent wrote the latest version) before writing the plan and contract.

Today `nightshift run <program>` ratifies whatever version of the plan is latest. With a scoped token, the deep diver could put version 4 after you read version 3, and your `run` would approve version 4 unseen. What should `run` and `plan ratify` do when the latest version was written by a token rather than a person?
- Name the version you read (Recommended): When the latest version was written by a token, `run` and `plan ratify` refuse without `--version <n>` and say who wrote the latest version and when. A plan a person wrote runs exactly as today, with no flag.
- Say it, don't stop: `run` and `plan ratify` print the version, its author and time before ratifying, and carry on. No new flag, but a late version from the deep diver can still be approved unread.
- Leave as it is: No change. You rely on reading `plan show` just before you run.

<!-- nightshift:message 7 human 2026-12-10T05:43:56.962Z -->
**Human** · 2026-12-10 05:43 UTC

Name the version you read (Recommended)

in reality, i'm going to read the plan a deep diver creates and approve it right away. it's unlikely i'm going to plan a program manually, adn then the deep diver is going to come along and overwrite my manual plan before I run it... if the latest plan was written by token, I should have to read the plan first. There is a need arising for plan artifacts to be delivered to me asyncronously so i can read, questino, decide, and approve. the deep diver basically calls me back with the results, but i'm gonna want a written artifact in many cases.. and the deep diver should point me to it, and it should have an Approve and Run button on it or something. this is all a bit thinking out loud not being definitive
