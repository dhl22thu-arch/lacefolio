import { DomainError } from '@/domain/errors'
import type { Item } from '@/domain/types'

/** The record changed after the caller read it, usually in another tab. Nothing was written. */
export class ConflictError extends Error {
  /** The current record, or `null` when it no longer exists. */
  readonly latest: Item | null

  constructor(latest: Item | null) {
    super(latest === null ? '这条记录已在别处删除，你的输入仍保留在这里' : '这条记录刚在别处更新过，请核对最新内容后再保存')
    this.name = 'ConflictError'
    this.latest = latest
  }
}

/** An expected failure whose message is ready to be shown. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserFacingError'
  }
}

/** Dexie wraps the original failure, so the whole chain has to be inspected. */
function errorNames(error: unknown): Set<string> {
  const names = new Set<string>()
  const queue: unknown[] = [error]
  for (let steps = 0; queue.length > 0 && steps < 20; steps += 1) {
    const current = queue.shift()
    if (typeof current !== 'object' || current === null) continue
    const { name, inner, cause, failures } = current as {
      name?: unknown
      inner?: unknown
      cause?: unknown
      failures?: unknown
    }
    if (typeof name === 'string') names.add(name)
    queue.push(inner, cause, ...(Array.isArray(failures) ? failures.slice(0, 3) : []))
  }
  return names
}

export function isQuotaError(error: unknown): boolean {
  return errorNames(error).has('QuotaExceededError')
}

const DATABASE_ERRORS = [
  'DatabaseClosedError',
  'OpenFailedError',
  'MissingAPIError',
  'InvalidStateError',
  'UnknownError',
  'VersionError',
  'VersionChangeError',
  'TimeoutError',
]

/** Turns any failure into a specific Chinese message. Technical details never reach the screen. */
export function describeError(error: unknown): string {
  if (error instanceof DomainError || error instanceof ConflictError || error instanceof UserFacingError) {
    return error.message
  }
  if (isQuotaError(error)) {
    return '设备存储空间不足，这次操作没有保存，原有账本不受影响。请清理空间后重试。'
  }
  const names = errorNames(error)
  if (DATABASE_ERRORS.some((name) => names.has(name))) {
    return '暂时无法读写本机数据库。请完全关闭应用后重新打开，已保存的数据不会丢失。'
  }
  return '操作没有完成，请重试。已保存的数据不受影响。'
}
