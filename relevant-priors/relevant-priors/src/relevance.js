/**
 * Relevant Priors Scoring Engine
 *
 * Determines which prior radiology studies should be shown to a radiologist
 * when reading a current examination. Uses a multi-factor heuristic scoring
 * approach based on clinical radiology practice guidelines.
 */

/**
 * Normalize a study description to a canonical modality + body region.
 * Returns { modality, bodyRegion, subtype }
 */
function parseStudyDescription(desc) {
  if (!desc) return { modality: 'UNKNOWN', bodyRegion: 'UNKNOWN', subtype: '' };

  const upper = desc.toUpperCase();

  // --- Modality detection ---
  let modality = 'UNKNOWN';
  if (/\bMRI?\b|MAGNETIC RESONANCE/.test(upper)) modality = 'MR';
  else if (/\bCT\b|COMPUTED TOM/.test(upper)) modality = 'CT';
  else if (/\bXR\b|X-?RAY|RADIOGRAPH|CHEST PA|CXR/.test(upper)) modality = 'XR';
  else if (/\bUS\b|ULTRASOUND|SONOGRAPH/.test(upper)) modality = 'US';
  else if (/\bNM\b|NUCLEAR|PET|SPECT/.test(upper)) modality = 'NM';
  else if (/\bFLUORO|FLUORO/.test(upper)) modality = 'FL';
  else if (/\bMAMM/.test(upper)) modality = 'MG';
  else if (/\bDEXA|BONE DENSITY/.test(upper)) modality = 'DX';

  // --- Body region detection ---
  const regionMap = [
    [/\bBRAIN|HEAD|CRANIAL|CRANIUM|CEREBR|INTRACRAN/.test(upper), 'BRAIN'],
    [/\bSPINE|SPINAL|VERTEBR|LUMBAR|THORACIC SPINE|CERVICAL SPINE|SACRAL/.test(upper), 'SPINE'],
    [/\bCHEST|THORAX|THORACIC|LUNG|PULMON|PLEURA/.test(upper), 'CHEST'],
    [/\bABDOMEN|ABDOMINAL|LIVER|PANCREAS|KIDNEY|RENAL|ADRENAL|SPLEEN/.test(upper), 'ABDOMEN'],
    [/\bPELVIS|PELVIC|BLADDER|UTERUS|OVARY|PROSTATE|RECTUM/.test(upper), 'PELVIS'],
    [/\bABD.*PELV|PELV.*ABD/.test(upper), 'ABDOMEN_PELVIS'],
    [/\bNECK|CERVICAL(?! SPINE)|THYROID|PAROTID|SALIVARY/.test(upper), 'NECK'],
    [/\bSHOULDER|HUMER|CLAVICLE|SCAPULA/.test(upper), 'SHOULDER'],
    [/\bKNEE|PATELLA|TIBIA|FEMUR|HIP/.test(upper), 'LOWER_EXTREMITY'],
    [/\bWRIST|HAND|ELBOW|FOREARM|RADIUS|ULNA/.test(upper), 'UPPER_EXTREMITY'],
    [/\bANKLE|FOOT|CALCAN/.test(upper), 'LOWER_EXTREMITY'],
    [/\bORBIT|EYE|OPTIC/.test(upper), 'ORBIT'],
    [/\bSINUS|PARANASAL|MAXILLOFAC/.test(upper), 'SINUS'],
    [/\bHEART|CARDIAC|CORONARY|MYOCARD/.test(upper), 'HEART'],
    [/\bVASCULAR|AORTA|CAROTID|ANGIOGRAPH|ANGIO/.test(upper), 'VASCULAR'],
    [/\bMAMMO|BREAST/.test(upper), 'BREAST'],
  ];

  let bodyRegion = 'UNKNOWN';
  for (const [match, region] of regionMap) {
    if (match) { bodyRegion = region; break; }
  }

  // --- Clinical subtypes / protocols ---
  let subtype = '';
  if (/STROKE|DWI|DIFFUSION/.test(upper)) subtype = 'STROKE';
  else if (/ANGIOGRAPH|ANGIO|MRA|CTA/.test(upper)) subtype = 'ANGIO';
  else if (/PERFUSION/.test(upper)) subtype = 'PERFUSION';
  else if (/SPECTRO/.test(upper)) subtype = 'SPECTROSCOPY';
  else if (/CONTRAST/.test(upper) && !/WITHOUT/.test(upper)) subtype = 'WITH_CONTRAST';
  else if (/WITHOUT CONTRAST|W\/O|WO CONTRAST/.test(upper)) subtype = 'WITHOUT_CONTRAST';

  return { modality, bodyRegion, subtype };
}

/**
 * Modality similarity: same modality > closely related > cross-sectional > unrelated
 */
function modalitySimilarityScore(currentMod, priorMod) {
  if (currentMod === priorMod) return 1.0;

  const crossSectional = new Set(['MR', 'CT']);
  const projectional = new Set(['XR', 'FL']);
  const functional = new Set(['NM']);

  if (crossSectional.has(currentMod) && crossSectional.has(priorMod)) return 0.75; // MR<->CT
  if (projectional.has(currentMod) && projectional.has(priorMod)) return 0.8;
  if (crossSectional.has(currentMod) && projectional.has(priorMod)) return 0.4;
  if (projectional.has(currentMod) && crossSectional.has(priorMod)) return 0.4;
  return 0.2;
}

/**
 * Body region similarity
 */
function bodyRegionScore(currentRegion, priorRegion) {
  if (currentRegion === priorRegion) return 1.0;

  // Related pairs
  const related = {
    ABDOMEN: ['ABDOMEN_PELVIS', 'PELVIS'],
    PELVIS: ['ABDOMEN_PELVIS', 'ABDOMEN'],
    ABDOMEN_PELVIS: ['ABDOMEN', 'PELVIS'],
    BRAIN: ['NECK', 'ORBIT', 'SINUS', 'VASCULAR'],
    NECK: ['BRAIN', 'SPINE', 'VASCULAR'],
    CHEST: ['HEART', 'VASCULAR', 'ABDOMEN'],
    SPINE: ['NECK'],
    HEART: ['CHEST', 'VASCULAR'],
    VASCULAR: ['HEART', 'BRAIN', 'CHEST', 'NECK'],
    ORBIT: ['BRAIN', 'SINUS'],
    SINUS: ['BRAIN', 'ORBIT', 'NECK'],
  };

  const relatedRegions = related[currentRegion] || [];
  if (relatedRegions.includes(priorRegion)) return 0.5;
  return 0.0;
}

/**
 * Subtype bonus — same clinical focus is strongly relevant
 */
function subtypeBonus(currentSub, priorSub) {
  if (!currentSub || !priorSub) return 0;
  if (currentSub === priorSub) return 0.2;
  // Contrast status difference is minor
  if (
    (currentSub === 'WITH_CONTRAST' && priorSub === 'WITHOUT_CONTRAST') ||
    (currentSub === 'WITHOUT_CONTRAST' && priorSub === 'WITH_CONTRAST')
  ) return 0.05;
  return 0;
}

/**
 * Recency score — priors from within ~3 years are most relevant;
 * older priors still useful for comparison baselines.
 * Returns 0–1
 */
function recencyScore(currentDate, priorDate) {
  const msPerYear = 365.25 * 24 * 3600 * 1000;
  const diffYears = (new Date(currentDate) - new Date(priorDate)) / msPerYear;

  if (diffYears < 0) return 0.3;   // Future date — probably data error, low score
  if (diffYears <= 0.25) return 1.0; // < 3 months: very recent follow-up
  if (diffYears <= 1.0) return 0.95; // within a year
  if (diffYears <= 2.0) return 0.85;
  if (diffYears <= 3.0) return 0.75;
  if (diffYears <= 5.0) return 0.60;
  if (diffYears <= 10.0) return 0.45;
  return 0.30; // Very old, but may still be useful for baseline
}

/**
 * Main scoring function.
 * Returns { score (0-1), relevant (bool), reasoning }
 */
function scoreRelevance(currentStudy, priorStudy) {
  const current = parseStudyDescription(currentStudy.study_description);
  const prior = parseStudyDescription(priorStudy.study_description);

  const modScore = modalitySimilarityScore(current.modality, prior.modality);
  const regionScore = bodyRegionScore(current.bodyRegion, prior.bodyRegion);
  const subBonus = subtypeBonus(current.subtype, prior.subtype);
  const recency = recencyScore(currentStudy.study_date, priorStudy.study_date);

  // Weighted composite — region match is highest signal, then modality, then recency
  // Body region mismatch is near-disqualifying
  let score;
  if (regionScore === 0.0) {
    // Wrong body part — almost certainly irrelevant unless same modality + recent
    score = 0.1 * modScore + 0.05 * recency;
  } else {
    score =
      0.40 * regionScore +
      0.30 * modScore +
      0.25 * recency +
      subBonus;
  }

  // Clamp to [0,1]
  score = Math.min(1.0, Math.max(0.0, score));

  // Threshold — tuned to roughly match radiologist preferences:
  // same modality + same region = almost always relevant
  // different modality + same region = often relevant
  // different region = rarely relevant
  const THRESHOLD = 0.45;
  const relevant = score >= THRESHOLD;

  return {
    score,
    relevant,
    reasoning: {
      currentParsed: current,
      priorParsed: prior,
      components: { modScore, regionScore, subBonus, recency },
    },
  };
}

/**
 * Process a full challenge payload and return predictions array.
 */
function processPayload(payload) {
  const predictions = [];

  for (const c of payload.cases || []) {
    const { case_id, current_study, prior_studies } = c;
    for (const prior of prior_studies || []) {
      const result = scoreRelevance(current_study, prior);
      predictions.push({
        case_id,
        study_id: prior.study_id,
        predicted_is_relevant: result.relevant,
        // Include debug info (strip in prod if desired)
        _score: Math.round(result.score * 1000) / 1000,
        _debug: result.reasoning,
      });
    }
  }

  return predictions;
}

module.exports = { processPayload, scoreRelevance, parseStudyDescription };
