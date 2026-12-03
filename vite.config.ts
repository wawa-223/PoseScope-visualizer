import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'

const libraryRoot = resolve(process.cwd(), 'local-data')
const mimeTypes: Record<string, string> = {
  '.json': 'application/json; charset=utf-8', '.mp4': 'video/mp4', '.npz': 'application/octet-stream', '.npy': 'application/octet-stream',
}

function readCatalog() {
  if (!existsSync(libraryRoot)) return []
  return readdirSync(libraryRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).flatMap(datasetEntry => {
    const datasetRoot = resolve(libraryRoot, datasetEntry.name)
    return readdirSync(datasetRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).flatMap(entry => {
    try {
      const folder = resolve(datasetRoot, entry.name)
      const manifest = JSON.parse(readFileSync(resolve(folder, 'manifest.json'), 'utf8'))
      const actions = JSON.parse(readFileSync(resolve(folder, 'actions.json'), 'utf8')) as { actionId: number; label: string; startFrame: number; endFrame: number; object?: string | null }[]
      const actionFrames = new Map<string, number>()
      for (const action of actions) {
        if (!action.actionId) continue
        actionFrames.set(action.label, (actionFrames.get(action.label) ?? 0) + action.endFrame - action.startFrame + 1)
      }
      const parts = manifest.sequenceId.split('-')
      return [{
        id: manifest.sequenceId,
        dataset: manifest.source?.dataset ?? datasetEntry.name,
        datasetKey: datasetEntry.name,
        baseUrl: `/__datasets/bundles/${encodeURIComponent(datasetEntry.name)}/${encodeURIComponent(entry.name)}`,
        group: parts.at(-2) ?? 'unknown',
        take: parts.at(-1) ?? '0',
        fps: manifest.fps,
        frames: manifest.frameCount,
        duration: manifest.durationSeconds,
        capabilities: manifest.capabilities,
        actions: [...actionFrames].map(([label, frames]) => ({ label, frames })),
      }]
    } catch (error) {
      console.warn(`Skipping invalid local dataset bundle ${datasetEntry.name}/${entry.name}:`, error)
      return []
    }
  })})
}

function localH2OLibrary(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (url.pathname === '/__datasets/catalog.json') {
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.setHeader('Cache-Control', 'no-store')
      response.end(JSON.stringify(readCatalog()))
      return
    }
    const match = /^\/__datasets\/bundles\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(url.pathname)
    if (!match) { next(); return }
    const dataset = decodeURIComponent(match[1])
    const bundle = decodeURIComponent(match[2])
    const filename = decodeURIComponent(match[3])
    if (![dataset, bundle, filename].every(value => /^[\w.-]+$/.test(value))) { response.statusCode = 400; response.end('Invalid path'); return }
    const bundleRoot = resolve(libraryRoot, dataset, bundle)
    const path = resolve(bundleRoot, filename)
    if (!path.startsWith(bundleRoot + sep) || !existsSync(path)) { response.statusCode = 404; response.end('Not found'); return }
    const size = statSync(path).size
    response.setHeader('Content-Type', mimeTypes[extname(path).toLowerCase()] ?? 'application/octet-stream')
    response.setHeader('Accept-Ranges', 'bytes')
    const range = request.headers.range
    if (range) {
      const parsed = /^bytes=(\d+)-(\d*)$/.exec(range)
      if (!parsed) { response.statusCode = 416; response.end(); return }
      const start = Number(parsed[1])
      const end = parsed[2] ? Math.min(Number(parsed[2]), size - 1) : size - 1
      if (start > end || start >= size) { response.statusCode = 416; response.end(); return }
      response.statusCode = 206
      response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
      response.setHeader('Content-Length', end - start + 1)
      createReadStream(path, { start, end }).pipe(response)
      return
    }
    response.setHeader('Content-Length', size)
    createReadStream(path).pipe(response)
    })
  }
  return { name: 'local-h2o-library', configureServer: attach, configurePreviewServer: attach }
}

export default defineConfig({ plugins: [localH2OLibrary()] })
