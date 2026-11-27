<template>
    <el-input v-model="draft" @change="$emit('change', $event)" @keyup.enter="finishLine" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{ modelValue?: string | null }>()
defineEmits<{ change: [value: string] }>()
const draft = ref(props.modelValue ?? '')
watch(
    () => props.modelValue,
    (value) => {
        draft.value = value ?? ''
    }
)

function finishLine(event: KeyboardEvent) {
    if (!event.isComposing && event.target instanceof HTMLInputElement) event.target.blur()
}
</script>
