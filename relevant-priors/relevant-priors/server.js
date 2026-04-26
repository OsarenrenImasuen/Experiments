const express = require('express');
const cors = require('cors');
const { processPayload } = require('./src/relevance');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'relevant-priors-v1', version: '1.0.0' });
});

// Main prediction endpoint
app.post('/predict', (req, res) => {
  try {
    const payload = req.body;

    if (!payload || !Array.isArray(payload.cases)) {
      return res.status(400).json({
        error: 'Invalid payload: expected { cases: [...] }',
      });
    }

    const predictions = processPayload(payload);
    return res.json({ predictions });
  } catch (err) {
    console.error('Prediction error:', err);
    return res.status(500).json({ error: 'Internal server error', details: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Relevant Priors API listening on port ${PORT}`);
});

module.exports = app;
