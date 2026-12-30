import express from 'express'
import {
  getInfo,
  switchDirectory,
  browseDirectory,
  getFiles,
  uploadFile,
  deleteFile
} from '../controllers/fileController.js'
import { upload } from '../middleware/upload.js'
import { config } from '../config/config.js'

const router = express.Router()

const requireWritable = (req, res, next) => {
  if (!config.writable) {
    return res.status(403).json({
      success: false,
      message: '当前为只读预览模式，可在「切换目录」中勾选允许修改，或切回默认上传目录'
    })
  }
  next()
}

router.get('/info', getInfo)
router.post('/directory', switchDirectory)
router.get('/fs/browse', browseDirectory)
router.get('/files', getFiles)
router.post('/upload', requireWritable, upload.single('file'), uploadFile)
router.delete('/files/*', requireWritable, deleteFile)

export default router
