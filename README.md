# Express + Prisma + TypeScript Starter

A ready-to-use backend setup with **Express 5**, **Prisma ORM**, and **TypeScript** (ESM). Configured with SQLite by default for zero-setup local development, and easily switchable to PostgreSQL or MySQL.

---

## 📁 Project Structure

```text
├── prisma/
│   ├── schema.prisma       # Database schema (User & Post models)
│   └── seed.ts             # Database seeder script
├── src/
│   ├── lib/
│   │   └── prisma.ts       # Singleton PrismaClient instance
│   ├── routes/
│   │   ├── user.routes.ts  # CRUD endpoints for /api/users
│   │   └── post.routes.ts  # Endpoints for /api/posts
│   ├── app.ts              # Express application configuration & middleware
│   └── index.ts            # Server entrypoint
├── scripts/
│   └── test-endpoints.ts   # Integration verification test script
├── .env                    # Environment variables (PORT, DATABASE_URL)
├── .env.example            # Example environment template
├── tsconfig.json           # TypeScript configuration
└── package.json
```

---

## 🚀 Quick Start

### 1. Run Development Server
```bash
npm run dev
```
The server will start at `http://localhost:3000` with live reload (`tsx watch`).

### 2. Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server with hot-reload |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm start` | Run production build (`node dist/index.js`) |
| `npm test` | Run API endpoint verification tests |
| `npm run db:push` | Sync `schema.prisma` directly to database |
| `npm run db:seed` | Run database seed script (`prisma/seed.ts`) |
| `npm run prisma:migrate` | Create and apply database migrations |
| `npm run prisma:generate` | Generate Prisma Client types |
| `npm run prisma:studio` | Open Prisma Studio visual database GUI |

---

## 📡 API Endpoints

### Health Check
- `GET /health` - Server health status

### Users (`/api/users`)
- `GET /api/users` - List all users with their posts
- `GET /api/users/:id` - Get user by ID
- `POST /api/users` - Create new user (`{ "email": "user@example.com", "name": "Name" }`)
- `DELETE /api/users/:id` - Delete user and associated posts

### Posts (`/api/posts`)
- `GET /api/posts` - List all posts with author information
- `POST /api/posts` - Create post (`{ "title": "Title", "content": "...", "published": true, "authorId": 1 }`)

---

## 🗄️ Database Configuration

By default, the project uses **SQLite**:
```env
DATABASE_URL="file:./dev.db"
```

### Switching to PostgreSQL or MySQL:
1. Update `datasource db` provider in [prisma/schema.prisma](file:///Users/macbookairm4/Projects/subeditor-agy/prisma/schema.prisma):
   ```prisma
   datasource db {
     provider = "postgresql" // or "mysql"
     url      = env("DATABASE_URL")
   }
   ```
2. Update `DATABASE_URL` in [.env](file:///Users/macbookairm4/Projects/subeditor-agy/.env) with your connection string.
3. Run `npm run db:push` or `npm run prisma:migrate`.
