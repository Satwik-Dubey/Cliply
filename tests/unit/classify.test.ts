import { describe, expect, it } from 'vitest'
import { classifyText } from '../../src/main/clipboard/classify'
import { sha256 } from '../../src/main/clipboard/hash'

describe('classifyText', () => {
  it.each([
    ['https://example.com/page?x=1', 'link'],
    ['http://localhost:3000', 'link'],
    ['www.example.com', 'link'],
    ['docs.docker.com/build/building/multi-stage', 'link'],
    ['/Users/satwik/Documents/thesis.pdf', 'file'],
    ['~/Desktop/Screenshot 2026-12-12.png', 'file'],
    ['C:\\Users\\satwik\\notes.txt', 'file'],
    ['const hash = createHash("sha256").update(content)', 'code'],
    ['function add(a, b) {\n  return a + b;\n}', 'code'],
    ['def greet(name):\n    return "hi " + name', 'code'],
    ['Hi Priya, thanks for sharing the report. I will review it by Friday.', 'text'],
    ['If I go to the store, return the item for me', 'text'],
    ['notes.txt', 'text'],
    ['main.py', 'text'],
    ['a / b', 'text']
  ])('classifies %j as %s', (input, expected) => {
    expect(classifyText(input)).toBe(expected)
  })

  it('does not call a sentence containing a URL a link', () => {
    expect(classifyText('See https://example.com for details')).toBe('text')
  })
})

describe('sha256', () => {
  it('is stable for the same content and differs for different content', () => {
    expect(sha256('hello')).toBe(sha256('hello'))
    expect(sha256('hello')).not.toBe(sha256('hello '))
    expect(sha256('hello')).toHaveLength(64)
  })
})
