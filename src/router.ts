import { nextTick } from 'vue'
import {
  createRouter,
  createWebHashHistory,
  START_LOCATION,
  type RouteLocationNormalized,
  type RouteLocationRaw,
} from 'vue-router'
import { prefersReducedMotion } from './composables/viewport'
import BackupView from './views/BackupView.vue'
import DetailView from './views/DetailView.vue'
import FormView from './views/FormView.vue'
import HelpView from './views/HelpView.vue'
import MetricView from './views/MetricView.vue'
import PlanView from './views/PlanView.vue'
import RestoreView from './views/RestoreView.vue'
import SettingsView from './views/SettingsView.vue'
import WardrobeView from './views/WardrobeView.vue'
import WishlistView from './views/WishlistView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title: string
    /** The three tab pages stay alive and remember their scroll position. */
    tab?: boolean
    /** Forms slide in from the bottom, like iOS modal screens. */
    modal?: boolean
  }
}

let poppedByHistory = false
let backRequested = false
// Registered before the router's own listener, so the flag is set when its guards run.
window.addEventListener('popstate', () => {
  poppedByHistory = true
})

/**
 * Hash routing keeps every page refresh-safe on static hosts that only know index.html. URLs carry
 * opaque record ids at most. All pages are in one bundle, so an update can never leave an open tab
 * without the code for the next page.
 */
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: PlanView, meta: { title: '定尾计划', tab: true } },
    { path: '/wishlist', component: WishlistView, meta: { title: '心愿单', tab: true } },
    { path: '/wardrobe', component: WardrobeView, meta: { title: '我的衣橱', tab: true } },
    { path: '/totals/:metric', component: MetricView, props: true, meta: { title: '金额明细' } },
    { path: '/items/:id', component: DetailView, props: true, meta: { title: '裙子详情' } },
    {
      path: '/items/:id/edit',
      component: FormView,
      props: (route) => ({ mode: 'EDIT', itemId: String(route.params.id) }),
      meta: { title: '编辑', modal: true },
    },
    {
      path: '/items/:id/plan',
      component: FormView,
      props: (route) => ({ mode: 'CONVERT', itemId: String(route.params.id) }),
      meta: { title: '转为定尾计划', modal: true },
    },
    {
      path: '/new/:kind(plan|wish|wardrobe)',
      component: FormView,
      props: (route) => ({
        mode: 'NEW',
        newKind: String(route.params.kind).toUpperCase(),
        copyOf: typeof route.query.copy === 'string' ? route.query.copy : null,
      }),
      meta: { title: '添加', modal: true },
    },
    { path: '/settings', component: SettingsView, meta: { title: '设置' } },
    { path: '/backup', component: BackupView, meta: { title: '备份中心' } },
    { path: '/backup/restore', component: RestoreView, meta: { title: '从备份恢复' } },
    { path: '/help', component: HelpView, meta: { title: '使用说明' } },
    { path: '/:unknown(.*)*', redirect: '/' },
  ],
})

/** Goes back like the system gesture, or to the given page when the app was opened right here. */
export function goBack(fallback: RouteLocationRaw): void {
  backRequested = true
  if (window.history.state?.back) router.back()
  else void router.replace(fallback)
}

// ---------------------------------------------------------------------------
// Scroll positions, focus and page transitions

window.history.scrollRestoration = 'manual'
const scrollPositions = new Map<string, number>()

type PageTransition = 'tab' | 'push' | 'pop' | 'present' | 'dismiss'

function transitionFor(to: RouteLocationNormalized, from: RouteLocationNormalized): PageTransition | null {
  if (from === START_LOCATION || prefersReducedMotion()) return null
  // After a swipe or a browser button the system has already animated the change.
  if (poppedByHistory && !backRequested) return null
  if (to.meta.tab && from.meta.tab) return 'tab'
  if (backRequested) return from.meta.modal ? 'dismiss' : 'pop'
  return to.meta.modal ? 'present' : 'push'
}

let pageRendered: (() => void) | null = null
let latestTransition: ViewTransition | null = null

router.beforeResolve((to, from) => {
  scrollPositions.set(from.fullPath, window.scrollY)
  const kind = transitionFor(to, from)
  if (kind === null || typeof document.startViewTransition !== 'function') return undefined
  return new Promise<void>((proceed) => {
    const root = document.documentElement
    root.dataset.transition = kind
    const transition = document.startViewTransition(async () => {
      const rendered = new Promise<void>((resolve) => {
        pageRendered = resolve
      })
      proceed()
      await rendered
    })
    latestTransition = transition
    // Skipped transitions, for example in a hidden tab, still update the page.
    transition.ready.catch(() => {})
    void transition.finished.finally(() => {
      // A second tap can start the next transition before this one is over.
      if (latestTransition === transition) delete root.dataset.transition
    })
  })
})

router.afterEach(async (to, from, failure) => {
  const restore = to.meta.tab === true || poppedByHistory || backRequested
  poppedByHistory = false
  backRequested = false
  if (!failure) {
    document.title = `${to.meta.title} · 蕾丝手账`
    await nextTick()
    window.scrollTo(0, restore ? (scrollPositions.get(to.fullPath) ?? 0) : 0)
    // Without this, screen readers would stay on an element that no longer exists.
    if (from !== START_LOCATION) {
      document.querySelector<HTMLElement>('[data-page-title]')?.focus({ preventScroll: true })
    }
  }
  pageRendered?.()
  pageRendered = null
})
