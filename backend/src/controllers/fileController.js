import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { config, cleanInputPath, setActiveDirectory } from '../config/config.js'

const WINDOWS_SYSTEM_DIRS = new Set([
  '$recycle.bin',
  'system volume information',
  'recovery',
  'config.msi'
])

const isMarkdownFile = (filename) => {
  const ext = path.extname(filename).toLowerCase()
  return config.allowedExtensions.includes(ext)
}

const isWithinRoot = (rootDir, targetPath) => {
  const resolvedRoot = path.resolve(rootDir)
  const resolvedTarget = path.resolve(targetPath)
  const rel = path.relative(resolvedRoot, resolvedTarget)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

async function scanMarkdownFiles(rootDir, currentDir = rootDir, recursive = true) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true })
  const results = []

  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name)

    if (entry.isDirectory()) {
      if (!recursive) continue
      if (config.ignoredDirs.has(entry.name)) continue
      try {
        const nested = await scanMarkdownFiles(rootDir, fullPath, recursive)
        results.push(...nested)
      } catch (err) {
        console.warn(`跳过无法读取的目录: ${fullPath} (${err.message})`)
      }
      continue
    }

    if (entry.isFile() && isMarkdownFile(entry.name)) {
      const relativePath = path.relative(rootDir, fullPath).split(path.sep).join('/')
      const dir = path.posix.dirname(relativePath)
      results.push({
        name: entry.name,
        relativePath,
        dir: dir === '.' ? '' : dir,
        path: `markdown/${relativePath}`
      })
    }
  }

  return results
}

function sortMarkdownFiles(files) {
  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

  return files.sort((a, b) => {
    const aIsRootReadme = a.dir === '' && a.name.toLowerCase() === 'readme.md'
    const bIsRootReadme = b.dir === '' && b.name.toLowerCase() === 'readme.md'
    if (aIsRootReadme !== bIsRootReadme) return aIsRootReadme ? -1 : 1

    const aIsRoot = a.dir === ''
    const bIsRoot = b.dir === ''
    if (aIsRoot !== bIsRoot) return aIsRoot ? -1 : 1

    if (a.dir !== b.dir) {
      return collator.compare(a.dir, b.dir)
    }

    const aIsReadme = a.name.toLowerCase() === 'readme.md'
    const bIsReadme = b.name.toLowerCase() === 'readme.md'
    if (aIsReadme !== bIsReadme) return aIsReadme ? -1 : 1

    return collator.compare(a.name, b.name)
  })
}

async function listWindowsDrives() {
  const checks = []
  for (let code = 65; code <= 90; code++) {
    const drive = `${String.fromCharCode(code)}:\\`
    checks.push(
      fs
        .access(drive)
        .then(() => ({ name: drive, path: drive }))
        .catch(() => null)
    )
  }
  const results = await Promise.all(checks)
  return results.filter(Boolean)
}

function normalizeIp(ip = '') {
  if (!ip) return ''
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip
}

export function isLocalRequest(req) {
  const remoteIp = normalizeIp(req.socket?.remoteAddress || req.ip || '')
  if (!remoteIp) return false
  if (remoteIp === '127.0.0.1' || remoteIp === '::1') return true

  const interfaces = os.networkInterfaces()
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue
    for (const entry of entries) {
      if (normalizeIp(entry.address) === remoteIp) {
        return true
      }
    }
  }
  return false
}

export function buildInfoPayload(isLocal = true) {
  const canSwitchDir = config.allowLocalDirSwitch && isLocal
  return {
    rootDir: isLocal ? config.uploadsDir : null,
    rootName: config.rootName,
    defaultDir: isLocal ? config.defaultUploadsDir : null,
    isCustomDir: config.isCustomDir,
    writable: config.writable,
    recursive: config.recursive,
    allowLocalDirSwitch: canSwitchDir,
    inDocker: config.inDocker,
    isLocalClient: isLocal,
    initialFile: config.initialFile ? `markdown/${config.initialFile}` : null
  }
}

export const getInfo = (req, res) => {
  res.json({
    success: true,
    info: buildInfoPayload(isLocalRequest(req))
  })
}

export const switchDirectory = async (req, res) => {
  if (!config.allowLocalDirSwitch) {
    return res.status(403).json({
      success: false,
      message: '当前为 Docker 容器模式，无法直接切换宿主机目录；请使用本地模式启动（cd\\start-local.bat 或 npm run start:local）'
    })
  }

  if (!isLocalRequest(req)) {
    return res.status(403).json({
      success: false,
      message: '安全限制：仅允许本机请求切换预览目录，局域网访客仅可预览当前已打开的目录'
    })
  }

  try {
    const { path: targetPath, recursive, writable, reset } = req.body || {}
    setActiveDirectory({
      targetPath,
      recursive: typeof recursive === 'boolean' ? recursive : undefined,
      writable: typeof writable === 'boolean' ? writable : undefined,
      reset: Boolean(reset)
    })

    const mdFiles = await scanMarkdownFiles(config.uploadsDir, config.uploadsDir, config.recursive)
    sortMarkdownFiles(mdFiles)

    res.json({
      success: true,
      info: buildInfoPayload(true),
      files: mdFiles
    })
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message || '切换目录失败'
    })
  }
}

export const browseDirectory = async (req, res) => {
  if (!config.allowLocalDirSwitch) {
    return res.status(403).json({
      success: false,
      message: '当前为 Docker 容器模式，不支持浏览宿主机目录'
    })
  }

  if (!isLocalRequest(req)) {
    return res.status(403).json({
      success: false,
      message: '安全限制：仅允许本机请求浏览本地目录'
    })
  }

  try {
    const rawQueryPath = cleanInputPath(typeof req.query.path === 'string' ? req.query.path : '')

    // Empty path on Windows -> list all available drive letters
    if (!rawQueryPath && process.platform === 'win32') {
      const drives = await listWindowsDrives()
      return res.json({
        success: true,
        currentPath: '',
        parentPath: null,
        isDriveRoot: true,
        directories: drives,
        mdCount: 0
      })
    }

    const targetPath = rawQueryPath ? path.resolve(rawQueryPath) : os.homedir()
    const stat = await fs.stat(targetPath)
    const dirPath = stat.isDirectory() ? targetPath : path.dirname(targetPath)

    const entries = await fs.readdir(dirPath, { withFileTypes: true })
    const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

    const directories = []
    let mdCount = 0

    for (const entry of entries) {
      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase()
        if (WINDOWS_SYSTEM_DIRS.has(lower)) continue
        directories.push({
          name: entry.name,
          path: path.join(dirPath, entry.name)
        })
      } else if (entry.isFile() && isMarkdownFile(entry.name)) {
        mdCount += 1
      }
    }

    directories.sort((a, b) => collator.compare(a.name, b.name))

    const parent = path.dirname(dirPath)
    let parentPath = parent !== dirPath ? parent : null
    if (parentPath === null && process.platform === 'win32') {
      // Allow navigating up from drive root (e.g. D:\) back to drive list
      parentPath = ''
    }

    res.json({
      success: true,
      currentPath: dirPath,
      parentPath,
      isDriveRoot: false,
      directories,
      mdCount
    })
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.code === 'ENOENT'
        ? '目录不存在'
        : error.code === 'EACCES' || error.code === 'EPERM'
          ? '无权限访问该目录'
          : error.message || '读取目录失败'
    })
  }
}

export const getFiles = async (req, res) => {
  try {
    const mdFiles = await scanMarkdownFiles(config.uploadsDir, config.uploadsDir, config.recursive)
    sortMarkdownFiles(mdFiles)
    res.json({ success: true, files: mdFiles })
  } catch (error) {
    console.error('Failed to read files:', error)
    res.status(500).json({ success: false, message: 'Failed to read file list' })
  }
}

export const uploadFile = (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' })
    }
    res.json({
      success: true,
      message: 'File uploaded successfully',
      file: {
        name: req.file.filename,
        relativePath: req.file.filename,
        dir: '',
        path: `markdown/${req.file.filename}`
      }
    })
  } catch (error) {
    console.error('File upload failed:', error)
    res.status(500).json({ success: false, message: 'File upload failed' })
  }
}

export const deleteFile = async (req, res) => {
  try {
    const rawParam = req.params[0] ?? req.params.filename ?? ''
    let relativePath
    try {
      relativePath = decodeURIComponent(rawParam)
    } catch {
      return res.status(400).json({ success: false, message: 'Invalid file path encoding' })
    }

    const filePath = path.resolve(config.uploadsDir, relativePath)

    if (!isWithinRoot(config.uploadsDir, filePath)) {
      return res.status(400).json({ success: false, message: 'Invalid file path' })
    }

    await fs.unlink(filePath)
    res.json({ success: true, message: 'File deleted successfully' })
  } catch (error) {
    if (error.code === 'ENOENT') {
      return res.status(404).json({ success: false, message: 'File not found' })
    }
    console.error('File deletion failed:', error)
    res.status(500).json({ success: false, message: 'File deletion failed' })
  }
}
