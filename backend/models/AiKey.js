const mongoose = require('mongoose');

module.exports = mongoose.model('AiKey', new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  company: { type: String, required: true, enum: ['claude'] },
  revision: { type: String, required: true },
  encrypted: { type: String, required: true },
  iv: { type: String, required: true },
  tag: { type: String, required: true },
  last4: { type: String, required: true },
  savedAt: { type: Date, required: true },
}));
