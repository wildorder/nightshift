/**
 * The run page's dispatch controls over the memory stores (D-04).
 */
import type { Dispatch } from "@nightshift/contracts";
import { makeDispatch, makeProject, makeRootNode, makeRun } from "@nightshift/core";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { type Mounted, mountStudio, runPathOf } from "../../test-support.js";

const seedRun =
  (
    dispatch: ((f: Parameters<typeof makeDispatch>[0]) => Dispatch) | undefined,
    status = "running",
  ) =>
  async (
    stores: Parameters<Parameters<typeof mountStudio>[0]>[0],
    f: Parameters<typeof makeDispatch>[0],
    orgId: Parameters<Parameters<typeof mountStudio>[0]>[2],
  ) => {
    await stores.projects.put(makeProject(f, { orgId }));
    // A dispatch is first written for a pending run; the run then goes on.
    await stores.runs.put(makeRun(f, { status: "pending" }));
    if (dispatch !== undefined) await stores.dispatches.put(dispatch(f));
    await stores.runs.put(makeRun(f, { status: status as never }));
    await stores.executionNodes.put(makeRootNode(f, { status: "running" }));
  };

const current = async (m: Mounted): Promise<Dispatch> => {
  const dispatch = await m.stores.dispatches.get(m.f.scope);
  if (dispatch === undefined) throw new Error("no dispatch");
  return dispatch;
};

const open = (seed: ReturnType<typeof seedRun>, pollMs = 20): Promise<Mounted> =>
  mountStudio(seed, { at: runPathOf, pollMs });

describe("the run page's dispatch controls", () => {
  it("pauses, follows stopping to stopped, and resumes without a remount", async () => {
    const user = userEvent.setup();
    const m = await open(seedRun((f) => makeDispatch(f, { status: "running" })));
    await user.click(await screen.findByRole("button", { name: "Pause" }));
    expect(await screen.findByText("stopping…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pause" }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();

    // The runner reports the machine gone, with a snapshot.
    const stopping = await current(m);
    await m.stores.dispatches.put({
      ...stopping,
      status: "stopped",
      cleanup: {
        ...stopping.cleanup,
        snapshotId: "snap-1",
        snapshotTakenAt: m.studio.now(),
      },
    } as Dispatch);

    await user.click(await screen.findByRole("button", { name: "Resume" }));
    await waitFor(() => expect(m.dispatchCalls.map((c) => c.kind)).toEqual(["pause", "resume"]));
  });

  it("keeps a paused run cancellable when it cannot be resumed, and cancelling ends it", async () => {
    const user = userEvent.setup();
    const m = await open(
      seedRun((f) =>
        makeDispatch(f, {
          status: "stopped",
          failure: {
            code: "paused",
            message: "paused by the operator",
          } as never,
          cleanup: { volumeDeleted: true, failures: [] },
        }),
      ),
    );
    expect(await screen.findByText(/no snapshot was retained/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancel run" }));
    expect(await screen.findByText(/The run ends cancelled\. This cannot/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancel the run" }));
    await waitFor(async () =>
      expect((await m.stores.runs.get(m.f.scope, m.f.scope.runId))?.status).toBe("cancelled"),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull());
  });

  it("confirms cancelling a running dispatch, saying it waits for the machine", async () => {
    const user = userEvent.setup();
    const m = await open(seedRun((f) => makeDispatch(f, { status: "running" })));
    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    expect(await screen.findByText(/once its machine stops/)).toBeTruthy();
    expect(m.dispatchCalls).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Cancel the run" }));
    await waitFor(() => expect(m.dispatchCalls.map((c) => c.kind)).toEqual(["cancel"]));
  });

  it("offers no controls for a run with no dispatch", async () => {
    await open(seedRun(undefined));
    await screen.findByText("fixture-project");
    await new Promise((r) => setTimeout(r, 60));
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull();
  });

  it("shows the plane's refusal", async () => {
    const user = userEvent.setup();
    // No polling: the page must keep the read it showed Resume from. At the
    // usual 20 ms a poll can land between the write below and the click, and
    // the page then rightly hides Resume, so the click reaches nothing and no
    // refusal ever comes (main's Windows leg, 2026-12-14).
    const m = await open(
      seedRun((f) =>
        makeDispatch(f, {
          status: "stopped",
          cleanup: {
            volumeDeleted: false,
            failures: [],
            snapshotId: "snap-1",
            snapshotTakenAt: "2026-09-28T11:00:00.000Z",
          },
        }),
      ),
      3_600_000,
    );
    // Let the page read the dispatch, then make the snapshot expire under it.
    const resume = await screen.findByRole("button", { name: "Resume" });
    const d = await current(m);
    await m.stores.dispatches.put({
      ...d,
      cleanup: { ...d.cleanup, snapshotTakenAt: "2020-01-01T00:00:00.000Z" },
    } as Dispatch);
    await user.click(resume);
    const alert = await within(screen.getByLabelText("Dispatch controls")).findByRole("alert");
    expect(alert.textContent).toContain("cannot_resume");
    expect(alert.textContent).toContain("retention");
  });

  it("waits for a late snapshot after stopped and then offers Resume, without a remount", async () => {
    const user = userEvent.setup();
    const m = await open(seedRun((f) => makeDispatch(f, { status: "running" })));
    await user.click(await screen.findByRole("button", { name: "Pause" }));
    expect(await screen.findByText("stopping…")).toBeTruthy();
    const stopping = await current(m);
    await m.stores.dispatches.put({ ...stopping, status: "stopped" } as Dispatch);
    expect(await screen.findByText(/waiting for the machine's snapshot/)).toBeTruthy();
    expect(screen.queryByText(/no snapshot was retained/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
    // Polling goes on: the reconciler records the snapshot later.
    await new Promise((r) => setTimeout(r, 80));
    const stopped = await current(m);
    await m.stores.dispatches.put({
      ...stopped,
      cleanup: { ...stopped.cleanup, snapshotId: "snap-1", snapshotTakenAt: m.studio.now() },
    } as Dispatch);
    expect(await screen.findByRole("button", { name: "Resume" })).toBeTruthy();
    expect(screen.queryByText(/waiting for the machine's snapshot/)).toBeNull();
  });

  it("picks up a running dispatch that the plane fails", async () => {
    const m = await open(seedRun((f) => makeDispatch(f, { status: "running" })));
    expect(await screen.findByText("running")).toBeTruthy();
    const d = await current(m);
    await m.stores.dispatches.put({
      ...d,
      status: "failed",
      cleanup: { volumeDeleted: true, failures: [] },
    } as Dispatch);
    expect(await screen.findByText("failed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("offers Resume for a failed dispatch with a retained snapshot", async () => {
    const user = userEvent.setup();
    const m = await open(
      seedRun((f) =>
        makeDispatch(f, {
          status: "failed",
          cleanup: {
            volumeDeleted: false,
            failures: [],
            snapshotId: "snap-1",
            snapshotTakenAt: "2026-09-28T11:00:00.000Z",
          },
        }),
      ),
    );
    await user.click(await screen.findByRole("button", { name: "Resume" }));
    await waitFor(() => expect(m.dispatchCalls.map((c) => c.kind)).toEqual(["resume"]));
  });

  it("shows the reason and keeps Cancel for a failed dispatch with no snapshot", async () => {
    await open(
      seedRun((f) =>
        makeDispatch(f, { status: "failed", cleanup: { volumeDeleted: true, failures: [] } }),
      ),
    );
    expect(await screen.findByText(/no snapshot was retained/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel run" })).toBeTruthy();
  });
});
