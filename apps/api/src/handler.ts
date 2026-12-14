/**
 * The control-plane API (T4): a pure function from request to response.
 *
 * There is no authentication here, by design. Nightshift's Lambda authorizer
 * validates the token and decides its kind before this code runs (A-19 as
 * amended, A-36), and a second check here would be a second place for
 * authentication to live.
 *
 * **Authorisation** is here, in exactly one place: `enforce` runs before every
 * operation, comparing the caller's organisation against the target project's
 * and an execution principal's reach against the table in `core` (D-P4-02,
 * D-P4-05). The ownership chain still comes from the path (A-23); what P4 adds
 * is that the chain now has to belong to the caller.
 *
 * The route table grew in P3 (D-P3-13) to cover every port method the local
 * machinery uses, plus a presigned artifact upload. Anything not listed is
 * surface area the smoke suite would have to cover, so it is not added
 * speculatively — and every route here is exercised by the smoke suite.
 */

import type { Operation } from "@nightshift/core";
import { createProjectOrgCache, enforce } from "./auth/enforce.js";
import { toErrorResponse } from "./errors.js";
import { type ApiDeps, type ApiRequest, type ApiResponse, errorBody } from "./http.js";
import { getAgent, listAgentsByNode, mintAgentToken, putAgent } from "./operations/agents.js";
import {
  getCompletionHistory,
  listCompletionHistoriesByProject,
  listCompletionHistoriesByRun,
  putCompletionHistory,
} from "./operations/completion.js";
import {
  getComputeRecommendation,
  getComputeUtilization,
  getWarmCache,
} from "./operations/compute.js";
import { listOrgCredentials, putOrgCredential } from "./operations/credentials.js";
import {
  cancelDispatch,
  createDispatch,
  getDispatch,
  heartbeat,
  pauseDispatch,
  resumeDispatch,
} from "./operations/dispatch.js";
import { createArtifactDownloadUrl } from "./operations/downloads.js";
import { appendEvent, getRunState, listEvents } from "./operations/events.js";
import { getFeedback, listFeedbackByProgram, putFeedback } from "./operations/feedback.js";
import { getGateHealth, putGateHealth } from "./operations/gate-health.js";
import { deleteOrgGithub, getGithubApp, getOrgGithub, putOrgGithub } from "./operations/github.js";
import { getJobContract, listJobContracts, putJobContract } from "./operations/jobs.js";
import {
  createLineBundleUploadUrl,
  getLine,
  postLineAccept,
  postLineAttempt,
  postLineDiscard,
  postLinePush,
  postLineRequeue,
  postLineRevert,
  postLineRevertAttempt,
  postLineSettle,
  takeLineBatch,
} from "./operations/line.js";
import { getNode, listChildren, listNodes, putNode } from "./operations/nodes.js";
import { getOrgConfig, putOrgConfig } from "./operations/org-config.js";
import {
  answerPlanDraftDecision,
  declinePlanDraft,
  getLatestPlanDraftVersion,
  getPlanDraft,
  getPlanDraftVersion,
  listPlanDraftsByProject,
  listPlanDraftVersions,
  markPlanDraftAwaitingOwner,
  putPlanDraftVersion,
  requestPlanDraftChanges,
} from "./operations/plan-drafts.js";
import {
  createPlanUploadUrl,
  getPlanDocument,
  listPrerequisites,
  putPrerequisite,
  ratifyProgram,
} from "./operations/plans.js";
import {
  getProgram,
  getProject,
  getRun,
  listPrograms,
  listProjects,
  listRuns,
  putProgram,
  putProject,
  putRun,
} from "./operations/projects.js";
import {
  listPublication,
  publishStrand,
  requestPublication,
  retryPublication,
} from "./operations/publication.js";
import {
  getArtifact,
  getCheckpoint,
  getDecision,
  getExamination,
  getMeasurement,
  getVerification,
  listArtifacts,
  listCheckpoints,
  listDecisions,
  listExaminationsByNode,
  listMeasurements,
  listMeasurementsByNode,
  listRoutingDecisionsByNode,
  listVerificationsByNode,
  putArtifact,
  putCheckpoint,
  putDecision,
  putExamination,
  putMeasurement,
  putRoutingDecision,
  putVerification,
} from "./operations/records.js";
import { deleteProjectSecret, listProjectSecrets, putProjectSecret } from "./operations/secrets.js";
import { startProgram } from "./operations/start.js";
import {
  createScopedToken,
  getScopedTokenSelf,
  listScopedTokens,
  revokeScopedToken,
} from "./operations/tokens.js";
import { createArtifactUploadUrl } from "./operations/uploads.js";
import { matchRoute, paramsWithQuery, type Route } from "./router.js";

const PROJECT = "/projects/{projectId}";
const PROGRAM = `${PROJECT}/programs/{programId}`;
const RUN = `${PROGRAM}/runs/{runId}`;
const NODE = `${RUN}/nodes/{nodeId}`;
// The project line (Pipkin M1b): the branch is the `branch` query parameter, matching
// `routes.line`, since API Gateway decodes a `%2F` in the path (2026-10-28).
const LINE = `${PROJECT}/line`;
const LINE_QUERY = ["branch"] as const;

/**
 * The API surface, grouped by aggregate. P11 will read this table, so it is kept
 * readable and nothing is added that the slice does not use (T2).
 */
export const ROUTES: readonly Route[] = [
  // The project line and its owner (Pipkin M1b).
  { method: "GET", path: LINE, operation: "line.get", query: LINE_QUERY, handler: getLine },
  {
    method: "POST",
    path: `${LINE}/batch`,
    operation: "line.takeBatch",
    query: LINE_QUERY,
    handler: takeLineBatch,
  },
  {
    method: "POST",
    path: `${LINE}/settle`,
    operation: "line.settle",
    query: LINE_QUERY,
    handler: postLineSettle,
  },
  {
    method: "POST",
    path: `${LINE}/attempt`,
    operation: "line.attempt",
    query: LINE_QUERY,
    handler: postLineAttempt,
  },
  {
    method: "POST",
    path: `${LINE}/push`,
    operation: "line.push",
    query: LINE_QUERY,
    handler: postLinePush,
  },
  {
    method: "POST",
    path: `${LINE}/bundle-upload-url`,
    operation: "line.createBundleUploadUrl",
    query: LINE_QUERY,
    handler: createLineBundleUploadUrl,
  },
  {
    method: "POST",
    path: `${LINE}/requeue`,
    operation: "line.requeue",
    query: LINE_QUERY,
    handler: postLineRequeue,
  },
  {
    method: "POST",
    path: `${LINE}/accept`,
    operation: "line.accept",
    query: LINE_QUERY,
    handler: postLineAccept,
  },
  {
    method: "POST",
    path: `${LINE}/discard`,
    operation: "line.discard",
    query: LINE_QUERY,
    handler: postLineDiscard,
  },
  {
    method: "POST",
    path: `${LINE}/revert`,
    operation: "line.revert",
    query: LINE_QUERY,
    handler: postLineRevert,
  },
  {
    method: "POST",
    path: `${LINE}/revert-attempt`,
    operation: "line.revert_attempt",
    query: LINE_QUERY,
    handler: postLineRevertAttempt,
  },

  // An organisation's routing and examination policy (P8, D-P8-02).
  {
    method: "GET",
    path: "/orgs/{orgId}/config",
    operation: "orgConfig.get",
    handler: getOrgConfig,
  },
  {
    method: "PUT",
    path: "/orgs/{orgId}/config",
    operation: "orgConfig.put",
    handler: putOrgConfig,
  },

  // Scoped tokens (S-01): a person issues, lists and revokes; a token reads itself.
  {
    method: "POST",
    path: "/orgs/{orgId}/tokens",
    operation: "scopedToken.create",
    handler: createScopedToken,
  },
  {
    method: "GET",
    path: "/orgs/{orgId}/tokens",
    operation: "scopedToken.list",
    handler: listScopedTokens,
  },
  {
    method: "POST",
    path: "/orgs/{orgId}/tokens/{tokenId}/revoke",
    operation: "scopedToken.revoke",
    handler: revokeScopedToken,
  },
  { method: "GET", path: "/token", operation: "scopedToken.getSelf", handler: getScopedTokenSelf },

  // An org's provider keys and its GitHub installations (P10, D-P10-23, D-P10-02, D-P10-28).
  {
    method: "PUT",
    path: "/orgs/{orgId}/credentials/{provider}",
    operation: "orgCredential.put",
    handler: putOrgCredential,
  },
  {
    method: "GET",
    path: "/orgs/{orgId}/credentials",
    operation: "orgCredential.list",
    handler: listOrgCredentials,
  },
  // A project's secrets (A-62).
  {
    method: "PUT",
    path: `${PROJECT}/secrets/{name}`,
    operation: "projectSecret.put",
    handler: putProjectSecret,
  },
  {
    method: "GET",
    path: `${PROJECT}/secrets`,
    operation: "projectSecret.list",
    handler: listProjectSecrets,
  },
  {
    method: "DELETE",
    path: `${PROJECT}/secrets/{name}`,
    operation: "projectSecret.delete",
    handler: deleteProjectSecret,
  },
  {
    method: "PUT",
    path: "/orgs/{orgId}/github",
    operation: "orgGithub.put",
    handler: putOrgGithub,
  },
  {
    method: "GET",
    path: "/orgs/{orgId}/github",
    operation: "orgGithub.get",
    handler: getOrgGithub,
  },
  {
    method: "DELETE",
    path: "/orgs/{orgId}/github/{installationId}",
    operation: "orgGithub.delete",
    handler: deleteOrgGithub,
  },
  { method: "GET", path: "/github/app", operation: "githubApp.get", handler: getGithubApp },

  // Projects and programs.
  { method: "GET", path: "/projects", operation: "project.list", handler: listProjects },
  { method: "PUT", path: PROJECT, operation: "project.put", handler: putProject },
  { method: "GET", path: PROJECT, operation: "project.get", handler: getProject },
  {
    method: "GET",
    path: `${PROJECT}/programs`,
    operation: "program.list",
    handler: listPrograms,
  },
  { method: "PUT", path: PROGRAM, operation: "program.put", handler: putProgram },
  { method: "GET", path: PROGRAM, operation: "program.get", handler: getProgram },
  // P10 (D-P10-15, D-P10-14b): a project's warm snapshot, and the tier its runs say.
  {
    method: "GET",
    path: `${PROJECT}/warm-cache`,
    operation: "warmCache.get",
    handler: getWarmCache,
  },
  // P15 (D-P15-07): a project's gate health, written whole by the operator or the engine.
  {
    method: "GET",
    path: `${PROJECT}/gate-health`,
    operation: "gateHealth.get",
    handler: getGateHealth,
  },
  {
    method: "PUT",
    path: `${PROJECT}/gate-health`,
    operation: "gateHealth.put",
    handler: putGateHealth,
  },
  {
    method: "GET",
    path: `${PROGRAM}/compute/recommendation`,
    operation: "computeRecommendation.get",
    handler: getComputeRecommendation,
  },

  // Planning (P7): ratification, the plan document, human prerequisites.
  {
    method: "POST",
    path: `${PROGRAM}/ratifications`,
    operation: "program.ratify",
    handler: ratifyProgram,
  },
  {
    method: "POST",
    path: `${PROGRAM}/starts`,
    operation: "program.start",
    handler: startProgram,
  },
  {
    method: "POST",
    path: `${PROGRAM}/plan-documents/{sha256}/upload-url`,
    operation: "program.createPlanUploadUrl",
    handler: createPlanUploadUrl,
  },
  {
    method: "GET",
    path: `${PROGRAM}/plan-documents/{sha256}`,
    operation: "program.getPlanDocument",
    handler: getPlanDocument,
  },
  {
    method: "GET",
    path: `${PROGRAM}/prerequisites`,
    operation: "prerequisite.list",
    handler: listPrerequisites,
  },
  {
    method: "PUT",
    path: `${PROGRAM}/prerequisites/{prerequisiteId}`,
    operation: "prerequisite.put",
    handler: putPrerequisite,
  },

  // P21: a program's plan draft, which exists from its first version, before any
  // ratification makes the program. Ratifying a version is `program.ratify`.
  {
    method: "GET",
    path: `${PROJECT}/plan-drafts`,
    operation: "planDraft.listByProject",
    handler: listPlanDraftsByProject,
  },
  {
    method: "GET",
    path: `${PROGRAM}/plan-draft`,
    operation: "planDraft.get",
    handler: getPlanDraft,
  },
  {
    method: "POST",
    path: `${PROGRAM}/plan-draft/versions`,
    operation: "planDraft.putVersion",
    handler: putPlanDraftVersion,
  },
  {
    method: "GET",
    path: `${PROGRAM}/plan-draft/versions`,
    operation: "planDraft.listVersions",
    handler: listPlanDraftVersions,
  },
  {
    method: "GET",
    path: `${PROGRAM}/plan-draft/versions/latest`,
    operation: "planDraft.getLatestVersion",
    handler: getLatestPlanDraftVersion,
  },
  {
    method: "GET",
    path: `${PROGRAM}/plan-draft/versions/{version}`,
    operation: "planDraft.getVersion",
    handler: getPlanDraftVersion,
  },
  {
    method: "POST",
    path: `${PROGRAM}/plan-draft/answers`,
    operation: "planDraft.answer",
    handler: answerPlanDraftDecision,
  },
  {
    method: "POST",
    path: `${PROGRAM}/plan-draft/change-requests`,
    operation: "planDraft.requestChanges",
    handler: requestPlanDraftChanges,
  },
  {
    method: "POST",
    path: `${PROGRAM}/plan-draft/awaiting-owner`,
    operation: "planDraft.markAwaitingOwner",
    handler: markPlanDraftAwaitingOwner,
  },
  {
    method: "POST",
    path: `${PROGRAM}/plan-draft/decline`,
    operation: "planDraft.decline",
    handler: declinePlanDraft,
  },

  // Runs. `PUT` on an existing run applies the run table in `core` (T2).
  { method: "GET", path: `${PROGRAM}/runs`, operation: "run.list", handler: listRuns },
  { method: "PUT", path: RUN, operation: "run.put", handler: putRun },
  { method: "GET", path: RUN, operation: "run.get", handler: getRun },
  { method: "GET", path: `${RUN}/state`, operation: "run.getState", handler: getRunState },

  // The remote runner (P10, D-P10-18, D-P10-22, D-P10-14b).
  {
    method: "POST",
    path: `${RUN}/dispatch`,
    operation: "dispatch.create",
    handler: createDispatch,
  },
  { method: "GET", path: `${RUN}/dispatch`, operation: "dispatch.get", handler: getDispatch },
  {
    method: "POST",
    path: `${RUN}/dispatch/pause`,
    operation: "dispatch.pause",
    handler: pauseDispatch,
  },
  {
    method: "POST",
    path: `${RUN}/dispatch/cancel`,
    operation: "dispatch.cancel",
    handler: cancelDispatch,
  },
  {
    method: "POST",
    path: `${RUN}/dispatch/resume`,
    operation: "dispatch.resume",
    handler: resumeDispatch,
  },
  {
    method: "POST",
    path: `${RUN}/dispatch/heartbeat`,
    operation: "dispatch.heartbeat",
    handler: heartbeat,
  },
  {
    method: "POST",
    path: `${RUN}/publication`,
    operation: "publication.request",
    handler: requestPublication,
  },
  {
    method: "POST",
    path: `${RUN}/publication/strands`,
    operation: "publication.strand",
    handler: publishStrand,
  },
  {
    method: "GET",
    path: `${RUN}/publication`,
    operation: "publication.list",
    handler: listPublication,
  },
  {
    method: "POST",
    path: `${RUN}/publication/retry`,
    operation: "publication.retry",
    handler: retryPublication,
  },
  {
    method: "GET",
    path: `${RUN}/compute`,
    operation: "computeUtilization.get",
    handler: getComputeUtilization,
  },

  // Execution nodes.
  { method: "GET", path: `${RUN}/nodes`, operation: "node.list", handler: listNodes },
  { method: "PUT", path: NODE, operation: "node.put", handler: putNode },
  { method: "GET", path: NODE, operation: "node.get", handler: getNode },
  {
    method: "GET",
    path: `${NODE}/children`,
    operation: "node.listChildren",
    handler: listChildren,
  },

  // Job Contracts, persisted before execution (A-03).
  { method: "GET", path: `${RUN}/jobs`, operation: "job.list", handler: listJobContracts },
  {
    method: "PUT",
    path: `${RUN}/jobs/{jobContractId}`,
    operation: "job.put",
    handler: putJobContract,
  },
  {
    method: "GET",
    path: `${RUN}/jobs/{jobContractId}`,
    operation: "job.get",
    handler: getJobContract,
  },

  // Agents: the execution identity (A-04). `agent.mintToken` is the one route
  // an execution principal may never call, whatever it targets (D-P4-05).
  { method: "PUT", path: `${RUN}/agents/{agentId}`, operation: "agent.put", handler: putAgent },
  { method: "GET", path: `${RUN}/agents/{agentId}`, operation: "agent.get", handler: getAgent },
  {
    method: "GET",
    path: `${NODE}/agents`,
    operation: "agent.listByNode",
    handler: listAgentsByNode,
  },
  {
    method: "POST",
    path: `${RUN}/agents/{agentId}/token`,
    operation: "agent.mintToken",
    handler: mintAgentToken,
  },

  // Events.
  { method: "POST", path: `${RUN}/events`, operation: "event.append", handler: appendEvent },
  { method: "GET", path: `${RUN}/events`, operation: "event.list", handler: listEvents },

  // Decisions and checkpoints.
  { method: "GET", path: `${RUN}/decisions`, operation: "decision.list", handler: listDecisions },
  {
    method: "PUT",
    path: `${RUN}/decisions/{decisionId}`,
    operation: "decision.put",
    handler: putDecision,
  },
  {
    method: "GET",
    path: `${RUN}/decisions/{decisionId}`,
    operation: "decision.get",
    handler: getDecision,
  },
  {
    method: "GET",
    path: `${RUN}/checkpoints`,
    operation: "checkpoint.list",
    handler: listCheckpoints,
  },
  {
    method: "PUT",
    path: `${RUN}/checkpoints/{checkpointId}`,
    operation: "checkpoint.put",
    handler: putCheckpoint,
  },
  {
    method: "GET",
    path: `${RUN}/checkpoints/{checkpointId}`,
    operation: "checkpoint.get",
    handler: getCheckpoint,
  },

  // Verification: written by the execution layer and by nothing else (D-P3-06).
  {
    method: "PUT",
    path: `${RUN}/verifications/{verificationId}`,
    operation: "verification.put",
    handler: putVerification,
  },
  {
    method: "GET",
    path: `${RUN}/verifications/{verificationId}`,
    operation: "verification.get",
    handler: getVerification,
  },
  {
    method: "GET",
    path: `${NODE}/verifications`,
    operation: "verification.listByNode",
    handler: listVerificationsByNode,
  },

  // Examination (P8): the examiner writes its verdict; the execution layer, and
  // an orchestrator disputing, move a finding's resolution forward.
  {
    method: "PUT",
    path: `${RUN}/examinations/{examinationId}`,
    operation: "examination.put",
    handler: putExamination,
  },
  {
    method: "GET",
    path: `${RUN}/examinations/{examinationId}`,
    operation: "examination.get",
    handler: getExamination,
  },
  {
    method: "GET",
    path: `${NODE}/examinations`,
    operation: "examination.listByNode",
    handler: listExaminationsByNode,
  },

  // Routing.
  {
    method: "PUT",
    path: `${RUN}/routing-decisions/{routingDecisionId}`,
    operation: "routingDecision.put",
    handler: putRoutingDecision,
  },
  {
    method: "GET",
    path: `${NODE}/routing-decisions`,
    operation: "routingDecision.listByNode",
    handler: listRoutingDecisionsByNode,
  },

  // Measurement summaries (P20).
  {
    method: "GET",
    path: `${RUN}/measurements`,
    operation: "measurement.listByRun",
    handler: listMeasurements,
  },
  {
    method: "PUT",
    path: `${RUN}/measurements/{measurementSummaryId}`,
    operation: "measurement.put",
    handler: putMeasurement,
  },
  {
    method: "GET",
    path: `${RUN}/measurements/{measurementSummaryId}`,
    operation: "measurement.get",
    handler: getMeasurement,
  },
  {
    method: "GET",
    path: `${NODE}/measurements`,
    operation: "measurement.listByNode",
    handler: listMeasurementsByNode,
  },

  // Run feedback and completion histories (P20, D-04, D-05): a person's to write.
  { method: "GET", path: `${RUN}/feedback`, operation: "feedback.get", handler: getFeedback },
  { method: "PUT", path: `${RUN}/feedback`, operation: "feedback.put", handler: putFeedback },
  {
    method: "GET",
    path: `${PROGRAM}/feedback`,
    operation: "feedback.listByProgram",
    handler: listFeedbackByProgram,
  },
  {
    method: "GET",
    path: `${PROJECT}/completion-histories`,
    operation: "completion.listByProject",
    handler: listCompletionHistoriesByProject,
  },
  {
    method: "GET",
    path: `${RUN}/completion-histories`,
    operation: "completion.listByRun",
    handler: listCompletionHistoriesByRun,
  },
  {
    method: "GET",
    path: `${RUN}/completion-histories/{completionHistoryId}`,
    operation: "completion.get",
    handler: getCompletionHistory,
  },
  {
    method: "PUT",
    path: `${RUN}/completion-histories/{completionHistoryId}`,
    operation: "completion.put",
    handler: putCompletionHistory,
  },

  // Artifacts. The upload route signs; the client uploads; the record follows (A-08).
  { method: "GET", path: `${RUN}/artifacts`, operation: "artifact.list", handler: listArtifacts },
  {
    method: "PUT",
    path: `${RUN}/artifacts/{artifactId}`,
    operation: "artifact.put",
    handler: putArtifact,
  },
  {
    method: "GET",
    path: `${RUN}/artifacts/{artifactId}`,
    operation: "artifact.get",
    handler: getArtifact,
  },
  {
    method: "POST",
    path: `${RUN}/artifacts/{artifactId}/upload-url`,
    operation: "artifact.createUploadUrl",
    handler: createArtifactUploadUrl,
  },
  // The download route signs a read of a recorded artifact's bytes, for user
  // principals only (P11, D-P11-06); the browser fetches.
  {
    method: "POST",
    path: `${RUN}/artifacts/{artifactId}/download-url`,
    operation: "artifact.createDownloadUrl",
    handler: createArtifactDownloadUrl,
  },
];

/**
 * Routes whose body is a secret (P10, D-P10-23). Nothing in the handler logs a
 * request body, and this set is what keeps that true for the one route where
 * it would matter: the diagnostic a failure writes names the route and says
 * the body was masked, and a test holds it to that.
 */
export const MASKED_BODY_OPERATIONS: ReadonlySet<Operation> = new Set<Operation>([
  "orgCredential.put",
  "projectSecret.put",
]);

export const handleRequest = async (deps: ApiDeps, request: ApiRequest): Promise<ApiResponse> => {
  const match = matchRoute(ROUTES, request.method.toUpperCase(), request.path);
  if (match.kind === "not_found") {
    return { status: 404, body: errorBody("route_not_found", `no route for ${request.path}`) };
  }
  if (match.kind === "method_not_allowed") {
    return {
      status: 405,
      body: errorBody(
        "method_not_allowed",
        `${request.method} is not allowed here; allowed: ${match.allowed.join(", ")}`,
      ),
    };
  }
  try {
    // The one authorisation gate (SC-P4-08). Every route passes through it, and
    // it runs *before* the operation, so a caller in the wrong organisation is
    // refused without any record being read.
    const params = paramsWithQuery(match.route, match.params, request.query);
    const principal = await enforce({
      principal: request.principal,
      operation: match.route.operation,
      params,
      body: request.body,
      memberships: deps.stores.memberships,
      nodes: deps.stores.executionNodes,
      dispatches: deps.stores.dispatches,
      programContracts: deps.stores.programContracts,
      runs: deps.stores.runs,
      scopedTokens: deps.stores.scopedTokens,
      clock: deps.clock,
      projectOrgs:
        deps.projectOrgs ??
        createProjectOrgCache({ projects: deps.stores.projects, clock: deps.clock }),
    });
    return await match.route.handler({ deps, request, params, principal });
  } catch (error) {
    return toErrorResponse(error, {
      route: `${request.method.toUpperCase()} ${match.route.path}`,
      bodyMasked: MASKED_BODY_OPERATIONS.has(match.route.operation),
    });
  }
};
