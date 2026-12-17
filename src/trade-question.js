import countries from 'i18n-iso-countries'
import en from 'i18n-iso-countries/langs/en.json' with { type: 'json' }

countries.registerLocale(en)

const months = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
const states = [
  'andhra pradesh',
  'arunachal pradesh',
  'assam',
  'bihar',
  'chhattisgarh',
  'goa',
  'gujarat',
  'haryana',
  'himachal pradesh',
  'jharkhand',
  'karnataka',
  'kerala',
  'madhya pradesh',
  'maharashtra',
  'manipur',
  'meghalaya',
  'mizoram',
  'nagaland',
  'odisha',
  'punjab',
  'rajasthan',
  'sikkim',
  'tamil nadu',
  'telangana',
  'tripura',
  'uttar pradesh',
  'uttarakhand',
  'west bengal',
  'delhi',
]
const aliases = {
  us: 'United States',
  usa: 'United States',
  'u.s.': 'United States',
  'u.s.a.': 'United States',
  uk: 'United Kingdom',
  uae: 'United Arab Emirates',
  prc: 'China',
  china: 'China',
}
const units = {
  kg: 'KGS',
  kgs: 'KGS',
  kilogram: 'KGS',
  kilograms: 'KGS',
  gm: 'GMS',
  gms: 'GMS',
  gram: 'GMS',
  grams: 'GMS',
  mt: 'MTS',
  mts: 'MTS',
  tonne: 'MTS',
  tonnes: 'MTS',
  nos: 'NOS',
  no: 'NOS',
  pieces: 'NOS',
  piece: 'NOS',
  litre: 'LTR',
  litres: 'LTR',
  liter: 'LTR',
  liters: 'LTR',
  ltr: 'LTR',
}
const title = (s) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase())
const guidance =
  'Try “Who supplied to the US in February?”, “Show prices for HS 29024300 to China in February by week”, “Show companies in Gujarat”, or “Find company XYZ”.'
const unsupported = (why) => ({ intent: null, summary: '', guidance: `${why} ${guidance}` })

/** Parse a small, explicit set of local workbook shortcuts. No question text leaves this function. */
export function parseTradeQuestion(text, { year = 2026 } = {}) {
  let q = String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!q) return unsupported('Enter a question.')
  if (!Number.isInteger(year) || year < 1900 || year > 9999)
    return unsupported('Select a valid workbook year.')
  q = q.replace(/[?.!]+$/, '')
  if (/\b(?:quarter|q[1-4]|last|latest|previous|compare|versus|vs\.?|forecast)\b/i.test(q))
    return unsupported('That time period or calculation is not supported yet.')

  const intent = {}
  const hsMatches = [...q.matchAll(/\b(?:hs(?:\s+code)?|hscode)\s*[:#-]?\s*(\d{6,10})\b/gi)]
  if (hsMatches.length > 1) return unsupported('Use one HS code at a time.')
  if (hsMatches.length) {
    intent.hs = hsMatches[0][1]
    q = q.replace(hsMatches[0][0], ' ')
    q = q.replace(/\bfor\s+(?=to\b)/i, '')
  } else if (/\bhs(?:\s+code)?\b/i.test(q)) return unsupported('Enter one 6 to 10 digit HS code.')

  const monthRe = new RegExp(`\\bin (${months.join('|')})(?: (\\d{4}))?\\b`, 'i')
  const date = monthRe.exec(q)
  if (date) {
    const y = date[2] ? Number(date[2]) : year
    const m = months.indexOf(date[1].toLowerCase()) + 1
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
    intent.start = `${y}-${String(m).padStart(2, '0')}-01`
    intent.end = `${y}-${String(m).padStart(2, '0')}-${last}`
    q = q.replace(date[0], ' ')
  } else if (/\b(?:in|during)\s+\d{4}\b/i.test(q)) {
    const match = /\b(?:in|during)\s+(\d{4})\b/i.exec(q)
    intent.start = `${match[1]}-01-01`
    intent.end = `${match[1]}-12-31`
    q = q.replace(match[0], ' ')
  }
  const grain = /\bby (week|month|year)\b/i.exec(q)
  if (grain) {
    intent.grain = grain[1].toLowerCase()
    q = q.replace(grain[0], ' ')
  } else if (/\bby\s+\w+/i.test(q)) return unsupported('Use “by week”, “by month”, or “by year”.')

  const unitMatch =
    /\b(in|per)\s+(kg|kgs|kilogram|kilograms|gm|gms|gram|grams|mt|mts|tonne|tonnes|nos|no|pieces|piece|litre|litres|liter|liters|ltr)\b/i.exec(
      q,
    )
  if (unitMatch) {
    intent.unit = units[unitMatch[2].toLowerCase()]
    q = q.replace(unitMatch[0], ' ')
  }

  q = q.replace(/\s+/g, ' ').trim()
  const stateMatch = /^(?:show|list|find) companies in (.+)$/i.exec(q)
  if (stateMatch) {
    const state = stateMatch[1].trim().toLowerCase()
    if (!states.includes(state)) return unsupported('Name an Indian state, such as Gujarat.')
    if (intent.hs || intent.grain || intent.start)
      return unsupported('Use a separate question for state and trade filters.')
    const result = { mode: 'states', state: title(state) }
    return { intent: result, summary: `Companies in ${result.state}`, guidance: '' }
  }
  const companyMatch = /^(?:find|show|search for) compan(?:y|ies)\s+(.+)$/i.exec(q)
  if (companyMatch) {
    const company = companyMatch[1].trim().replace(/^named\s+/i, '')
    const stateSuffix = /\s+in\s+(.+)$/i.exec(company)
    const destinationSuffix = /\s+to\s+(.+)$/i.exec(company)
    const extraState = stateSuffix && states.includes(stateSuffix[1].toLowerCase())
    const extraDestination =
      destinationSuffix &&
      (aliases[destinationSuffix[1].toLowerCase()] ||
        countries.getAlpha2Code(destinationSuffix[1], 'en'))
    if (
      !company ||
      company.length > 100 ||
      intent.hs ||
      intent.grain ||
      intent.start ||
      intent.unit ||
      extraState ||
      extraDestination
    )
      return unsupported(
        'Find company accepts one name. Use separate questions for date, state, HS, unit, or destination filters.',
      )
    return {
      intent: { mode: 'companies', company },
      summary: `Company name contains “${company}”`,
      guidance: '',
    }
  }

  const destination = /\b(?:to|for)\s+([\p{L}][\p{L} .'-]*?)(?=\s+(?:in|by)\b|$)/iu.exec(q)
  if (destination) {
    const raw = destination[1]
      .trim()
      .replace(/^the\s+/i, '')
      .replace(/\.$/, '')
    const code = countries.getAlpha2Code(raw, 'en')
    const canonical = aliases[raw.toLowerCase()] || (code && countries.getName(code, 'en'))
    if (!canonical) return unsupported(`Destination “${raw}” was not recognized.`)
    intent.country = canonical
    q = q.replace(destination[0], ' ')
  }
  q = q.replace(/\s+/g, ' ').trim()
  const kinds = [
    [/^who supplied(?: to)?$/i, 'suppliers'],
    [/^(?:show|list|find) (?:the )?(?:suppliers|exporters)(?: for)?$/i, 'suppliers'],
    [/^(?:show|list) (?:the )?(?:prices|pricing|price)(?: for)?$/i, 'prices'],
    [/^(?:show|list) (?:the )?(?:quantities|quantity)(?: for)?$/i, 'quantities'],
  ]
  const kind = kinds.find(([re]) => re.test(q))?.[1]
  if (!kind) return unsupported('I could not match that question to a shortcut.')
  if (kind === 'prices') intent.pricing = true
  intent.topic = kind
  intent.mode = 'trade'
  const pieces = [kind === 'suppliers' ? 'Suppliers' : kind === 'prices' ? 'Prices' : 'Quantities']
  if (intent.hs) pieces.push(`for HS ${intent.hs}`)
  if (intent.country) pieces.push(`to ${intent.country}`)
  if (intent.start) pieces.push(`from ${intent.start} through ${intent.end}`)
  if (intent.unit) pieces.push(`in ${intent.unit}`)
  if (intent.grain) pieces.push(`by ${intent.grain}`)
  const priceGuidance =
    kind === 'prices' && (!intent.hs || !intent.unit)
      ? 'For comparable prices, select one HS code and one source unit in the results.'
      : ''
  return { intent, summary: pieces.join(' '), guidance: priceGuidance }
}
