import { get, set } from './storage.js'
import { defaults } from './data.js'

// Keep credentials out of the exam data, exports and model request payload.
const recordName = 'model-settings'
const encode = new TextEncoder()
export const canRemember = !!globalThis.crypto?.subtle

function params(base, iv) {
  return {
    name: 'AES-GCM',
    iv,
    additionalData: encode.encode('exam-analysis/api-key/v1/' + base),
  }
}

async function encryptKey(base, value) {
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    params(base, iv),
    key,
    encode.encode(value),
  )
  return { key, iv, ciphertext }
}

export async function loadSettings(legacy = defaults) {
  const record = await get(recordName)
  const { config, credential } = record ?? { config: legacy }
  if (!credential) return { config: { ...config, key: '' }, remembered: false }
  try {
    const plain = await crypto.subtle.decrypt(
      params(config.base, credential.iv),
      credential.key,
      credential.ciphertext,
    )
    return {
      config: { ...config, key: new TextDecoder().decode(plain) },
      remembered: true,
    }
  } catch {
    // Keep the UI and exams accessible even if the browser can't restore the key.
    return {
      config: { ...config, key: '', needsKey: true },
      remembered: false,
      restoreFailed: true,
    }
  }
}

export async function saveSettings(
  { base, model, reasoning_effort, key },
  remember,
) {
  const config = { base, model, reasoning_effort, ready: true, needsKey: !!key }
  const remembered = !!(remember && key)
  const record = { config }
  if (remembered) record.credential = await encryptKey(base, key)
  // Commit the endpoint and encrypted key together. Never fall back to plaintext.
  await set(recordName, record)
  return { config: { ...config, key }, remembered }
}

export async function forgetKey() {
  const record = await get(recordName)
  if (record) await set(recordName, { config: record.config })
}
