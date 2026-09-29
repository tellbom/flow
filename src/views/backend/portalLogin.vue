<template>
    <div></div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import router from '/@/router'
import { useAdminInfo } from '/@/stores/adminInfo'
import { getExternalAuthTokenFromQuery } from '/@/utils/externalAuthToken'
import { readWorkflowLink, saveWorkflowLink } from '/@/workflow-shared/workflowDeepLink.js'
import { ElMessage } from 'element-plus'

const route = useRoute()
const adminInfo = useAdminInfo()

onMounted(() => {
    const token = getExternalAuthTokenFromQuery(route.query)

    if (token) {
        adminInfo.setToken(token, 'auth')
    }

    try {
        saveWorkflowLink(window.sessionStorage, readWorkflowLink(route.query))
    } catch (error) {
        ElMessage.warning((error as Error).message)
    }

    router.replace({ name: 'adminLogin' })
})
</script>
