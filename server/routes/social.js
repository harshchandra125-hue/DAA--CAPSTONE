import express from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import FriendRequest from "../models/FriendRequest.js";
import Friendship from "../models/Friendship.js";
import auth from "../middleware/auth.js";
import { buildAdjacency, buildEgoNetwork, bfsShortestPath, dfsReachable } from "../utils/graph.js";

const router = express.Router();
router.use(auth);

const idString = (id) => String(id);

async function loadGraph() {
  return buildAdjacency(await Friendship.find().lean());
}

// Friendship is stored in both directions (A->B and B->A).
async function makeFriends(a, b) {
  for (const [user, friend] of [[a, b], [b, a]]) {
    await Friendship.updateOne({ user, friend }, { $setOnInsert: { user, friend } }, { upsert: true });
  }
}

router.get("/dashboard", async (req, res) => {
  try {
    const me = req.userId;
    const outgoingReqs = await FriendRequest.find({ sender: me, status: "pending" })
      .populate("receiver", "username");
    const incoming = await FriendRequest.find({ receiver: me, status: "pending" })
      .populate("sender", "username");
    const friends = await Friendship.find({ user: me }).populate("friend", "username");

    const validFriends = friends.filter(f => f.friend);          // skip deleted users
    const validOutgoing = outgoingReqs.filter(r => r.receiver);
    const validIncoming = incoming.filter(r => r.sender);

    const exclude = [
      me,
      ...validFriends.map(f => idString(f.friend._id)),
      ...validOutgoing.map(r => idString(r.receiver._id))
    ];
    const people = await User.find({ _id: { $nin: exclude } }).select("username").limit(100);

    res.json({
      people,
      incoming: validIncoming.map(r => ({ id: r._id, sender: r.sender })),
      outgoing: validOutgoing.map(r => ({ id: r._id, receiver: r.receiver })),
      friends: validFriends.map(f => f.friend)
    });
  } catch (err) {
    console.error("dashboard:", err);
    res.status(500).json({ message: "Could not load dashboard." });
  }
});

// Ego-network graph (you -> friends -> friends of friends) + suggestions.
router.get("/network", async (req, res) => {
  try {
    const me = idString(req.userId);
    const graph = await loadGraph();
    const ego = buildEgoNetwork(graph, me);

    // Suggestions: people you could connect with. Ranked by mutual friends,
    // then newest members. This is what keeps the graph useful with 0 friends.
    const myFriends = graph.get(me) || new Set();
    const pending = await FriendRequest.find({
      status: "pending", $or: [{ sender: me }, { receiver: me }]
    }).lean();
    const skip = new Set([me, ...myFriends,
      ...pending.flatMap(r => [idString(r.sender), idString(r.receiver)])]);

    const candidates = await User.find({ _id: { $nin: [...skip] } })
      .select("username createdAt").sort({ createdAt: -1 }).limit(60).lean();
    const mutualWith = (id) => [...(graph.get(id) || [])].filter(f => myFriends.has(f)).length;
    const suggestions = candidates
      .map(u => ({ id: idString(u._id), username: u.username, mutualConnections: mutualWith(idString(u._id)) }))
      .sort((a, b) => b.mutualConnections - a.mutualConnections)
      .slice(0, 6);

    const ids = ego.nodes.map(n => n.id);
    const users = await User.find({ _id: { $in: ids } }).select("username createdAt").lean();
    const info = Object.fromEntries(users.map(u => [idString(u._id), u]));

    const nodes = ego.nodes.map(({ connectedThroughIds, ...n }) => ({
      ...n,
      username: info[n.id]?.username || "User",
      joinedAt: info[n.id]?.createdAt || null,
      connectedThrough: connectedThroughIds.map(id => info[id]?.username || "User")
    }));

    res.json({ nodes, edges: ego.edges, stats: ego.stats, suggestions });
  } catch (err) {
    console.error("network:", err);
    res.status(500).json({ message: "Could not load network graph." });
  }
});

router.post("/requests/:targetId", async (req, res) => {
  try {
    const { targetId } = req.params;
    if (!mongoose.isValidObjectId(targetId) || targetId === req.userId)
      return res.status(400).json({ message: "Invalid user." });
    if (!(await User.exists({ _id: targetId }))) return res.status(404).json({ message: "User not found." });
    if (await Friendship.exists({ user: req.userId, friend: targetId }))
      return res.status(409).json({ message: "Already friends." });

    // They already asked you -> just make you friends.
    const reverse = await FriendRequest.findOne({ sender: targetId, receiver: req.userId, status: "pending" });
    if (reverse) {
      reverse.status = "accepted";
      await reverse.save();
      await makeFriends(req.userId, targetId);
      return res.status(201).json({ message: "They had already sent you a request - you are now friends!" });
    }

    const prior = await FriendRequest.findOne({ sender: req.userId, receiver: targetId });
    if (prior && prior.status === "pending") return res.status(409).json({ message: "Request already pending." });
    if (prior) { prior.status = "pending"; await prior.save(); }
    else await FriendRequest.create({ sender: req.userId, receiver: targetId });
    res.status(201).json({ message: "Friend request sent." });
  } catch (err) {
    console.error("send request:", err);
    res.status(500).json({ message: "Could not send request." });
  }
});

router.post("/requests/:requestId/accept", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.requestId))
      return res.status(404).json({ message: "Request not found." });
    const request = await FriendRequest.findOne({
      _id: req.params.requestId, receiver: req.userId, status: "pending"
    });
    if (!request) return res.status(404).json({ message: "Request not found." });
    request.status = "accepted";
    await request.save();
    await makeFriends(req.userId, request.sender);
    res.json({ message: "Friend request accepted." });
  } catch (err) {
    console.error("accept:", err);
    res.status(500).json({ message: "Could not accept request." });
  }
});

router.post("/requests/:requestId/reject", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.requestId))
      return res.status(404).json({ message: "Request not found." });
    const request = await FriendRequest.findOneAndUpdate(
      { _id: req.params.requestId, receiver: req.userId, status: "pending" },
      { status: "rejected" }, { new: true }
    );
    if (!request) return res.status(404).json({ message: "Request not found." });
    res.json({ message: "Request rejected." });
  } catch (err) {
    console.error("reject:", err);
    res.status(500).json({ message: "Could not reject request." });
  }
});

router.get("/analysis/:targetId", async (req, res) => {
  try {
    const target = req.params.targetId;
    if (!mongoose.isValidObjectId(target) || !(await User.exists({ _id: target })))
      return res.status(404).json({ message: "User not found." });
    const graph = await loadGraph();
    const start = idString(req.userId), end = idString(target);
    const path = bfsShortestPath(graph, start, end);
    const reachable = dfsReachable(graph, start);
    const a = graph.get(start) || new Set(), b = graph.get(end) || new Set();
    const mutual = [...a].filter(id => b.has(id));
    const ids = [...new Set([...(path || []), ...mutual])];
    const users = await User.find({ _id: { $in: ids } }).select("username").lean();
    const names = Object.fromEntries(users.map(u => [idString(u._id), u.username]));
    res.json({
      shortestPath: path ? path.map(id => ({ id, username: names[id] || "User" })) : null,
      mutualFriends: mutual.map(id => ({ id, username: names[id] || "User" })),
      reachableCount: reachable.length
    });
  } catch (err) {
    console.error("analysis:", err);
    res.status(500).json({ message: "Analysis failed." });
  }
});

export default router;
