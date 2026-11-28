
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

import User from "./models/User.js";
import Friendship from "./models/Friendship.js";
import FriendRequest from "./models/FriendRequest.js";

const username = process.argv[2];

if (!username) {
  console.error("Usage: node seedDemoData.js YOUR_USERNAME");
  process.exit(1);
}

const demoPeople = [
  { username: "AaravMehta", type: "friend" },
  { username: "IshaSharma", type: "friend" },
  { username: "RohanVerma", type: "friend" },
  { username: "AnanyaGupta", type: "friend" },

  { username: "KabirSingh", type: "incoming" },
  { username: "MeeraJoshi", type: "incoming" },
  { username: "DevMalhotra", type: "incoming" },

  { username: "SanaKhan", type: "discover" },
  { username: "AdityaRao", type: "discover" },
  { username: "PriyaNair", type: "discover" },
  { username: "YashKapoor", type: "discover" },
  { username: "TaraDas", type: "discover" }
];

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing in server/.env");
  }

  await mongoose.connect(process.env.MONGO_URI);

  const currentUser = await User.findOne({ username });

  if (!currentUser) {
    throw new Error(
      `User "${username}" was not found. Register first.`
    );
  }

  const demoPasswordHash = await bcrypt.hash(
    "DemoOnly123!",
    10
  );

  const users = {};

  // Create demo users if they don't already exist
  for (const person of demoPeople) {
    let demoUser = await User.findOne({
      username: person.username
    });

    if (!demoUser) {
      demoUser = await User.create({
        username: person.username,
        passwordHash: demoPasswordHash
      });
    }

    users[person.username] = demoUser;
  }

  // Create four friends
  const friendNames = demoPeople
    .filter(person => person.type === "friend")
    .map(person => person.username);

  for (const friendName of friendNames) {
    const friend = users[friendName];

    await Friendship.updateOne(
      {
        user: currentUser._id,
        friend: friend._id
      },
      {
        $setOnInsert: {
          user: currentUser._id,
          friend: friend._id
        }
      },
      { upsert: true }
    );

    await Friendship.updateOne(
      {
        user: friend._id,
        friend: currentUser._id
      },
      {
        $setOnInsert: {
          user: friend._id,
          friend: currentUser._id
        }
      },
      { upsert: true }
    );
  }

  // Connect demo friends with each other
  const links = [
    ["AaravMehta", "IshaSharma"],
    ["IshaSharma", "RohanVerma"],
    ["RohanVerma", "AnanyaGupta"],
    ["AaravMehta", "AnanyaGupta"]
  ];

  for (const [aName, bName] of links) {
    const a = users[aName];
    const b = users[bName];

    await Friendship.updateOne(
      { user: a._id, friend: b._id },
      {
        $setOnInsert: {
          user: a._id,
          friend: b._id
        }
      },
      { upsert: true }
    );

    await Friendship.updateOne(
      { user: b._id, friend: a._id },
      {
        $setOnInsert: {
          user: b._id,
          friend: a._id
        }
      },
      { upsert: true }
    );
  }

  // Create three incoming friend requests
  const incomingNames = demoPeople
    .filter(person => person.type === "incoming")
    .map(person => person.username);

  for (const senderName of incomingNames) {
    const sender = users[senderName];

    const existing = await FriendRequest.findOne({
      sender: sender._id,
      receiver: currentUser._id
    });

    if (!existing) {
      await FriendRequest.create({
        sender: sender._id,
        receiver: currentUser._id,
        status: "pending"
      });
    } else if (existing.status !== "pending") {
      existing.status = "pending";
      await existing.save();
    }
  }

  console.log("Demo data added successfully!");
  console.log("4 friends");
  console.log("3 incoming friend requests");
  console.log("5 people to discover");
  console.log("Demo graph created for BFS/DFS");
}

main()
  .catch(error => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
