// Use global variables from script tags in index.html

const EXTERNAL_PROTOCOL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

export const escapeHtml = (str = '') => {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const stripHtmlTags = (html = '') => {
  return String(html).replace(/<[^>]*>/g, '').trim()
}

export const slugifyHeading = (text = '') => {
  return stripHtmlTags(text)
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
}

const encodePathSegments = (posixPath = '') => {
  return posixPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

const safeDecode = (value = '') => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * Resolve a relative asset or markdown link against the current markdown file path.
 * currentFilePath is expected to look like "markdown/README.md" or "markdown/sub/doc.md".
 */
export const resolveRelativeUrl = (rawHref, currentFilePath = '') => {
  if (!rawHref) return null

  const trimmed = String(rawHref).trim()
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('/') || EXTERNAL_PROTOCOL_RE.test(trimmed)) {
    return null
  }

  let pathAndQuery = trimmed
  let hash = ''
  const hashIndex = trimmed.indexOf('#')
  if (hashIndex !== -1) {
    pathAndQuery = trimmed.slice(0, hashIndex)
    hash = trimmed.slice(hashIndex + 1)
  }

  let rawPath = pathAndQuery
  let query = ''
  const queryIndex = pathAndQuery.indexOf('?')
  if (queryIndex !== -1) {
    rawPath = pathAndQuery.slice(0, queryIndex)
    query = pathAndQuery.slice(queryIndex)
  }

  if (!rawPath) return null

  const decodedPath = safeDecode(rawPath).replace(/\\/g, '/')

  // Compute current directory relative to markdown root
  const normalizedCurrent = String(currentFilePath || '').replace(/^\/+/, '')
  const withoutPrefix = normalizedCurrent.startsWith('markdown/')
    ? normalizedCurrent.slice('markdown/'.length)
    : normalizedCurrent
  const lastSlash = withoutPrefix.lastIndexOf('/')
  const currentDir = lastSlash >= 0 ? withoutPrefix.slice(0, lastSlash + 1) : ''

  // Use URL normalization against a synthetic origin to cleanly handle ./ and ../
  const baseUrl = new URL(encodePathSegments(currentDir), 'http://local.preview/')
  const resolved = new URL(encodePathSegments(decodedPath), baseUrl)

  const resolvedRelativePath = resolved.pathname
    .replace(/^\/+/, '')
    .split('/')
    .map(safeDecode)
    .join('/')

  const mdPath = `markdown/${resolvedRelativePath}`
  const assetUrl = `/markdown/${encodePathSegments(resolvedRelativePath)}${query}${hash ? '#' + hash : ''}`
  const isMarkdown = /\.(?:md|markdown)$/i.test(resolvedRelativePath)

  return {
    resolvedRelativePath,
    mdPath,
    assetUrl,
    hash: safeDecode(hash),
    isMarkdown
  }
}

export const parseMarkdown = (text, currentFilePath = '') => {
  const toc = []
  const renderer = new window.marked.Renderer()

  // Handle Mermaid & Code Blocks
  renderer.code = function (code, infostring) {
    const language = (infostring || '').trim().split(/\s+/)[0].toLowerCase()

    if (language === 'mermaid') {
      const escaped = escapeHtml(code)
      return `<div class="mermaid" data-mermaid-src="${escaped}">${escaped}</div>`
    }

    if (!language || language === 'text' || language === 'ascii' || language === 'plaintext') {
      return `<pre><code class="language-text">${escapeHtml(code)}</code></pre>`
    }

    const validLanguage = window.hljs.getLanguage(language) ? language : 'plaintext'
    const highlighted = window.hljs.highlight(code, { language: validLanguage }).value
    return `<pre><code class="hljs language-${validLanguage}">${highlighted}</code></pre>`
  }

  // Handle Headers for TOC & Anchor Navigation
  renderer.heading = function (headingHtml, level) {
    const anchor = 'header-' + toc.length
    const plainText = stripHtmlTags(headingHtml)
    const slug = slugifyHeading(plainText)
    toc.push({
      anchor,
      slug,
      level,
      text: plainText
    })
    return `<h${level} id="${anchor}" data-slug="${escapeHtml(slug)}">${headingHtml}</h${level}>`
  }

  // Resolve relative image paths against current markdown directory
  renderer.image = function (href, title, altText) {
    const resolved = resolveRelativeUrl(href, currentFilePath)
    const finalSrc = resolved ? resolved.assetUrl : href || ''
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    return `<img src="${escapeHtml(finalSrc)}" alt="${escapeHtml(altText || '')}"${titleAttr} loading="lazy" />`
  }

  // Resolve relative links (.md internal switch + relative asset links + external links)
  renderer.link = function (href, title, linkText) {
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    if (!href) {
      return `<a${titleAttr}>${linkText}</a>`
    }

    if (href.startsWith('#')) {
      return `<a href="${escapeHtml(href)}"${titleAttr}>${linkText}</a>`
    }

    if (EXTERNAL_PROTOCOL_RE.test(href)) {
      return `<a href="${escapeHtml(href)}"${titleAttr} target="_blank" rel="noopener noreferrer">${linkText}</a>`
    }

    const resolved = resolveRelativeUrl(href, currentFilePath)
    if (resolved) {
      if (resolved.isMarkdown) {
        const queryHref = `?file=${encodeURIComponent(resolved.mdPath)}${resolved.hash ? '#' + encodeURIComponent(resolved.hash) : ''}`
        const hashAttr = resolved.hash ? ` data-md-hash="${escapeHtml(resolved.hash)}"` : ''
        return `<a href="${escapeHtml(queryHref)}" data-md-link="${escapeHtml(resolved.mdPath)}"${hashAttr}${titleAttr}>${linkText}</a>`
      }
      return `<a href="${escapeHtml(resolved.assetUrl)}"${titleAttr} target="_blank" rel="noopener noreferrer">${linkText}</a>`
    }

    return `<a href="${escapeHtml(href)}"${titleAttr}>${linkText}</a>`
  }

  // Wrap tables so they stretch cleanly in widescreen and scroll smoothly when ultra-wide
  renderer.table = function (header, body) {
    return `<div class="table-wrapper"><table><thead>${header}</thead><tbody>${body}</tbody></table></div>`
  }

  // Rewrite relative <img src="..."> inside raw HTML blocks
  renderer.html = function (html) {
    if (!html || !/<img\b/i.test(html)) {
      return html
    }
    return html.replace(/(<img\b[^>]*?\bsrc=)(["'])([^"']+)\2/gi, (match, prefix, quote, src) => {
      const resolved = resolveRelativeUrl(src, currentFilePath)
      if (!resolved) return match
      return `${prefix}${quote}${escapeHtml(resolved.assetUrl)}${quote}`
    })
  }

  window.marked.setOptions({
    renderer,
    gfm: true,
    breaks: false,
    langPrefix: 'hljs language-'
  })

  const html = window.marked.parse(text || '')
  return { html, toc }
}
