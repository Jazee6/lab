import { expect, test } from 'bun:test'

import { tablesToMarkdown } from './ocr-text'

test('turns an HTML table into a Markdown table', () => {
  const html =
    '<table><tr><th>模型</th><th>大小</th></tr><tr><td>GLM-OCR</td><td>650 MB</td></tr></table>'
  expect(tablesToMarkdown(html)).toBe('| 模型 | 大小 |\n| --- | --- |\n| GLM-OCR | 650 MB |')
})

test('keeps the text around a table', () => {
  expect(tablesToMarkdown('Before\n<table><tr><td>a</td></tr></table>\nAfter')).toBe(
    'Before\n| a |\n| --- |\nAfter',
  )
})

test('pads spanned and short rows, escapes pipes and decodes entities', () => {
  const html =
    '<table><thead><tr><td colspan="2">A &amp; B</td></tr></thead><tbody><tr><td>x|y</td></tr></tbody></table>'
  expect(tablesToMarkdown(html)).toBe('| A & B |  |\n| --- | --- |\n| x\\|y |  |')
})

test('leaves text without tables alone', () => {
  expect(tablesToMarkdown('E = mc^2')).toBe('E = mc^2')
})
