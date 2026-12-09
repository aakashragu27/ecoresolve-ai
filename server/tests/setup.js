// Test environment: a throwaway JWT secret, no database connection.
process.env.JWT_SECRET = 'test-secret-only-for-tests';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.GEOCODER_DISABLED = '1'; // tests never call OpenStreetMap
process.env.AI_RETRY_DELAY_MS = '5'; // retries without the real 20 s waits
process.env.AI_WAKE_TIMEOUT_MS = '2000';
