<template>
  <nav class="sidebar">
    <!-- Directory Banner -->
    <div class="sidebar-header">
      <div class="dir-info" :title="appInfo?.rootDir || ''">
        <span class="dir-icon">📂</span>
        <div class="dir-meta">
          <div class="dir-name">{{ appInfo?.rootName || 'Markdown 预览' }}</div>
          <div class="dir-sub">
            <span class="mode-badge" :class="{ readonly: appInfo && !appInfo.writable }">
              {{ appInfo?.isCustomDir ? (appInfo.writable ? '本地目录 · 可写' : '本地目录 · 只读') : '默认上传库' }}
            </span>
            <span class="file-count">{{ files.length }} 篇</span>
          </div>
        </div>
      </div>
      <button
        class="icon-btn"
        title="刷新文件列表与当前文档"
        @click="$emit('refresh')"
      >
        ↻
      </button>
    </div>

    <div v-if="appInfo?.isCustomDir && appInfo?.rootDir" class="dir-fullpath" :title="appInfo.rootDir">
      {{ appInfo.rootDir }}
    </div>

    <!-- Action Buttons -->
    <div class="sidebar-actions">
      <button
        v-if="appInfo?.allowLocalDirSwitch"
        class="file-manage-btn"
        @click="$emit('open-directory-modal')"
      >
        <span>📂</span>
        <span>切换预览目录</span>
      </button>

      <button
        v-if="appInfo?.writable"
        class="secondary-action-btn"
        :class="{ primary: !appInfo?.allowLocalDirSwitch }"
        @click="$emit('open-file-modal')"
      >
        <span>⬆️</span>
        <span>上传 / 管理文件</span>
      </button>
    </div>

    <!-- Tab Switcher -->
    <div class="sidebar-tabs">
      <button
        class="tab-btn"
        :class="{ active: activeTab === 'files' }"
        @click="activeTab = 'files'"
      >
        文件 ({{ files.length }})
      </button>
      <button
        class="tab-btn"
        :class="{ active: activeTab === 'toc' }"
        @click="activeTab = 'toc'"
      >
        目录 ({{ filteredToc.length }})
      </button>
    </div>

    <!-- Files Panel -->
    <div v-if="activeTab === 'files'" class="files-panel">
      <div v-if="files.length > 5" class="search-box">
        <input
          v-model.trim="searchQuery"
          type="text"
          class="search-input"
          placeholder="搜索文件名或路径..."
        />
        <button
          v-if="searchQuery"
          class="search-clear"
          title="清空搜索"
          @click="searchQuery = ''"
        >
          &times;
        </button>
      </div>

      <div v-if="groupedFiles.length === 0" class="empty-toc">
        {{ searchQuery ? '无匹配文档' : '当前目录下暂无 Markdown 文件' }}
      </div>

      <div v-else class="file-groups">
        <div
          v-for="group in groupedFiles"
          :key="group.dir || '__root__'"
          class="file-group"
        >
          <div v-if="group.dir" class="file-group-title" :title="group.dir">
            📁 {{ group.dir }}
          </div>
          <ul class="sidebar-file-list">
            <li v-for="file in group.items" :key="file.path">
              <button
                class="sidebar-file-item"
                :class="{ active: currentFile === file.path }"
                :title="file.relativePath || file.name"
                @click="$emit('select-file', file.path)"
              >
                <span class="file-item-icon">📄</span>
                <span class="file-item-text">{{ file.name }}</span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <!-- TOC Panel -->
    <div v-else class="toc-section">
      <div v-if="filteredToc.length === 0" class="empty-toc">当前文档无标题目录</div>
      <ul v-else>
        <li v-for="item in filteredToc" :key="item.anchor">
          <a
            :href="`#${item.anchor}`"
            :style="{ paddingLeft: `${(item.level - minLevel) * 16 + 8}px` }"
            @click.prevent="$emit('jump-heading', item.anchor)"
          >
            {{ item.text }}
          </a>
        </li>
      </ul>
    </div>
  </nav>
</template>

<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  toc: {
    type: Array,
    default: () => []
  },
  files: {
    type: Array,
    default: () => []
  },
  currentFile: {
    type: String,
    default: null
  },
  appInfo: {
    type: Object,
    default: null
  }
})

defineEmits(['open-file-modal', 'open-directory-modal', 'select-file', 'refresh', 'jump-heading'])

const activeTab = ref('files')
const searchQuery = ref('')

const minLevel = computed(() => {
  if (props.toc.length === 0) return 1
  return Math.min(...props.toc.map(t => t.level))
})

const filteredToc = computed(() => {
  return props.toc.filter(item => {
    const relativeLevel = item.level - minLevel.value + 1
    return relativeLevel <= 3
  })
})

const filteredFiles = computed(() => {
  if (!searchQuery.value) return props.files
  const q = searchQuery.value.toLowerCase()
  return props.files.filter((file) => {
    const target = `${file.relativePath || file.name}`.toLowerCase()
    return target.includes(q)
  })
})

const groupedFiles = computed(() => {
  const groups = new Map()
  for (const file of filteredFiles.value) {
    const dir = file.dir || ''
    if (!groups.has(dir)) {
      groups.set(dir, [])
    }
    groups.get(dir).push(file)
  }
  return Array.from(groups.entries()).map(([dir, items]) => ({ dir, items }))
})
</script>
