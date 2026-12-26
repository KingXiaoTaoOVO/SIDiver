import test from 'node:test'
import assert from 'node:assert/strict'
import { quickPhrase, QUICK_PHRASE_LANGUAGES } from '../src/quick-phrases.mjs'
import { shortcut } from '../src/local.mjs'
import { browserAddress } from '../src/fast.mjs'

test('quick phrases cover the full Opensky language set', () => {
  assert.ok(QUICK_PHRASE_LANGUAGES >= 67, `expected >= 67 languages, got ${QUICK_PHRASE_LANGUAGES}`)
})

test('scroll quick phrases resolve in several languages', () => {
  assert.deepEqual(quickPhrase('scroll up'), { action: 'scroll', dy: -600 })
  assert.deepEqual(quickPhrase('Scroll Down!'), { action: 'scroll', dy: 600 })
  assert.deepEqual(quickPhrase('向上滚动'), { action: 'scroll', dy: -600 })
  assert.deepEqual(quickPhrase('向下滚动'), { action: 'scroll', dy: 600 })
})

test('open-browser quick phrases resolve in several languages', () => {
  assert.deepEqual(quickPhrase('open browser'), { action: 'open', text: 'browser' })
  assert.deepEqual(quickPhrase('打开浏览器'), { action: 'open', text: 'browser' })
  assert.deepEqual(quickPhrase('Ouvre le navigateur'), { action: 'open', text: 'browser' })
})

test('only exact whole phrases match', () => {
  assert.equal(quickPhrase('could you scroll down please?'), null)
  assert.equal(quickPhrase('scroll'), null)
  assert.equal(quickPhrase(''), null)
  assert.equal(quickPhrase('   '), null)
  assert.equal(quickPhrase(null), null)
})

test('normalisation keeps spaces and strips trailing punctuation', () => {
  assert.deepEqual(quickPhrase('  scroll   up？？ '), { action: 'scroll', dy: -600 })
  assert.deepEqual(quickPhrase('OPEN BROWSER.'), { action: 'open', text: 'browser' })
})

test('shortcut() falls back to quick phrases after its own patterns', () => {
  // Existing patterns still win for phrases the base module already knew.
  assert.deepEqual(shortcut('could you scroll down please?'), { name: 'scroll', dy: 380 })
  assert.deepEqual(shortcut('向上滚动'), { name: 'scroll', dy: -380 })
  // Opensky-only phrases reach the quick-phrase fallback.
  assert.deepEqual(shortcut('nach oben scrollen'), { name: 'scroll', dy: -600 })
  assert.deepEqual(shortcut('fais défiler vers le bas'), { name: 'scroll', dy: 600 })
})

test('browserAddress() accepts the localized open-browser phrase', () => {
  assert.equal(browserAddress('open browser')?.url, 'https://www.google.com/')
  assert.equal(browserAddress('Ouvre le navigateur')?.url, 'https://www.google.com/')
  assert.equal(browserAddress('could you scroll down please?'), null)
})