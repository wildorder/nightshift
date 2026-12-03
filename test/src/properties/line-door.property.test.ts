/**
 * S-01 — the line's door, as properties: a program never accepted never
 * reaches the queue or a batch, and an accepted head is queued.
 */
import type { CommitSha, LineRecord, ProgramId } from "@nightshift/contracts";
import {
  acceptAtDoor,
  createFixtures,
  discardAtDoor,
  doorEntryOf,
  enterLine,
  makeLineRecord,
} from "@nightshift/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

const f = createFixtures();
const P = f.ids.next("prog") as ProgramId;
const sha = fc.integer({ min: 0, max: 15 }).map((n) => n.toString(16).repeat(40) as CommitSha);
const at = (n: number) => new Date(Date.UTC(2026, 9, 27, 0, 0, n)).toISOString();

type Step = { kind: "enter"; upTo: CommitSha } | { kind: "discard" };
const step = fc.oneof(
  sha.map((upTo): Step => ({ kind: "enter", upTo })),
  fc.constant<Step>({ kind: "discard" }),
);

const mentions = (record: LineRecord): boolean =>
  record.queue.some((e) => e.program === P) ||
  (record.batch?.entries ?? []).some((e) => e.program === P);

describe("line door properties", () => {
  it("a program never accepted is never queued or batched", () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
        let record = makeLineRecord(f);
        steps.forEach((s, i) => {
          if (s.kind === "enter")
            record = enterLine(record, { program: P, upTo: s.upTo }, true, at(i));
          else {
            const c = discardAtDoor(record, P, "owner", "no", at(i));
            if (c.ok) record = c.record;
          }
          expect(mentions(record)).toBe(false);
        });
      }),
    );
  });

  it("after acceptAtDoor the door's head is in the queue", () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
        let record = makeLineRecord(f);
        steps.forEach((s, i) => {
          if (s.kind === "enter")
            record = enterLine(record, { program: P, upTo: s.upTo }, true, at(i));
          else {
            const c = discardAtDoor(record, P, "owner", "no", at(i));
            if (c.ok) record = c.record;
          }
        });
        const c = acceptAtDoor(record, P, "owner", at(99));
        if (!c.ok) {
          expect(doorEntryOf(record, P)).toBeUndefined();
          return;
        }
        const head = doorEntryOf(c.record, P)?.upTo;
        expect(c.record.queue.some((e) => e.program === P && e.upTo === head)).toBe(true);
      }),
    );
  });
});
