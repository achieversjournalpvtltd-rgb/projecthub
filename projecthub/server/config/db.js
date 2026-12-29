const mongoose = require('mongoose');

/**
 * Connect to MongoDB using MONGODB_URI from environment variables.
 */
async function connectDB(uri) {
  const mongoUri = uri || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/projecthub';
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(mongoUri);
  return conn;
}

module.exports = connectDB;
