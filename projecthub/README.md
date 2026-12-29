# ProjectHub — Smart Project Management & Source Code Management System

ProjectHub is a full-stack MERN (MongoDB, Express.js, React.js, Node.js) platform for managing software project lifecycles, tasks, teams, documents, source code repositories (with Monaco Editor preview & ZIP support), analytics reports, and AI/Voice-driven workflows.

---

## Key Features

- **Role-Based Access Control (RBAC):** `Admin`, `Project Manager`, `Developer`, and `Viewer` permissions enforced in both Express middleware and React UI.
- **Executive Dashboard:** Dynamic MongoDB summary cards, Recharts visualizations (project completion, monthly activity, task status distribution, team performance), upcoming deadlines, pending tasks, and recent activity feed.
- **10-Stage Project Lifecycle Management:** Visual lifecycle tracking from *Project Initiation* through *Project Completion*, stage status/progress/dates/assignee editing, automatic overall progress calculation, expected vs. actual completion tracking, and automatic delayed project detection.
- **Kanban Task Management:** Drag-and-drop board (`To Do`, `In Progress`, `Under Review`, `Completed`, `Blocked`), list view, filters, progress slider, comments, and file attachments.
- **Source Code Repository:** Project-scoped folder hierarchy, ZIP & multi-file upload, secure non-executed server storage, path-traversal protection, **Monaco Editor** code preview, version history, file download/delete, and read-only **GitHub API** repository metadata & commit history linking.
- **Voice Assistant & AI Project Assistant:** Floating bottom-right voice assistant using Web Speech Recognition & Speech Synthesis (with text fallback), backed by live MongoDB queries and optional server-side Google Gemini API integration.
- **Real-Time Notifications:** Socket.IO instant notifications with unread badge and activity audit trail.
- **Reports & Exports:** Interactive Recharts analytics with **PDF** (`jspdf`) and **Excel** (`xlsx`) exports.

---

## Project Structure

```text
projecthub/
├── client/          # React + Vite + Tailwind CSS + Monaco + Recharts
├── server/          # Node.js + Express + Mongoose + Socket.IO + Multer
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## Environment Variables

Copy `.env.example` (or `server/.env.example` and `client/.env.example`) and configure:

### Backend (`server/.env`)
```env
MONGODB_URI=mongodb://127.0.0.1:27017/projecthub
JWT_SECRET=your_strong_random_jwt_secret
PORT=5000
FRONTEND_URL=http://localhost:5173
NODE_ENV=development
GEMINI_API_KEY=your_gemini_api_key_optional
GITHUB_CLIENT_ID=your_github_client_id_optional
GITHUB_CLIENT_SECRET=your_github_client_secret_optional
```

### Frontend (`client/.env`)
```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

> **Security Note:** Never commit `.env` files or expose `MONGODB_URI`, `JWT_SECRET`, or `GEMINI_API_KEY` in frontend code.

---

## Installation & Local Development

1. **Install all dependencies:**
   ```bash
   cd projecthub
   npm run install:all
   ```

2. **Start MongoDB** (local MongoDB service or MongoDB Atlas URI in `server/.env`).

3. **Seed sample data (optional — server also auto-seeds if the database is empty):**
   ```bash
   npm run seed
   ```

4. **Run frontend and backend concurrently:**
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000/api`

---

## Demo Accounts (Seeded Sample Data)

| Role | Email | Password |
| :--- | :--- | :--- |
| Admin | `admin@projecthub.dev` | `Password@123` |
| Project Manager | `pm@projecthub.dev` | `Password@123` |
| Developer | `dev@projecthub.dev` | `Password@123` |
| Viewer | `viewer@projecthub.dev` | `Password@123` |

---

## Production Build

```bash
cd projecthub
npm run build
```
The production React bundle is generated in `client/dist/`.

---

## Deployment Guide

### 1. Database — MongoDB Atlas
1. Create a free/dedicated cluster on MongoDB Atlas.
2. Add a database user and configure network access.
3. Copy the SRV connection string into `MONGODB_URI`.

### 2. Backend — Render
1. Create a **Web Service** on Render connected to your GitHub repository.
2. Set **Root Directory** to `server`.
3. **Build Command:** `npm install`
4. **Start Command:** `npm start`
5. Add environment variables: `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL` (your Vercel URL), `GEMINI_API_KEY`, `NODE_ENV=production`.

### 3. Frontend — Vercel
1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `client`.
3. **Build Command:** `npm run build`, **Output Directory:** `dist`.
4. Add environment variables: `VITE_API_URL=https://your-render-service.onrender.com/api` and `VITE_SOCKET_URL=https://your-render-service.onrender.com`.
5. `client/vercel.json` is preconfigured for React Router SPA rewrites.
