import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groundedStep, legAngles } from '../src/seasonal-motion.ts'
import * as motion from '../src/seasonal-motion.ts'

test('a planted walking foot does not slide as its character travels', () => {
  for (const distance of [0, .028, .084, .14, .224]) {
    const foot = groundedStep(distance, .56)
    assert.ok(Math.abs(distance + foot.z - .14) < 1e-10)
    assert.equal(foot.y, 0)
  }
})

test('a swinging foot lifts and lands continuously for the next step', () => {
  const start = groundedStep(.28, .56)
  const middle = groundedStep(.42, .56)
  const end = groundedStep(.56 - 1e-8, .56)
  assert.ok(Math.abs(start.z + .14) < 1e-10)
  assert.ok(middle.y > .09)
  assert.ok(Math.abs(middle.z) < 1e-10)
  assert.ok(Math.abs(end.z - .14) < 1e-7 && end.y < 1e-7)
  assert.deepEqual(groundedStep(.56, .56), groundedStep(0, .56))
})

test('joint rotations put the ankle at the requested grounded or lifted position', () => {
  for (const [z, y] of [[-.14, .12], [0, .12], [.14, .12], [0, .22]]) {
    const { upper, knee, ankle } = legAngles(z, y, .805)
    const actualZ = -.35 * Math.sin(upper) - .35 * Math.sin(upper + knee)
    const actualY = .805 - .35 * Math.cos(upper) - .35 * Math.cos(upper + knee)
    assert.ok(Math.abs(actualZ - z) < 1e-10)
    assert.ok(Math.abs(actualY - y) < 1e-10)
    assert.ok(Math.abs(upper + knee + ankle) < 1e-10)
  }
})

test('measured slow frames reduce detail and recovery waits for sustained fast frames', () => {
  assert.equal(typeof motion.qualityForFrame, 'function')
  assert.equal(motion.qualityForFrame(0, 29, 0), 2)
  assert.equal(motion.qualityForFrame(0, 22, 0), 1)
  assert.equal(motion.qualityForFrame(2, 17, 100), 2)
  assert.equal(motion.qualityForFrame(2, 17, 300), 1)
})
