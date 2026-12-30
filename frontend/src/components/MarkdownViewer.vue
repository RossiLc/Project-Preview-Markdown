<template>
  <div ref="containerRef" class="content-container">
    <div class="viewer-topbar">
      <div class="viewer-left">
        <button
          class="topbar-btn sidebar-toggle-btn"
          :title="sidebarCollapsed ? '展开侧边栏' : '收起侧边栏以全宽阅读'"
          @click="$emit('toggle-sidebar')"
        >
          {{ sidebarCollapsed ? '☰ 展开导航' : '◧ 宽屏' }}
        </button>

        <div class="viewer-filepath" :title="currentFileLabel || 'Markdown 预览'">
          <span class="viewer-file-icon">📄</span>
          <span>{{ currentFileLabel || '未选择文档' }}</span>
        </div>
      </div>

      <div class="viewer-actions">
        <div class="theme-switcher" role="group" aria-label="配色主题切换">
          <button
            v-for="item in THEMES"
            :key="item.id"
            class="theme-pill"
            :class="{ active: theme === item.id }"
            :title="`${item.fullName} · ${item.desc}`"
            @click="$emit('change-theme', item.id)"
          >
            <span
              class="theme-swatch"
              :style="{
                background: `linear-gradient(135deg, ${item.swatchAccent} 0%, ${item.swatchSub} 100%)`,
                boxShadow: `0 0 0 1.5px ${item.swatchBg}`
              }"
            ></span>
            <span>{{ item.name }}</span>
          </button>
        </div>

        <template v-if="currentFileLabel">
          <span class="topbar-divider"></span>
          <button class="topbar-btn" title="重新加载当前文档" @click="$emit('reload')">
            ↻ 刷新
          </button>
          <button class="topbar-btn" title="回到顶部" @click="scrollToTop">
            ↑ 顶部
          </button>
        </template>
      </div>
    </div>

    <main class="markdown-body main-content" @click="handleContentClick">
      <div v-if="loading" class="loading">正在加载文档...</div>
      <div v-else-if="error" class="error-msg">
        <h2>无法加载文档内容</h2>
        <p><strong>错误信息:</strong> {{ error }}</p>
      </div>
      <div v-else-if="!content" class="empty-viewer">
        <p>当前目录下暂无可预览的 Markdown 文件</p>
        <div class="empty-viewer-actions">
          <button
            v-if="allowLocalDirSwitch"
            class="upload-btn"
            @click="$emit('open-directory-modal')"
          >
            📂 选择本地文件夹预览
          </button>
          <button
            v-if="writable"
            class="topbar-btn"
            @click="$emit('open-file-modal')"
          >
            ⬆️ 上传 Markdown 文件
          </button>
        </div>
      </div>
      <div v-else ref="contentRef" v-html="content"></div>
    </main>

    <!-- Fullscreen Image Zoom Lightbox -->
    <div
      v-if="lightboxImg"
      class="image-lightbox"
      @click="lightboxImg = null"
    >
      <div class="lightbox-toolbar" @click.stop>
        <span class="lightbox-caption">{{ lightboxImg.alt || '图片预览' }}</span>
        <button class="lightbox-close" @click="lightboxImg = null">&times;</button>
      </div>
      <div class="lightbox-stage">
        <img :src="lightboxImg.src" :alt="lightboxImg.alt" @click.stop />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { slugifyHeading } from '@/utils/markdown'
import { THEMES, DEFAULT_THEME, getThemeConfig } from '@/utils/themes'

const props = defineProps({
  content: {
    type: String,
    default: ''
  },
  loading: {
    type: Boolean,
    default: false
  },
  error: {
    type: String,
    default: null
  },
  currentFile: {
    type: String,
    default: null
  },
  pendingAnchor: {
    type: String,
    default: ''
  },
  writable: {
    type: Boolean,
    default: true
  },
  allowLocalDirSwitch: {
    type: Boolean,
    default: false
  },
  theme: {
    type: String,
    default: DEFAULT_THEME
  },
  sidebarCollapsed: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits([
  'navigate',
  'reload',
  'anchor-handled',
  'open-directory-modal',
  'open-file-modal',
  'change-theme',
  'toggle-sidebar'
])

const containerRef = ref(null)
const contentRef = ref(null)
const lightboxImg = ref(null)

const currentFileLabel = computed(() => {
  if (!props.currentFile) return ''
  return props.currentFile.startsWith('markdown/')
    ? props.currentFile.slice('markdown/'.length)
    : props.currentFile
})

const initMermaidForTheme = (themeId) => {
  if (!window.mermaid) return
  const cfg = getThemeConfig(themeId)
  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    ...cfg.mermaid
  })
}

initMermaidForTheme(props.theme)

const scrollToTop = () => {
  if (containerRef.value) {
    containerRef.value.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

const scrollToAnchor = (anchor) => {
  if (!anchor || !contentRef.value) return false
  const cleaned = anchor.replace(/^#/, '')
  let target = document.getElementById(cleaned)

  if (!target) {
    const slug = slugifyHeading(cleaned)
    const headings = contentRef.value.querySelectorAll('h1, h2, h3, h4, h5, h6')
    for (const h of headings) {
      if (h.dataset.slug === slug || slugifyHeading(h.textContent || '') === slug) {
        target = h
        break
      }
    }
  }

  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return true
  }
  return false
}

const handleContentClick = (event) => {
  const clickedImg = event.target?.closest?.('img')
  if (clickedImg && !event.target?.closest?.('a')) {
    lightboxImg.value = {
      src: clickedImg.getAttribute('src'),
      alt: clickedImg.getAttribute('alt') || ''
    }
    return
  }

  const link = event.target?.closest?.('a')
  if (!link) return

  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
    return
  }

  const mdLink = link.getAttribute('data-md-link')
  if (mdLink) {
    event.preventDefault()
    const hash = link.getAttribute('data-md-hash') || ''
    emit('navigate', { path: mdLink, hash })
    return
  }

  const rawHref = link.getAttribute('href') || ''
  if (rawHref.startsWith('#')) {
    event.preventDefault()
    scrollToAnchor(rawHref.slice(1))
  }
}

const handleKeydown = (event) => {
  if (event.key === 'Escape' && lightboxImg.value) {
    lightboxImg.value = null
  }
}

const renderMermaid = async (resetExisting = false) => {
  if (!window.mermaid || !contentRef.value) return
  const mermaidElements = Array.from(contentRef.value.querySelectorAll('.mermaid'))
  if (mermaidElements.length === 0) return

  initMermaidForTheme(props.theme)

  for (const el of mermaidElements) {
    try {
      if (resetExisting) {
        const rawSrc = el.getAttribute('data-mermaid-src')
        if (rawSrc) {
          el.removeAttribute('data-processed')
          el.classList.remove('mermaid-error')
          el.textContent = rawSrc
        }
      }
      await window.mermaid.run({ nodes: [el] })
    } catch (err) {
      console.warn('Mermaid render failed:', err)
      el.classList.add('mermaid-error')
    }
  }
}

watch(
  () => props.content,
  async (newContent) => {
    if (!newContent) return
    await nextTick()
    await renderMermaid(false)

    if (props.pendingAnchor) {
      scrollToAnchor(props.pendingAnchor)
      emit('anchor-handled')
    } else if (containerRef.value) {
      containerRef.value.scrollTop = 0
    }
  }
)

watch(
  () => props.theme,
  async () => {
    if (!props.content) return
    await nextTick()
    await renderMermaid(true)
  }
)

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})

defineExpose({
  scrollToAnchor,
  scrollToTop
})
</script>
