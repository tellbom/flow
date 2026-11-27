function escapeHtml(text: string): string {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;')
}

const JSON_TOKEN_REGEX =
    /("(?:\\.|[^"\\])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g

export function formatPrettyJson(value: unknown): string {
    if (typeof value === 'string') {
        const trimmed = value.trim()
        if (!trimmed) return ''
        try {
            return JSON.stringify(JSON.parse(trimmed), null, 2)
        } catch {
            return value
        }
    }
    if (value === undefined) return 'null'
    try {
        return JSON.stringify(value, null, 2) ?? String(value)
    } catch {
        return String(value)
    }
}

export function highlightJsonHtml(prettyJson: string): string {
    let html = ''
    let cursor = 0
    for (const match of prettyJson.matchAll(JSON_TOKEN_REGEX)) {
        const token = match[0]
        const index = match.index ?? 0
        if (index > cursor) {
            html += escapeHtml(prettyJson.slice(cursor, index))
        }
        if (token.startsWith('"')) {
            if (token.endsWith(':')) {
                const colonIndex = token.lastIndexOf(':')
                const keyPart = token.slice(0, colonIndex)
                const suffix = token.slice(colonIndex)
                html += `<span class="jv-key">${escapeHtml(keyPart)}</span>${escapeHtml(suffix)}`
            } else {
                html += `<span class="jv-string">${escapeHtml(token)}</span>`
            }
        } else if (token === 'true' || token === 'false') {
            html += `<span class="jv-bool">${token}</span>`
        } else if (token === 'null') {
            html += `<span class="jv-null">${token}</span>`
        } else {
            html += `<span class="jv-number">${token}</span>`
        }
        cursor = index + token.length
    }
    if (cursor < prettyJson.length) {
        html += escapeHtml(prettyJson.slice(cursor))
    }
    return html
}
