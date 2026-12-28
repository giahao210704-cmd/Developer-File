import { useQuery } from '@tanstack/react-query'
import { Bot, RotateCw, Download } from 'lucide-react'
import { z } from 'zod'
import { locale, tr } from './locale'
import { Window, Icon } from './ui'
import { saveFile } from './schema'
const frame = z.object({
  demo: z.boolean(),
  timestamp: z.number().int(),
  units: z
    .array(
      z.object({
        id: z.string(),
        zone: z.string(),
        battery: z.number().int().min(0).max(100),
        state: z.enum(['Ready', 'Charging', 'Inspection', 'Offline']),
      }),
    )
    .max(64),
})
export function Robotics() {
  const online = location.protocol.startsWith('http')
  const { data, isError, refetch, isFetching } = useQuery<z.infer<typeof frame>>({
    queryKey: ['robotics'],
    gcTime: 0,
    retry: false,
    enabled: online,
    refetchInterval: (query) => (query.state.data?.demo === false ? 15000 : false),
    queryFn: async ({ signal }) => {
      const res = await fetch('/api/fusion/applications?robotics=1', { signal, cache: 'no-store' })
      if (!res.ok) throw Error()
      return frame.parse(await res.json())
    },
  })
  const stale = data && !data.demo && Date.now() - data.timestamp * 1000 > 60000
  return (
    <Window title="Robotics" wide>
      <div className="row">
        <span>{tr(data?.demo ? 'Example fleet · Read only' : 'Read only')}</span>
        <Icon name="Refresh" i={RotateCw} disabled={!online || isFetching} on={() => void refetch()} />
      </div>
      {!online || isError ? (
        <p role="alert">{tr('Telemetry unavailable')}</p>
      ) : !data ? (
        <div className="skeleton" />
      ) : (
        <>
          {stale && <p role="alert">{tr('Last signal over a minute ago')}</p>}
          {!data.units.length && <p>{tr('No devices')}</p>}
          {data.units.map((unit) => (
            <div className="robotRow" key={unit.id}>
              <Bot />
              <strong>
                {unit.id}
                <small>
                  {tr('Zone')} {unit.zone}
                </small>
              </strong>
              <span>
                <progress max="100" value={unit.battery} aria-label={tr('Battery')} />
                {unit.battery}%
              </span>
              <span
                className={
                  'badge ' +
                  (stale || unit.state === 'Offline'
                    ? ''
                    : unit.state === 'Ready'
                      ? 'success'
                      : 'warning')
                }
              >
                {tr(stale ? 'Offline' : unit.state)}
              </span>
            </div>
          ))}
          <div className="row">
            <small>
              {new Date(data.timestamp * 1000).toLocaleString(locale(), {
                timeZone: 'Asia/Ho_Chi_Minh',
              })}{' '}
              ICT
            </small>
            <button
              className="btn"
              onClick={() =>
                saveFile('fleet-' + data.timestamp + '.json', JSON.stringify(data, null, 2))
              }
            >
              <Download />
              {tr('Export JSON')}
            </button>
          </div>
        </>
      )}
    </Window>
  )
}
