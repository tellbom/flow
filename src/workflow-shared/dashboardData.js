// 首页只读摘要：账号/项目隔离，失败不缓存，无轮询、无自动重试。
export const dashboardCacheTtl = 20_000
const prefix = 'workflow-home-v1:'

export function createDashboardCache({ storage = () => window.sessionStorage, now = Date.now, ttl = dashboardCacheTtl, cooldown = 3_000 } = {}) {
    const memory = new Map(),
        inflight = new Map(),
        epochs = new Map()
    const keyFor = (identity, resource) => prefix + JSON.stringify([identity, resource])
    function readSaved(key) {
        let saved = memory.get(key)
        if (!saved) {
            try {
                saved = JSON.parse(storage().getItem(key) || 'null')
            } catch {
                /* 可选存储。 */
            }
        }
        if (
            !saved ||
            !Number.isFinite(saved.at) ||
            saved.at > now() ||
            now() - saved.at >= ttl ||
            !Array.isArray(saved.data?.items) ||
            saved.data.items.length > 5 ||
            !Number.isFinite(saved.data.total)
        )
            return null
        return saved
    }
    function save(key, value) {
        memory.set(key, value)
        if (memory.size > 12) memory.delete(memory.keys().next().value)
        try {
            const target = storage()
            const keys = Array.from({ length: target.length }, (_, index) => target.key(index)).filter(
                (item) => item?.startsWith(prefix) && item !== key
            )
            for (const old of keys) {
                let previous
                try {
                    previous = JSON.parse(target.getItem(old) || 'null')
                } catch {
                    /* 清理旧格式。 */
                }
                if (!previous || now() - previous.at >= ttl || keys.length > 10) target.removeItem(old)
            }
            target.setItem(key, JSON.stringify(value))
        } catch {
            /* 配额不足不影响当前请求。 */
        }
    }
    return {
        async load(identity, resource, fetcher, force = false) {
            if (!identity) throw new Error('请先确认当前登录账号。')
            const key = keyFor(identity, resource)
            if (inflight.has(key)) return inflight.get(key)
            const saved = readSaved(key)
            if (saved && (!force || now() - saved.at < cooldown)) return { ...saved, reused: true }
            const epoch = epochs.get(key) || 0
            const request = Promise.resolve()
                .then(fetcher)
                .then((data) => {
                    const value = { data, at: now() }
                    if ((epochs.get(key) || 0) === epoch) save(key, value)
                    return { ...value, reused: false }
                })
                .finally(() => {
                    if (inflight.get(key) === request) inflight.delete(key)
                })
            inflight.set(key, request)
            return request
        },
        invalidate(identity) {
            for (const resource of ['pending', 'applications']) {
                const key = keyFor(identity, resource)
                memory.delete(key)
                inflight.delete(key)
                epochs.set(key, (epochs.get(key) || 0) + 1)
                try {
                    storage().removeItem(key)
                } catch {
                    /* 可选存储。 */
                }
            }
        },
    }
}

export const dashboardCache = createDashboardCache()
