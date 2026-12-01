import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const baseUrl = 'http://127.0.0.1:3000';
const bearId = 'u-arctos';

const email = `idempotency-${randomUUID()}@example.com`;
const password = `Test-${randomUUID()}`;

const credentials = {
  email,
  password,
};

async function auth(path) {
  return await fetch(`${baseUrl}/api/auth/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(credentials),
  });
}

// Testbenutzer registrieren und anmelden
const registration = await auth('register');
assert.equal(registration.status, 201);

const login = await auth('login');
assert.equal(login.status, 200);

const setCookie = login.headers.get('set-cookie');
assert.ok(setCookie);

const cookie = setCookie.split(';')[0];
const key = randomUUID();

const body = {
  author: 'Idempotency Test',
  text: `Concurrent test ${key}`,
};

async function postComment(input) {
  const response = await fetch(
    `${baseUrl}/api/bears/${bearId}/comments`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
        Cookie: cookie,
      },
      body: JSON.stringify(input),
    }
  );

  return {
    status: response.status,
    location: response.headers.get('location'),
    body: await response.text(),
  };
}

// 20 parallele Requests
const responses = await Promise.all(
  Array.from({ length: 20 }, () => postComment(body))
);

for (const response of responses) {
  assert.equal(response.status, 201);
  assert.deepEqual(response, responses[0]);
}

const comment = JSON.parse(responses[0].body);

console.log('20/20 responses: HTTP 201');
console.log('All response bodies and locations are identical');
console.log('Comment ID:', comment.id);
console.log('Idempotency Key:', key);

// Überprüfen, ob wirklich nur ein Kommentar existiert
const listResponse = await fetch(
  `${baseUrl}/api/bears/${bearId}/comments`
);

assert.equal(listResponse.status, 200);

const comments = await listResponse.json();

const matchingComments = comments.filter(
  (item) => item.text === body.text
);

assert.equal(matchingComments.length, 1);

console.log('Matching comments in database: 1');

// Gleicher Key, anderer Body
const conflict = await postComment({
  ...body,
  text: 'Different content',
});

assert.equal(conflict.status, 422);

console.log('Same key with different body: HTTP 422');
console.log('All idempotency tests passed!');