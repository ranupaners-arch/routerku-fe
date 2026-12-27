const loaders: Record<string, () => Promise<unknown>> = {
  '/quickstart': () => import('../pages/QuickStart'),
  '/integrations': () => import('../pages/Integrations'),
  '/usage': () => import('../pages/Usage'),
  '/free-tokens': () => import('../pages/FreeTokens'),
  '/packages': () => import('../pages/Packages'),
  '/docs': () => import('../pages/ApiDocs'),
  '/playground': () => import('../pages/playground/Playground'),
  '/keys': () => import('../pages/Keys'),
  '/models': () => import('../pages/Models'),
  '/billing': () => import('../pages/Credits'),
  '/settings': () => import('../pages/Settings'),
  '/affiliate': () => import('../pages/Affiliate'),
  '/support': () => import('../pages/Support'),
}
const done = new Set<string>()
/** Warm a lazy route chunk when its nav item is hovered/focused. */
export function prefetchRoute(path: string) {
  if (done.has(path) || !loaders[path]) return
  done.add(path)
  void loaders[path]()
}
