import { useAdminInfo } from '/@/stores/adminInfo'
import { getExternalAuthToken } from '/@/utils/externalAuthToken'
import { refreshKeycloakToken } from '/@/utils/keycloak'
import { onEmbedTokenRequest, pushEmbedToken, type EmbedTokenPayload } from '/@/utils/iframeBridge'

/**
 * 创建面向内网嵌入业务页面的统一 Token 获取函数：
 * 优先刷新 Keycloak 会话并读取最新 JWT，若走外部令牌/免刷场景则自动降级兜底。
 */
export function createEmbedTokenReader() {
    const adminInfo = useAdminInfo()

    return async (options?: { forceRefresh?: boolean }): Promise<EmbedTokenPayload> => {
        try {
            await refreshKeycloakToken(options?.forceRefresh ? -1 : undefined)
        } catch {
            // 刷新失败时继续回退已有令牌，由子页调用接口时按实际 401 决定是否提示重登。
        }

        const accessToken = adminInfo.getToken('auth') || getExternalAuthToken() || ''
        return {
            accessToken,
            token: accessToken,
            userId: adminInfo.userid || '',
            userName: adminInfo.username || '',
        }
    }
}

export { onEmbedTokenRequest, pushEmbedToken }
