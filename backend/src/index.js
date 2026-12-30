import express from 'express'
import cors from 'cors'
import path from 'path'
import http from 'http'
import os from 'os'
import { fileURLToPath } from 'url'
import fs from 'fs'
import { spawn } from 'child_process'
import { config, applyConfig } from './config/config.js'
import { parseCliArgs, resolveRuntimeConfig, printHelp } from './utils/cli.js'
import fileRoutes from './routes/fileRoutes.js'
import { errorHandler } from './middleware/errorHandler.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const MAX_PORT_RETRIES = 20

function getLanIPv4Addresses() {
  const interfaces = os.networkInterfaces()
  const addresses = []
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push(entry.address)
      }
    }
  }
  return addresses
}

function openBrowser(url) {
  let command
  let args

  if (process.platform === 'win32') {
    command = 'cmd'
    args = ['/c', 'start', '', url]
  } else if (process.platform === 'darwin') {
    command = 'open'
    args = [url]
  } else {
    command = 'xdg-open'
    args = [url]
  }

  try {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore'
    })
    child.unref()
  } catch (err) {
    console.warn(`自动打开浏览器失败，请手动访问 ${url} (${err.message})`)
  }
}

function createDynamicMarkdownStaticMiddleware() {
  let cachedDir = null
  let cachedHandler = null

  return (req, res, next) => {
    const activeDir = config.uploadsDir
    if (cachedDir !== activeDir || !cachedHandler) {
      cachedDir = activeDir
      cachedHandler = express.static(activeDir, {
        etag: true,
        lastModified: true,
        maxAge: 0,
        setHeaders: (response) => {
          response.setHeader('Cache-Control', 'no-cache')
        }
      })
    }
    return cachedHandler(req, res, next)
  }
}

export function createApp() {
  const app = express()
  const publicDir = path.resolve(__dirname, '../public')

  if (!fs.existsSync(config.defaultUploadsDir)) {
    fs.mkdirSync(config.defaultUploadsDir, { recursive: true })
  }

  // Middleware
  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json())

  // Dynamically serve markdown files and relative static assets from the active directory
  app.use('/markdown', createDynamicMarkdownStaticMiddleware())

  // API Routes
  app.use('/api', fileRoutes)

  // Serve frontend static files
  app.use(express.static(publicDir))

  // SPA fallback - serve index.html for all other routes
  app.get('*', (req, res) => {
    const indexHtml = path.join(publicDir, 'index.html')
    if (!fs.existsSync(indexHtml)) {
      return res
        .status(503)
        .send('前端构建产物缺失，请先在 frontend 目录执行 npm run build')
    }
    res.sendFile(indexHtml)
  })

  // Error handling middleware
  app.use(errorHandler)

  return app
}

function listenWithFallback(app, startPort, host, allowFallback) {
  return new Promise((resolve, reject) => {
    let currentPort = startPort
    let attempts = 0

    const tryListen = () => {
      const server = http.createServer(app)

      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && allowFallback && attempts < MAX_PORT_RETRIES) {
          attempts += 1
          currentPort += 1
          tryListen()
        } else {
          reject(err)
        }
      })

      server.once('listening', () => {
        resolve({ server, port: currentPort })
      })

      server.listen(currentPort, host)
    }

    tryListen()
  })
}

export async function startCli(argv = process.argv.slice(2)) {
  let cliOptions
  try {
    cliOptions = parseCliArgs(argv)
  } catch (err) {
    console.error(`参数错误: ${err.message}`)
    console.error('使用 --help 查看完整用法')
    process.exit(1)
  }

  if (cliOptions.help) {
    printHelp()
    process.exit(0)
  }

  let runtimeConfig
  try {
    runtimeConfig = resolveRuntimeConfig(cliOptions)
  } catch (err) {
    console.error(`启动失败: ${err.message}`)
    process.exit(1)
  }

  applyConfig(runtimeConfig)

  const app = createApp()

  try {
    const { server, port } = await listenWithFallback(
      app,
      config.port,
      config.host,
      !config.portExplicit
    )

    const isWildcardHost = config.host === '0.0.0.0' || config.host === '::'
    const displayHost = isWildcardHost ? 'localhost' : config.host
    const baseUrl = `http://${displayHost}:${port}`
    const querySuffix = config.initialFile
      ? `/?file=${encodeURIComponent(`markdown/${config.initialFile}`)}`
      : ''
    const openUrl = `${baseUrl}${querySuffix}`
    const lanIps = isWildcardHost ? getLanIPv4Addresses() : []

    console.log('')
    console.log(`Markdown 预览服务已启动 (${config.inDocker ? 'Docker 模式' : '本地模式'}):`)
    console.log(`  本机访问: ${openUrl}`)
    for (const ip of lanIps) {
      console.log(`  局域网访问: http://${ip}:${port}${querySuffix}`)
    }
    console.log(`  当前目录: ${config.uploadsDir}`)
    if (config.allowLocalDirSwitch) {
      console.log('  目录切换: 已开启（仅允许本机请求浏览/切换目录，局域网访客仅可预览当前目录）')
    }
    if (port !== config.port) {
      console.log(`  端口提示: 默认端口 ${config.port} 已被占用，已自动切换至 ${port}`)
    }
    console.log('  按 Ctrl+C 停止服务')
    console.log('')

    if (config.open) {
      openBrowser(openUrl)
    }

    const shutdown = () => {
      server.close(() => {
        process.exit(0)
      })
    }

    process.on('SIGINT', shutdown)
    process.on('SIGTERM', shutdown)

    return { server, port, url: openUrl }
  } catch (err) {
    if (err.code === 'EADDRINUSE') {
      console.error(`启动失败: 端口 ${config.port} 已被占用，请通过 -p <端口> 指定其他端口`)
    } else {
      console.error(`启动失败: ${err.message}`)
    }
    process.exit(1)
  }
}

// Run when executed directly (node backend/src/index.js ...)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)

if (isDirectRun) {
  startCli()
}
