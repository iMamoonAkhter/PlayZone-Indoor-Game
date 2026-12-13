import { toast } from 'react-toastify'
import { errMsg } from './api'

// One place for all pop-up messages, so every action looks the same.
export const notify = {
  success: (msg, opts) => toast.success(msg, opts),
  error: (e, fallback) => toast.error(typeof e === 'string' ? e : errMsg(e, fallback)),
  info: (msg, opts) => toast.info(msg, opts),
  warn: (msg, opts) => toast.warning(msg, opts),
}
