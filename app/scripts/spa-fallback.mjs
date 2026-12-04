// GitHub Pages has no SPA rewrite rule: a deep link such as /hacakton/map returns 404.html.
// Shipping index.html as 404.html makes the router take over and render the right page.
import { copyFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(process.cwd(), 'dist')
const index = join(dist, 'index.html')

if (!existsSync(index)) {
  console.error('[spa-fallback] dist/index.html not found - run the build first')
  process.exit(1)
}

copyFileSync(index, join(dist, '404.html'))
// Keep Jekyll from touching the artifact when it is served from a branch.
writeFileSync(join(dist, '.nojekyll'), '')
console.log('[spa-fallback] wrote dist/404.html and dist/.nojekyll')
