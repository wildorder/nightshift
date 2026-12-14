/**
 * The plan page's acts (D-01): answering a decision, requesting changes,
 * declining, and ratifying and running. Each calls the `planActs` port and, on
 * success, refreshes what the page read; a refusal shows the plane's code and
 * message and changes nothing.
 */
import type {
  ComputeTier,
  Decision,
  PlanDraft,
  PlanDraftCheck,
  PlanDraftVersion,
  PlannedDecision,
  ProgramContract,
} from "@nightshift/contracts";
import { COMPUTE_TIER_ORDER, COMPUTE_TIERS } from "@nightshift/contracts";
import type { ProgramScope } from "@nightshift/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usd, when } from "../lib/format.js";
import { principalLabel } from "../lib/plan-draft.js";
import {
  defaultStartTier,
  type OrgConfigRead,
  pendingConfirmations,
  runDisabledReason,
  startCost,
} from "../lib/plan-start.js";
import { useStudio } from "../studio.js";

const FIELD = "h-9 w-96 max-w-full rounded-md border border-input bg-background px-3 text-sm";

/** What a refusal says: the plane's code and message when it has them. */
const refusalText = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  return typeof code === "string" ? `${code}: ${message}` : message;
};

const Refusal = ({ error }: { readonly error: unknown }) => (
  <p role="alert" className="text-sm text-destructive">
    {refusalText(error)}
  </p>
);

/** Re-reads everything an act can have changed: the draft, its versions, documents and check. */
const useRefresh = () => {
  const client = useQueryClient();
  return async () => {
    await Promise.all(
      ["plan-draft", "plan-draft-versions", "plan-draft-documents", "plan-draft-check"].map((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      ),
    );
  };
};

const settled = (state: PlanDraft["state"]): boolean =>
  state === "ratified" || state === "declined";

export const AnswerForm = ({
  decision,
  scope,
  basedOn,
}: {
  readonly decision: PlannedDecision;
  readonly scope: ProgramScope;
  readonly basedOn: number;
}) => {
  const { planActs } = useStudio();
  const refresh = useRefresh();
  const [choice, setChoice] = useState("");
  const [custom, setCustom] = useState("");
  const [rationale, setRationale] = useState("");
  const answer = custom.trim() === "" ? choice : custom.trim();
  const send = useMutation({
    mutationFn: async () => {
      if (planActs === undefined) throw new Error("no plan acts port");
      return planActs.answer(scope, {
        decisionId: decision.id,
        answer,
        ...(rationale.trim() === "" ? {} : { rationale: rationale.trim() }),
        basedOn,
      });
    },
    onSuccess: refresh,
  });
  return (
    <form
      className="mt-2 grid gap-2 border-t pt-2"
      aria-label={`Answer ${decision.id}`}
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      {decision.options.length === 0 ? null : (
        <fieldset className="grid gap-1">
          <legend className="text-muted-foreground">Choose an option</legend>
          {decision.options.map((option) => (
            <label key={option} className="flex items-center gap-2">
              <input
                type="radio"
                name={`answer-${decision.id}`}
                value={option}
                checked={custom.trim() === "" && choice === option}
                onChange={() => {
                  setChoice(option);
                  setCustom("");
                }}
              />
              {option}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-1">
        <Label htmlFor={`custom-${decision.id}`}>Or write your own answer</Label>
        <input
          id={`custom-${decision.id}`}
          className={FIELD}
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
        />
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`rationale-${decision.id}`}>Rationale (optional)</Label>
        <input
          id={`rationale-${decision.id}`}
          className={FIELD}
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
        />
      </div>
      {send.isError ? <Refusal error={send.error} /> : null}
      <div>
        <Button type="submit" size="sm" disabled={send.isPending || answer === ""}>
          Answer {decision.id}
        </Button>
      </div>
    </form>
  );
};

type NoteAct = "changes_requested" | "declined";

const NoteConfirm = ({
  kind,
  scope,
  version,
  onClose,
}: {
  readonly kind: NoteAct;
  readonly scope: ProgramScope;
  readonly version: number;
  readonly onClose: () => void;
}) => {
  const { planActs } = useStudio();
  const refresh = useRefresh();
  const [note, setNote] = useState("");
  const required = kind === "changes_requested";
  const label = required ? "Note for the planner (required)" : "Note (optional)";
  const send = useMutation({
    mutationFn: async () => {
      if (planActs === undefined) throw new Error("no plan acts port");
      const text = note.trim();
      return required
        ? planActs.requestChanges(scope, version, text)
        : planActs.decline(scope, version, text === "" ? undefined : text);
    },
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <form
      className="grid gap-2 rounded-md border p-3"
      aria-label={required ? "Request changes" : "Decline this plan"}
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      <p className="text-sm text-muted-foreground">
        {required
          ? `Sends version ${version} back with your note.`
          : `Declines the draft at version ${version}; it cannot then be ratified.`}
      </p>
      <Label htmlFor={`note-${kind}`}>{label}</Label>
      <Textarea
        id={`note-${kind}`}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      {send.isError ? <Refusal error={send.error} /> : null}
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          variant={required ? "default" : "destructive"}
          disabled={send.isPending || (required && note.trim() === "")}
        >
          {required ? "Send change request" : "Confirm decline"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
};

/** Request changes and decline, each behind a small confirm with its note. */
export const ReviewActions = ({
  draft,
  scope,
  version,
}: {
  readonly draft: PlanDraft;
  readonly scope: ProgramScope;
  readonly version: number;
}) => {
  const [open, setOpen] = useState<NoteAct | undefined>(undefined);
  if (settled(draft.state)) return null;
  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => setOpen("changes_requested")}>
          Request changes…
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen("declined")}>
          Decline…
        </Button>
      </div>
      {open === undefined ? null : (
        <NoteConfirm
          key={open}
          kind={open}
          scope={scope}
          version={version}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
};

const useCorrected = (contract: ProgramContract | undefined) => {
  const { stores } = useStudio();
  const targets = contract?.corrects ?? [];
  return useQuery({
    queryKey: ["plan-start-corrections", JSON.stringify(targets)],
    enabled: contract !== undefined,
    queryFn: async (): Promise<readonly Decision[]> => {
      const found: Decision[] = [];
      for (const entry of targets) {
        const decision = await stores.decisions.get(
          {
            projectId: contract?.projectId as never,
            programId: entry.programId,
            runId: entry.runId,
          },
          entry.decisionId,
        );
        if (decision !== undefined) found.push(decision);
      }
      return found;
    },
  });
};

/** Ratify the named version and run it, on the plane alone. */
export const RunControl = ({
  draft,
  scope,
  latest,
  contract,
  check,
}: {
  readonly draft: PlanDraft;
  readonly scope: ProgramScope;
  readonly latest: PlanDraftVersion;
  /** The latest version's contract, when it could be read and parsed. */
  readonly contract: ProgramContract | undefined;
  readonly check: PlanDraftCheck | null | undefined;
}) => {
  const { planActs, stores, orgId } = useStudio();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const [tierChoice, setTierChoice] = useState<ComputeTier | undefined>(undefined);
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const tier = tierChoice ?? defaultStartTier(contract);
  const orgConfig = useQuery({
    queryKey: ["plan-start-org-config", orgId],
    enabled: orgId !== undefined,
    queryFn: async () =>
      (orgId === undefined ? undefined : await stores.orgConfigs.get(orgId)) ?? null,
  });
  const corrected = useCorrected(contract);
  const waiting = pendingConfirmations(corrected.data ?? []);
  const allConfirmed = waiting.every((decision) => confirmed.has(decision.decisionId));

  const version = latest.version;
  const start = useMutation({
    mutationFn: async () => {
      if (planActs === undefined) throw new Error("no plan acts port");
      return planActs.start(scope, {
        version,
        tier,
        ...(waiting.length === 0 ? {} : { confirmIrreversible: waiting.map((d) => d.decisionId) }),
      });
    },
    onSuccess: async (response) => {
      await refresh();
      navigate(`/projects/${scope.projectId}/programs/${scope.programId}/runs/${response.runId}`);
    },
  });

  const org: OrgConfigRead =
    orgConfig.isError || orgId === undefined
      ? { read: "unread" }
      : orgConfig.data === undefined || orgConfig.data === null
        ? { read: "absent" }
        : { read: "found", orgConfig: orgConfig.data };
  const reason =
    runDisabledReason({
      portAvailable: planActs !== undefined,
      state: draft.state,
      check,
      orgConfig: orgConfig.isPending && orgId !== undefined ? "loading" : org.read,
    }) ??
    (contract === undefined ? "the contract of this version could not be read" : undefined) ??
    (corrected.isError
      ? "the decisions this plan corrects could not be read"
      : corrected.isPending
        ? "reading the decisions this plan corrects"
        : undefined);
  const blocked =
    reason ?? (allConfirmed ? undefined : "confirm each irreversible correction below");
  const cost = contract === undefined ? undefined : startCost(contract, org, tier);
  const author = latest.author;

  return (
    <div className="grid gap-3 text-sm" data-testid="run-control">
      {author.kind === "scoped" ? (
        <p>
          Version {version} was written by token <b>{author.name}</b> at {when(latest.createdAt)},
          not a person. This exact version is what you approve.
        </p>
      ) : (
        <p>
          Version {version} was written by {principalLabel(author)} at {when(latest.createdAt)}.
          This exact version is what you approve.
        </p>
      )}
      <fieldset className="grid gap-1">
        <legend className="text-muted-foreground">Compute tier</legend>
        {COMPUTE_TIER_ORDER.map((option) => (
          <label key={option} className="flex items-center gap-2">
            <input
              type="radio"
              name="start-tier"
              value={option}
              checked={tier === option}
              onChange={() => setTierChoice(option)}
            />
            {option}{" "}
            <span className="text-muted-foreground">
              ({COMPUTE_TIERS[option].instanceType}, {COMPUTE_TIERS[option].vcpu} vCPU,{" "}
              {COMPUTE_TIERS[option].memoryGiB} GiB)
            </span>
          </label>
        ))}
      </fieldset>
      {contract !== undefined && cost === undefined && org.read === "unread" ? (
        <p data-testid="start-cost">
          Estimated ceiling cost: <b>unknown</b>, the organisation's ceilings could not be read.
        </p>
      ) : cost === undefined ? null : (
        <p data-testid="start-cost">
          Estimated ceiling cost: <b>{usd(cost.estimated)}</b> ({cost.hours.toFixed(2)} h on {tier},
          at most)
        </p>
      )}
      {waiting.length === 0 ? null : (
        <fieldset className="grid gap-1">
          <legend className="text-muted-foreground">
            This plan corrects decisions whose effects reach outside the repository; confirm each
          </legend>
          {waiting.map((decision) => (
            <div key={decision.decisionId} className="flex items-center gap-2">
              <Checkbox
                id={`confirm-${decision.decisionId}`}
                checked={confirmed.has(decision.decisionId)}
                onCheckedChange={(checked) =>
                  setConfirmed((current) => {
                    const next = new Set(current);
                    if (checked === true) next.add(decision.decisionId);
                    else next.delete(decision.decisionId);
                    return next;
                  })
                }
              />
              <Label htmlFor={`confirm-${decision.decisionId}`}>
                {decision.decisionId} ({decision.reversibility})
              </Label>
            </div>
          ))}
        </fieldset>
      )}
      {blocked === undefined ? null : (
        <p className="text-muted-foreground" data-testid="run-disabled-reason">
          Not available: {blocked}.
        </p>
      )}
      {confirming && blocked === undefined ? (
        <div className="grid gap-2 rounded-md border p-3">
          <p>
            Ratify version {version} and start it on {tier}
            {cost === undefined ? "" : `, at most ${usd(cost.estimated)}`}?
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={start.isPending} onClick={() => start.mutate()}>
              Confirm and start
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button size="sm" disabled={blocked !== undefined} onClick={() => setConfirming(true)}>
            Ratify and run version {version}
          </Button>
        </div>
      )}
      {start.isError ? <Refusal error={start.error} /> : null}
    </div>
  );
};
