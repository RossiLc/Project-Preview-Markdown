export const THEME_STORAGE_KEY = 'md-preview-theme'
export const DEFAULT_THEME = 'sunset'

export const THEMES = [
  {
    id: 'sunset',
    name: '珊瑚海',
    fullName: '珊瑚海 · 深靛蓝撞色',
    desc: '深靛蓝导航 + 亮白宽屏正文 + 珊瑚/钴蓝/琥珀多色层级 + 暗色代码块',
    swatchBg: '#1B223C',
    swatchAccent: '#E85D4A',
    swatchSub: '#4361EE',
    mermaid: {
      theme: 'base',
      themeVariables: {
        background: '#FFFFFF',
        primaryColor: '#EEF2FF',
        primaryTextColor: '#1E2650',
        primaryBorderColor: '#4361EE',
        lineColor: '#64748B',
        secondaryColor: '#FFF0ED',
        tertiaryColor: '#FFF9EE',
        fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif'
      }
    }
  },
  {
    id: 'nordic',
    name: '森屿晴',
    fullName: '森屿晴 · 翡翠落日撞色',
    desc: '清透浅色侧栏 + 翡翠绿/暖橘/晴海蓝多色层次 + 明亮代码块',
    swatchBg: '#E6F6F2',
    swatchAccent: '#0D9488',
    swatchSub: '#EA580C',
    mermaid: {
      theme: 'base',
      themeVariables: {
        background: '#FFFFFF',
        primaryColor: '#E6F6F2',
        primaryTextColor: '#0F3D32',
        primaryBorderColor: '#0D9488',
        lineColor: '#476A63',
        secondaryColor: '#FFF3E8',
        tertiaryColor: '#F0F9FF',
        fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif'
      }
    }
  },
  {
    id: 'tokyo',
    name: '东京夜',
    fullName: '东京夜 · 宝石多色暗夜',
    desc: '深蓝紫暗夜 + 天青/桃红/暖金/薰衣草紫四色层次，护眼不单调',
    swatchBg: '#16192B',
    swatchAccent: '#38BDF8',
    swatchSub: '#FB7185',
    mermaid: {
      theme: 'dark',
      themeVariables: {
        darkMode: true,
        background: '#16192B',
        primaryColor: '#1E2340',
        primaryTextColor: '#F1F5F9',
        primaryBorderColor: '#818CF8',
        lineColor: '#94A3B8',
        secondaryColor: '#2A1F33',
        tertiaryColor: '#1B2838',
        nodeTextColor: '#F1F5F9',
        mainBkg: '#1E2340',
        clusterBkg: '#121526',
        clusterBorder: '#3B4268',
        fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif'
      }
    }
  }
]

const VALID_THEME_IDS = new Set(THEMES.map((t) => t.id))

export function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved && VALID_THEME_IDS.has(saved)) {
      return saved
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_THEME
}

export function applyTheme(themeId) {
  const validId = VALID_THEME_IDS.has(themeId) ? themeId : DEFAULT_THEME
  document.documentElement.setAttribute('data-theme', validId)
  try {
    localStorage.setItem(THEME_STORAGE_KEY, validId)
  } catch {
    // Ignore storage errors
  }
  return validId
}

export function getThemeConfig(themeId) {
  return THEMES.find((t) => t.id === themeId) || THEMES[0]
}
