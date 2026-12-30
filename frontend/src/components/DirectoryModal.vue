<template>
  <div class="modal-overlay show" @click="handleOverlayClick">
    <div class="modal modal-wide" @click.stop>
      <div class="modal-header">
        <h2>选择预览目录</h2>
        <button class="modal-close" @click="$emit('close')">&times;</button>
      </div>

      <div class="modal-body dir-modal-body">
        <!-- Direct Path Input -->
        <div class="dir-input-section">
          <label class="dir-label">输入或粘贴本地文件夹路径（也支持单个 .md 文件）</label>
          <div class="dir-input-row">
            <input
              ref="pathInputRef"
              v-model="inputPath"
              type="text"
              class="dir-path-input"
              placeholder="例如：D:\docs\project（支持直接粘贴带引号路径）"
              :disabled="submitting"
              @keyup.enter="handleSubmitPath"
            />
            <button
              class="upload-btn"
              :disabled="submitting || !inputPath.trim()"
              @click="handleSubmitPath"
            >
              {{ submitting ? '切换中...' : '打开目录' }}
            </button>
          </div>

          <div class="dir-options-row">
            <label class="dir-checkbox">
              <input v-model="recursive" type="checkbox" />
              <span>递归扫描子目录</span>
            </label>
            <label class="dir-checkbox" title="外部目录默认只读，勾选后可上传/删除文件">
              <input v-model="writable" type="checkbox" />
              <span>允许上传 / 删除（默认只读防误删）</span>
            </label>
            <button
              v-if="appInfo?.isCustomDir"
              class="link-btn"
              :disabled="submitting"
              @click="handleResetDefault"
            >
              ↩ 回到默认上传目录
            </button>
          </div>

          <div v-if="errorMsg" class="dir-error-banner">
            {{ errorMsg }}
          </div>
        </div>

        <!-- Recent Directories -->
        <div v-if="recentDirs.length > 0" class="dir-recent-section">
          <div class="dir-section-title">最近打开</div>
          <div class="recent-dir-list">
            <div
              v-for="dir in recentDirs"
              :key="dir"
              class="recent-dir-chip"
              :class="{ active: isSamePath(dir, appInfo?.rootDir) }"
              :title="dir"
              @click="applyDirectory(dir)"
            >
              <span class="recent-dir-text">{{ dir }}</span>
              <button
                class="recent-dir-remove"
                title="从历史移除"
                @click.stop="removeRecent(dir)"
              >
                &times;
              </button>
            </div>
          </div>
        </div>

        <!-- Built-in Local Directory Browser -->
        <div class="dir-browser-section">
          <div class="dir-browser-header">
            <div class="dir-section-title">浏览本地文件夹</div>
            <div class="dir-browser-toolbar">
              <button
                class="topbar-btn"
                :disabled="browseLoading"
                @click="loadBrowse('')"
              >
                💻 磁盘列表
              </button>
              <button
                class="topbar-btn"
                :disabled="browseLoading || browseState.parentPath === null"
                @click="loadBrowse(browseState.parentPath)"
              >
                ↑ 上一级
              </button>
              <button
                v-if="browseState.currentPath"
                class="select-current-btn"
                :disabled="submitting"
                @click="applyDirectory(browseState.currentPath)"
              >
                ✓ 预览当前目录
              </button>
            </div>
          </div>

          <div class="dir-browser-pathbar">
            <span class="browser-current-path" :title="browseState.currentPath || '此电脑'">
              {{ browseState.currentPath || '此电脑（选择磁盘）' }}
            </span>
            <span v-if="browseState.currentPath" class="browser-md-badge">
              本层 {{ browseState.mdCount }} 篇 .md
            </span>
          </div>

          <div v-if="browseError" class="dir-error-banner">
            {{ browseError }}
          </div>

          <div class="dir-browser-list">
            <div v-if="browseLoading" class="empty-state">加载目录中...</div>
            <div v-else-if="browseState.directories.length === 0" class="empty-state">
              当前目录下无子文件夹
            </div>
            <button
              v-else
              v-for="item in browseState.directories"
              :key="item.path"
              class="dir-browser-item"
              :title="item.path"
              @click="handleBrowseItemClick(item)"
            >
              <span class="dir-item-icon">{{ browseState.isDriveRoot ? '💽' : '📁' }}</span>
              <span class="dir-item-name">{{ item.name }}</span>
              <span class="dir-item-arrow">›</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { switchDirectory, browseDirectory } from '@/api/files'

const RECENT_STORAGE_KEY = 'md-preview-recent-dirs'
const MAX_RECENT = 8

const props = defineProps({
  appInfo: {
    type: Object,
    default: null
  }
})

const emit = defineEmits(['close', 'directory-changed'])

const pathInputRef = ref(null)
const inputPath = ref(props.appInfo?.isCustomDir ? (props.appInfo?.rootDir || '') : '')
const recursive = ref(props.appInfo?.recursive ?? true)
const writable = ref(false)
const submitting = ref(false)
const errorMsg = ref('')

const recentDirs = ref([])

const browseLoading = ref(false)
const browseError = ref('')
const browseState = reactive({
  currentPath: '',
  parentPath: null,
  isDriveRoot: false,
  directories: [],
  mdCount: 0
})

const normalizeForCompare = (p = '') => String(p).replace(/[\\/]+$/, '').toLowerCase()
const isSamePath = (a, b) => Boolean(a && b && normalizeForCompare(a) === normalizeForCompare(b))

const loadRecentDirs = () => {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    recentDirs.value = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : []
  } catch {
    recentDirs.value = []
  }
}

const saveRecentDir = (dirPath) => {
  if (!dirPath) return
  const next = [
    dirPath,
    ...recentDirs.value.filter((item) => !isSamePath(item, dirPath))
  ].slice(0, MAX_RECENT)
  recentDirs.value = next
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage quota errors
  }
}

const removeRecent = (dirPath) => {
  recentDirs.value = recentDirs.value.filter((item) => !isSamePath(item, dirPath))
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentDirs.value))
  } catch {
    // Ignore
  }
}

const loadBrowse = async (targetPath) => {
  browseLoading.value = true
  browseError.value = ''
  try {
    const data = await browseDirectory(targetPath ?? '')
    browseState.currentPath = data.currentPath
    browseState.parentPath = data.parentPath
    browseState.isDriveRoot = Boolean(data.isDriveRoot)
    browseState.directories = data.directories || []
    browseState.mdCount = data.mdCount || 0
  } catch (err) {
    browseError.value = err.message
  } finally {
    browseLoading.value = false
  }
}

const handleBrowseItemClick = (item) => {
  inputPath.value = item.path
  loadBrowse(item.path)
}

const applyDirectory = async (targetPath) => {
  errorMsg.value = ''
  submitting.value = true
  try {
    const result = await switchDirectory({
      path: targetPath,
      recursive: recursive.value,
      writable: writable.value
    })
    if (result.info?.isCustomDir && result.info?.rootDir) {
      saveRecentDir(result.info.rootDir)
    }
    emit('directory-changed', result)
    emit('close')
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    submitting.value = false
  }
}

const handleSubmitPath = () => {
  if (!inputPath.value.trim()) return
  applyDirectory(inputPath.value)
}

const handleResetDefault = async () => {
  errorMsg.value = ''
  submitting.value = true
  try {
    const result = await switchDirectory({
      reset: true,
      recursive: recursive.value
    })
    emit('directory-changed', result)
    emit('close')
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    submitting.value = false
  }
}

const handleOverlayClick = (event) => {
  if (event.target.classList.contains('modal-overlay')) {
    emit('close')
  }
}

const handleEscape = (event) => {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  loadRecentDirs()
  document.addEventListener('keydown', handleEscape)
  loadBrowse(props.appInfo?.rootDir || '')
  pathInputRef.value?.focus()
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleEscape)
})
</script>
