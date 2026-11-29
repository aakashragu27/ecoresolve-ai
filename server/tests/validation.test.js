import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRegister } from '../src/controllers/authController.js';
import { validateIncidentInput } from '../src/controllers/incidentController.js';

const photo = { buffer: Buffer.from('x'), mimetype: 'image/jpeg' };
const goodIncident = {
  description: 'Plastic dumped near the school gate since Monday',
  lat: '13.0827',
  lng: '80.2707',
  sensitiveLocations: ['school'],
  affectedArea: 'medium',
};

test('register: valid input passes and email is normalised', () => {
  const { errors, value } = validateRegister({
    name: ' Asha ',
    email: ' Asha@Example.com ',
    password: 'secret123',
  });
  assert.deepEqual(errors, {});
  assert.equal(value.email, 'asha@example.com');
  assert.equal(value.name, 'Asha');
});

test('register: short name, bad email and short password are rejected', () => {
  const { errors } = validateRegister({ name: 'A', email: 'nope', password: '123' });
  assert.deepEqual(Object.keys(errors).sort(), ['email', 'name', 'password']);
});

test('incident: valid input passes', () => {
  const { errors, value } = validateIncidentInput(goodIncident, photo);
  assert.deepEqual(errors, {});
  assert.equal(value.lat, 13.0827);
  assert.deepEqual(value.sensitiveLocations, ['school']);
});

test('incident: photo is required', () => {
  const { errors } = validateIncidentInput(goodIncident, undefined);
  assert.ok(errors.photo);
});

test('incident: description must be 20 to 1000 characters', () => {
  const check = (description) => validateIncidentInput({ ...goodIncident, description }, photo).errors;
  assert.ok(check('too short').description);
  assert.ok(check('x'.repeat(1001)).description);
  assert.equal(check('x'.repeat(20)).description, undefined);
  assert.equal(check('x'.repeat(1000)).description, undefined);
});

test('incident: missing or out-of-range location is rejected', () => {
  assert.ok(validateIncidentInput({ ...goodIncident, lat: '' }, photo).errors.lat);
  assert.ok(validateIncidentInput({ ...goodIncident, lng: '200' }, photo).errors.lng);
});

test('incident: unknown sensitive location and affected area are rejected', () => {
  const { errors } = validateIncidentInput(
    { ...goodIncident, sensitiveLocations: ['mall'], affectedArea: 'huge' },
    photo,
  );
  assert.ok(errors.sensitiveLocations);
  assert.ok(errors.affectedArea);
});

test('incident: sensitive locations accept a JSON string from multipart forms', () => {
  const { errors, value } = validateIncidentInput(
    { ...goodIncident, sensitiveLocations: '["school","hospital"]' },
    photo,
  );
  assert.deepEqual(errors, {});
  assert.deepEqual(value.sensitiveLocations, ['school', 'hospital']);
});
