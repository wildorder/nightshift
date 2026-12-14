/**
 * The plan page's acts over the memory stores (D-01): the conversation, answering,
 * requesting changes, declining, and the run control with its tier, cost and
 * irreversible confirmations.
 */
import {
  DEFAULT_COMPUTE_CEILINGS,
  type PlanDraftCheck,
  type Principal,
  PrincipalSchema,
} from "@nightshift/contracts";
import type { ProjectStores } from "@nightshift/core";
import {
  createFixtures,
  estimateUsd,
  type Fixtures,
  makeDecision,
  makePlanDraftVersion,
  makeProgramContract,
  reconcilePlanDraftWrite,
  runHoursOf,
} from "@nightshift/core";
import type { InMemoryStores } from "@nightshift/persistence/memory";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usd } from "../lib/format.js";
import { mountStudio } from "../test-support.js";

const orgId = "org_01HF7YAT00GGGGGGGGGGGGGGGG";
const alice = PrincipalSchema.parse({ kind: "user", userId: "alice", orgId });
const diver = PrincipalSchema.parse({
  kind: "scoped",
  tokenId: "tok_00000000000000000000000001",
  orgId,
  name: "deep-diver",
  role: "planner",
});

const sha = (c: string) => c.repeat(64);
const ref = (c: string) => ({ uri: `s3://plans/${c}`, sha256: sha(c), sizeBytes: 10 });
const HOURS = 2;
const IRREVERSIBLE = "dec_0000000000000000000000ABCD";
const f0 = createFixtures();

const planPath = (f: Fixtures) =>
  `/projects/${f.scope.projectId}/programs/${f.scope.programId}/plan`;

interface Seed {
  readonly author?: Principal;
  readonly conversation?: boolean;
  readonly corrects?: boolean;
  readonly answered?: boolean;
}

const contractText = (f: Fixtures, seed: Seed) =>
  JSON.stringify(
    makeProgramContract(f, {
      costPolicy: { maxWallClockSeconds: HOURS * 3600 },
      decisions: [
        {
          id: "D-01",
          question: "Which store?",
          options: ["dynamo", "s3"],
          touches: "all",
          ...(seed.answered === true ? { answer: "s3" } : {}),
        },
      ],
      ...(seed.corrects === true
        ? {
            corrects: [
              {
                programId: f.scope.programId,
                runId: f.scope.runId,
                decisionId: IRREVERSIBLE,
                reversedBy: "dec_0000000000000000000000ABCE",
              },
            ],
          }
        : {}),
    }),
  );

const documents = (f: Fixtures, seed: Seed) => ({
  [sha("1")]: contractText(f, seed),
  [sha("2")]: "# The plan\n\nBody of the plan.",
  [sha("3")]: "# The conversation\n\nWe talked it through.",
});

const seedOf =
  (seed: Seed) =>
  async (stores: InMemoryStores, f: Fixtures): Promise<void> => {
    const at = "2026-09-01T10:00:00.000Z";
    await stores.planDrafts.appendVersion(
      makePlanDraftVersion(f, {
        version: 1,
        contract: ref("1"),
        plan: ref("2"),
        planHash: sha("a"),
        ...(seed.conversation === false ? {} : { conversation: ref("3") }),
        author: seed.author ?? alice,
        createdAt: at,
      }),
      () => reconcilePlanDraftWrite({ scope: f.scope, basedOn: null, at }).draft,
    );
    if (seed.corrects === true) {
      await stores.decisions.put(
        makeDecision(f0, f.ids.next("node"), {
          decisionId: IRREVERSIBLE as never,
          reversibility: "irreversible",
        }),
      );
    }
  };

const READY: PlanDraftCheck = { ready: true };
const NOT_READY: PlanDraftCheck = {
  ready: false,
  reasons: [{ kind: "unanswered_decision", message: "decision D-01 has no answer" }],
};

const mountPlan = (
  seed: Seed = {},
  check: PlanDraftCheck = READY,
  serve?: (seeded: InMemoryStores) => ProjectStores,
) =>
  mountStudio(seedOf(seed), {
    at: planPath,
    documents: documents(f0, seed),
    checks: { 1: check },
    ...(serve === undefined ? {} : { serve }),
  });

const runButton = () => screen.findByRole("button", { name: /Ratify and run version 1/ });

describe("the plan page's conversation", () => {
  it("renders the latest version's kept conversation", async () => {
    await mountPlan();
    expect(await screen.findByText("We talked it through.")).toBeTruthy();
  });

  it("says plainly when the version has no conversation", async () => {
    await mountPlan({ conversation: false });
    expect(await screen.findByText("This version has no kept conversation.")).toBeTruthy();
  });

  it("says when the conversation is not retrievable", async () => {
    await mountStudio(seedOf({}), {
      at: planPath,
      documents: { [sha("1")]: contractText(f0, {}), [sha("2")]: "plan" },
      checks: { 1: READY },
    });
    expect(await screen.findByText("The conversation is not retrievable.")).toBeTruthy();
  });
});

describe("acting on the draft", () => {
  it("reads as before, with a note, when the port is absent", async () => {
    await mountStudio(seedOf({}), {
      at: planPath,
      documents: documents(f0, {}),
      checks: { 1: READY },
      planActs: false,
    });
    expect(await screen.findByText(/This Studio cannot act on the draft/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ratify and run/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Answer D-01/ })).toBeNull();
  });

  it("answers a decision: a new version by the user appears and the form goes", async () => {
    const m = await mountPlan();
    const form = await screen.findByRole("form", { name: "Answer D-01" });
    fireEvent.click(within(form).getByLabelText("s3"));
    fireEvent.change(within(form).getByLabelText(/Rationale/), { target: { value: "cheaper" } });
    fireEvent.click(within(form).getByRole("button", { name: "Answer D-01" }));
    await waitFor(() => {
      const row = document.querySelector('[data-decision="D-01"]') as HTMLElement;
      expect(row.textContent).toContain("Answer: s3");
      expect(row.textContent).toContain("answered by u1 (version 2)");
    });
    expect(screen.queryByRole("form", { name: "Answer D-01" })).toBeNull();
    const two = document.querySelector('[data-version="2"]') as HTMLElement;
    expect(two.textContent).toContain("by u1");
    const draft = await m.stores.planDrafts.get(m.f.scope.projectId, m.f.scope.programId);
    expect(draft?.latestVersion).toBe(2);
  });

  it("requests changes with a required note, listed in the acts with its author", async () => {
    await mountPlan();
    fireEvent.click(await screen.findByRole("button", { name: /Request changes…/ }));
    const submit = screen.getByRole("button", { name: "Send change request" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Note for the planner/), {
      target: { value: "split S-02" },
    });
    fireEvent.click(submit);
    expect(await screen.findByText(/changes_requested/)).toBeTruthy();
    expect(screen.getByText(/split S-02/)).toBeTruthy();
    expect(screen.getByText(/on version 1 by u1/)).toBeTruthy();
  });

  it("declines with an optional note and then offers no run", async () => {
    await mountPlan();
    fireEvent.click(await screen.findByRole("button", { name: /Decline…/ }));
    fireEvent.change(screen.getByLabelText(/Note \(optional\)/), {
      target: { value: "not this quarter" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm decline" }));
    expect(await screen.findByText(/not this quarter/)).toBeTruthy();
    expect(screen.getByText(/on version 1 by u1/)).toBeTruthy();
    const run = await runButton();
    expect((run as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("run-disabled-reason").textContent).toContain("declined");
  });
});

describe("the run control", () => {
  it("is disabled, with the reason, while the check is not ready", async () => {
    await mountPlan({}, NOT_READY);
    const run = await runButton();
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(true));
    expect(screen.getByTestId("run-disabled-reason").textContent).toContain("not find");
  });

  it("names a token-written version and sends the version explicitly", async () => {
    const m = await mountPlan({ author: diver });
    const control = await screen.findByTestId("run-control");
    expect(control.textContent).toContain("written by token deep-diver");
    expect(control.textContent).toContain("not a person");
    expect(control.textContent).toContain("This exact version is what you approve");
    const run = await runButton();
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and start" }));
    await waitFor(() => expect(m.starts).toHaveLength(1));
    expect(m.starts[0]).toEqual({ version: 1, tier: "good" });
  });

  it("shows the ceiling cost before confirming, and it follows the tier", async () => {
    const m = await mountPlan();
    const cost = (tier: "good" | "better" | "best") =>
      usd(estimateUsd(tier, runHoursOf(HOURS * 3600, DEFAULT_COMPUTE_CEILINGS)));
    await waitFor(() =>
      expect(screen.getByTestId("start-cost").textContent).toContain(cost("good")),
    );
    fireEvent.click(screen.getByLabelText(/^best/));
    expect(screen.getByTestId("start-cost").textContent).toContain(cost("best"));
    expect(cost("best")).not.toBe(cost("good"));
    expect(m.starts).toHaveLength(0);
    const run = await runButton();
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    expect(
      screen.getByText(new RegExp(`at most ${cost("best").replace("$", "\\$")}`)),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm and start" }));
    await waitFor(() => expect(m.starts[0]).toEqual({ version: 1, tier: "best" }));
  });

  it("fails closed when the organisation's ceilings cannot be read: no cost, no start", async () => {
    const m = await mountPlan({}, READY, (seeded) => ({
      ...seeded,
      orgConfigs: {
        ...seeded.orgConfigs,
        get: async () => {
          throw new Error("org config unreadable");
        },
      },
    }));
    const reason = await screen.findByText(/the cost cannot be said/);
    expect(reason).toBeTruthy();
    const run = await runButton();
    expect((run as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("run-disabled-reason").textContent).toContain("cannot be said");
    const cost = screen.getByTestId("start-cost").textContent ?? "";
    expect(cost).toContain("unknown");
    expect(cost).not.toContain("$");
    fireEvent.click(run);
    expect(screen.queryByRole("button", { name: "Confirm and start" })).toBeNull();
    expect(m.starts).toHaveLength(0);
  });

  it("prices with the defaults and allows starting when the org has no config record", async () => {
    const m = await mountPlan();
    expect(await m.stores.orgConfigs.get(orgId as never)).toBeUndefined();
    const run = await runButton();
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByTestId("start-cost").textContent).toContain(
      usd(estimateUsd("good", runHoursOf(HOURS * 3600, DEFAULT_COMPUTE_CEILINGS))),
    );
    fireEvent.click(run);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and start" }));
    await waitFor(() => expect(m.starts).toHaveLength(1));
  });

  it("blocks on an irreversible correction until it is confirmed by name", async () => {
    const m = await mountPlan({ corrects: true });
    const box = await screen.findByRole("checkbox", {
      name: /dec_0000000000000000000000ABCD \(irreversible\)/,
    });
    const run = await runButton();
    expect((run as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and start" }));
    await waitFor(() => expect(m.starts).toHaveLength(1));
    expect(m.starts[0]).toEqual({
      version: 1,
      tier: "good",
      confirmIrreversible: [IRREVERSIBLE],
    });
  });

  it("shows the plane's refusal and stays", async () => {
    const m = await mountPlan();
    m.startRefusal.current = { code: "stale_head", message: "the branch moved" };
    const run = await runButton();
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and start" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("stale_head");
    expect(alert.textContent).toContain("the branch moved");
    expect(m.location.current).toBe(planPath(m.f));
  });

  it("navigates to the run page after an accepted start, with the ratified act by its author", async () => {
    const m = await mountPlan();
    const run = await runButton();
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and start" }));
    await waitFor(() =>
      expect(m.location.current).toMatch(
        new RegExp(`^/projects/${m.f.scope.projectId}/programs/${m.f.scope.programId}/runs/run_`),
      ),
    );
    const draft = await m.stores.planDrafts.get(m.f.scope.projectId, m.f.scope.programId);
    const ratified = draft?.acts.find((act) => act.kind === "ratified");
    expect(ratified?.by).toMatchObject({ kind: "user", userId: "u1" });
  });
});
