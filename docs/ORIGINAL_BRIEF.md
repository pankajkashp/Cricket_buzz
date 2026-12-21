Act as a senior full-stack developer, system design engineer,
AI engineer, security engineer and UI/UX designer.

I am participating in a solo full-stack development competition.
I need to build a production-quality, fully functional, deployed
real-time cricket match centre called "Krikbuzz Live".

I am a MERN stack developer and I have approximately 5 days
to complete this project. AI tools are allowed, but I must
understand every line of code because 50% of my evaluation
is a technical AI walkthrough.

My goal is to maximize the competition score by completing
all mandatory requirements, good-to-have features and bonuses.

# 1. PROJECT OVERVIEW

Build a mobile-first real-time cricket application combining:

- Live cricket scoreboard
- Ball-by-ball commentary
- AI-generated cricket commentary
- Interactive predictions
- Live leaderboard
- Real-time fan chat
- AI-powered match assistant
- Cricket analytics
- Offline functionality

The application should feel like a modern professional sports
platform with an original visual identity.

We do not need an external cricket data API.
Build our own realistic cricket simulator that continuously
generates deliveries and drives an always-live demo match.

# 2. RECOMMENDED TECHNOLOGY STACK

Frontend:
- React with Vite
- TypeScript
- Tailwind CSS
- shadcn/ui
- Lucide React
- Motion / Framer Motion
- Zustand
- TanStack Query
- Recharts

Backend:
- Node.js
- Express.js
- TypeScript
- Native WebSockets using ws
- PostgreSQL
- Prisma ORM
- Redis
- JWT authentication
- Argon2id password hashing
- Zod validation

AI:
- Gemini, Groq or another suitable LLM provider
- Provider abstraction to allow switching AI services
- Structured AI responses
- Background commentary processing

Testing and DevOps:
- Vitest
- Supertest
- Playwright
- WebSocket load-testing scripts
- Docker
- GitHub Actions

Use a clean, modular architecture with shared TypeScript
types wherever appropriate. Avoid unnecessary complexity.

# 3. REQUIRED API CONTRACT

These exact endpoints must work because automated evaluation
will use them.

GET /api/health
Response: { "status": "ok" }

POST /api/auth/signup
Body: { "email", "password", "name" }

POST /api/auth/login
Body: { "email", "password" }

Both authentication endpoints must return:
{ "token": "...", "user": {...} }

Use Bearer token authentication.

GET /api/matches

GET /api/matches/:id/balls?since=<seq>
Response: { "balls": [...] }

WebSocket:
/ws?matchId=<id>&since=<seq>

Every delivery must be a JSON message containing:
{
  "type": "ball",
  "seq": 1
}

Include all relevant delivery and scoreboard data.

POST /api/matches/:id/predictions
Body: { "innings", "over", "bucket" }

Allowed buckets:
- "0-5"
- "6-10"
- "11+"

GET /api/matches/:id/leaderboard

POST /api/matches/:id/chat
Body: { "text" }

POST /api/matches/:id/ask
Body: { "question" }
Response: { "answer": "..." }

POST /api/matches/:id/simulate
Admin access only.

Additional endpoints may be created without changing
the required contract.

# 4. AUTHENTICATION AND SECURITY

Implement:

- Signup and login
- Fan and admin roles
- Server-side role enforcement
- Secure password hashing
- JWT verification and expiration
- Protected routes
- Input validation
- Authentication rate limiting
- Secure environment variables
- CORS configuration
- Helmet security headers
- SQL injection prevention
- XSS prevention
- WebSocket security
- Request size limits
- AI prompt injection prevention
- Centralized error handling

Users must never be able to assign themselves admin roles.

Never expose API keys, passwords, database credentials
or sensitive server information to the frontend.

# 5. CRICKET SIMULATION ENGINE

Build an always-running cricket simulator.

Requirements:

- Public match ID must always be "demo".
- Generate a delivery every 2.5 seconds.
- Never intentionally exceed the 3-second delivery interval.
- Automatically start with the backend.
- Run continuously without manual intervention.
- Simulate realistic T20 cricket matches.
- Support two innings.
- Support strike rotation.
- Support wickets and new batters.
- Support bowling changes.
- Support singles, doubles, triples, fours and sixes.
- Support wides and no-balls.
- Handle legal and illegal deliveries correctly.
- Calculate runs, wickets, overs and run rate.
- Calculate batter and bowler statistics.
- Calculate targets and required run rate.
- Determine match results correctly.
- Automatically start a new game after completion.
- Recover persisted state after server restart.

Every delivery must have a unique, increasing integer
sequence number.

Sequence numbers must continue increasing across demo
match loops.

Use an internal game ID to distinguish individual games.

Store every delivery in PostgreSQL.

Use transactions to maintain consistent match state.

# 6. REAL-TIME WEBSOCKET SYSTEM

This is one of the highest-priority requirements.

Implement:

- Native WebSocket connection using ws.
- Match-specific subscriptions.
- Instant delivery broadcasting.
- Automatic reconnection.
- Heartbeat and dead connection detection.
- Duplicate event prevention.
- Missing sequence detection.
- Ordered replay.
- Slow-client handling.
- Connection status indicators.

When a client disconnects, remember its last successfully
processed sequence number.

When reconnecting with since=105, retrieve all deliveries
after sequence 105 in ascending order.

Buffer incoming live deliveries during replay.

Send all missing deliveries before continuing live updates.

Ensure there are no missing or duplicated deliveries,
including when new deliveries arrive during replay.

Target:
50 simultaneous connected clients receiving every live
delivery within one second.

Create an automated test to verify this requirement.

# 7. PREDICTIONS AND LEADERBOARD

Allow authenticated fans to predict the next over's runs.

Prediction options:
- 0-5 runs
- 6-10 runs
- 11+ runs

Rules:

- One prediction per user per game, innings and over.
- Accept predictions only for an eligible upcoming over.
- Lock predictions when the over starts.
- Prevent duplicate predictions using database constraints.
- Prevent concurrent submission race conditions.
- Include extras in total over runs.
- Automatically calculate points after over completion.
- Never award points twice.

Scoring:
- Correct bucket: 10 points.
- Adjacent bucket: 3 points.
- Other bucket: 0 points.

Implement:

- Live leaderboard
- Personal ranking
- Prediction history
- Prediction success feedback
- Locked prediction states
- Automatic leaderboard updates through WebSockets

# 8. REAL-TIME FAN CHAT

Implement match-specific live chat.

Requirements:

- Authenticated users can send messages.
- Messages persist in the database.
- New messages broadcast through WebSockets.
- Maximum 5 messages per 10 seconds per user.
- Use an accurate sliding-window rate limiter.
- Return HTTP 429 when rate limited.
- Validate message length and content.
- Use AI moderation before broadcasting.
- Detect abusive English, Hindi and Hinglish content.
- Return HTTP 422 for abusive messages.
- Never broadcast rejected messages.
- Handle moderation provider failures safely.

# 9. AI COMMENTARY

Generate one factual AI commentary line for every delivery.

The AI must use only the supplied delivery data.

Never invent:
- Player statistics
- Shot direction
- Fielding events
- Match events
- Scores
- Records

Important architecture:

1. Generate delivery.
2. Save delivery to database.
3. Broadcast delivery immediately.
4. Process AI commentary asynchronously.
5. Validate and save commentary.
6. Broadcast commentary associated with its sequence.

AI generation must never block live score updates.

Implement retries, timeouts, rate-limit handling,
factual fallback descriptions and persistent pending jobs.

Generate commentary once per delivery and share it
with all connected users.

Consider provider costs and request quotas because the
simulator generates approximately 34,560 deliveries daily.

# 10. ASK THE MATCH — GROUNDED AI

Build an AI assistant that answers questions about the
current match using stored data.

Example questions:

- Who is the top scorer?
- How many sixes has a player hit?
- What is the current run rate?
- Who took the most wickets?
- How many runs were scored in the last three overs?
- How many runs are required to win?
- Which player has the highest strike rate?

Architecture:

1. Understand the user's question using an LLM.
2. Classify it into a supported structured intent.
3. Validate extracted parameters.
4. Execute predefined database queries.
5. Calculate verified statistics.
6. Generate the final answer using verified values.

Never allow unrestricted AI-generated SQL.

Never allow invented statistics.

Refuse unsupported questions politely.

Add an optional "View supporting deliveries" feature
so users can verify the underlying statistics.

Protect against prompt injection.

# 11. UI/UX DESIGN

Create an original, premium, polished sports application.

The interface should feel like a professional product
designed by an experienced product designer.

Design direction:

- Mobile-first responsive layouts
- Premium dark theme
- Deep navy or charcoal backgrounds
- Green live indicators
- Carefully selected accent colours
- Excellent typography
- Clear visual hierarchy
- Consistent spacing
- Subtle micro-interactions
- Smooth score updates
- Accessible components
- Professional cricket-related visual elements

Avoid:
- Generic AI dashboard appearance
- Excessive gradients
- Excessive glassmorphism
- Unnecessary cards
- Excessive animations
- Random emojis throughout the interface
- Cluttered layouts
- Fake buttons or fake statistics

Required pages and components:

- Home page
- Login and signup
- Live match centre
- Sticky scoreboard
- Detailed batting scorecard
- Detailed bowling scorecard
- Recent deliveries
- Ball-by-ball commentary
- Prediction panel
- Live leaderboard
- Fan chat
- Ask AI assistant
- User profile
- Protected admin controls

Mobile navigation:

- Live
- Scorecard
- Predict
- Chat
- Ask AI

Implement loading, empty, error, reconnecting, offline
and success states.

Include keyboard navigation, accessible labels,
screen-reader support and reduced-motion preferences.

# 12. ADDITIONAL FEATURES

After completing mandatory requirements, implement:

- Live momentum graph
- Over-by-over run chart
- Partnership statistics
- Wicket timeline
- Personal prediction accuracy
- Prediction streaks
- Hindi and English commentary
- AI answers with supporting evidence
- Real-time connection health indicator

Prioritize reliability over optional features.

# 13. GOOD-TO-HAVE REQUIREMENTS

G1. Horizontal scaling:

- Redis Pub/Sub
- Two working WebSocket backend instances
- Single active simulator
- Shared database
- Shared rate limiting
- Recovery from missed Redis messages

G2. AI innings summary:

Generate a grounded AI innings summary containing
exactly three verified match highlights when an innings ends.

# 14. BONUS FEATURES

Implement all three if time permits.

1. Progressive Web App
- Installable application
- Offline scorecard
- Cached last known score
- Last updated timestamp
- Automatic synchronization

2. Voice Ask the Match
- Speech recognition
- Voice-based questions
- Optional text-to-speech
- Text fallback

3. Wicket Push Notifications
- Web Push API
- Service workers
- User permission
- Persistent push subscriptions
- Wicket alerts

# 15. DATABASE DESIGN

Design normalized database models for:

- Users
- Matches
- Games
- Teams
- Players
- Innings
- Balls
- Predictions
- Chat messages
- Commentaries
- AI generation jobs
- Innings summaries
- Push subscriptions

Implement appropriate relationships, indexes,
unique constraints, transactions and migrations.

Provide seed data and secure admin setup.

# 16. TESTING

Create automated tests for:

- Authentication
- Authorization
- Cricket scoring
- Strike rotation
- Legal deliveries
- Extras
- Innings transitions
- Match completion
- Prediction locking
- Duplicate predictions
- Concurrent prediction requests
- Prediction scoring
- Chat rate limiting
- AI moderation
- Grounded AI answers
- API contracts
- WebSocket replay
- Duplicate prevention
- Server restart recovery
- 50 simultaneous WebSocket clients
- Multi-instance broadcasting

Measure actual latency, missing events and duplicates.

Never fabricate test results.

# 17. DEPLOYMENT AND DOCUMENTATION

The application must be deployed and accessible through
a public live URL.

Select hosting that supports:

- Persistent Node.js processes
- Always-running simulator
- WebSockets
- PostgreSQL
- Redis
- HTTPS and WSS

Create:

- Professional README.md
- Environment variable example
- Installation instructions
- Architecture documentation
- Database documentation
- API documentation
- Testing instructions
- Deployment guide
- Design decisions
- Known limitations
- Meaningful Git commits

# 18. EVALUATION CRITERIA

Authentication and roles: 10 marks
Live feed and database: 12 marks
Realtime WebSockets: 20 marks
Predictions and leaderboard: 15 marks
Fan chat: 10 marks
AI features: 18 marks
Engineering and UX: 15 marks

Total: 100 marks
Bonus: Up to 30 additional marks

50% evaluation depends on the working project.
50% depends on my technical walkthrough.

# 19. DEVELOPMENT METHODOLOGY

I am a student and must understand everything I submit.

Develop this project step by step.

For every major module:

1. Explain what we are building.
2. Explain why we need it.
3. Explain how it works internally.
4. Explain important design decisions.
5. Implement clean, maintainable code.
6. Explain important files and functions.
7. Test the implementation.
8. Explain possible security issues.
9. Provide relevant interview questions and answers.
10. Suggest a meaningful Git commit message.

Explain technical concepts in simple Hinglish whenever
helpful. Keep code, naming and documentation professional
and in English.

Do not generate the entire project in one uncontrolled step.

Do not use mock implementations for required functionality.

Do not silently skip difficult requirements.

Do not hardcode credentials, API keys or match statistics.

Follow the original competition problem statement as
the source of truth whenever there is a conflict.

# 20. STARTING INSTRUCTIONS

Before writing implementation code, first inspect the
existing workspace and provide:

1. Complete requirement analysis.
2. Recommended final technology stack.
3. System architecture diagram.
4. Database schema and relationships.
5. Complete folder structure.
6. UI/UX design direction.
7. Frontend and backend data flow.
8. Security strategy.
9. WebSocket replay strategy.
10. AI grounding strategy.
11. Deployment strategy.
12. Five-day development roadmap.
13. Required software, accounts and API keys.
14. Potential risks and solutions.
15. A requirement tracking checklist.

Identify any ambiguous requirements and recommend
reasonable implementation decisions.

Then begin Phase 1 with project initialization,
database setup, authentication and the cricket engine.

Our objective is to create a reliable, polished,
competition-ready application that I can confidently
explain during my technical walkthrough.