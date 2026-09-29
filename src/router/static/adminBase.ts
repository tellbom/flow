/*
 * @Author: fzq
 * @Date: 2025-10-24 09:08:36
 * @LastEditors: fzq
 * @LastEditTime: 2026-03-05 10:57:26
 * @Description: 
 * @FilePath: \flow\src\router\static\adminBase.ts
 */
import type { RouteRecordRaw } from 'vue-router'

/**
 * 后台基础路由路径
 * 您可以随时于后台->系统配置中修改此值，程序可自动完成代码修改，同时建立对应的API入口和禁止admin应用访问
 */
export const adminBaseRoutePath = '/flow'

/*
 * 后台基础静态路由
 */
const adminBaseRoute: RouteRecordRaw = {
    path: adminBaseRoutePath,
    name: 'admin',
    component: () => import('/@/layouts/backend/index.vue'),
    // 直接重定向到 loading 路由
    redirect: (to) => ({ name: 'adminMainLoading', query: to.query }),
    meta: {
        title: `pagesTitle.admin`,
    },
    children: [
        {
            // Stable entry URL; the authorized RBAC menu supplies the actual destination path.
            path: 'open',
            name: 'workflowOpen',
            redirect: (to) => ({ name: 'adminMainLoading', query: to.query }),
        },
        {
            path: 'loading/:to?',
            name: 'adminMainLoading',
            component: () => import('/@/layouts/common/components/loading.vue'),
            meta: {
                title: `pagesTitle.loading`,
            },
        },
    ],
}

export default adminBaseRoute
