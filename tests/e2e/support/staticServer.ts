import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, resolve, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}

const DIST = resolve('dist')
export const SUBPATH = '/lacefolio/'

/**
 * Serves the build under a project subpath and answers 404 for everything else, without any
 * rewriting to index.html. `stop` really closes the port, which is how the tests go offline.
 */
export class StaticServer {
  private server: Server | null = null
  private port = 0
  /** Replaces single files, to publish a "new version" of the app during a test. */
  readonly overrides = new Map<string, string>()

  get url(): string {
    return `http://localhost:${this.port}${SUBPATH}`
  }

  async start(): Promise<void> {
    if (!existsSync(join(DIST, 'index.html'))) throw new Error('No build found. Run "npm run build" first.')
    this.server = createServer((request, response) => {
      void this.read(new URL(request.url ?? '/', 'http://localhost').pathname).then((file) => {
        response.writeHead(file ? 200 : 404, {
          'content-type': file?.type ?? 'text/plain',
          'cache-control': 'max-age=600',
        })
        response.end(file?.body ?? 'Not found')
      })
    })
    await new Promise<void>((ready) => this.server?.listen(this.port, 'localhost', ready))
    this.port = (this.server.address() as AddressInfo).port
  }

  async stop(): Promise<void> {
    const { server } = this
    if (!server) return
    this.server = null
    server.closeAllConnections()
    await new Promise<void>((closed) => server.close(() => closed()))
  }

  private async read(pathname: string): Promise<{ body: Buffer | string; type: string } | null> {
    if (!pathname.startsWith(SUBPATH)) return null
    const name = decodeURIComponent(pathname.slice(SUBPATH.length)) || 'index.html'
    const type = TYPES[extname(name)] ?? 'application/octet-stream'
    const override = this.overrides.get(name)
    if (override !== undefined) return { body: override, type }
    const path = join(DIST, name)
    if (!path.startsWith(DIST + sep)) return null
    return readFile(path).then(
      (body) => ({ body, type }),
      () => null,
    )
  }
}
