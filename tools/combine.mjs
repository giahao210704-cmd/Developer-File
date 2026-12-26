import { cp, mkdir, rename } from 'node:fs/promises'
await mkdir('dist/classic', { recursive: true })
await rename('dist/index.html', 'dist/classic/index.html')
await cp('out', 'dist', { recursive: true })
await cp('web', 'dist/hcm', { recursive: true })
