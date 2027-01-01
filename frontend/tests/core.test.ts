import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { independent, plan, replay, parsePGN, timeLabel, group } from '../src/core.ts'
import type { Lesson, Attempt } from '../src/core.ts'

const lessons: Lesson[] = Array.from({ length: 10 }, (_, i) => ({
  id: String(i),
  skill: 'skill' + (i % 5),
  fen: '',
  last: '',
  question: '',
  choices: [],
  hint: '',
  goal: '',
}))
const attempt = (i: number, ok = true, hinted = false) =>
  ({ lesson: String(i), at: String(i), hinted, ideaOK: ok, moveOK: true }) as Attempt
test('first visits, repeats and hints', () => {
  const initial = [attempt(0, false), attempt(1, true, true), attempt(2), attempt(3), attempt(4)]
  assert.equal(plan(lessons, initial)[0].id, '5')
  assert.equal(plan(lessons, initial)[1].id, '0')
  assert.equal(independent(initial[1]), false)
  const both = group([...initial, attempt(0)])
  assert.equal(both.get('0')?.length, 2)
  assert.equal(both.get('0')?.[0].ideaOK, false)
  assert.equal(timeLabel(74), '01:14')
})
test('new batch and manual selection contain unique positions', () => {
  const batch = plan(
    lessons,
    lessons.map((_, i) => attempt(i)),
    lessons[7],
  )
  assert.equal(batch[0].id, '7')
  assert.equal(new Set(batch).size, 5)
})
test('PGN import drops personal headers and comments, rejects invalid moves', () => {
  assert.deepEqual(parsePGN('[White "Test"]\n\n1. e4 {a comment} e5 2. Nf3 *'), [
    'e2e4',
    'e7e5',
    'g1f3',
  ])
  assert.throws(() => parsePGN('1. e5'))
  assert.throws(() => parsePGN(''))
})
test('promotion and checkmate', () => {
  const records = replay('7k/P7/7K/8/8/8/8/8 w - - 0 1', ['a7a8r'])
  assert.equal(records[1].san, 'a8=R#')
})
// In developer checkouts, verify both chess libraries agree on the authored lines.
const path = new URL('../../backend/lessons.json', import.meta.url)
test('course lines in chess.js', { skip: !process.env.CHECK_COURSE }, () => {
  for (const item of JSON.parse(readFileSync(path, 'utf8'))) {
    assert.doesNotThrow(() => replay(item.fen, item.line))
    for (const move of item.moves) assert.doesNotThrow(() => replay(item.fen, [move]))
  }
})
