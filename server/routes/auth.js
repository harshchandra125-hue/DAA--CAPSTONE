import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

const router = express.Router();

router.post("/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    if (username.length < 3 || password.length < 6)
      return res.status(400).json({ message: "Username needs 3+ characters; password needs 6+." });
    const exists = await User.findOne({ username });
    if (exists) return res.status(409).json({ message: "Username already exists." });
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, passwordHash });
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.status(201).json({ token, user: { id: user._id, username: user.username } });
  } catch (err) { res.status(500).json({ message: "Registration failed." }); }
});

router.post("/login", async (req, res) => {
  try {
    const user = await User.findOne({ username: String(req.body.username || "").trim() });
    if (!user || !(await bcrypt.compare(String(req.body.password || ""), user.passwordHash)))
      return res.status(401).json({ message: "Invalid username or password." });
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, user: { id: user._id, username: user.username } });
  } catch { res.status(500).json({ message: "Login failed." }); }
});

export default router;
