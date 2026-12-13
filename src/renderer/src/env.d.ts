/// <reference types="react" />
import type { CliplyApi } from '@shared/types'

declare global {
  interface Window {
    cliply: CliplyApi
  }
}

export {}
