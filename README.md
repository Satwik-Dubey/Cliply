# Cliply

A local clipboard and screenshot history for your desktop. Everything you copy or screenshot is saved on your own machine, sorted by type, and kept until you delete it. Nothing is sent anywhere.

Built with Electron, React, TypeScript and an encrypted SQLite database. macOS first, with Windows support in the code.

<img width="749" height="444" alt="image" src="https://github.com/user-attachments/assets/c445223d-d37f-4f2a-80e8-b4b8b182953b" />


## What it does

- **Capture:** text, links, code, file paths and images from the clipboard, plus screenshots the OS saves as files (macOS screenshot folder).
- **Sort automatically** into Text, Links, Code, Screenshots and Files. A wrong guess can be fixed by hand.
- **No duplicates:** the same content is stored once and moves to the top when copied again.
- **Find things:** keyword search, sort by recent, oldest or source app, filter by collection or tag.
- **Organize:** pins, tags, collections, multi-select with bulk delete and bulk add to a collection.
- **Reuse:** copy back, paste straight into the app you were using, or export one item as a file.
- **Quick paste popup** with a global shortcut.
- **Passwords collection:** entries like "HDFC Bank" with nested sections (Net banking, Credit card), each with website, username, password and notes, and a copy button per field. Copying a field never lands in the history.
- **App password** entered each time Cliply opens, with a one-time **recovery key**.
- **Backup and restore** (encrypted), storage view, automatic cleanup, clear by age, usage insights.
- **Tray icon**, pause capture, lock, auto-lock when idle or when the screen locks, optional open at login.

## Run it

```bash
npm install
npm run dev
```

`npm install` also rebuilds the SQLite module for Electron. If you ever see a `NODE_MODULE_VERSION` error, run `npx electron-builder install-app-deps`.

## Build an installer

```bash
npm run dist:mac    # .dmg
npm run dist:win    # .exe installer (build this on Windows)
```

## Shortcuts

| Action | macOS | Windows |
|---|---|---|
| Open Cliply | Cmd+Shift+K | Ctrl+Shift+K |
| Quick paste | Cmd+Shift+Space | Ctrl+Shift+Space |

They live in `src/main/shortcuts.ts`. If another app already owns one, Cliply logs it and carries on.

## macOS permissions

- **Accessibility** is needed for "paste into previous app". Without it, Cliply still copies the item and shows a notification so you can press Cmd+V.
- **Files and Folders** is asked for when Cliply first reads your screenshot folder (Desktop by default).
- Cliply does not ask for Screen Recording. It reads only the name of the app in front when you copy.

## How the security works

- On first launch you choose a password. Cliply creates one random 256-bit **data key**.
- The data key is stored twice in `keys.json`, each copy encrypted (AES-256-GCM) with a key derived from your **password** or your **recovery key** using scrypt.
- The database is encrypted with the data key (SQLCipher format). Screenshots and thumbnails are encrypted files (AES-256-GCM with a key derived from the data key).
- Changing the password re-wraps the data key only, so it is instant and the data is never re-encrypted.
- After five wrong attempts, the next try has to wait (10 seconds, growing to a minute).
- Locking closes the database and wipes the key from memory. While locked, nothing is captured.
- Backups contain the encrypted files as they are on disk, so restoring needs the same password or recovery key.

**What this does not protect against:** malware running as you while Cliply is unlocked, or someone at your computer while it is unlocked. Anything you copy while Cliply is unlocked is saved, including passwords copied from elsewhere. Password-manager apps and websites are not detected or skipped. Use Pause capture when you copy something you do not want saved. If you lose both the password and the recovery key, the data cannot be recovered.

## Tests

```bash
npm test            # classifier, key handling, file encryption, search query builder
npm run test:db     # database, search, tags, collections, passwords, sessions, backup (rebuilds SQLite for Node, then back for Electron)
npm run typecheck
npm run test:ui     # drives the real screens in headless Chromium against a stand-in backend
```

`test:ui` needs Playwright: `npm i -D playwright && npx playwright install chromium`.

## Project layout

```
src/shared/     types shared by both sides, including the one API the UI can call
src/main/       Electron main process
  crypto/         key wrapping, recovery key, file encryption
  db/             schema and migrations, items, search, tags and collections, passwords, settings
  clipboard/      watcher, classifier, screenshot folder watcher
  services/       capture service, backup and restore, storage, paste
  session.ts      lock and unlock, password changes, attempt limits
  ipc.ts          every call the UI can make, with input checks
  windows.ts, tray.ts, shortcuts.ts, index.ts
src/preload/    the typed bridge exposed to the UI
src/renderer/   React UI: library, passwords, settings, unlock, quick paste
tests/          unit, database and UI tests
```

## Known limits

- Cliply captures only while it is running and unlocked. If it opens at login, capture starts after you enter your password.
- File-copy detection and the screenshot folder import are tuned for macOS. Windows uses its default Screenshots folder and the same code paths, but has had less testing.
- Image changes on the clipboard are detected by re-reading the clipboard every 0.6 seconds, which costs some CPU while a large image sits there.
- Search covers copied text and the source app name. Text inside screenshots is not searchable (no OCR).
- Backups are held in memory while they are created, so very large histories need enough free RAM.
- Linux is not a target. The code runs, but paste and tray behaviour are untested.
