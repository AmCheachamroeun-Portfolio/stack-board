/**
 * English and Khmer. The English sentence is the key, so the code stays readable and anything without a
 * translation shows in English instead of as a code name.
 */
import { setDefaultOptions } from 'date-fns'
import { shallowRef } from 'vue'

export const LOCALES = ['en', 'km'] as const
export type Locale = (typeof LOCALES)[number]
/** Each language is named in itself, so it can be found whatever the app is currently showing. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', km: 'ខ្មែរ' }
export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale)

const active = shallowRef<Locale>('en')
const dictionary = shallowRef<Readonly<Record<string, string>>>({})
let wanted: Locale = 'en'

export const currentLocale = () => active.value
/** The tag for `Intl` formatters. */
export const intlLocale = () => (active.value === 'km' ? 'km-KH-u-nu-khmr' : 'en-GB')

/** Presentation only. Keep identifiers, stored dates, CSV columns and form values in their original format. */
const digitsIn = (text: string, locale: Locale) =>
  locale === 'km' ? text.replace(/\d/g, (digit) => '០១២៣៤៥៦៧៨៩'[Number(digit)]!) : text

export const localizeDigits = (text: string) => digitsIn(text, active.value)
export const formatNumber = (value: number) => localizeDigits(String(value))
export const asciiDigits = (text: string) => text.replace(/[០-៩]/g, (digit) => String(digit.charCodeAt(0) - 0x17e0))

/** The Khmer dictionary and date names are only downloaded by people who use them. */
export async function setLocale(next: Locale) {
  wanted = next
  if (next === 'km') {
    const [{ KM }, { km }] = await Promise.all([import('../i18n/km'), import('date-fns/locale/km')])
    // A later choice made while this one was loading wins.
    if (wanted !== next) return
    dictionary.value = KM
    setDefaultOptions({ locale: km })
  } else {
    dictionary.value = {}
    setDefaultOptions({ locale: undefined })
  }
  active.value = next
}

export type MessageParams = Record<string, string | number>
export type Translate = (source: string, params?: MessageParams) => string

/** Translates a sentence and fills its `{name}` places. */
export function t(source: string, params?: MessageParams) {
  return renderMessage(dictionary.value, active.value, source, params)
}

/** Use a recipient's language on the server without changing shared locale state. */
export async function translatorFor(locale: Locale): Promise<Translate> {
  const entries = locale === 'km' ? (await import('../i18n/km')).KM : {}
  return (source, params) => renderMessage(entries, locale, source, params)
}

function renderMessage(
  entries: Readonly<Record<string, string>>,
  locale: Locale,
  source: string,
  params?: MessageParams,
) {
  const text = Object.hasOwn(entries, source) ? entries[source]! : source
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    if (!Object.hasOwn(params, name)) return whole
    const value = params[name]!
    return typeof value === 'number' ? digitsIn(String(value), locale) : value
  })
}

export type MessagePart = { text: string; slot?: string }

/** The translated sentence cut at its `{name}` places, for sentences that hold markup. */
export function splitMessage(source: string): MessagePart[] {
  return t(source)
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map((text) => {
      const slot = /^\{(\w+)\}$/.exec(text)?.[1]
      return slot ? { text: '', slot } : { text }
    })
}

/** For counted things. English needs two forms; Khmer translates both the same way. */
export const tp = (count: number, one: string, other: string, params?: MessageParams) =>
  t(count === 1 ? one : other, { count, ...params })

/** Marks a sentence kept in a constant, which is translated where it is shown. */
export const msg = <S extends string>(source: S) => source
