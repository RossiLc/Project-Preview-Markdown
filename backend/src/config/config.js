import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export const DEFAULT_UPLOADS_DIR = path.resolve(__dirname, '../../uploads')

const inDocker = process.env.IN_DOCKER === 'true'

export const config = {
  port: Number(process.env.PORT) || 3000,
  portExplicit: Boolean(process.env.PORT),
  host: process.env.HOST || '0.0.0.0',
  open: false,
  inDocker,
  allowLocalDirSwitch: !inDocker,
  defaultUploadsDir: DEFAULT_UPLOADS_DIR,
  uploadsDir: DEFAULT_UPLOADS_DIR,
  rootName: path.basename(DEFAULT_UPLOADS_DIR),
  isCustomDir: false,
  initialFile: null,
  recursive: true,
  writable: true,
  maxFileSize: 10 * 1024 * 1024, // 10MB
  allowedExtensions: ['.md', '.markdown'],
  ignoredDirs: new Set([
    'node_modules',
    '.git',
    '.svn',
    '.hg',
    '.idea',
    '.vscode',
    '__pycache__',
    '.venv',
    'venv'
  ]),
  corsOrigin: process.env.CORS_ORIGIN || '*'
}

export function cleanInputPath(rawPath) {
  if (typeof rawPath !== 'string') return ''
  let cleaned = rawPath.trim()
  // Strip wrapping quotes (e.g. Windows "Copy as path" produces "D:\foo\bar")
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim()
  }
  return cleaned
}

export function setActiveDirectory({ targetPath, recursive, writable, reset = false } = {}) {
  const cleaned = cleanInputPath(targetPath)

  if (reset || !cleaned) {
    if (!fs.existsSync(config.defaultUploadsDir)) {
      fs.mkdirSync(config.defaultUploadsDir, { recursive: true })
    }
    config.uploadsDir = config.defaultUploadsDir
    config.rootName = path.basename(config.defaultUploadsDir)
    config.isCustomDir = false
    config.initialFile = null
    if (typeof recursive === 'boolean') {
      config.recursive = recursive
    }
    config.writable = typeof writable === 'boolean' ? writable : true
    return config
  }

  const resolved = path.resolve(process.cwd(), cleaned)
  if (!fs.existsSync(resolved)) {
    throw new Error(`指定路径不存在: ${resolved}`)
  }

  const stat = fs.statSync(resolved)
  let nextDir = resolved
  let nextInitialFile = null

  if (stat.isDirectory()) {
    nextDir = resolved
  } else if (stat.isFile()) {
    const ext = path.extname(resolved).toLowerCase()
    if (!config.allowedExtensions.includes(ext)) {
      throw new Error(`指定文件不是 Markdown 文件 (.md/.markdown): ${resolved}`)
    }
    nextDir = path.dirname(resolved)
    nextInitialFile = path.basename(resolved)
  } else {
    throw new Error(`指定路径既不是目录也不是文件: ${resolved}`)
  }

  const isCustomDir = path.resolve(nextDir) !== path.resolve(config.defaultUploadsDir)
  config.uploadsDir = nextDir
  config.rootName = path.basename(nextDir) || nextDir
  config.isCustomDir = isCustomDir
  config.initialFile = nextInitialFile

  if (typeof recursive === 'boolean') {
    config.recursive = recursive
  }
  config.writable = typeof writable === 'boolean' ? writable : !isCustomDir

  return config
}

export function applyConfig(overrides = {}) {
  Object.assign(config, overrides)
  return config
}
