import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedOrigin, MSG_TYPES } from '../src/widget/bridge.js';
import { serializeAssessmentResult } from '../src/widget/assessorService.js';
import { IpaLexiconG2P, LexiconG2P, parseLexicon } from '../src/engine/g2p.js';

test('isAllowedOrigin enforces allowlist and supports wildcard', () => {
  assert.equal(isAllowedOrigin('https://fluentnova.site', ['*']), true);
  assert.equal(isAllowedOrigin('https://fluentnova.site', ['https://fluentnova.site']), true);
  assert.equal(isAllowedOrigin('https://evil.example', ['https://fluentnova.site']), false);
  assert.equal(isAllowedOrigin('https://fluentnova.site', []), false);
});

test('MSG_TYPES defines stable parent-iframe protocol constants', () => {
  assert.equal(MSG_TYPES.ASSESS, 'PRONOUNCE_ASSESS');
  assert.equal(MSG_TYPES.ASSESS_RESULT, 'PRONOUNCE_ASSESS_RESULT');
  assert.equal(MSG_TYPES.MODEL_STATUS, 'PRONOUNCE_MODEL_STATUS');
});

test('serializeAssessmentResult normalizes scores, words, and timings', () => {
  const serialized = serializeAssessmentResult(
    {
      score: 84.6,
      scores: { total: 84.6, accuracy: 88.2, fluency: 81.4, prosodic: 79.9 },
      reliable: true,
      reasons: [],
      feedback: 'Good job',
      differences: {
        phoneme_error_rate: 0.12,
        words_with_errors: ['fox'],
        words: [
          {
            position: 0,
            word: 'the',
            expected: ['ð', 'ə'],
            actual: ['ð', 'ə'],
            confidence: 0.08,
            mispronounced: false,
            missing: false,
            phones: [{ expected: 'ð', heard: 'ð', confidence: 0.02 }],
          },
          {
            position: 1,
            word: 'fox',
            expected: ['f', 'ɑ', 'k', 's'],
            actual: ['f', 'ɔ', 's'],
            confidence: 0.81,
            mispronounced: true,
            missing: false,
            phones: [{ expected: 'k', heard: '', confidence: 0.85 }],
          },
        ],
      },
      timings: { model_ms: 420.3, scoring_ms: 14.2 },
    },
    { sentence: 'the fox', durationSeconds: 1.856, decodeMs: 12.4, totalMs: 448.9 },
  );

  assert.equal(serialized.score, 85);
  assert.equal(serialized.exactScore, 84.6);
  assert.deepEqual(serialized.scores, {
    total: 84.6,
    accuracy: 88.2,
    fluency: 81.4,
    prosodic: 79.9,
  });
  assert.equal(serialized.words.length, 2);
  assert.equal(serialized.words[1].mispronounced, true);
  assert.equal(serialized.timings.modelMs, 420);
  assert.equal(serialized.timings.durationSeconds, 1.86);
});

test('IpaLexiconG2P uses Britfone UK entries with suffixing and falls back to US CMUdict', () => {
  const usG2p = new LexiconG2P(parseLexicon('car K AA1 R\nfallback F AO1 L B AE2 K\none W AH1 N\n'));
  const ukG2p = new IpaLexiconG2P(parseLexicon('car k ɑː\nwater w ɔː t ə\n'), usG2p);

  assert.deepEqual(ukG2p.word('car').phones, ['k', 'ɑː']);
  assert.deepEqual(ukG2p.word('cars').phones, ['k', 'ɑː', 'z']);
  assert.deepEqual(ukG2p.word('water').phones, ['w', 'ɔː', 't', 'ə']);
  assert.deepEqual(ukG2p.word('fallback').phones, ['f', 'ɔː', 'l', 'b', 'æ', 'k']);
  assert.equal(ukG2p.isGuessed('car'), false);
});
