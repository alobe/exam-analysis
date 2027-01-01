import * as db from 'idb-keyval'
import { isPages } from './data.js'
const store = isPages ? db.createStore('exam-analysis-v1', 'papers') : undefined
export const get = (k) => db.get(k, store)
export const set = (k, v) => db.set(k, v, store)
export const delMany = (keys) => db.delMany(keys, store)

// Save small UI choices synchronously so closing a tab immediately after a
// toggle doesn't lose it. Preferences never contain model credentials or scores.
const preferenceKey = (id) => 'exam-analysis:preferences:' + id
export function writePreferences(id, value) {
  try {
    if (!value) localStorage.removeItem(preferenceKey(id))
    else {
      const {
        mode,
        group,
        status,
        scoreSort,
        rateSort,
        questionType,
        questionView,
        foldedGroups,
      } = value
      localStorage.setItem(
        preferenceKey(id),
        JSON.stringify({
          mode,
          group,
          status,
          scoreSort,
          rateSort,
          questionType,
          questionView,
          foldedGroups,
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

// The page can be refreshed while an IndexedDB transaction is in flight.
// Keep only the last pending rubric and remove it once the matching write commits.
const ruleKey = (id) => 'exam-analysis:pending-rule:' + id
export function stageRule(id, rule) {
  try {
    localStorage.setItem(ruleKey(id), rule)
  } catch {
    // The regular IndexedDB save on blur can still succeed.
  }
}
export function pendingRule(id) {
  try {
    return localStorage.getItem(ruleKey(id))
  } catch {
    return null
  }
}
export function clearRule(id, expected) {
  try {
    if (expected === undefined || pendingRule(id) === expected)
      localStorage.removeItem(ruleKey(id))
  } catch {
    // Storage may be disabled.
  }
}
