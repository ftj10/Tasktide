const mongoose = require('mongoose');

const trainingExampleSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  words: { type: String, required: true },
  taskList: { type: String, default: '' },
  answer: { type: String, required: true },
  changes: { type: String, required: true },
  language: { type: String, enum: ['en', 'zh'], required: true },
  source: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

trainingExampleSchema.index({ userId: 1, createdAt: 1 });

module.exports = mongoose.model('TrainingExample', trainingExampleSchema);
