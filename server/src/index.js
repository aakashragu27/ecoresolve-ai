import 'dotenv/config'; // reads server/.env into process.env (on Render, values come from the dashboard)
import mongoose from 'mongoose';
import app from './app.js';

const PORT = process.env.PORT || 4000;

console.log(`Starting EcoResolve API on Node ${process.version}`);

// Fail fast with a clear message instead of a confusing error later
const REQUIRED_ENV = ['MONGODB_URI', 'JWT_SECRET'];
const missing = REQUIRED_ENV.filter((k) => !process.env[k]?.trim());
if (missing.length) {
  console.error(
    `Missing environment variables: ${missing.join(', ')}. ` +
      'Locally: copy server/.env.example to server/.env. ' +
      'On Render: add them under the service → Environment, then redeploy.',
  );
  process.exit(1);
}

// Catch the most common copy-paste mistakes in the connection string
const uri = process.env.MONGODB_URI.trim();
if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
  console.error(
    'MONGODB_URI must start with "mongodb+srv://". Paste only the value: ' +
      'no "MONGODB_URI=" prefix and no quotes around it.',
  );
  process.exit(1);
}
if (uri.includes('<password>') || uri.includes('<db_password>')) {
  console.error('MONGODB_URI still contains the <password> placeholder. Put the real password in.');
  process.exit(1);
}

// Connect to Atlas first, then start listening
async function start() {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15_000 });
    console.log('Connected to MongoDB Atlas, database:', mongoose.connection.name);
    // 0.0.0.0 so Render's proxy can reach the app inside its container
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`API listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('Could not connect to MongoDB:', err.message);
    if (/whitelist|IP|ReplicaSetNoPrimary|Server selection timed out/i.test(err.message)) {
      console.error(
        'Hint: in Atlas → Network Access, add 0.0.0.0/0 (Render free tier has no fixed IP).',
      );
    }
    if (/auth|bad auth|Authentication failed/i.test(err.message)) {
      console.error(
        'Hint: wrong user or password in MONGODB_URI. If the password has @ : / ? # or %, ' +
          'URL-encode it or generate a new alphanumeric password in Atlas → Database Access.',
      );
    }
    process.exit(1);
  }
}

start();
