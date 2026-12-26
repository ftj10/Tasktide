// INPUT: ambiguity detector and authenticated route
// OUTPUT: behavior coverage for parsing, fallback, and HTTP validation
// EFFECT: Verifies syllabus ambiguity questions without calling Anthropic
const test = require('node:test');
const assert = require('node:assert/strict');

const jwt = require('jsonwebtoken');
const { app } = require('../server');
const syllabusAnalysis = require('../syllabusAnalysis');
const { invokeApp } = require('./helpers/http');

const originals = {
  jwtVerify: jwt.verify,
  detectAmbiguities: syllabusAnalysis.detectAmbiguities,
};

function resetStubs() {
  jwt.verify = originals.jwtVerify;
  syllabusAnalysis.detectAmbiguities = originals.detectAmbiguities;
}

test.afterEach(() => {
  resetStubs();
});

function stubAuth() {
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: '507f1f77bcf86cd799439011', username: 'tom', role: 'USER' });
}

function makeClient(text) {
  return {
    messages: {
      create: async () => ({
        content: [{ type: 'text', text }],
      }),
    },
  };
}

test('behavior: detectAmbiguities - returns parsed question array', async () => {
  const result = await syllabusAnalysis.detectAmbiguities(
    'Midterm date TBA',
    makeClient('["What is the midterm date?"]'),
  );

  assert.ok(Array.isArray(result));
  assert.equal(result.length, 1);
  assert.equal(result[0], 'What is the midterm date?');
});

test('behavior: detectAmbiguities - returns empty array on parse failure', async () => {
  const result = await syllabusAnalysis.detectAmbiguities(
    'Midterm date TBA',
    makeClient('not json at all'),
  );

  assert.deepEqual(result, []);
});

test('behavior: detectAmbiguities - asks which section applies when syllabus has multiple sections', async () => {
  const text = [
    'MATH 101 Course Outline',
    'Section A01: Monday Wednesday 09:00-10:20',
    'Section B02: Tuesday Thursday 13:00-14:20',
    'Final exam date TBA',
  ].join('\n');

  const result = await syllabusAnalysis.detectAmbiguities(text, makeClient('[]'));

  assert.ok(result.some((question) => /which section/i.test(question)));
});

test('behavior: detectAmbiguities - blank classes keep the original prompt', async () => {
  let capturedPrompt;
  const client = {
    messages: {
      create: async (params) => {
        capturedPrompt = params.messages[0].content;
        return { content: [{ type: 'text', text: '[]' }] };
      },
    },
  };

  const syllabus = 'Section A01 and Section B02 meet at different times';
  await syllabusAnalysis.detectAmbiguities(syllabus, client, '');

  assert.equal(capturedPrompt, 'Read this syllabus excerpt. List up to 5 short questions whose answers would let you extract tasks more accurately (e.g. missing section IDs, unclear dates, ambiguous recurring patterns). If the syllabus includes multiple sections, labs, tutorials, or schedules that differ by section and the student\'s section is not specified, ask which section they belong to. If nothing is ambiguous, return an empty array. Return ONLY a JSON array of question strings, no markdown.\n\n' + syllabus);
});

test('behavior: api/syllabus/detect-ambiguities - returns questions and validates text', async () => {
  stubAuth();
  syllabusAnalysis.detectAmbiguities = async () => ['What is the midterm date?'];

  const okResult = await invokeApp(app, '/api/syllabus/detect-ambiguities', {
    method: 'POST',
    body: { extractedText: 'Midterm date TBA' },
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(okResult.statusCode, 200);
  assert.deepEqual(okResult.json, { questions: ['What is the midterm date?'] });

  const missingResult = await invokeApp(app, '/api/syllabus/detect-ambiguities', {
    method: 'POST',
    body: {},
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(missingResult.statusCode, 400);
});

test('behavior: syllabus/detect-ambiguities - proxy-stripped path returns questions', async () => {
  stubAuth();
  syllabusAnalysis.detectAmbiguities = async () => ['Which Fridays have labs?'];

  const result = await invokeApp(app, '/syllabus/detect-ambiguities', {
    method: 'POST',
    body: { extractedText: 'Labs on selected Fridays' },
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { questions: ['Which Fridays have labs?'] });
});

test('known classes remove section questions from the prompt and fallback', async () => {
  for (const answer of ['["Which date?"]', 'invalid']) {
    const client = makeClient(answer);
    const create = client.messages.create;
    client.messages.create = async params => {
      const prompt = params.messages[0].content;
      assert.match(prompt, /L03 on Tuesday/);
      assert.match(prompt, /do not ask/i);
      assert.doesNotMatch(prompt, /missing section IDs|ask which section/i);
      return create();
    };
    const questions = await syllabusAnalysis.detectAmbiguities('Section A01 and Section B02', client, 'L03 on Tuesday');
    assert.deepEqual(questions, answer === 'invalid' ? [] : ['Which date?']);
  }
});

test('both routes accept only trimmed class text up to 1500 characters', async () => {
  stubAuth();
  for (const prefix of ['', '/api']) {
    for (const ownClasses of ['  L03  ', '  ' + 'a'.repeat(1700), 42, {}, '  ', undefined]) {
      let received;
      syllabusAnalysis.detectAmbiguities = async (_, client, classes) => { received = classes; return []; };
      const result = await invokeApp(app, prefix + '/syllabus/detect-ambiguities', {
        method: 'POST', body: { extractedText: 'Section A01', ownClasses }, headers: { Authorization: 'Bearer token' },
      });
      assert.equal(result.statusCode, 200);
      assert.equal(received || '', typeof ownClasses === 'string' ? ownClasses.trim().slice(0, 1500) : '');
    }
  }
});
