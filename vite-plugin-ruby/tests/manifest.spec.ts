import path from 'path'
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { assetsManifestPlugin } from '@plugin/manifest'

const { win32NormalizePath, actualNormalizePath } = await vi.hoisted(async () => {
  const actual = await vi.importActual<typeof import('vite')>('vite')
  return {
    actualNormalizePath: actual.normalizePath,
    win32NormalizePath: vi.fn((id: string) => path.posix.normalize(id.replace(/\\/g, '/'))),
  }
})

vi.mock('vite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vite')>()
  return {
    ...actual,
    normalizePath: (id: string) => win32NormalizePath(id),
  }
})

describe('assetsManifestPlugin', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    vi.restoreAllMocks()
    win32NormalizePath.mockClear()
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('uses Vite normalizePath export', () => {
    expect(typeof actualNormalizePath).toBe('function')
  })

  test('normalizes Windows backslash paths to POSIX slashes in manifest-assets.json', async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), 'vite-plugin-ruby-manifest-'))
    tempDirs.push(tempDir)
    const assetDir = path.join(tempDir, 'sites', 'consulting', 'images', 'articles')
    await mkdir(assetDir, { recursive: true })
    const assetPath = path.join(assetDir, 'beach_water_800.jpg')
    await writeFile(assetPath, 'fake-image-bytes')

    vi.spyOn(path, 'relative').mockReturnValue('sites\\consulting\\images\\articles\\beach_water_800.jpg')

    const emitted: Array<{ fileName?: string; source?: string }> = []
    const plugin = assetsManifestPlugin()

    ;(plugin.configResolved as Function)({
      root: tempDir,
      build: { manifest: true },
      viteRuby: {
        entrypoints: [
          ['sites\\consulting\\images\\articles\\beach_water_800.jpg', assetPath],
        ],
      },
    })

    const ctx = {
      emitFile: (file: any) => {
        emitted.push(file)
        return 'asset-ref'
      },
      getFileName: () => 'assets\\beach_water_800-Mp90EkvE.jpg',
    }

    await (plugin.generateBundle as Function).call(ctx, {}, {})

    const manifestFile = emitted.find(file => file.fileName === '.vite/manifest-assets.json')
    expect(manifestFile).toBeDefined()
    expect(JSON.parse(manifestFile!.source!)).toEqual({
      'sites/consulting/images/articles/beach_water_800.jpg': {
        file: 'assets/beach_water_800-Mp90EkvE.jpg',
        src: 'sites/consulting/images/articles/beach_water_800.jpg',
      },
    })
  })

  test('normalizes custom manifest directory path on Windows', async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), 'vite-plugin-ruby-manifest-'))
    tempDirs.push(tempDir)

    vi.spyOn(path, 'dirname').mockReturnValue('custom\\nested')

    const emitted: Array<{ fileName?: string; source?: string }> = []
    const plugin = assetsManifestPlugin()

    ;(plugin.configResolved as Function)({
      root: tempDir,
      build: { manifest: 'custom\\nested\\manifest.json' },
      viteRuby: { entrypoints: [] },
    })

    const ctx = {
      emitFile: (file: any) => {
        emitted.push(file)
        return 'asset-ref'
      },
      getFileName: () => '',
    }

    await (plugin.generateBundle as Function).call(ctx, {}, {})

    expect(emitted.find(file => file.fileName === 'custom/nested/manifest-assets.json')).toBeDefined()
  })
})
