# Social Network Connection and Recommendation Analysis (MERN)

## Features
- Register and login (passwords hashed with bcrypt; JWT authentication)
- MongoDB user, friend request, and friendship collections
- Send, accept, and reject friend requests
- BFS shortest path in an unweighted friendship graph
- DFS reachable-user exploration
- Mutual-friend calculation

## Requirements
- Node.js 18+
- MongoDB Community Server or MongoDB Atlas

## Run backend
1. Open terminal in `server`.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set a strong `JWT_SECRET` and your MongoDB connection string.
5. Run `npm run dev` (server on port 5000).

## Run frontend
1. Open a second terminal in `client`.
2. Run `npm install`.
3. Run `npm run dev`.
4. Open the Vite URL shown, usually http://localhost:5173.

## Database
MongoDB database: `social_network`
Collections: `users`, `friendrequests`, `friendships`

## DSA complexity
For BFS/DFS with adjacency-list graph: O(V + E) time and O(V) auxiliary space.
BFS finds a shortest path when all edges have equal weight (friendship edges are unweighted).

## Testing
Register at least three users, send and accept requests to form a chain A-B-C, then log in as A and analyze C. BFS should return A -> B -> C once the chain is connected.

## Network graph
- `GET /api/social/network` returns your ego network (you -> friends -> friends of friends), edges, stats and `suggestions`.
- With zero connections the graph shows suggested people as dashed nodes; click one to send a friend request.
- Optional demo data: `cd server && node seedDemoData.js YOUR_USERNAME`
