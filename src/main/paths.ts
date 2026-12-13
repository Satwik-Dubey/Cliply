import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export interface AppPaths {
  root: string
  dbFile: string
  keysFile: string
  imagesDir: string
  thumbsDir: string
}

export function makePaths(root: string): AppPaths {
  return {
    root,
    dbFile: join(root, 'cliply.db'),
    keysFile: join(root, 'keys.json'),
    imagesDir: join(root, 'images'),
    thumbsDir: join(root, 'thumbs')
  }
}

export function ensureDirs(paths: AppPaths): AppPaths {
  mkdirSync(paths.imagesDir, { recursive: true })
  mkdirSync(paths.thumbsDir, { recursive: true })
  return paths
}
