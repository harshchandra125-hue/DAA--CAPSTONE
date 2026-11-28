import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { buildAdjacency, buildEgoNetwork, bfsShortestPath, dfsReachable } from "./graph.js";

const API = "http://localhost:5000/api";
const getToken = () => localStorage.getItem("token");

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}

function Avatar({ name = "User", size = "normal" }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(x => x[0]?.toUpperCase()).join("") || "U";
  return <span className={`avatar avatar-${size}`} aria-label={name}>{initials}</span>;
}

// ---------- Demo mode: sample network for presentations (no database needed) ----------
const DEMO_NAMES = {
  u1: "AaravMehta", u2: "IshaSharma", u3: "RohanVerma", u4: "AnanyaGupta", u5: "SanaKhan",
  u6: "MeeraJoshi", u7: "DevMalhotra", u8: "AdityaRao", u9: "KabirSingh", u10: "PriyaNair",
  u11: "TaraDas", u12: "YashKapoor", u13: "NishaPatel", u14: "VikramSethi", u15: "ZoyaAli"
};

function createDemo() {
  return {
    links: [
      ["me", "u1"], ["me", "u2"], ["me", "u3"], ["me", "u4"],
      ["u1", "u2"], ["u2", "u3"], ["u3", "u4"], ["u1", "u4"],
      ["u1", "u5"], ["u2", "u6"], ["u3", "u7"], ["u4", "u7"],
      ["u2", "u8"], ["u1", "u8"], ["u6", "u8"]
    ],
    incoming: ["u9", "u10", "u11"],
    outgoing: ["u12"]
  };
}

function demoView(d, myName) {
  const name = id => (id === "me" ? myName : DEMO_NAMES[id] || "User");
  const toUser = id => ({ _id: id, username: name(id) });
  const adj = buildAdjacency(d.links.map(([user, friend]) => ({ user, friend })));
  const ego = buildEgoNetwork(adj, "me");
  const myFriends = adj.get("me") || new Set();
  const nodes = ego.nodes.map(({ connectedThroughIds, ...n }, i) => ({
    ...n,
    username: name(n.id),
    joinedAt: new Date(Date.now() - (i + 3) * 9 * 864e5).toISOString(),
    connectedThrough: connectedThroughIds.map(name)
  }));
  const everyone = Object.keys(DEMO_NAMES);
  const mutual = id => [...(adj.get(id) || [])].filter(f => myFriends.has(f)).length;
  const discover = everyone.filter(id => !myFriends.has(id) && !d.outgoing.includes(id));
  const suggestions = everyone
    .filter(id => !myFriends.has(id) && !d.outgoing.includes(id) && !d.incoming.includes(id))
    .map(id => ({ id, username: name(id), mutualConnections: mutual(id) }))
    .sort((a, b) => b.mutualConnections - a.mutualConnections)
    .slice(0, 6);
  return {
    name, adj,
    dashboard: {
      people: discover.map(toUser),
      incoming: d.incoming.map(id => ({ id: "req-" + id, sender: toUser(id) })),
      outgoing: d.outgoing.map(id => ({ id: "req-" + id, receiver: toUser(id) })),
      friends: [...myFriends].map(toUser)
    },
    network: { nodes, edges: ego.edges, stats: ego.stats, suggestions }
  };
}

function NetworkGraph({ network, positions, onConnect, busy, label }) {
  const me = network.nodes.find(n => n.level === 0);
  const hasFriends = network.nodes.some(n => n.level === 1);
  const ghosts = hasFriends ? [] : (network.suggestions || []);
  if (!me) return <div className="graph-empty"><strong>Loading your graph...</strong><span>If this stays, check that the server is running.</span></div>;
  return (
    <svg viewBox="0 0 600 380" role="img" aria-label={label}>
      <circle cx="300" cy="185" r="112" className="network-ring direct-ring"/>
      <circle cx="300" cy="185" r="165" className="network-ring second-ring"/>
      {ghosts.map(g => {
        const a = positions[me.id], b = positions[g.id];
        return a && b ? <line key={`ghost-${g.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="network-edge ghost-edge"/> : null;
      })}
      {network.edges.map((edge, index) => {
        const a = positions[edge.source], b = positions[edge.target];
        return a && b ? <line key={`${edge.source}-${edge.target}-${index}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="network-edge"/> : null;
      })}
      {network.nodes.map(node => {
        const point = positions[node.id];
        if (!point) return null;
        const radius = node.level === 0 ? 27 : node.level === 1 ? 21 : 17;
        return <g key={node.id} className={`network-node level-${node.level}`} transform={`translate(${point.x},${point.y})`}>
          <circle r={radius}/>
          <text y="4">{node.level === 0 ? "YOU" : (node.username || "U").slice(0, 2).toUpperCase()}</text>
          <title>{node.username} - {node.connectionCount} connections</title>
        </g>;
      })}
      {ghosts.map(g => {
        const point = positions[g.id];
        if (!point) return null;
        return <g key={g.id} className="network-node ghost" transform={`translate(${point.x},${point.y})`}
                  onClick={() => !busy && onConnect(g.id)} style={{ cursor: busy ? "default" : "pointer" }}>
          <circle r="21"/>
          <text y="4">{(g.username || "U").slice(0, 2).toUpperCase()}</text>
          <text y="36" className="ghost-label">{g.username.length > 10 ? g.username.slice(0, 9) + "..." : g.username}</text>
          <title>Click to send {g.username} a friend request</title>
        </g>;
      })}
    </svg>
  );
}

function App() {
  const [user, setUser] = useState(JSON.parse(localStorage.getItem("user") || "null"));
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ username: "", password: "" });
  const [dashboard, setDashboard] = useState({ people: [], incoming: [], outgoing: [], friends: [] });
  const [network, setNetwork] = useState({ nodes: [], edges: [], suggestions: [], stats: { directConnections: 0, secondDegreeConnections: 0, peopleInNetwork: 0, connectionsBetweenNetworkMembers: 0 } });
  const [message, setMessage] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [demoData, setDemoData] = useState(createDemo);

  async function loadDashboard() {
    if (demo) return;
    const [dash, net] = await Promise.allSettled([
      api("/social/dashboard"),
      api("/social/network")
    ]);
    if (dash.status === "fulfilled") setDashboard(dash.value);
    if (net.status === "fulfilled") setNetwork({ suggestions: [], ...net.value });
    const failed = [dash, net].find(r => r.status === "rejected");
    if (failed) {
      setMessage(failed.reason?.message === "Login required." || failed.reason?.message === "Invalid or expired token."
        ? "Session expired - please log in again."
        : `Could not load everything: ${failed.reason?.message}. Is the server running on port 5000?`);
    }
  }

  useEffect(() => {
    if (demo) {
      const v = demoView(demoData, user?.username || "You");
      setDashboard(v.dashboard);
      setNetwork(v.network);
    } else if (user && getToken()) {
      loadDashboard();
    }
  }, [user, demo, demoData]);

  function enterDemo() {
    setDemoData(createDemo());
    if (!user) setUser({ id: "me", username: "DemoUser" });
    setAnalysis(null);
    setMessage("");
    setDemo(true);
  }

  function exitDemo() {
    setAnalysis(null);
    setMessage("");
    if (getToken()) setDemo(false);
    else { setDemo(false); setUser(null); }
  }

  function demoAction(path) {
    const m = path.match(/^\/social\/requests\/([^/]+)(?:\/(accept|reject))?$/);
    if (!m) return "Done (demo).";
    const [, id, verb] = m;
    if (verb) {
      const uid = id.replace("req-", "");
      setDemoData(d => ({
        ...d,
        incoming: d.incoming.filter(x => x !== uid),
        links: verb === "accept" ? [...d.links, ["me", uid]] : d.links
      }));
      return verb === "accept" ? "Friend request accepted (demo) - watch the graph grow!" : "Request rejected (demo).";
    }
    setDemoData(d => ({ ...d, outgoing: [...d.outgoing, id] }));
    return "Friend request sent (demo).";
  }

  async function submitAuth(e) {
    e.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      const result = await api(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify(form)
      });
      localStorage.setItem("token", result.token);
      localStorage.setItem("user", JSON.stringify(result.user));
      setUser(result.user);
      setMessage(mode === "login" ? "Welcome back!" : "Your account is ready!");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setDemo(false);
    setUser(null);
    setAnalysis(null);
    setMessage("");
  }

  async function action(path) {
    if (demo) { setMessage(demoAction(path)); return; }
    setBusy(true);
    try {
      const result = await api(path, { method: "POST" });
      setMessage(result.message || "Your action was completed.");
      await loadDashboard();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function analyze(id) {
    if (demo) {
      const v = demoView(demoData, user?.username || "You");
      const path = bfsShortestPath(v.adj, "me", id);
      const a = v.adj.get("me") || new Set(), b = v.adj.get(id) || new Set();
      setAnalysis({
        shortestPath: path ? path.map(x => ({ id: x, username: v.name(x) })) : null,
        mutualFriends: [...a].filter(x => b.has(x)).map(x => ({ id: x, username: v.name(x) })),
        reachableCount: dfsReachable(v.adj, "me").length
      });
      setMessage("");
      return;
    }
    setBusy(true);
    try {
      setAnalysis(await api(`/social/analysis/${id}`));
      setMessage("");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  const networkPositions = useMemo(() => {
    const center = { x: 300, y: 185 };
    const nodes = network.nodes || [];
    const direct = nodes.filter(n => n.level === 1);
    const second = nodes.filter(n => n.level === 2);
    const meNode = nodes.find(n => n.level === 0);
    const positions = {};
    if (meNode) positions[meNode.id] = center;

    const ring = (list, radius, offset = 0) => list.forEach((node, index) => {
      const angle = (2 * Math.PI * index / Math.max(list.length, 1)) - Math.PI / 2 + offset;
      positions[node.id] = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
    });
    ring(direct, 112);
    ring(second, 165, Math.PI / Math.max(second.length, 1));
    // No friends yet: show suggested people as "ghost" nodes on the inner ring
    if (!direct.length) ring(network.suggestions || [], 112);
    return positions;
  }, [network.nodes, network.suggestions, user]);

  const filteredPeople = useMemo(
    () => dashboard.people.filter(p => p.username.toLowerCase().includes(search.toLowerCase())),
    [dashboard.people, search]
  );

  if (!user) {
    return (
      <main className="auth auth-redesigned">
        <div className="auth-brand"><span className="brand-mark">S</span><span>Social<span className="brand-accent">Circle</span></span></div>
        <div className="auth-eyebrow">YOUR PEOPLE. YOUR NETWORK.</div>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-subtitle">Build meaningful connections and explore your network.</p>
        <form onSubmit={submitAuth}>
          <label>Username</label>
          <input placeholder="Enter your username" minLength="3" required value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} />
          <label>Password</label>
          <input type="password" placeholder="At least 6 characters" minLength="6" required value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          <button disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"} <span>→</span></button>
        </form>
        <div className="auth-switch">
          {mode === "login" ? "New to SocialCircle?" : "Already have an account?"}
          <button className="link" onClick={() => { setMode(mode === "login" ? "register" : "login"); setMessage(""); }}>
            {mode === "login" ? "Create account" : "Sign in"}
          </button>
        </div>
        <button type="button" className="demo-button" onClick={enterDemo}>▶ View demo (no login needed)</button>
        {message && <p className="auth-message">{message}</p>}
        <div className="auth-footer">A smarter way to stay connected</div>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand"><span className="brand-mark">S</span><span>Social<span className="brand-accent">Circle</span></span></div>
        <div className="sidebar-label">WORKSPACE</div>
        <button type="button" className="side-nav active" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><span>▦</span> Overview</button>
        <button type="button" className="side-nav" onClick={() => document.getElementById("friends")?.scrollIntoView({ behavior: "smooth" })}><span>♧</span> My connections</button>
        <button type="button" className="side-nav" onClick={() => document.getElementById("requests")?.scrollIntoView({ behavior: "smooth" })}><span>↗</span> Requests <span className="nav-count">{dashboard.incoming.length}</span></button>
        <button type="button" className="side-nav" onClick={() => document.getElementById("network")?.scrollIntoView({ behavior: "smooth" })}><span>◎</span> My network</button>
        <div className="sidebar-bottom">
          <div className="sidebar-label">SIGNED IN AS</div>
          <div className="profile-mini"><Avatar name={user.username}/><div><strong>{user.username}</strong><small>Member</small></div></div>
          <button className="sidebar-logout" onClick={logout}>↪ Log out</button>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div><span className="topbar-kicker">SOCIAL NETWORK / OVERVIEW</span><h1>Your community, at a glance.</h1></div>
          <div className="topbar-actions"><button className="demo-toggle" onClick={demo ? exitDemo : enterDemo}>{demo ? "Exit demo" : "▶ Demo mode"}</button><span className="status-dot"></span><span className="online-label">Network workspace</span><Avatar name={user.username} size="small"/></div>
        </header>

        {demo && <div className="demo-banner"><span><b>Demo mode</b> - sample data for presentation, nothing is saved. Accept requests and click Analyze to try it.</span><button onClick={enterDemo}>Reset demo</button></div>}

        {message && <div className="notice notice-modern"><span className="notice-icon">✓</span><span>{message}</span><button className="notice-close" onClick={() => setMessage("")}>×</button></div>}

        <section className="welcome-banner">
          <div className="welcome-copy">
            <span className="banner-tag">YOUR NETWORK IS YOUR SUPERPOWER</span>
            <h2>Good to see you, {user.username} <span>✦</span></h2>
            <p>Grow your circle, discover shared connections, and see how your community links together.</p>
            <button className="banner-button" onClick={() => document.getElementById("discover")?.scrollIntoView({ behavior: "smooth" })}>Discover people <span>→</span></button>
          </div>
          <div className="banner-art" aria-hidden="true">
            <div className="orbit orbit-one"></div><div className="orbit orbit-two"></div>
            <span className="orbit-node node-a">A</span><span className="orbit-node node-b">M</span><span className="orbit-node node-c">J</span>
            <span className="orbit-center"><span>✦</span></span>
          </div>
        </section>

        <div className="section-heading"><div><span className="section-kicker">YOUR COMMUNITY</span><h2>Network overview</h2></div><button className="refresh-button" onClick={loadDashboard}>↻ Refresh</button></div>

        <section className="stats-grid">
          <article className="stat-card"><div className="stat-top"><span className="stat-icon violet">♧</span><span className="stat-label">Friends</span></div><strong>{dashboard.friends.length}</strong><small>People in your circle</small></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-icon orange">↗</span><span className="stat-label">Pending requests</span></div><strong>{dashboard.incoming.length}</strong><small>Waiting for your response</small></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-icon blue">✦</span><span className="stat-label">People to discover</span></div><strong>{dashboard.people.length}</strong><small>New connections available</small></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-icon green">⌘</span><span className="stat-label">Network insights</span></div><strong>{analysis ? "Ready" : "Explore"}</strong><small>Graph-powered analysis</small></article>
        </section>

        <section className="content-grid">
          <article className="content-card discover-card" id="discover">
            <div className="card-heading"><div><span className="section-kicker">EXPAND YOUR CIRCLE</span><h2>People to connect</h2></div><span className="card-count">{dashboard.people.length}</span></div>
            <div className="search-wrap"><span>⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search people..." aria-label="Search people"/></div>
            {filteredPeople.map(p => <div className="person-row" key={p._id}><Avatar name={p.username}/><div className="person-info"><strong>{p.username}</strong><small>Suggested connection</small></div><button onClick={() => action(`/social/requests/${p._id}`)} disabled={busy}>Connect <span>+</span></button></div>)}
            {!filteredPeople.length && <div className="empty-state"><span className="empty-icon">✦</span><strong>{search ? "No matches found" : "You're all caught up"}</strong><p>{search ? "Try another username." : "New people will appear here as they join the network."}</p></div>}
          </article>

          <article className="content-card requests-card" id="requests">
            <div className="card-heading"><div><span className="section-kicker">STAY IN THE LOOP</span><h2>Friend requests</h2></div><span className="card-count warm">{dashboard.incoming.length}</span></div>
            {dashboard.incoming.map(r => <div className="person-row" key={r.id}><Avatar name={r.sender.username}/><div className="person-info"><strong>{r.sender.username}</strong><small>Wants to connect</small></div><div className="request-actions"><button onClick={() => action(`/social/requests/${r.id}/accept`)} disabled={busy}>Accept</button><button className="reject-button" onClick={() => action(`/social/requests/${r.id}/reject`)} disabled={busy} aria-label="Reject request">×</button></div></div>)}
            {!dashboard.incoming.length && <div className="empty-state compact"><span className="empty-icon warm-icon">↗</span><strong>No pending requests</strong><p>When someone sends you a request, it will show up here.</p></div>}
          </article>

          <article className="content-card sent-card" id="sent-requests">
            <div className="card-heading"><div><span className="section-kicker">WAITING FOR THEM</span><h2>Requests sent</h2></div><span className="card-count">{dashboard.outgoing?.length || 0}</span></div>
            {(dashboard.outgoing || []).map(r => <div className="person-row" key={r.id}><Avatar name={r.receiver.username}/><div className="person-info"><strong>{r.receiver.username}</strong><small>Request pending · They need to accept</small></div><span className="pending-pill">Pending</span></div>)}
            {!dashboard.outgoing?.length && <div className="empty-state compact"><strong>No outgoing requests</strong><p>Requests you send will appear here until they accept or reject.</p></div>}
          </article>

          <article className="content-card friends-card" id="friends">
            <div className="card-heading"><div><span className="section-kicker">YOUR INNER CIRCLE</span><h2>Your friends</h2></div><span className="card-count green-count">{dashboard.friends.length}</span></div>
            {dashboard.friends.map(f => <div className="person-row" key={f._id}><Avatar name={f.username}/><div className="person-info"><strong>{f.username}</strong><small>Connected</small></div><button className="analyze-button" onClick={() => analyze(f._id)} disabled={busy}>Analyze ↗</button></div>)}
            {!dashboard.friends.length && <div className="empty-state compact"><span className="empty-icon green-icon">♧</span><strong>Your circle starts here</strong><p>Connect with people to unlock network insights and mutual friend analysis.</p></div>}
          </article>

          <article className="content-card insights-card">
            <div className="card-heading"><div><span className="section-kicker">GRAPH INTELLIGENCE</span><h2>Connection insights</h2></div><span className="insight-badge">DSA</span></div>
            <div className="insights-network-visual">
              <NetworkGraph network={network} positions={networkPositions} busy={busy} label="Live graph of your social network" onConnect={id => action(`/social/requests/${id}`)} />
              <div className="network-legend"><span><i className="legend-you"/>You</span><span><i className="legend-direct"/>Direct friend</span><span><i className="legend-second"/>2nd degree</span></div>
            </div>
            {!analysis ? <div className="insight-placeholder"><div><strong>Understand how your network connects</strong><p>Live graph from accepted connections. Select <b>Analyze</b> beside a friend for BFS shortest path, mutual friends, and DFS reachable users.</p></div></div> :
              <div className="analysis-results"><div className="result-item"><span>BFS shortest path</span><strong>{analysis.shortestPath?.map(x => x.username).join(" → ") || "No path found"}</strong></div><div className="result-item"><span>Mutual friends</span><strong>{analysis.mutualFriends.map(x => x.username).join(", ") || "None"}</strong></div><div className="result-item"><span>DFS reachable users</span><strong>{analysis.reachableCount}</strong></div></div>}
          </article>
        </section>

        <section className="network-section content-card" id="network">
          <div className="card-heading">
            <div><span className="section-kicker">YOUR REAL CONNECTION GRAPH</span><h2>My network</h2></div>
            <button className="refresh-button" onClick={loadDashboard}>↻ Update network</button>
          </div>
          <p className="network-intro">This graph comes from accepted friendships saved in MongoDB. You are in the center, direct friends are the inner ring, and friends-of-friends are the outer ring.</p>
          <div className="network-stats">
            <div><strong>{network.stats.directConnections}</strong><span>Direct friends</span></div>
            <div><strong>{network.stats.secondDegreeConnections}</strong><span>Friends of friends</span></div>
            <div><strong>{network.stats.peopleInNetwork}</strong><span>People in network</span></div>
            <div><strong>{network.stats.connectionsBetweenNetworkMembers}</strong><span>Network links</span></div>
          </div>
          <>
            <div className="network-visual">
              <NetworkGraph network={network} positions={networkPositions} busy={busy} label="Your social connection network" onConnect={id => action(`/social/requests/${id}`)} />
              <div className="network-legend"><span><i className="legend-you"/>You</span><span><i className="legend-direct"/>Direct friend</span><span><i className="legend-second"/>2nd degree</span>{!network.nodes.some(n => n.level === 1) && <span><i className="legend-ghost"/>Suggested (click to connect)</span>}</div>
            </div>
            {!network.nodes.some(n => n.level === 1) && <div className="network-detail-list">
              <h3>Start your network</h3>
              <p className="network-intro">You have no connections yet, so the graph shows people you could connect with. Click a dashed circle or use the buttons below - once someone accepts, they become a real link in your graph.</p>
              {(network.suggestions || []).map(s => <div className="network-detail-row" key={s.id}>
                <Avatar name={s.username}/>
                <div className="person-info"><strong>{s.username}</strong><small>{s.mutualConnections ? `${s.mutualConnections} mutual friends` : "New on SocialCircle"}</small></div>
                <button onClick={() => action(`/social/requests/${s.id}`)} disabled={busy}>Connect <span>+</span></button>
              </div>)}
              {!(network.suggestions || []).length && <div className="empty-state compact"><strong>No other users yet</strong><p>Register a second account or run the demo seed script to see the graph come alive.</p></div>}
            </div>}
            {network.nodes.some(n => n.level === 1) && <div className="network-detail-list">
              <h3>People in your network</h3>
              {network.nodes.filter(node => node.level !== 0).map(node => <div className="network-detail-row" key={node.id}>
                <Avatar name={node.username}/>
                <div className="person-info"><strong>{node.username}</strong><small>{node.level === 1 ? "Direct connection" : `Connected through ${(node.connectedThrough || []).join(", ") || "your network"}`} · {node.mutualConnections} mutual · {node.joinedAt ? `Member since ${new Date(node.joinedAt).toLocaleDateString()}` : "Member"}</small></div>
                <button className="analyze-button" onClick={() => analyze(node.id)} disabled={busy}>Analyze ↗</button><span className={`degree-pill degree-${node.level}`}>{node.level === 1 ? "1st" : "2nd"} degree</span>
                <span className="connection-count">{node.connectionCount} links</span>
              </div>)}
            </div>}
          </>
        </section>

        <footer className="app-footer"><span><b>SocialCircle</b> · Graph-based social network</span><span>Built with MERN & DSA</span></footer>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
