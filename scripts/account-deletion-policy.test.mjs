import test from 'node:test';
import assert from 'node:assert/strict';
import { deletionDecision } from './account-deletion-policy.mjs';

test('protects the retained identity even when approved', () => {
  assert.equal(deletionDecision({ id: 'keep', keepId: 'keep', approvedIds: new Set(['keep']), syntheticVerified: true, references: [] }), 'protected');
});
test('requires approval, synthetic verification and no linked records', () => {
  const base = { id: 'other', keepId: 'keep', approvedIds: new Set(['other']), syntheticVerified: true, references: [] };
  assert.equal(deletionDecision(base), 'eligible');
  assert.equal(deletionDecision({ ...base, syntheticVerified: false }), 'unverified');
  assert.equal(deletionDecision({ ...base, approvedIds: new Set() }), 'unverified');
  assert.equal(deletionDecision({ ...base, references: [{ table: 'student_id_cards' }] }), 'linked_records');
  assert.equal(deletionDecision({ ...base, references: null }), 'linked_records');
});
