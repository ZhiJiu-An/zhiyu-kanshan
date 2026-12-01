/**
 * 知识人格的端到端校验（浏览器预览，不需要 Electron）。
 *
 * 跑法：npm run verify:persona
 *
 * 覆盖六组：
 *   1. 7 张已归类卡片 → 人格页出现「观察中，再收几张就能看出倾向」，且没有四字母类型
 *   2. 第 8 张 → 出现 ISTJ 与样本数，并展示免责句与知识分布百分比
 *   3. 在发现页存一张卡 → 不刷新页面，人格页样本数变 9
 *   4. 一轴平局 → 该轴标注「中间型」，类型仍展示
 *   5. 外部写库后重启 → 先读缓存，再在后台重算追上
 *   6. pet.html 点一下桌宠 → 气泡命中 ISTJ 专属文案池
 * 另有一条静态检查：推荐逻辑不引用人格。
 *
 * 依赖：本机 Chrome（可用 CHROME_PATH 指定）。找不到 Chrome 时跳过并返回 0，
 * 因为这层校验属于本地补充，不应该卡住 CI。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CDP_PORT = 9333
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 某些环境把 TMPDIR 指到不可写的位置，退回 /tmp */
function makeProfileDir() {
  for (const base of [tmpdir(), '/tmp']) {
    try {
      return mkdtempSync(join(base, 'zhihu-persona-e2e-'))
    } catch {
      // 换下一个候选
    }
  }
  throw new Error('没有可写的临时目录，请设置 TMPDIR')
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (${detail})`}`)
}

async function waitFor(fn, ms, step = 200) {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    try {
      last = await fn()
      if (last) return last
    } catch {
      // 页面还在加载，忽略
    }
    await sleep(step)
  }
  return last
}

/** 起 vite 预览，轮询端口找到实际监听地址 */
async function startPreview(vite) {
  const end = Date.now() + 40000
  while (Date.now() < end) {
    for (let p = 5174; p <= 5185; p++) {
      try {
        const r = await fetch(`http://localhost:${p}/index.html`, { signal: AbortSignal.timeout(800) })
        if (r.ok) return p
      } catch {
        // 还没起来，继续试
      }
    }
    await sleep(500)
  }
  throw new Error(`vite 预览没有在 40s 内就绪\n${vite.logs.slice(-800)}`)
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl)
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id)
      pending.delete(m.id)
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result)
    }
  })
  const ready = new Promise((res, rej) => {
    ws.addEventListener('open', res)
    ws.addEventListener('error', rej)
  })
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++id
      pending.set(i, { res, rej })
      ws.send(JSON.stringify({ id: i, method, params }))
    })
  return { ready, send, close: () => ws.close() }
}

function makeApi(cdp) {
  const ev = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval error')
    return r.result.value
  }
  const body = () => ev('document.body.innerText')
  const clickBtn = (label) =>
    ev(
      `[...document.querySelectorAll('button')].find(b => b.innerText.trim() === ${JSON.stringify(label)})?.click(), true`
    )
  const hasBtn = (label) =>
    ev(
      `!![...document.querySelectorAll('button')].find(b => b.innerText.trim() === ${JSON.stringify(label)})`
    )
  return { ev, body, clickBtn, hasBtn }
}

/** 直接写 IndexedDB 造数据；清理人格缓存，保证首屏会重算 */
const seed = (bases) => `(async () => {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open('kanshan-zhiyu')
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
  })
  const db = await open()
  const now = Date.now()
  const bases = ${JSON.stringify(bases)}
  await new Promise((res, rej) => {
    const tx = db.transaction('cards', 'readwrite')
    const st = tx.objectStore('cards')
    st.clear()
    bases.forEach((b, i) => st.put({
      id: 'e2e' + i, title: '样例 ' + i, conclusion: '一句话结论', points: ['要点'], excerpt: '摘录',
      baseId: b, tags: [], note: '', confidence: 1, originalAlive: true,
      source: { author: 'e2e', platform: 'zhihu', url: 'https://example.com/' + i, snapshot: { voteUp: 0, comment: 0, savedAt: now } },
      createdAt: now - i * 1000, updatedAt: now
    }))
    tx.oncomplete = res; tx.onerror = () => rej(tx.error)
  })
  await new Promise((res) => {
    const tx = db.transaction('kv', 'readwrite')
    tx.objectStore('kv').delete('knowledgePersona')
    tx.oncomplete = res
  })
  db.close()
  return bases.length
})()`

async function gotoPersona(api) {
  await api.clickBtn('看山伙伴')
  await sleep(300)
  await api.clickBtn('性格')
  return waitFor(async () => {
    const t = await api.body()
    return t.includes('你读过的世界') ? t : null
  }, 8000)
}

async function reloadAndWait(api) {
  await api.ev('location.reload()')
  await sleep(500)
  return waitFor(async () => {
    const t = await api.body()
    return t.includes('看山伙伴') && t.includes('今日工作台') ? t : null
  }, 20000)
}

async function main() {
  const chrome = CHROME_CANDIDATES.find((p) => existsSync(p))
  if (!chrome) {
    console.log('跳过：没找到 Chrome，可用 CHROME_PATH 指定路径')
    return
  }

  const profile = makeProfileDir()
  let vite
  let browser
  let cdp
  let pageUrl = ''

  try {
    console.log('启动 vite 预览…')
    // detached 让 vite 自成一个进程组，退出时能连同 npm 子进程一起收掉
    vite = spawn('npm', ['run', 'dev:ui'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    vite.logs = ''
    vite.stdout.on('data', (b) => (vite.logs += String(b)))
    vite.stderr.on('data', (b) => (vite.logs += String(b)))
    const port = await startPreview(vite)
    pageUrl = `http://localhost:${port}/index.html`
    console.log(`预览已就绪 ${pageUrl}`)

    console.log('启动 headless Chrome…')
    browser = spawn(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profile}`,
      '--window-size=1280,900',
      pageUrl
    ])
    const wsUrl = await waitFor(
      async () => {
        const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)
        const list = await r.json()
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
        return page?.webSocketDebuggerUrl
      },
      15000,
      300
    )
    if (!wsUrl) throw new Error('Chrome 调试端口没起来')

    cdp = connect(wsUrl)
    await cdp.ready
    await cdp.send('Runtime.enable')
    const api = makeApi(cdp)
    await reloadAndWait(api, pageUrl)

    console.log('\n静态：推荐未接入人格')
    const feedSrc = readFileSync('src/renderer/src/lib/petFeed.ts', 'utf8')
    check('petFeed 不引用 persona', !/persona/i.test(feedSrc), 'petFeed 里出现了 persona')

    console.log('\n1/6 少于 8 张')
    await api.ev(seed([...Array(7).fill('tech')]))
    await reloadAndWait(api, pageUrl)
    let t = await gotoPersona(api)
    check(
      '出现「观察中，再收几张就能看出倾向」',
      Boolean(t?.includes('观察中，再收几张就能看出倾向')),
      '没找到整句'
    )
    check('不展示四字母类型', Boolean(t && !/长期 · \d+ 张/.test(t)), '出现了类型')

    console.log('\n2/6 第 8 张')
    await api.ev(seed([...Array(8).fill('tech')]))
    await reloadAndWait(api, pageUrl)
    t = await gotoPersona(api)
    check('出现类型 ISTJ', Boolean(t?.includes('ISTJ')), '没找到 ISTJ')
    check('样本数为 8', Boolean(t?.includes('长期 · 8 张')), t?.match(/长期 · \d+ 张/)?.[0] ?? '没找到样本数')
    check('展示「不是心理测评」', Boolean(t?.includes('不是心理测评')), '没找到免责句')
    check('知识分布带百分比', /张 · \d+%/.test(t ?? ''), '没找到「N 张 · P%」')

    console.log('\n3/6 存卡后不刷新即重算')
    await api.clickBtn('发现与问答')
    await waitFor(async () => ((await api.body()).includes('今日发现') ? true : null), 10000)
    let asked = false
    for (let i = 0; i < 30 && !asked; i++) {
      const n = await api.ev(`document.querySelectorAll('.article-card button').length`)
      if (n > 0) {
        await api.ev(`document.querySelectorAll('.article-card button')[0].click(), true`)
        await sleep(500)
        asked = await api.hasBtn('让看山讲讲')
      }
      if (!asked) await sleep(400)
    }
    check('发现页可以发起讲解', asked === true, '没找到「让看山讲讲」')
    let saved = false
    if (asked) {
      await api.clickBtn('让看山讲讲')
      saved = Boolean(
        await waitFor(async () => ((await api.hasBtn('学到了，存成知识卡')) ? true : null), 30000)
      )
      check('讲解完成出现「学到了」', saved, '30s 内没出现')
    }
    if (saved) {
      await api.clickBtn('学到了，存成知识卡')
      await sleep(2000)
      await api.clickBtn('看山伙伴')
      await sleep(300)
      await api.clickBtn('性格')
      t = await waitFor(async () => {
        const x = await api.body()
        return x.includes('你读过的世界') ? x : null
      }, 8000)
      const m = t?.match(/长期 · (\d+) 张/)
      check('人格页未刷新即变 9 张', m?.[1] === '9', m?.[0] ?? '没找到样本数')
    }

    console.log('\n4/6 一轴未定的展示')
    await api.ev(seed([...Array(4).fill('tech'), ...Array(4).fill('business')]))
    await reloadAndWait(api, pageUrl)
    t = await gotoPersona(api)
    check('未定轴标注「中间型」', Boolean(t?.includes('中间型')), '没找到中间型')
    check('一轴未定仍展示类型', Boolean(t?.includes('ISTJ')), '没找到 ISTJ')

    console.log('\n5/6 启动时读缓存并在后台重算')
    await api.ev(seed([...Array(8).fill('tech')]))
    await reloadAndWait(api, pageUrl)
    t = await gotoPersona(api)
    check(
      '重启后先用 8 张渲染',
      Boolean(t?.includes('长期 · 8 张')),
      t?.match(/长期 · \d+ 张/)?.[0] ?? '没找到样本数'
    )
    // 绕开应用事件直接写库，只刷新页面：缓存先出，随后后台重算追上
    await api.ev(`(async () => {
      const open = () => new Promise((res, rej) => {
        const r = indexedDB.open('kanshan-zhiyu')
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
      })
      const db = await open()
      const now = Date.now()
      await new Promise((res, rej) => {
        const tx = db.transaction('cards', 'readwrite')
        tx.objectStore('cards').put({
          id: 'e2e-extra', title: '外部写入', conclusion: '一句话结论', points: [], excerpt: '',
          baseId: 'tech', tags: [], note: '', confidence: 1, originalAlive: true,
          source: { author: 'e2e', platform: 'zhihu', url: 'https://example.com/extra', snapshot: { voteUp: 0, comment: 0, savedAt: now } },
          createdAt: now, updatedAt: now
        })
        tx.oncomplete = res; tx.onerror = () => rej(tx.error)
      })
      db.close()
    })()`)
    await api.ev('location.reload()')
    await sleep(800)
    await waitFor(async () => ((await api.body()).includes('今日工作台') ? true : null), 15000)
    t = await gotoPersona(api)
    t = await waitFor(async () => {
      const x = await api.body()
      return x.includes('长期 · 9 张') ? x : null
    }, 8000)
    check('后台重算追上 9 张', Boolean(t), '没变成 9 张')

    console.log('\n6/6 桌宠气泡')
    await api.ev(`location.href = 'http://localhost:${port}/pet.html'`)
    await sleep(2500)
    const pool = ['我记着呢', '按步骤来就行', '这条我先归档了', '一步一步来']
    let hit = ''
    for (let attempt = 0; attempt < 6 && !hit; attempt++) {
      await api.ev(`(() => {
        const cands = [
          document.querySelector('.pet-avatar-slot button'),
          document.querySelector('.pa-interactive'),
          document.querySelector('svg'),
          document.querySelector('canvas'),
          document.elementFromPoint(innerWidth / 2, innerHeight / 2),
          document.elementFromPoint(innerWidth / 2, innerHeight * 0.78),
          document.querySelector('#root > div'),
          document.querySelector('#root > div > div')
        ].filter(Boolean)
        for (const el of cands) {
          el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
          el.click?.()
        }
        return true
      })()`)
      hit = await waitFor(
        async () => {
          const x = await api.body()
          return pool.find((s) => x.includes(s)) ?? null
        },
        3000,
        200
      ).then((v) => v ?? '')
    }
    check('气泡命中 ISTJ 文案池', Boolean(hit), '没命中专属文案')
    if (hit) console.log(`     气泡：${hit}`)
  } finally {
    cdp?.close()
    browser?.kill('SIGTERM')
    try {
      if (vite?.pid) process.kill(-vite.pid, 'SIGTERM')
    } catch {
      vite?.kill('SIGTERM')
    }
    await sleep(300)
    rmSync(profile, { recursive: true, force: true })
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n合计: ${results.length - failed.length} 通过, ${failed.length} 失败`)
  if (failed.length) process.exitCode = 1
}

main().catch((e) => {
  console.error('校验失败：', e.message)
  process.exitCode = 1
})
