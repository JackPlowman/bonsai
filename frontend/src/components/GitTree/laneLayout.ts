import type { CommitNode } from "@/types/ipc";

export const LANE_COLORS = [
  "#34d399", // emerald
  "#38bdf8", // sky
  "#a78bfa", // violet
  "#fbbf24", // amber
  "#fb7185", // rose
  "#22d3ee", // cyan
  "#818cf8", // indigo
  "#a3e635", // lime
] as const;

export interface GraphNode {
  row: number;
  sha: string;
  lane: number;
  color: string;
  commit: CommitNode;
  isHead: boolean;
}

export interface GraphEdge {
  fromRow: number;
  fromLane: number;
  toRow: number;
  toLane: number;
  color: string;
}

export interface CommitGraphLayout {
  nodes: GraphNode[];
  edges: GraphEdge[];
  maxLanes: number;
}

export function laneColor(lane: number): string {
  const index = Math.abs(lane) % LANE_COLORS.length;
  return LANE_COLORS[index] ?? LANE_COLORS[0];
}

/**
 * Computes a deterministic multi-lane commit DAG layout suitable for GitKraken-style
 * SVG Bezier rail rendering. Each active lane tracks at most one expected parent SHA.
 */
export function computeCommitGraphLayout(commits: CommitNode[]): CommitGraphLayout {
  if (commits.length === 0) {
    return { nodes: [], edges: [], maxLanes: 1 };
  }

  const rowBySha = new Map<string, number>();
  commits.forEach((commit, idx) => {
    rowBySha.set(commit.sha, idx);
  });

  // Active lanes hold the SHA of the next expected commit in that lane, or null if free.
  const activeLanes: (string | null)[] = [];
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  let maxLanes = 1;

  for (let row = 0; row < commits.length; row++) {
    const commit = commits[row];
    if (!commit) {
      continue;
    }

    // Find all lanes currently waiting for this commit.
    const matchingLanes: number[] = [];
    for (let i = 0; i < activeLanes.length; i++) {
      if (activeLanes[i] === commit.sha) {
        matchingLanes.push(i);
      }
    }

    let lane: number;
    if (matchingLanes.length > 0 && matchingLanes[0] !== undefined) {
      lane = matchingLanes[0];
      // Collapse duplicate lanes converging on this commit.
      for (const extraLane of matchingLanes.slice(1)) {
        activeLanes[extraLane] = null;
      }
    } else {
      const freeIndex = activeLanes.indexOf(null);
      if (freeIndex !== -1) {
        lane = freeIndex;
      } else {
        lane = activeLanes.length;
        activeLanes.push(null);
      }
    }

    const color = laneColor(lane);
    nodes.push({
      row,
      sha: commit.sha,
      lane,
      color,
      commit,
      isHead: commit.refs.some((ref) => ref.isHead || ref.kind === "head"),
    });

    // Clear this lane's reservation before assigning parents.
    activeLanes[lane] = null;

    // Track lane assignment for parents that exist in our visible commit list.
    commit.parents.forEach((parentSha, parentIndex) => {
      const parentRow = rowBySha.get(parentSha);
      if (parentRow === undefined || parentRow <= row) {
        return;
      }

      const existingLane = activeLanes.indexOf(parentSha);
      let targetLane: number;
      if (parentIndex === 0 && existingLane === -1) {
        targetLane = lane;
        activeLanes[targetLane] = parentSha;
      } else if (existingLane !== -1) {
        targetLane = existingLane;
      } else {
        const freeSlot = activeLanes.indexOf(null);
        if (freeSlot !== -1) {
          targetLane = freeSlot;
          activeLanes[targetLane] = parentSha;
        } else {
          targetLane = activeLanes.length;
          activeLanes.push(parentSha);
        }
      }

      edges.push({
        fromRow: row,
        fromLane: lane,
        toRow: parentRow,
        toLane: targetLane,
        color: targetLane === lane ? color : laneColor(targetLane),
      });
    });

    maxLanes = Math.max(maxLanes, activeLanes.length, lane + 1);
  }

  return { nodes, edges, maxLanes };
}

/**
 * Generates an SVG cubic Bezier path connecting two commit nodes across rows and lanes.
 */
export function buildBezierPath(
  edge: GraphEdge,
  rowHeight: number,
  laneWidth: number,
  paddingX: number,
): string {
  const x1 = paddingX + edge.fromLane * laneWidth;
  const y1 = edge.fromRow * rowHeight + rowHeight / 2;
  const x2 = paddingX + edge.toLane * laneWidth;
  const y2 = edge.toRow * rowHeight + rowHeight / 2;

  if (x1 === x2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  const midY = y1 + (y2 - y1) * 0.5;
  return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
}
