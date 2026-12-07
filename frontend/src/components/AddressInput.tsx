import { useMapsLibrary } from '@vis.gl/react-google-maps'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Location } from '../api/types'
import { inputCls } from './ui'

interface Suggestion {
  text: string
  prediction: google.maps.places.PlacePrediction
}

/** Address field with Google Places suggestions; falls back to server geocoding. */
export default function AddressInput({ value, onChange }: { value: Location; onChange: (loc: Location) => void }) {
  const places = useMapsLibrary('places')
  const [text, setText] = useState(value.address)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [busy, setBusy] = useState(false)
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null)

  useEffect(() => setText(value.address), [value.address])

  useEffect(() => {
    if (!places || text.trim().length < 4 || text === value.address) {
      setSuggestions([])
      return
    }
    token.current ??= new places.AutocompleteSessionToken()
    const t = setTimeout(async () => {
      try {
        const { suggestions: s } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text,
          sessionToken: token.current!,
          includedRegionCodes: ['us'],
          language: 'en',
          locationBias: { center: { lat: 32.8345, lng: -117.1677 }, radius: 40000 },
        })
        setSuggestions(
          s.flatMap((x) => (x.placePrediction ? [{ text: x.placePrediction.text.text, prediction: x.placePrediction }] : [])),
        )
      } catch {
        setSuggestions([])
      }
    }, 250)
    return () => clearTimeout(t)
  }, [places, text, value.address])

  const pick = async (s: Suggestion) => {
    setSuggestions([])
    setBusy(true)
    try {
      const place = s.prediction.toPlace()
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'id'] })
      token.current = null
      onChange({
        address: place.formattedAddress ?? s.text,
        lat: place.location?.lat() ?? null,
        lng: place.location?.lng() ?? null,
        place_id: place.id,
        status: place.location ? 'ok' : 'needs_review',
      })
    } finally {
      setBusy(false)
    }
  }

  const geocode = async () => {
    if (!text.trim() || text === value.address) return
    setBusy(true)
    try {
      onChange(await api.geocode(text.trim()))
    } catch {
      onChange({ address: text.trim(), lat: null, lng: null, place_id: null, status: 'needs_review' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative">
      <input
        className={inputCls}
        value={text}
        placeholder="输入地址，从建议中选择"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setTimeout(() => suggestions.length === 0 && void geocode(), 200)}
        aria-label="地址"
      />
      {busy && <span className="absolute right-3 top-3 text-xs text-muted">查找中…</span>}
      {suggestions.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border border-line bg-card shadow-lg">
          {suggestions.map((s) => (
            <li key={s.text}>
              <button
                type="button"
                className="block w-full px-3 py-2.5 text-left text-[15px] active:bg-paper"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void pick(s)}
              >
                {s.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
