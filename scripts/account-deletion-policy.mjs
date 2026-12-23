// A deletion is eligible only after independent identity and data review.
export function deletionDecision({ id, keepId, approvedIds, syntheticVerified, references }) {
  if (!id || !keepId || id === keepId) return 'protected';
  if (!approvedIds.has(id) || !syntheticVerified) return 'unverified';
  if (!Array.isArray(references) || references.length) return 'linked_records';
  return 'eligible';
}
