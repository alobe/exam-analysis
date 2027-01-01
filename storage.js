import * as db from 'idb-keyval'
import { isPages } from './data.js'
const store = isPages ? db.createStore('exam-analysis-v1', 'papers') : undefined
export const get = (k) => db.get(k, store)
export const set = (k, v) => db.set(k, v, store)
export const delMany = (keys) => db.delMany(keys, store)

// Save small UI choices synchronously so closing a tab immediately after a
// toggle doesn't lose it. Keep model credentials and exam content in IndexedDB.
const preferenceKey = (id) => 'exam-analysis:preferences:' + id
export function writePreferences(id, value) {
  try {
    if (!value) localStorage.removeItem(preferenceKey(id))
    else {
      const { mode, group, status, scoreSort, rateSort, questionType } = value
      localStorage.setItem(
        preferenceKey(id),
        JSON.stringify({
          mode,
          group,
          status,
          scoreSort,
          rateSort,
          questionType,
        }),
      )
    }
    return true
  } catch {
    return false
  }
}

export function readPreferences(exam) {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey(exam.id)))
    if (saved) return saved
  } catch {
    // Fall back to the last snapshot when localStorage is unavailable.
  }
  return exam.preferences || {}
}
