// Test environment: a throwaway JWT secret, no database connection.
process.env.JWT_SECRET = 'test-secret-only-for-tests';
process.env.CLIENT_URL = 'http://localhost:5173';
