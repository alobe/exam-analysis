import * as db from 'idb-keyval'
import { isPages } from './data.js'
const store = isPages ? db.createStore('exam-analysis-v1', 'papers') : undefined
export const get = (k) => db.get(k, store)
export const set = (k, v) => db.set(k, v, store)
export const delMany = (keys) => db.delMany(keys, store)
