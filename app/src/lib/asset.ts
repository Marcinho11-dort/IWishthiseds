/**
 * Resolve a public-asset path against the deployment base.
 *
 * The app can be hosted from a sub-path (GitHub Pages project sites live under `/hacakton/`),
 * while the API returns root-relative asset paths such as `/panoramas/zaamin_alpine_360.jpg`.
 * Joining them with `BASE_URL` keeps one set of data working in dev (`/`) and on Pages.
 */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i

export function asset(path: string | null | undefined): string {
  if (!path) return ''
  if (EXTERNAL.test(path)) return path
  const base = import.meta.env.BASE_URL || '/'
  return base.replace(/\/$/, '') + '/' + path.replace(/^\/+/, '')
}
