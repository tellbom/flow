<template>
    <div class="iframe-main" v-loading="state.loading">
        <iframe
            :src="state.iframeSrc"
            :style="iframeStyle(35)"
            frameborder="0"
            height="100%"
            width="100%"
            id="iframe"
            ref="iframeRef"
            @load="hideLoading"
        ></iframe>
    </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { mainHeight as iframeStyle } from '/@/utils/layout'
import { useRouter } from 'vue-router'
import { createEmbedTokenReader, onEmbedTokenRequest, pushEmbedToken } from '/@/utils/embedTokenProvider'

const router = useRouter()
const iframeRef = ref<HTMLIFrameElement | null>(null)
const readEmbedToken = createEmbedTokenReader()

const state = reactive({
    loading: true,
    iframeSrc: router.currentRoute.value.meta.url as string,
})

const hideLoading = () => {
    state.loading = false
    void pushEmbedToken(iframeRef.value, readEmbedToken)
}

let stopEmbedAuth: (() => void) | undefined
onMounted(() => {
    stopEmbedAuth = onEmbedTokenRequest(() => [iframeRef.value], readEmbedToken)
})
onBeforeUnmount(() => {
    stopEmbedAuth?.()
})
</script>

<style scoped lang="scss">
.iframe-main {
    margin: var(--ba-main-space);
}
</style>
