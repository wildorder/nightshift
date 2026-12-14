/**
 * A run's dispatch controls (D-04): pause, cancel and resume, over the
 * `dispatches` port. What is offered follows the dispatch's status, core's
 * `mayResume` and the run's status. There is no `paused` status: a pause ends
 * `stopped` with failure code `paused`. A stopped run that cannot be resumed
 * stays cancellable, as the plane ends it at once.
 */
import type { DispatchStatus, Run } from "@nightshift/contracts";
import { isDispatchTerminal, isRunTerminal, mayResume, type RunScope } from "@nightshift/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DEFAULT_POLL_MS, useStudio } from "../../studio.js";

const LIVE: ReadonlySet<DispatchStatus> = new Set([
  "requested",
  "provisioning",
  "ready",
  "running",
]);

type Act = "pause" | "cancel" | "resume";

const refusalText = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  return typeof code === "string" ? `${code}: ${message}` : message;
};

export const DispatchControls = ({
  scope,
  run,
}: {
  readonly scope: RunScope;
  readonly run: Run;
}) => {
  const { stores, dispatches, pollMs, now } = useStudio();
  const runEnded = isRunTerminal(run.status);
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const dispatch = useQuery({
    queryKey: ["dispatch", scope.runId],
    queryFn: async () => (await stores.dispatches.get(scope)) ?? null,
    enabled: dispatches !== undefined,
    // Follow the dispatch while the run is live, whatever its status, and
    // while a settled dispatch's cleanup (its snapshot) is still being done.
    refetchInterval: (query) => {
      const data = query.state.data;
      const settled =
        data === undefined ||
        data === null ||
        (isDispatchTerminal(data.status) && data.cleanup.volumeDeleted);
      return runEnded && settled ? false : (pollMs ?? DEFAULT_POLL_MS);
    },
  });
  const act = useMutation({
    mutationFn: async (kind: Act) => {
      if (dispatches === undefined) throw new Error("no dispatch controls");
      return dispatches[kind](scope);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["run", scope.runId] }),
        client.invalidateQueries({ queryKey: ["dispatch", scope.runId] }),
      ]);
    },
  });

  const d = dispatch.data;
  if (dispatches === undefined || d === undefined || d === null) return null;
  const busy = act.isPending;
  const stopping = d.status === "stopping";
  const settledDispatch = isDispatchTerminal(d.status);
  const resumable = settledDispatch ? mayResume(d, Date.parse(now())) : undefined;
  const snapshotPending =
    settledDispatch && !d.cleanup.volumeDeleted && d.cleanup.snapshotId === undefined;
  const canResume = resumable?.ok === true && !runEnded;
  const machineLive = d.status !== "stopped" && d.status !== "failed";

  const run_ = (kind: Act) => act.mutate(kind);
  return (
    <section aria-label="Dispatch controls" className="grid gap-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          Machine: <span className="font-medium">{stopping ? "stopping…" : d.status}</span>
        </span>
        {LIVE.has(d.status) || stopping ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || stopping || runEnded}
            onClick={() => run_("pause")}
          >
            Pause
          </Button>
        ) : null}
        {canResume ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => run_("resume")}>
            Resume
          </Button>
        ) : null}
        {runEnded ? null : (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            Cancel run
          </Button>
        )}
      </div>
      {snapshotPending && !runEnded ? (
        <p className="text-muted-foreground">waiting for the machine's snapshot…</p>
      ) : resumable !== undefined && !resumable.ok && !runEnded ? (
        <p className="text-muted-foreground">Cannot resume: {resumable.reason}</p>
      ) : null}
      {act.isError ? (
        <p role="alert" className="text-destructive">
          {refusalText(act.error)}
        </p>
      ) : null}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this run?</DialogTitle>
            <DialogDescription>
              The run ends cancelled
              {machineLive ? " once its machine stops" : ""}. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              Keep running
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                run_("cancel");
              }}
            >
              Cancel the run
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};
