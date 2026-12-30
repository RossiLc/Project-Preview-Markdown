import path from 'path'
import fs from 'fs'
import { DEFAULT_UPLOADS_DIR, cleanInputPath } from '../config/config.js'

const DEFAULT_PORT = 3000

export function printHelp() {
  console.log(`
Markdown 本地预览服务 (本地命令行模式)

用法:
  cd\\start-local.bat [选项]
  npm run start:local -- [选项]
  node bin/md-preview.js [选项]

说明:
  启动后打开浏览器，可在 Web 界面中直接输入/浏览任意本地文件夹路径预览 Markdown 文档。
  Docker 模式请使用 cd\\start-docker.bat 或 npm run start:docker。

选项:
  -p, --port <port>      监听端口 (默认: 3000；未显式指定且端口被占用时自动递增)
  -H, --host <host>      监听主机地址 (默认: 0.0.0.0)
  -o, --open             启动后自动打开浏览器
  -d, --dir <path>       可选：启动时预选的默认目录或 .md 文件路径
      --no-recursive     默认不递归扫描子目录
      --writable         在外部目录模式下允许上传/删除文件 (默认只读)
  -h, --help             显示帮助信息

示例:
  cd\\start-local.bat
  cd\\start-local.bat -p 3001 --open
  npm run start:local
`.trim())
}

export function parseCliArgs(argv = process.argv.slice(2)) {
  const inDocker = process.env.IN_DOCKER === 'true'
  const result = {
    targetPath: null,
    port: null,
    portExplicit: false,
    host: process.env.HOST || '0.0.0.0',
    open: false,
    recursive: true,
    writable: null,
    help: false
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]

    if (arg === '-h' || arg === '--help') {
      result.help = true
      continue
    }

    if (arg === '-o' || arg === '--open') {
      result.open = true
      continue
    }

    if (arg === '--no-recursive') {
      result.recursive = false
      continue
    }

    if (arg === '--recursive' || arg === '-r') {
      result.recursive = true
      continue
    }

    if (arg === '--writable') {
      result.writable = true
      continue
    }

    if (arg === '--readonly') {
      result.writable = false
      continue
    }

    if (arg === '-d' || arg === '--dir') {
      const value = argv[++i]
      if (!value) {
        throw new Error(`选项 ${arg} 缺少路径参数`)
      }
      result.targetPath = value
      continue
    }

    if (arg.startsWith('--dir=')) {
      result.targetPath = arg.slice('--dir='.length)
      continue
    }

    if (arg === '-p' || arg === '--port') {
      const value = argv[++i]
      if (!value) {
        throw new Error(`选项 ${arg} 缺少端口号参数`)
      }
      const parsed = Number(value)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
        throw new Error(`无效的端口号: ${value}`)
      }
      result.port = parsed
      result.portExplicit = true
      continue
    }

    if (arg.startsWith('--port=')) {
      const value = arg.slice('--port='.length)
      const parsed = Number(value)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
        throw new Error(`无效的端口号: ${value}`)
      }
      result.port = parsed
      result.portExplicit = true
      continue
    }

    if (arg === '-H' || arg === '--host') {
      const value = argv[++i]
      if (!value) {
        throw new Error(`选项 ${arg} 缺少主机参数`)
      }
      result.host = value
      continue
    }

    if (arg.startsWith('--host=')) {
      result.host = arg.slice('--host='.length)
      continue
    }

    if (arg.startsWith('-')) {
      throw new Error(`未知选项: ${arg} (使用 --help 查看帮助)`)
    }

    if (!result.targetPath) {
      result.targetPath = arg
    } else {
      throw new Error(`多余的位置参数: ${arg} (路径含空格请使用引号包裹)`)
    }
  }

  return result
}

export function resolveRuntimeConfig(cliOptions = {}) {
  const inDocker = process.env.IN_DOCKER === 'true'
  const envDir = process.env.MARKDOWN_DIR || process.env.UPLOADS_DIR || null
  const rawTarget = cleanInputPath(cliOptions.targetPath || envDir || '')
  const isCustomDir = Boolean(rawTarget)

  let uploadsDir = DEFAULT_UPLOADS_DIR
  let initialFile = null

  if (rawTarget) {
    const resolved = path.resolve(process.cwd(), rawTarget)
    if (!fs.existsSync(resolved)) {
      throw new Error(`指定路径不存在: ${resolved}`)
    }
    const stat = fs.statSync(resolved)
    if (stat.isDirectory()) {
      uploadsDir = resolved
    } else if (stat.isFile()) {
      const ext = path.extname(resolved).toLowerCase()
      if (ext !== '.md' && ext !== '.markdown') {
        throw new Error(`指定文件不是 Markdown 文件 (.md/.markdown): ${resolved}`)
      }
      uploadsDir = path.dirname(resolved)
      initialFile = path.basename(resolved)
    } else {
      throw new Error(`指定路径既不是目录也不是文件: ${resolved}`)
    }
  }

  const envPort = process.env.PORT ? Number(process.env.PORT) : null
  const port = cliOptions.port ?? (Number.isInteger(envPort) && envPort > 0 ? envPort : DEFAULT_PORT)
  const portExplicit = Boolean(cliOptions.portExplicit || process.env.PORT)

  const writable = cliOptions.writable !== null && cliOptions.writable !== undefined
    ? cliOptions.writable
    : !isCustomDir

  return {
    port,
    portExplicit,
    host: cliOptions.host || process.env.HOST || '0.0.0.0',
    open: Boolean(cliOptions.open),
    inDocker,
    allowLocalDirSwitch: !inDocker,
    defaultUploadsDir: DEFAULT_UPLOADS_DIR,
    uploadsDir,
    rootName: path.basename(uploadsDir) || uploadsDir,
    isCustomDir: path.resolve(uploadsDir) !== path.resolve(DEFAULT_UPLOADS_DIR),
    initialFile,
    recursive: cliOptions.recursive !== undefined ? cliOptions.recursive : true,
    writable,
    corsOrigin: process.env.CORS_ORIGIN || '*'
  }
}
