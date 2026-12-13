(() => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAGCAYAAAD68A/GAAAAFklEQVR42mP8z8Dwn4EIwDiqkL4KAQBq6BV5uUrNYQAAAABJRU5ErkJggg=='
  const now = Date.now()
  const mk = (id, type, text, app, ago, extra = {}) => ({ id, type, contentText: text, contentPath: null, thumbPath: null, contentHash: 'h' + id, sourceApp: app, createdAt: now - ago, updatedAt: now - ago, useCount: 0, pinned: false, sizeBytes: text ? text.length : 120000, tags: [], collectionIds: [], ...extra })
  const S = {
    status: 'needs-setup', paused: false, nextId: 100, calls: [],
    items: [
      mk(1, 'link', 'docs.docker.com/build/building/multi-stage', 'Chrome', 5 * 60e3, { pinned: true, tags: ['docker'] }),
      mk(2, 'image', null, 'Terminal', 12 * 60e3, { tags: ['debug', 'docker'] }),
      mk(3, 'code', 'const hash = createHash("sha256").update(content)', 'VS Code', 40 * 60e3, { useCount: 3 }),
      mk(4, 'text', 'Hi Priya, thanks for sharing the report. I will review it by Friday.', 'Gmail', 26 * 3600e3),
      mk(5, 'file', '/Users/satwik/Documents/thesis-draft.pdf', 'Finder', 27 * 3600e3)
    ],
    collections: [{ id: 1, name: 'Thesis' }, { id: 2, name: 'Interview prep' }],
    entries: [], listeners: { auth: [], items: [], capture: [], quick: [] }
  }
  window.__S = S
  const cb = (k) => (f) => { S.listeners[k].push(f); return () => { S.listeners[k] = S.listeners[k].filter((x) => x !== f) } }
  const emit = (k, ...a) => S.listeners[k].forEach((f) => f(...a))
  const log = (n, ...a) => S.calls.push([n, ...a])
  window.cliply = {
    authStatus: async () => S.status,
    setupPassword: async (pw) => { log('setup', pw); S.status = 'unlocked'; setTimeout(() => emit('auth', 'unlocked'), 0); return { recoveryKey: 'ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-6723' } },
    unlock: async (pw) => { if (pw === 'right password') { S.status = 'unlocked'; setTimeout(() => emit('auth', 'unlocked'), 0); return 'ok' } return 'wrong' },
    resetWithRecovery: async () => 'wrong',
    lock: async () => { S.status = 'locked'; emit('auth', 'locked') },
    startOver: async () => { S.status = 'needs-setup'; log('startOver'); emit('auth', 'needs-setup') },
    changePassword: async (o, n) => (o === 'right password' ? 'ok' : 'wrong'),
    newRecoveryKey: async () => 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH',
    onAuthChanged: cb('auth'), onItemsChanged: cb('items'), onCaptureChanged: cb('capture'), onQuickShown: cb('quick'),
    listItems: async (q) => {
      let r = S.items.filter((i) => (q.category === 'all' || i.type === q.category) && (!q.collectionId || i.collectionIds.includes(q.collectionId)) && (!q.tag || i.tags.includes(q.tag)) && (!q.search || (i.contentText || '').toLowerCase().includes(q.search.toLowerCase())))
      return r.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt).map((i) => ({ ...i }))
    },
    sidebar: async () => {
      const counts = { all: S.items.length, text: 0, link: 0, code: 0, image: 0, file: 0 }
      S.items.forEach((i) => counts[i.type]++)
      const tags = {}; S.items.forEach((i) => i.tags.forEach((t) => (tags[t] = (tags[t] || 0) + 1)))
      return { counts, collections: S.collections.map((c) => ({ ...c, count: S.items.filter((i) => i.collectionIds.includes(c.id)).length })), tags: Object.entries(tags).map(([name, count]) => ({ name, count })) }
    },
    copyItem: async (id) => log('copy', id), pasteItem: async (id) => { log('paste', id); return true },
    getImage: async () => png,
    setPinned: async (id, p) => { S.items.find((i) => i.id === id).pinned = p; log('pin', id, p) },
    setType: async (id, t) => { S.items.find((i) => i.id === id).type = t },
    addTag: async (id, n) => { const i = S.items.find((x) => x.id === id); if (!i.tags.includes(n)) i.tags.push(n); log('tag', id, n) },
    removeTag: async (id, n) => { const i = S.items.find((x) => x.id === id); i.tags = i.tags.filter((t) => t !== n) },
    deleteItems: async (ids) => { S.items = S.items.filter((i) => !ids.includes(i.id)); log('delete', ids); return ids.length },
    exportItem: async () => true,
    createCollection: async (name) => { if (S.collections.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'A collection with that name already exists.' }; const id = S.nextId++; S.collections.push({ id, name }); return { ok: true, value: id } },
    renameCollection: async (id, name) => { S.collections.find((c) => c.id === id).name = name; return { ok: true, value: null } },
    deleteCollection: async (id) => { S.collections = S.collections.filter((c) => c.id !== id) },
    setCollectionMembership: async (ids, cid, m) => { S.items.forEach((i) => { if (ids.includes(i.id)) i.collectionIds = m ? [...new Set([...i.collectionIds, cid])] : i.collectionIds.filter((x) => x !== cid) }) },
    listEntries: async () => S.entries.map((e) => ({ ...e })),
    createEntry: async (parentId, name) => { const id = S.nextId++; S.entries.push({ id, parentId, name, website: '', username: '', password: '', notes: '', createdAt: 0, updatedAt: 0 }); return { ok: true, value: id } },
    updateEntry: async (id, patch) => { Object.assign(S.entries.find((e) => e.id === id), patch); log('updateEntry', id, patch) },
    deleteEntry: async (id) => { S.entries = S.entries.filter((e) => e.id !== id && e.parentId !== id) },
    copyEntryField: async (id, f) => log('copyField', id, f),
    getCaptureState: async () => ({ paused: S.paused }), setPaused: async (p) => { S.paused = p; emit('capture', { paused: p }) },
    getSettings: async () => ({ retentionDays: 0, autoLockMinutes: 30, storageWarnGb: 5, screenshotDir: '' }),
    updateSettings: async (p) => ({ retentionDays: 0, autoLockMinutes: 30, storageWarnGb: 5, screenshotDir: '', ...p }),
    chooseScreenshotDir: async () => null,
    storageStats: async () => ({ items: S.items.length, dbBytes: 90000, fileBytes: 1200000, totalBytes: 1290000, warnBytes: 5 * 1024 ** 3 }),
    insights: async () => ({ mostUsed: S.items.filter((i) => i.useCount > 0), neverUsedCount: 4, oldestNeverUsed: S.items.slice(3) }),
    clearOlderThan: async () => 2, exportBackup: async () => true, restoreBackup: async () => false,
    platformInfo: async () => ({ platform: 'darwin', shortcuts: { openApp: 'CommandOrControl+Shift+K', quickPaste: 'CommandOrControl+Shift+Space' }, openAtLogin: false, defaultScreenshotDir: '/Users/satwik/Desktop' }),
    setOpenAtLogin: async () => {}, copyPrivate: async (t) => log('copyPrivate', t), hideQuick: async () => log('hideQuick')
  }
})()
