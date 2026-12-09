import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import incidentsRouter from './routes/incidents.js';
import analyticsRouter from './routes/analytics.js';
import usersRouter from './routes/users.js';
import geoRouter from './routes/geo.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

// The Express app without a database connection or a port,
// so tests can load it with supertest.
const app = express();

// CLIENT_URL may list several origins separated by commas,
// e.g. "http://localhost:5173,https://ecoresolve-client.onrender.com"
const allowedOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// Security and request handling (NFR-03)
app.use(helmet());
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '100kb' }));

// The "hello" route
app.get('/', (req, res) => {
  res.send('EcoResolve API is running');
});

// API routes
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/incidents', incidentsRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/users', usersRouter);
app.use('/api/geo', geoRouter);

// Any other address, and any error: the project's error format
app.use(notFound);
app.use(errorHandler);

export default app;
