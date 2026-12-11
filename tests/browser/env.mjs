// Shared jsdom setup for the browser tests: loads the built single-file app with
// stubs for the browser features jsdom lacks (layout, pointer capture, IndexedDB).
import { JSDOM, VirtualConsole } from 'jsdom'
import fs from 'node:fs'
import 'fake-indexeddb/auto'

export async function startApp({ pageRect = null } = {}) {
  const html = fs
    .readFileSync(new URL('../../dist/index.html', import.meta.url), 'utf8')
    .replace(/<script type="module" crossorigin>/g, '<script>')
    .replace(/import\.meta\.url/g, '"file:///tmp/benzene/dist/index.html"')
  const errors = []
  const logs = []
  const vc = new VirtualConsole()
  vc.on('error', (e) => errors.push(String(e?.stack || e)))
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + String(e?.stack || e?.message || e)))
  vc.on('warn', (m) => logs.push('warn: ' + m))
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'file:///tmp/benzene/dist/index.html',
    virtualConsole: vc,
    beforeParse(win) {
      win.fetch = globalThis.fetch
      win.WebAssembly = WebAssembly
      win.indexedDB = globalThis.indexedDB
      win.IDBKeyRange = globalThis.IDBKeyRange
      win.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
      win.__hitEl = null
      win.document.elementFromPoint = () => win.__hitEl
      win.Element.prototype.getClientRects = function () {
        return []
      }
      win.Range.prototype.getClientRects = function () {
        return []
      }
      win.Range.prototype.getBoundingClientRect = function () {
        return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }
      }
      if (pageRect) {
        const orig = win.Element.prototype.getBoundingClientRect
        win.Element.prototype.getBoundingClientRect = function () {
          if (this.classList?.contains('page')) return { x: pageRect.left, y: pageRect.top, ...pageRect, width: pageRect.right - pageRect.left, height: pageRect.bottom - pageRect.top }
          return orig.call(this)
        }
      }
      win.HTMLElement.prototype.scrollIntoView = function () {}
      win.Element.prototype.setPointerCapture = function () {}
      win.Element.prototype.releasePointerCapture = function () {}
      win.navigator.clipboard = { writeText: async () => {} }
      win.confirm = () => true
      win.alert = () => {}
    },
  })
  const { window } = dom
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const $ = (s, r = window.document) => r.querySelector(s)
  const $$ = (s, r = window.document) => [...r.querySelectorAll(s)]
  let fails = 0
  const check = (name, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  -> ' + detail : ''}`)
  }
  const pe = (type, x, y, extra = {}) => new window.PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 1, ...extra })
  const click = (el) => el?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  /** Pointer down + up at (x, y); `target` is what elementFromPoint reports (null = empty space). */
  const tap = (el, x, y, target = el, extra = {}) => {
    window.__hitEl = target
    el.dispatchEvent(pe('pointerdown', x, y, extra))
    el.dispatchEvent(pe('pointerup', x, y, extra))
  }
  const drag = (el, from, to, startTarget = null, endTarget = null, extra = {}) => {
    window.__hitEl = startTarget
    ;(startTarget ?? el).dispatchEvent(pe('pointerdown', from[0], from[1], extra))
    window.__hitEl = endTarget
    el.dispatchEvent(pe('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, extra))
    el.dispatchEvent(pe('pointermove', to[0], to[1], extra))
    el.dispatchEvent(pe('pointerup', to[0], to[1], extra))
  }
  const key = (el, k, opts = {}) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }))
  const setInput = (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  }
  const openNotebook = async (id) => {
    click($(`.nb-card[data-nb="${id}"]`))
    await sleep(900)
  }
  const finish = (label) => {
    console.log('\nconsole errors:', errors.length)
    for (const e of errors.slice(0, 8)) console.log('  ' + e.split('\n').slice(0, 4).join(' | '))
    console.log(fails ? `\n${fails} check(s) failed` : `\nAll ${label} passed`)
    process.exit(0)
  }
  await sleep(2500)
  return { window, dom, $, $$, sleep, check, pe, click, tap, drag, key, setInput, openNotebook, finish, errors, logs, get fails() { return fails } }
}
