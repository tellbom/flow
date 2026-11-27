/*
 * Keycloak SSO helpers.
 */
import Keycloak from 'keycloak-js'
import type { KeycloakInitOptions, KeycloakInstance } from 'keycloak-js'
import { sha256 } from './sha256'
import { useAdminInfo } from '/@/stores/adminInfo'

let keycloak: KeycloakInstance | null = null
let sessionPollTimer: ReturnType<typeof setInterval> | null = null
let keycloakInitialized = false
let pendingRefreshPromise: Promise<boolean> | null = null

const TOKEN_MIN_VALIDITY_SECONDS = 30
const TOKEN_REFRESH_INTERVAL_SECONDS = 20

function syncKeycloakTokens(kc: KeycloakInstance) {
    const adminInfo = useAdminInfo()
    if (kc.token) adminInfo.setToken(kc.token, 'auth')
    if (kc.refreshToken) adminInfo.setToken(kc.refreshToken, 'refresh')
}

export async function refreshKeycloakToken(minValidity = TOKEN_MIN_VALIDITY_SECONDS) {
    const kc = getKeycloak()
    if (!keycloakInitialized || !kc.authenticated) return false
    if (pendingRefreshPromise) return pendingRefreshPromise

    pendingRefreshPromise = (async () => {
        try {
            const refreshed = await kc.updateToken(minValidity)
            syncKeycloakTokens(kc)
            return refreshed
        } finally {
            pendingRefreshPromise = null
        }
    })()
    return pendingRefreshPromise
}

export function startSessionPoll(intervalSeconds = TOKEN_REFRESH_INTERVAL_SECONDS) {
    stopSessionPoll()
    sessionPollTimer = setInterval(async () => {
        try {
            await refreshKeycloakToken(TOKEN_MIN_VALIDITY_SECONDS)
        } catch (error) {
            console.error('[keycloak] token refresh failed:', error)
            stopSessionPoll()
            await logoutWithKeycloak()
        }
    }, intervalSeconds * 1000)
}

export function stopSessionPoll() {
    if (sessionPollTimer !== null) {
        clearInterval(sessionPollTimer)
        sessionPollTimer = null
    }
}

function injectCryptoPolyfill(): void {
    if (typeof window === 'undefined') return

    if (!(window as any).crypto) {
        Object.defineProperty(window, 'crypto', {
            value: {},
            writable: true,
            configurable: true,
        })
    }

    const c = window.crypto as any

    if (typeof c.getRandomValues !== 'function') {
        c.getRandomValues = function <T extends ArrayBufferView>(buf: T): T {
            let s0 = (Date.now() ^ 0xdeadbeef) >>> 0
            let s1 = ((performance.now() * 1000) ^ 0xcafebabe) >>> 0
            const arr = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
            for (let i = 0; i < arr.length; i++) {
                const t = s1
                s0 ^= s0 << 23
                s0 ^= s0 >>> 17
                s0 ^= t ^ (t >>> 26)
                s1 = t
                arr[i] = (s0 + s1) & 0xff
            }
            return buf
        }
    }

    if (typeof c.randomUUID !== 'function') {
        c.randomUUID = function (): string {
            const b = new Uint8Array(16)
            c.getRandomValues(b)
            b[6] = (b[6] & 0x0f) | 0x40
            b[8] = (b[8] & 0x3f) | 0x80
            const h = Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('')
            return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
        }
    }

    if (!c.subtle) {
        c.subtle = {
            digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
                const name = typeof algorithm === 'string'
                    ? algorithm.toUpperCase()
                    : ((algorithm as Algorithm).name ?? '').toUpperCase()
                if (name !== 'SHA-256') {
                    return Promise.reject(new Error(`[crypto polyfill] Unsupported algorithm: ${String(algorithm)}`))
                }
                const buf = ArrayBuffer.isView(data)
                    ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
                    : (data as ArrayBuffer)
                return Promise.resolve(sha256(buf))
            },
        }
    }
}

function getRealmConfig() {
    const realmUrl = (import.meta.env.VITE_KEYCLOAK_REALM_URL as string).replace(/\/$/, '')
    const matched = realmUrl.match(/^(.*)\/realms\/([^/]+)$/)

    return {
        url: matched ? matched[1] : realmUrl,
        realm: matched ? matched[2] : (import.meta.env.VITE_KEYCLOAK_REALM as string || 'master'),
        clientId: import.meta.env.VITE_KEYCLOAK_CLIENT_ID as string,
        realmUrl,
    }
}

export function getKeycloak() {
    if (!keycloak) {
        const config = getRealmConfig()
        keycloak = new Keycloak({
            url: config.url,
            realm: config.realm,
            clientId: config.clientId,
        })
    }
    return keycloak
}

export function getKeycloakLoginRedirectUri() {
    return `${window.location.origin}/login`
}

export function getKeycloakLogoutRedirectUri() {
    return `${window.location.origin}/`
}

function createKeycloakInitOptions(onLoad: 'login-required' | 'check-sso', redirectUri = getKeycloakLoginRedirectUri()): KeycloakInitOptions {
    const adminInfo = useAdminInfo()

    return {
        onLoad,
        pkceMethod: 'S256',
        checkLoginIframe: false,
        redirectUri,
        token: adminInfo.token || undefined,
        refreshToken: adminInfo.refresh_token || undefined,
    }
}

async function initKeycloak(onLoad: 'login-required' | 'check-sso', redirectUri?: string) {
    const kc = getKeycloak()
    if (keycloakInitialized) return !!kc.authenticated

    const authenticated = await kc.init(createKeycloakInitOptions(onLoad, redirectUri))
    keycloakInitialized = true
    return authenticated
}

export async function loginWithKeycloak() {
    injectCryptoPolyfill()

    const kc = getKeycloak()
    const authenticated = await initKeycloak('login-required')
    if (!authenticated || !kc.token) {
        await kc.login({ redirectUri: getKeycloakLoginRedirectUri() })
        return false
    }

    await refreshKeycloakToken(TOKEN_MIN_VALIDITY_SECONDS)
    startSessionPoll()
    return true
}

export async function ensureKeycloakSession() {
    try {
        injectCryptoPolyfill()

        const kc = getKeycloak()
        const authenticated = await initKeycloak('check-sso', window.location.href)
        if (!authenticated || !kc.token) {
            stopSessionPoll()
            useAdminInfo().removeToken()
            return false
        }

        await refreshKeycloakToken(TOKEN_MIN_VALIDITY_SECONDS)
        startSessionPoll()
        return true
    } catch (error) {
        console.error('[keycloak] session restore failed:', error)
        stopSessionPoll()
        useAdminInfo().removeToken()
        return false
    }
}

export async function logoutWithKeycloak() {
    const adminInfo = useAdminInfo()
    const config = getRealmConfig()
    const idTokenHint = keycloak?.idToken

    stopSessionPoll()
    keycloakInitialized = false
    adminInfo.removeToken()

    const logoutUrl = new URL(`${config.realmUrl}/protocol/openid-connect/logout`)
    logoutUrl.searchParams.set('client_id', config.clientId)
    logoutUrl.searchParams.set('post_logout_redirect_uri', getKeycloakLogoutRedirectUri())
    if (idTokenHint) logoutUrl.searchParams.set('id_token_hint', idTokenHint)

    window.location.href = logoutUrl.toString()
}
