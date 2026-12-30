import axios from 'axios'

const api = axios.create({
  baseURL: '/api'
})

export const encodePathSegments = (filePath) => {
  return String(filePath || '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

export const fetchAppInfo = async () => {
  const response = await api.get('/info')
  if (response.data.success) {
    return response.data.info
  }
  throw new Error('Failed to fetch server info')
}

export const switchDirectory = async ({ path = '', recursive = true, writable, reset = false } = {}) => {
  try {
    const response = await api.post('/directory', {
      path,
      recursive,
      writable,
      reset
    })
    if (response.data.success) {
      return response.data
    }
    throw new Error(response.data.message || '切换目录失败')
  } catch (error) {
    const msg = error.response?.data?.message || error.message || '切换目录失败'
    throw new Error(msg)
  }
}

export const browseDirectory = async (dirPath = '') => {
  try {
    const response = await api.get('/fs/browse', {
      params: { path: dirPath }
    })
    if (response.data.success) {
      return response.data
    }
    throw new Error(response.data.message || '浏览目录失败')
  } catch (error) {
    const msg = error.response?.data?.message || error.message || '浏览目录失败'
    throw new Error(msg)
  }
}

export const fetchFiles = async () => {
  const response = await api.get('/files')
  if (response.data.success) {
    return response.data.files
  }
  throw new Error('Failed to fetch files')
}

export const fetchMarkdown = async (filePath) => {
  const encodedPath = encodePathSegments(filePath)
  const response = await axios.get(`/${encodedPath}`, {
    params: { _t: Date.now() },
    responseType: 'text',
    transformResponse: [(data) => data]
  })
  return typeof response.data === 'string' ? response.data : String(response.data ?? '')
}

export const uploadFile = async (file) => {
  const formData = new FormData()
  formData.append('file', file)

  const response = await api.post('/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    }
  })

  if (response.data.success) {
    return response.data
  }
  throw new Error(response.data.message || 'Upload failed')
}

export const deleteFile = async (relativePath) => {
  const encodedPath = encodePathSegments(relativePath)
  const response = await api.delete(`/files/${encodedPath}`)

  if (response.data.success) {
    return response.data
  }
  throw new Error(response.data.message || 'Delete failed')
}
