import { useEffect } from 'react'
import { create } from 'zustand'
import { Globe2, ChevronDown } from 'lucide-react'
import words from './translations.json'
import library from '../data/workflow.json'

export const languages = library.languages
export type Locale = keyof typeof languages
const regions: Record<Locale, string> = {
  'en-US': 'US',
  'ja-JP': 'Japan',
  'ar-AE': 'UAE',
  'vi-VN': 'VN',
}
const key = 'fusion.studio.locale'
function resolve(value: string | null): Locale {
  return value && Object.hasOwn(languages, value) ? (value as Locale) : 'en-US'
}
function read() {
  try {
    return resolve(localStorage.getItem(key))
  } catch {
    return resolve(null)
  }
}
const preference = create<{ lang: Locale }>(() => ({ lang: read() }))
export function locale() {
  return preference.getState().lang
}
export function useLanguage() {
  return preference((s) => s.lang)
}
export function useDocumentLanguage() {
  const lang = useLanguage()
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar-AE' ? 'rtl' : 'ltr'
    const onChange = (event: StorageEvent) => {
      if (event.key === key) preference.setState({ lang: resolve(event.newValue) })
    }
    window.addEventListener('storage', onChange)
    return () => window.removeEventListener('storage', onChange)
  }, [lang])
  return lang
}
const lexicon: Record<string, string[]> = words
export function tr(text: string, lang = locale()) {
  if (lang === 'en-US' || !text) return text
  const index = { 'vi-VN': 0, 'ja-JP': 1, 'ar-AE': 2 }[lang]
  return Object.hasOwn(lexicon, text) ? lexicon[text][index] : text
}
export function phrase(en: string, vi: string, ja: string, ar: string, lang = locale()) {
  return { 'en-US': en, 'vi-VN': vi, 'ja-JP': ja, 'ar-AE': ar }[lang]
}
export function LanguagePicker() {
  const lang = useLanguage()
  return (
    <label className="langPicker" title={tr('Language')}>
      <Globe2 />
      <select
        dir="ltr"
        aria-label={tr('Language')}
        value={lang}
        onChange={(e) => {
          const next = resolve(e.target.value)
          preference.setState({ lang: next })
          try {
            localStorage.setItem(key, next)
          } catch {
            /* Keep the selection for this tab. */
          }
        }}
      >
        {(Object.keys(regions) as Locale[]).map((k) => (
          <option lang={k} key={k} value={k}>
            {regions[k]} · {languages[k].title}
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  )
}
export function invoiceText(text: string, lang: Locale) {
  const en = languages['en-US'],
    target = languages[lang]
  for (const field of ['status', 'date'] as const) {
    const i = en[field].indexOf(text)
    if (i >= 0) return target[field][i]
  }
  for (const field of ['missing', 'denied'] as const) if (en[field] === text) return target[field]
  return text
}
