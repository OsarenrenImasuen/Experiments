/**
 * Tests for the relevance scoring engine.
 * Run with: node tests/test_relevance.js
 */
const { scoreRelevance, parseStudyDescription, processPayload } = require('../src/relevance');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (e) {
    console.log(`  ❌ ${name}: ${e.message}`);
    failed++;
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg || 'Assertion failed');
}

console.log('\n=== parseStudyDescription ===');

test('MRI Brain Stroke -> MR / BRAIN / STROKE', () => {
  const r = parseStudyDescription('MRI BRAIN STROKE LIMITED WITHOUT CONTRAST');
  assert(r.modality === 'MR', `modality=${r.modality}`);
  assert(r.bodyRegion === 'BRAIN', `bodyRegion=${r.bodyRegion}`);
  assert(r.subtype === 'STROKE', `subtype=${r.subtype}`);
});

test('CT Head -> CT / BRAIN', () => {
  const r = parseStudyDescription('CT HEAD WITHOUT CNTRST');
  assert(r.modality === 'CT', `modality=${r.modality}`);
  assert(r.bodyRegion === 'BRAIN', `bodyRegion=${r.bodyRegion}`);
});

test('Chest X-Ray -> XR / CHEST', () => {
  const r = parseStudyDescription('CHEST PA AND LATERAL');
  assert(r.modality === 'XR', `modality=${r.modality}`);
  assert(r.bodyRegion === 'CHEST', `bodyRegion=${r.bodyRegion}`);
});

test('MRI Lumbar Spine -> MR / SPINE', () => {
  const r = parseStudyDescription('MRI LUMBAR SPINE WITHOUT CONTRAST');
  assert(r.modality === 'MR', `modality=${r.modality}`);
  assert(r.bodyRegion === 'SPINE', `bodyRegion=${r.bodyRegion}`);
});

console.log('\n=== scoreRelevance: HIGH relevance cases ===');

const currentBrainMRI = { study_description: 'MRI BRAIN STROKE LIMITED WITHOUT CONTRAST', study_date: '2026-03-08' };

test('Same modality, same region, same subtype -> relevant', () => {
  const prior = { study_description: 'MRI BRAIN STROKE LIMITED WITHOUT CONTRAST', study_date: '2022-03-08', study_id: 'A' };
  const r = scoreRelevance(currentBrainMRI, prior);
  assert(r.relevant === true, `score=${r.score}, relevant=${r.relevant}`);
  assert(r.score > 0.7, `expected score > 0.7, got ${r.score}`);
});

test('Different modality, same region (CT vs MRI brain) -> relevant', () => {
  const prior = { study_description: 'CT HEAD WITHOUT CNTRST', study_date: '2023-01-01', study_id: 'B' };
  const r = scoreRelevance(currentBrainMRI, prior);
  assert(r.relevant === true, `score=${r.score}, relevant=${r.relevant}`);
});

test('Same region, very recent (< 1 year) -> highly relevant', () => {
  const prior = { study_description: 'MRI BRAIN WITHOUT CONTRAST', study_date: '2025-10-01', study_id: 'C' };
  const r = scoreRelevance(currentBrainMRI, prior);
  assert(r.relevant === true, `score=${r.score}`);
  assert(r.score > 0.85, `expected score > 0.85, got ${r.score}`);
});

console.log('\n=== scoreRelevance: LOW relevance cases ===');

test('Completely different body part (spine vs brain) -> not relevant', () => {
  const prior = { study_description: 'MRI LUMBAR SPINE WITHOUT CONTRAST', study_date: '2024-01-01', study_id: 'D' };
  const r = scoreRelevance(currentBrainMRI, prior);
  assert(r.relevant === false, `score=${r.score}, relevant=${r.relevant}`);
});

test('Chest XR vs Brain MRI -> not relevant', () => {
  const prior = { study_description: 'CHEST PA AND LATERAL', study_date: '2024-06-01', study_id: 'E' };
  const r = scoreRelevance(currentBrainMRI, prior);
  assert(r.relevant === false, `score=${r.score}, relevant=${r.relevant}`);
});

test('Knee MRI vs Brain MRI -> not relevant', () => {
  const prior = { study_description: 'MRI KNEE WITHOUT CONTRAST', study_date: '2025-01-01', study_id: 'F' };
  const r = scoreRelevance(currentBrainMRI, prior);
  assert(r.relevant === false, `score=${r.score}, relevant=${r.relevant}`);
});

console.log('\n=== processPayload: Challenge example ===');

test('Challenge case 1001016 processes correctly', () => {
  const payload = {
    cases: [
      {
        case_id: '1001016',
        patient_id: '606707',
        current_study: {
          study_id: '3100042',
          study_description: 'MRI BRAIN STROKE LIMITED WITHOUT CONTRAST',
          study_date: '2026-03-08',
        },
        prior_studies: [
          { study_id: '2453245', study_description: 'MRI BRAIN STROKE LIMITED WITHOUT CONTRAST', study_date: '2020-03-08' },
          { study_id: '992654', study_description: 'CT HEAD WITHOUT CNTRST', study_date: '2021-03-08' },
        ],
      },
    ],
  };
  const predictions = processPayload(payload);
  assert(predictions.length === 2, `expected 2 predictions, got ${predictions.length}`);
  const p1 = predictions.find(p => p.study_id === '2453245');
  const p2 = predictions.find(p => p.study_id === '992654');
  assert(p1, 'missing prediction for 2453245');
  assert(p2, 'missing prediction for 992654');
  assert(p1.predicted_is_relevant === true, `MRI brain stroke should be relevant: ${p1._score}`);
  assert(p2.predicted_is_relevant === true, `CT head should be relevant: ${p2._score}`);
  console.log(`    MRI Brain Stroke prior: score=${p1._score} -> ${p1.predicted_is_relevant}`);
  console.log(`    CT Head prior:          score=${p2._score} -> ${p2.predicted_is_relevant}`);
});

console.log(`\n=============================`);
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
