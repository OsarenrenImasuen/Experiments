# Relevant Priors API

Predicts which prior radiology studies are relevant for a radiologist reading a current examination.

## Quick Start

```bash
npm install
npm start
# Server runs on http://localhost:3000
```

## Endpoint

### POST /predict

**Request:**
```json
{
  "cases": [
    {
      "case_id": "1001016",
      "current_study": {
        "study_id": "3100042",
        "study_description": "MRI BRAIN STROKE LIMITED WITHOUT CONTRAST",
        "study_date": "2026-03-08"
      },
      "prior_studies": [
        {
          "study_id": "2453245",
          "study_description": "MRI BRAIN STROKE LIMITED WITHOUT CONTRAST",
          "study_date": "2020-03-08"
        }
      ]
    }
  ]
}
```

**Response:**
```json
{
  "predictions": [
    {
      "case_id": "1001016",
      "study_id": "2453245",
      "predicted_is_relevant": true
    }
  ]
}
```

## Run Tests

```bash
npm test
```

## Deploy to Railway / Render / Fly.io

Set `PORT` environment variable. The server auto-binds to `process.env.PORT || 3000`.

```bash
# Railway
railway up

# Render: set start command to "node server.js"
```
