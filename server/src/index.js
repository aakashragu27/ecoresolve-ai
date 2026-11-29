import 'dotenv/config'; // reads server/.env into process.env
import mongoose from 'mongoose';
import app from './app.js';

const PORT = process.env.PORT || 4000;

// Fail fast with a clear message instead of a confusing error later
const REQUIRED_ENV = ['MONGODB_URI', 'JWT_SECRET'];
const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}. See server/.env.example`);
  process.exit(1);
}

// Connect to Atlas first, then start listening
async function start() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB Atlas, database:', mongoose.connection.name);
    app.listen(PORT, () => {
      console.log(`API listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Could not connect to MongoDB:', err.message);
    process.exit(1);
  }
}

start();
