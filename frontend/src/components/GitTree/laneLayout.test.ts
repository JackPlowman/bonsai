import {
  type Arbitrary,
  assert,
  constant,
  integer,
  property,
  tuple,
  uniqueArray,
} from "fast-check";
import { describe, expect, it } from "vitest";

import { buildBezierPath, computeCommitGraphLayout } from "@/components/GitTree/laneLayout";
import type { CommitNode } from "@/types/ipc";

function dagArbitrary(): Arbitrary<CommitNode[]> {
  return integer({ min: 0, max: 20 }).chain((count) => {
    if (count === 0) {
      return constant<CommitNode[]>([]);
    }
    const parentSpecs = Array.from({ length: count }, (_, idx) => {
      const remaining = count - idx - 1;
      if (remaining === 0) {
        return constant<number[]>([]);
      }
      return uniqueArray(integer({ min: idx + 1, max: count - 1 }), {
        maxLength: Math.min(2, remaining),
      });
    });

    return tuple(...parentSpecs).map((specs) =>
      specs.map((parentIndices, idx): CommitNode => ({
        sha: `sha-${idx}`,
        shortSha: `s${idx}`,
        parents: parentIndices.map((p) => `sha-${p}`),
        refs: idx === 0 ? [{ name: "main", kind: "branch", isHead: true }] : [],
        subject: `Commit ${idx}`,
        author: "Test Author",
        relativeDate: `${idx}m ago`,
        timestamp: 1_766_700_000 - idx * 60,
      })),
    );
  });
}

describe("computeCommitGraphLayout", () => {
  it("preserves node count, valid bounds, edge directionality, and determinism", async () => {
    await assert(
      property(dagArbitrary(), (commits) => {
        const first = computeCommitGraphLayout(commits);
        const second = computeCommitGraphLayout(commits);

        expect(first).toEqual(second);
        expect(first.nodes).toHaveLength(commits.length);
        expect(first.maxLanes).toBeGreaterThanOrEqual(1);

        for (const node of first.nodes) {
          expect(node.lane).toBeGreaterThanOrEqual(0);
          expect(node.lane).toBeLessThan(first.maxLanes);
          expect(Number.isInteger(node.lane)).toBe(true);
        }

        for (const edge of first.edges) {
          expect(edge.fromRow).toBeGreaterThanOrEqual(0);
          expect(edge.toRow).toBeGreaterThan(edge.fromRow);
          expect(edge.toRow).toBeLessThan(commits.length);
          expect(edge.fromLane).toBeGreaterThanOrEqual(0);
          expect(edge.fromLane).toBeLessThan(first.maxLanes);
          expect(edge.toLane).toBeGreaterThanOrEqual(0);
          expect(edge.toLane).toBeLessThan(first.maxLanes);

          const path = buildBezierPath(edge, 36, 18, 12);
          expect(path.startsWith("M ")).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("handles merge commits with straight and Bezier paths", () => {
    const commits: CommitNode[] = [
      {
        sha: "merge",
        shortSha: "merge00",
        parents: ["p1", "p2"],
        refs: [{ name: "main", kind: "branch", isHead: true }],
        subject: "Merge feature",
        author: "Dev",
        relativeDate: "now",
        timestamp: 300,
      },
      {
        sha: "p1",
        shortSha: "p100000",
        parents: ["root"],
        refs: [],
        subject: "Mainline",
        author: "Dev",
        relativeDate: "1m ago",
        timestamp: 200,
      },
      {
        sha: "p2",
        shortSha: "p200000",
        parents: ["root"],
        refs: [{ name: "feat/x", kind: "branch", isHead: false }],
        subject: "Feature",
        author: "Dev",
        relativeDate: "2m ago",
        timestamp: 150,
      },
      {
        sha: "root",
        shortSha: "root000",
        parents: [],
        refs: [],
        subject: "Root",
        author: "Dev",
        relativeDate: "3m ago",
        timestamp: 100,
      },
    ];

    const layout = computeCommitGraphLayout(commits);
    expect(layout.maxLanes).toBeGreaterThanOrEqual(2);
    expect(layout.edges).toHaveLength(4);
    expect(layout.edges.some((e) => e.fromLane !== e.toLane)).toBe(true);
  });
});
