<template>
  <div class="container" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
    <Sidebar
      v-show="!sidebarCollapsed"
      :toc="toc"
      :files="files"
      :current-file="currentFile"
      :app-info="appInfo"
      @open-file-modal="showFileModal = true"
      @open-directory-modal="showDirectoryModal = true"
      @select-file="handleFileSelected"
      @refresh="handleRefreshAll"
      @jump-heading="handleJumpHeading"
    />
    <MarkdownViewer
      ref="viewerRef"
      :content="markdownContent"
      :loading="loading"
      :error="error"
      :current-file="currentFile"
      :pending-anchor="pendingAnchor"
      :writable="appInfo?.writable ?? true"
      :allow-local-dir-switch="appInfo?.allowLocalDirSwitch ?? false"
      :theme="currentTheme"
      :sidebar-collapsed="sidebarCollapsed"
      @navigate="handleNavigate"
      @reload="handleReloadCurrent"
      @anchor-handled="pendingAnchor = ''"
      @open-directory-modal="showDirectoryModal = true"
      @open-file-modal="showFileModal = true"
      @change-theme="handleThemeChange"
      @toggle-sidebar="sidebarCollapsed = !sidebarCollapsed"
    />
    <FileModal
      v-if="showFileModal && appInfo?.writable"
      :current-file="currentFile"
      @close="showFileModal = false"
      @file-selected="handleFileSelected"
      @file-uploaded="handleFileUploaded"
      @file-deleted="handleFileDeleted"
    />
    <DirectoryModal
      v-if="showDirectoryModal && appInfo?.allowLocalDirSwitch"
      :app-info="appInfo"
      @close="showDirectoryModal = false"
      @directory-changed="handleDirectoryChanged"
    />
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import Sidebar from './components/Sidebar.vue'
import MarkdownViewer from './components/MarkdownViewer.vue'
import FileModal from './components/FileModal.vue'
import DirectoryModal from './components/DirectoryModal.vue'
import { fetchAppInfo, fetchFiles, fetchMarkdown } from './api/files'
import { parseMarkdown } from './utils/markdown'
import { applyTheme, getSavedTheme } from './utils/themes'

const appInfo = ref(null)
const currentTheme = ref(getSavedTheme())
const files = ref([])
const markdownContent = ref('')
const toc = ref([])
const loading = ref(false)
const error = ref(null)
const currentFile = ref(null)
const pendingAnchor = ref('')
const showFileModal = ref(false)
const showDirectoryModal = ref(false)
const sidebarCollapsed = ref(false)
const viewerRef = ref(null)

const updateDocumentTitle = (filePath) => {
  const rootName = appInfo.value?.rootName || 'Markdown在线预览工具'
  if (!filePath) {
    document.title = rootName
    return
  }
  const cleanName = filePath.replace(/^markdown\//, '')
  const baseName = cleanName.split('/').pop() || cleanName
  document.title = `${baseName} - ${rootName}`
}

const syncUrl = (filePath, hash = '', replace = false) => {
  const url = new URL(window.location.href)
  if (filePath) {
    url.searchParams.set('file', filePath)
  } else {
    url.searchParams.delete('file')
  }
  url.hash = hash ? `#${encodeURIComponent(hash)}` : ''
  if (replace) {
    window.history.replaceState({ file: filePath, hash }, '', url.toString())
  } else {
    window.history.pushState({ file: filePath, hash }, '', url.toString())
  }
}

const loadMarkdown = async (filePath, { hash = '', pushHistory = true, replaceHistory = false } = {}) => {
  if (!filePath) return
  loading.value = true
  error.value = null

  try {
    const text = await fetchMarkdown(filePath)
    const { html, toc: parsedToc } = parseMarkdown(text, filePath)
    markdownContent.value = html
    toc.value = parsedToc
    currentFile.value = filePath
    pendingAnchor.value = hash || ''
    updateDocumentTitle(filePath)
    if (pushHistory) {
      syncUrl(filePath, hash, replaceHistory)
    }
  } catch (err) {
    error.value = err.response?.status === 404
      ? `找不到文件: ${filePath.replace(/^markdown\//, '')}`
      : err.message
  } finally {
    loading.value = false
  }
}

const loadFileList = async () => {
  files.value = await fetchFiles()
  return files.value
}

const handleFileSelected = (filePath) => {
  loadMarkdown(filePath)
}

const handleThemeChange = (themeId) => {
  currentTheme.value = applyTheme(themeId)
}

const handleDirectoryChanged = async ({ info, files: nextFiles }) => {
  appInfo.value = info
  files.value = nextFiles || []
  currentFile.value = null
  markdownContent.value = ''
  toc.value = []
  error.value = null

  const nextTarget = info?.initialFile || (files.value.length > 0 ? files.value[0].path : null)
  if (nextTarget) {
    await loadMarkdown(nextTarget, { pushHistory: true, replaceHistory: true })
  } else {
    syncUrl(null, '', true)
    updateDocumentTitle(null)
  }
}

const handleNavigate = ({ path, hash }) => {
  if (path === currentFile.value) {
    if (hash) {
      viewerRef.value?.scrollToAnchor(hash)
      syncUrl(path, hash, false)
    }
    return
  }
  loadMarkdown(path, { hash, pushHistory: true })
}

const handleJumpHeading = (anchor) => {
  viewerRef.value?.scrollToAnchor(anchor)
}

const handleReloadCurrent = () => {
  if (currentFile.value) {
    loadMarkdown(currentFile.value, { pushHistory: false })
  }
}

const handleRefreshAll = async () => {
  try {
    const [info, list] = await Promise.all([
      fetchAppInfo().catch(() => appInfo.value),
      loadFileList()
    ])
    appInfo.value = info
    if (currentFile.value && list.some((f) => f.path === currentFile.value)) {
      await loadMarkdown(currentFile.value, { pushHistory: false })
    } else if (list.length > 0) {
      await loadMarkdown(list[0].path, { replaceHistory: true })
    } else {
      currentFile.value = null
      markdownContent.value = ''
      toc.value = []
      syncUrl(null, '', true)
      updateDocumentTitle(null)
    }
  } catch (err) {
    console.error('Failed to refresh:', err)
  }
}

const handleFileUploaded = async (file) => {
  await loadFileList()
  await loadMarkdown(file.path)
}

const handleFileDeleted = async (deletedPath) => {
  const list = await loadFileList()
  if (currentFile.value === deletedPath) {
    currentFile.value = null
    markdownContent.value = ''
    toc.value = []
    if (list.length > 0) {
      await loadMarkdown(list[0].path, { replaceHistory: true })
    } else {
      syncUrl(null, '', true)
      updateDocumentTitle(null)
    }
  }
}

const handlePopState = () => {
  const url = new URL(window.location.href)
  const fileFromUrl = url.searchParams.get('file')
  const hashFromUrl = url.hash ? decodeURIComponent(url.hash.slice(1)) : ''
  if (fileFromUrl) {
    loadMarkdown(fileFromUrl, { hash: hashFromUrl, pushHistory: false })
  }
}

onMounted(async () => {
  window.addEventListener('popstate', handlePopState)
  try {
    const [info, list] = await Promise.all([
      fetchAppInfo().catch(() => null),
      loadFileList()
    ])
    appInfo.value = info

    const url = new URL(window.location.href)
    const fileFromUrl = url.searchParams.get('file')
    const hashFromUrl = url.hash ? decodeURIComponent(url.hash.slice(1)) : ''

    const hasUrlFile = fileFromUrl && list.some((f) => f.path === fileFromUrl)
    const initialTarget =
      (hasUrlFile ? fileFromUrl : null) ||
      info?.initialFile ||
      (list.length > 0 ? list[0].path : null)

    if (initialTarget) {
      await loadMarkdown(initialTarget, {
        hash: hashFromUrl,
        pushHistory: true,
        replaceHistory: true
      })
    } else {
      updateDocumentTitle(null)
    }
  } catch (err) {
    console.error('Failed to load initial files:', err)
    error.value = err.message
  }
})

onUnmounted(() => {
  window.removeEventListener('popstate', handlePopState)
})
</script>
