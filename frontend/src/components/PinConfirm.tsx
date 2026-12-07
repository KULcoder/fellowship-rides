import { Map, Marker } from '@vis.gl/react-google-maps'
import type { Location } from '../api/types'

const CHURCH = { lat: 32.8345, lng: -117.1677 }

/** Small map to drag a pin to the exact pickup spot; marks the location as confirmed. */
export default function PinConfirm({ value, onChange }: { value: Location; onChange: (loc: Location) => void }) {
  const pos = value.lat != null && value.lng != null ? { lat: value.lat, lng: value.lng } : CHURCH
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <div className="h-56">
        <Map defaultCenter={pos} defaultZoom={15} gestureHandling="greedy" disableDefaultUI clickableIcons={false}>
          <Marker
            position={pos}
            draggable
            onDragEnd={(e) => {
              const ll = e.latLng
              if (ll) onChange({ ...value, lat: ll.lat(), lng: ll.lng(), status: 'ok' })
            }}
          />
        </Map>
      </div>
      <p className="px-3 py-2 text-xs text-muted">拖动图钉到上车地点，松手即确认。</p>
    </div>
  )
}
