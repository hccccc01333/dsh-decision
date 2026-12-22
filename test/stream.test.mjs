import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AdaptiveStreamTracker,
  createAdaptiveStreamTracker,
  isAbandonedOutcome,
} from '../src/host/stream.js'

function startFrame(overrides = {}) {
  return { type: 'start', attemptId: 'a1', revision: 1, turn: 1, step: 0, ...overrides }
}

function delta(text, index, overrides = {}) {
  return {
    type: 'chunk',
    attemptId: 'a1',
    revision: 1,
    index,
    time: 1000 + index,
    chunk: { type: 'text-delta', index: 0, text },
    ...overrides,
  }
}

function endFrame(overrides = {}) {
  return { type: 'end', attemptId: 'a1', revision: 1, index: 999, outcome: 'completed', ...overrides }
}

test('start accepts the attempt and push returns a provisional snapshot with live identity', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 5, maxCallsPerResponse: 3 })
  assert.equal(tracker.start(startFrame({ attemptId: 'a1', revision: 7, turn: 2, step: 1 })), true)
  assert.equal(tracker.active, true)
  const first = tracker.push(delta('hel', 0, { revision: 7 }))
  assert.deepEqual(first, {
    text: 'hel',
    messageId: 'live:a1',
    generationId: 'adaptive:2:1:a1',
    turn: 2,
    step: 1,
    attemptId: 'a1',
    provisional: true,
  })
  const second = tracker.push(delta('lo', 1, { revision: 7 }))
  assert.equal(second.text, 'hello')
  assert.equal(tracker.text, 'hello')
  assert.equal(first.text, 'hel', 'earlier snapshot must not change when more text arrives')
  assert.equal(second.messageId, 'live:a1')
  assert.equal(second.provisional, true)
})

test('partial growth triggers analysis only once the character threshold is met', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 5, maxCallsPerResponse: 3 })
  tracker.start(startFrame())
  const one = tracker.push(delta('abcd', 0))
  assert.equal(tracker.shouldAnalyze(one), false)
  const two = tracker.push(delta('e', 1))
  assert.equal(two.text, 'abcde')
  assert.equal(tracker.shouldAnalyze(two), true)
  assert.equal(tracker.markAnalyzed(two), true)
  assert.equal(tracker.callsThisTurn, 1)
  assert.equal(tracker.analyzedLength, 5)
  assert.equal(tracker.shouldAnalyze(two), false, 'no new characters since the last analysis')
  const small = tracker.push(delta('fgh', 2))
  assert.equal(tracker.shouldAnalyze(small), false)
  const enough = tracker.push(delta('ij', 3))
  assert.equal(enough.text, 'abcdefghij')
  assert.equal(tracker.shouldAnalyze(enough), true)
})

test('the last permitted call is reserved for the final completion analysis', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 4, maxCallsPerResponse: 2 })
  tracker.start(startFrame())
  const first = tracker.push(delta('abcd', 0))
  assert.equal(tracker.shouldAnalyze(first), true)
  tracker.markAnalyzed(first)
  assert.equal(tracker.callsThisTurn, 1)
  const second = tracker.push(delta('efgh', 1))
  assert.equal(tracker.shouldAnalyze(second), false, 'one slot must stay for completion')
  const third = tracker.push(delta('ijkl', 2))
  assert.equal(tracker.shouldAnalyze(third), false)
  tracker.resetCallsForTurn()
  assert.equal(tracker.callsThisTurn, 0)
  assert.equal(tracker.shouldAnalyze(third), true)

  const single = new AdaptiveStreamTracker({ minNewCharacters: 1, maxCallsPerResponse: 1 })
  single.start(startFrame())
  const grow = single.push(delta('some text', 0))
  assert.equal(single.shouldAnalyze(grow), false, 'maxCallsPerResponse=1 means completion only')
})

test('duplicate chunk indexes are ignored and never double count', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 4, maxCallsPerResponse: 3 })
  tracker.start(startFrame())
  assert.equal(tracker.push(delta('heck', 0)).text, 'heck')
  assert.equal(tracker.push(delta('heck', 0)), null, 'same index replayed')
  assert.equal(tracker.push(delta('XXXX', 0)), null, 'same index with different text')
  assert.equal(tracker.text, 'heck')
  const snapshot = tracker.push(delta(' this', 1))
  assert.equal(snapshot.text, 'heck this')
  assert.equal(tracker.push(delta(' this', 1)), null)
  assert.equal(tracker.text, 'heck this')
  assert.equal(tracker.shouldAnalyze(snapshot), true)
})

test('a new attempt start resets text, analyzed length and duplicate indexes', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 3, maxCallsPerResponse: 4 })
  tracker.start(startFrame({ attemptId: 'a1' }))
  const first = tracker.push(delta('abc', 0))
  tracker.markAnalyzed(first)
  assert.equal(tracker.analyzedLength, 3)
  assert.equal(tracker.callsThisTurn, 1)
  const more = tracker.push(delta('de', 1))
  assert.equal(tracker.shouldAnalyze(more), false)

  assert.equal(tracker.start(startFrame({ attemptId: 'a2', revision: 2, step: 1 })), true)
  assert.equal(tracker.text, '')
  assert.equal(tracker.analyzedLength, 0)
  assert.equal(tracker.callsThisTurn, 1, 'call budget is per turn, not per attempt')
  assert.equal(tracker.push(delta('zzz', 2, { attemptId: 'a1', revision: 1 })), null)
  const fresh = tracker.push(delta('xyz', 0, { attemptId: 'a2', revision: 2 }))
  assert.equal(fresh.text, 'xyz')
  assert.equal(fresh.messageId, 'live:a2')
  assert.equal(fresh.generationId, 'adaptive:1:1:a2')
  assert.equal(tracker.shouldAnalyze(fresh), true)
})

test('non-text, empty and malformed chunk frames are ignored without consuming indexes', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 2, maxCallsPerResponse: 3 })
  tracker.start(startFrame())
  assert.equal(tracker.push({ type: 'chunk', attemptId: 'a1', revision: 1, index: 0, chunk: { type: 'block-start', index: 0 } }), null)
  assert.equal(tracker.push({ type: 'chunk', attemptId: 'a1', revision: 1, index: 1, chunk: { type: 'tool-call-delta', index: 0, delta: '{}' } }), null)
  assert.equal(tracker.push({ type: 'chunk', attemptId: 'a1', revision: 1, index: 2, chunk: { type: 'text-delta', index: 0, text: 42 } }), null)
  assert.equal(tracker.push({ type: 'chunk', attemptId: 'a1', revision: 1, index: 3, chunk: null }), null)
  assert.equal(tracker.push(delta('', 4)), null)
  assert.equal(tracker.push({ type: 'start', attemptId: 'a1', revision: 1, turn: 1, step: 0 }), null)
  assert.equal(tracker.text, '')
  const snapshot = tracker.push(delta('ok', 0))
  assert.equal(snapshot.text, 'ok', 'ignored frames must not claim index 0')
})

test('chunks from a mismatched attempt or revision are ignored', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 2, maxCallsPerResponse: 3 })
  tracker.start(startFrame({ attemptId: 'a1', revision: 2 }))
  assert.equal(tracker.push(delta('bad', 0, { attemptId: 'a2', revision: 2 })), null)
  assert.equal(tracker.push(delta('bad', 1, { attemptId: 'a1', revision: 1 })), null)
  assert.equal(tracker.push(delta('bad', 2, { attemptId: 'a1', revision: 3 })), null)
  assert.equal(tracker.push(delta('bad', 3, { attemptId: undefined, revision: 2 })), null)
  assert.equal(tracker.text, '')
  assert.equal(tracker.push(delta('ok', 4, { attemptId: 'a1', revision: 2 })).text, 'ok')
  const missingRevision = tracker.push(delta('!', 5, { attemptId: 'a1', revision: undefined }))
  assert.equal(missingRevision.text, 'ok!', 'a missing revision is tolerated')
})

test('abandoned end clears live state and reports abandonment', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 2, maxCallsPerResponse: 3 })
  tracker.start(startFrame())
  const snapshot = tracker.push(delta('half', 0))
  assert.equal(tracker.end(endFrame({ outcome: 'aborted' })), true)
  assert.equal(tracker.active, false)
  assert.equal(tracker.text, '')
  assert.equal(tracker.shouldAnalyze(snapshot), false)
  assert.equal(tracker.push(delta('late', 1)), null)
  assert.equal(tracker.finalSnapshot(), null)
  assert.equal(tracker.markAnalyzed(snapshot), false)

  tracker.start(startFrame())
  tracker.push(delta('done', 0))
  assert.equal(tracker.end(endFrame({ outcome: 'completed' })), false)
  assert.equal(tracker.active, false)
  assert.equal(tracker.text, '')
  assert.equal(tracker.push(delta('after', 1)), null)
})

test('a stale or mismatched end frame does not clear the live attempt', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 2, maxCallsPerResponse: 3 })
  tracker.start(startFrame({ attemptId: 'a1', revision: 2 }))
  tracker.push(delta('keep', 0, { revision: 2 }))
  assert.equal(tracker.end(endFrame({ attemptId: 'a2', revision: 2, outcome: 'aborted' })), false)
  assert.equal(tracker.end(endFrame({ attemptId: 'a1', revision: 1, outcome: 'aborted' })), false)
  assert.equal(tracker.end({ type: 'end', outcome: 'aborted' }), false)
  assert.equal(tracker.active, true)
  assert.equal(tracker.text, 'keep')
  assert.equal(tracker.end(endFrame({ attemptId: 'a1', revision: 2, outcome: 'error' })), true)
  assert.equal(tracker.active, false)
})

test('malformed frames return false/null and do not disturb existing state', () => {
  const tracker = new AdaptiveStreamTracker()
  assert.equal(tracker.start(null), false)
  assert.equal(tracker.start('start'), false)
  assert.equal(tracker.start({}), false)
  assert.equal(tracker.start({ type: 'start' }), false)
  assert.equal(tracker.start({ type: 'start', attemptId: '' }), false)
  assert.equal(tracker.start({ type: 'chunk', attemptId: 'a1' }), false)
  assert.equal(tracker.active, false)

  tracker.start(startFrame())
  tracker.push(delta('abc', 0))
  assert.equal(tracker.start({ type: 'start', attemptId: '   ' }), false)
  assert.equal(tracker.start(undefined), false)
  assert.equal(tracker.active, true)
  assert.equal(tracker.text, 'abc')
  assert.equal(tracker.push(null), null)
  assert.equal(tracker.push(undefined), null)
  assert.equal(tracker.push({}), null)
  assert.equal(tracker.push([]), null)
  assert.equal(tracker.push({ type: 'chunk', attemptId: 'a1', revision: 1, index: 1 }), null)
  assert.equal(tracker.text, 'abc')
  assert.equal(tracker.shouldAnalyze(null), false)
  assert.equal(tracker.shouldAnalyze({ text: 5, attemptId: 'a1' }), false)
  assert.equal(tracker.end(null), false)
  assert.equal(tracker.active, true)
})

test('resetCallsForTurn grants a fresh budget for the next turn', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 2, maxCallsPerResponse: 3 })
  tracker.start(startFrame())
  const one = tracker.push(delta('ab', 0))
  assert.equal(tracker.shouldAnalyze(one), true)
  tracker.markAnalyzed(one)
  const two = tracker.push(delta('cd', 1))
  assert.equal(tracker.shouldAnalyze(two), true)
  tracker.markAnalyzed(two)
  assert.equal(tracker.callsThisTurn, 2)
  const three = tracker.push(delta('ef', 2))
  assert.equal(tracker.shouldAnalyze(three), false, 'two provisional calls already used of three')
  tracker.resetCallsForTurn()
  assert.equal(tracker.callsThisTurn, 0)
  assert.equal(tracker.shouldAnalyze(three), true)
})

test('markAnalyzed ignores foreign, stale and post-end snapshots and caps the call counter', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 2, maxCallsPerResponse: 2 })
  tracker.start(startFrame({ attemptId: 'a1' }))
  const old = tracker.push(delta('ab', 0))
  tracker.start(startFrame({ attemptId: 'a2', revision: 2, step: 1 }))
  assert.equal(tracker.markAnalyzed(old), false)
  assert.equal(tracker.callsThisTurn, 0)
  assert.equal(tracker.analyzedLength, 0)

  const fresh = tracker.push(delta('cd', 0, { attemptId: 'a2', revision: 2 }))
  assert.equal(tracker.markAnalyzed({ ...fresh, attemptId: 'other' }), false)
  assert.equal(tracker.callsThisTurn, 0)
  assert.equal(tracker.markAnalyzed(fresh), true)
  assert.equal(tracker.callsThisTurn, 1)
  assert.equal(tracker.markAnalyzed(fresh), true)
  assert.equal(tracker.callsThisTurn, 2, 'counter never exceeds maxCallsPerResponse')
  tracker.end(endFrame({ attemptId: 'a2', revision: 2 }))
  assert.equal(tracker.markAnalyzed(fresh), false)
  assert.equal(tracker.callsThisTurn, 2)
})

test('finalSnapshot stays null, outcome mapping is broad, and the factory returns a tracker', () => {
  const tracker = new AdaptiveStreamTracker()
  assert.equal(tracker.finalSnapshot(), null)
  assert.equal(tracker.minNewCharacters, 800)
  assert.equal(tracker.maxCallsPerResponse, 1)
  assert.equal(createAdaptiveStreamTracker() instanceof AdaptiveStreamTracker, true)
  const clamped = new AdaptiveStreamTracker({ minNewCharacters: 0, maxCallsPerResponse: 0 })
  assert.equal(clamped.minNewCharacters, 1)
  assert.equal(clamped.maxCallsPerResponse, 1)
  const fallback = new AdaptiveStreamTracker({ minNewCharacters: 'nope', maxCallsPerResponse: null })
  assert.equal(fallback.minNewCharacters, 800)
  assert.equal(fallback.maxCallsPerResponse, 1)

  assert.equal(isAbandonedOutcome('aborted'), true)
  assert.equal(isAbandonedOutcome('completed'), false)
  assert.equal(isAbandonedOutcome('stop'), false)
  assert.equal(isAbandonedOutcome({ kind: 'error' }), true)
  assert.equal(isAbandonedOutcome({ reason: { kind: 'cancelled' } }), true)
  assert.equal(isAbandonedOutcome({ kind: 'stop' }), false)
  assert.equal(isAbandonedOutcome(null), false)
  assert.equal(isAbandonedOutcome(42), false)
})

test('chunks without a frame index still append (no dedupe key available)', () => {
  const tracker = new AdaptiveStreamTracker({ minNewCharacters: 2, maxCallsPerResponse: 3 })
  tracker.start(startFrame())
  const bare = (text) => ({ type: 'chunk', attemptId: 'a1', revision: 1, chunk: { type: 'text-delta', index: 0, text } })
  assert.equal(tracker.push(bare('ab')).text, 'ab')
  assert.equal(tracker.push(bare('ab')).text, 'abab')
  assert.equal(tracker.shouldAnalyze(tracker.push(bare('cd'))), true)
})
