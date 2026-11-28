// Pure graph helpers (no DB access) so they are easy to test.

// Build an UNDIRECTED adjacency list. Friendship rows are stored in both
// directions, but we add both ways here anyway so a single missing row
// can never break BFS / DFS / the network graph.
export function buildAdjacency(rows) {
  const graph = new Map();
  const add = (a, b) => {
    if (a === b) return;
    if (!graph.has(a)) graph.set(a, new Set());
    graph.get(a).add(b);
  };
  for (const row of rows) {
    const a = String(row.user), b = String(row.friend);
    add(a, b);
    add(b, a);
  }
  return graph;
}

// Ego network: me (level 0), direct friends (level 1), friends-of-friends (level 2).
export function buildEgoNetwork(graph, me, maxSecond = 24) {
  const direct = [...(graph.get(me) || [])];
  const directSet = new Set(direct);

  // friend-of-friend -> which of my friends connect me to them
  const via = new Map();
  for (const friend of direct) {
    for (const other of graph.get(friend) || []) {
      if (other === me || directSet.has(other)) continue;
      if (!via.has(other)) via.set(other, []);
      via.get(other).push(friend);
    }
  }
  const second = [...via.entries()]
    .sort((x, y) => y[1].length - x[1].length)
    .slice(0, maxSecond)
    .map(([id]) => id);

  const level = new Map([[me, 0]]);
  direct.forEach(id => level.set(id, 1));
  second.forEach(id => level.set(id, 2));
  const members = [me, ...direct, ...second];

  const edges = [];
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      if (graph.get(members[i])?.has(members[j]))
        edges.push({ source: members[i], target: members[j] });
    }
  }

  const myFriends = graph.get(me) || new Set();
  const nodes = members.map(id => {
    const friends = graph.get(id) || new Set();
    const lvl = level.get(id);
    const mutual = lvl === 1 ? [...friends].filter(f => myFriends.has(f)).length
                 : lvl === 2 ? (via.get(id) || []).length : 0;
    return {
      id, level: lvl,
      connectionCount: friends.size,
      mutualConnections: mutual,
      connectedThroughIds: lvl === 2 ? (via.get(id) || []) : []
    };
  });

  return {
    nodes, edges,
    stats: {
      directConnections: direct.length,
      secondDegreeConnections: via.size,
      peopleInNetwork: members.length - 1,
      connectionsBetweenNetworkMembers: edges.length
    }
  };
}

// BFS shortest path in an unweighted graph. Uses parent pointers (O(V+E)).
export function bfsShortestPath(graph, start, target) {
  if (start === target) return [start];
  const parent = new Map([[start, null]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head];
    for (const next of graph.get(node) || []) {
      if (parent.has(next)) continue;
      parent.set(next, node);
      if (next === target) {
        const path = [];
        for (let cur = target; cur !== null; cur = parent.get(cur)) path.push(cur);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

// DFS: every user reachable from start (excluding start itself).
export function dfsReachable(graph, start) {
  const stack = [start], visited = new Set();
  while (stack.length) {
    const node = stack.pop();
    if (visited.has(node)) continue;
    visited.add(node);
    for (const next of graph.get(node) || []) stack.push(next);
  }
  visited.delete(start);
  return [...visited];
}
