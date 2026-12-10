
import { useEffect, useMemo, useState } from 'react'
import './App.css'

const KEY = 'smartlocker_v1_data'

const initialDevices = [
  { id: 'SL-001', name: 'Main Locker', location: 'Building A', status: 'Online', total: 12, temperature: 24.2, humidity: 46, uptime: 99.8 },
  { id: 'SL-002', name: 'North Locker', location: 'Building B', status: 'Online', total: 10, temperature: 25.1, humidity: 49, uptime: 98.9 },
  { id: 'SL-003', name: 'South Locker', location: 'Building C', status: 'Offline', total: 8, temperature: 23.6, humidity: 44, uptime: 96.4 }
]

function createCompartments(devices) {
  return devices.flatMap(device =>
    Array.from({ length: device.total }, (_, index) => ({
      id: String(index + 1).padStart(2, '0'),
      deviceId: device.id,
      status: index < Math.floor(device.total * 0.5) ? 'Occupied' : 'Available'
    }))
  )
}

function initialData() {
  return {
    devices: initialDevices,
    compartments: createCompartments(initialDevices),
    logs: [],
    acknowledged: [],
    settings: { usageThreshold: 80, disinfectionDuration: 30 },
    disinfection: {
      running: false,
      startedAt: null,
      deviceId: 'SL-001',
      uv: true,
      mist: true,
      fan: true
    }
  }
}

function loadData() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || initialData()
  } catch {
    return initialData()
  }
}

export default function App() {
  const [data, setData] = useState(loadData)
  const [page, setPage] = useState('Dashboard')
  const [deviceFilter, setDeviceFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [showForm, setShowForm] = useState(false)
  const [toast, setToast] = useState('')
  const [form, setForm] = useState({ id: '', name: '', location: '', total: 10 })

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data))
  }, [data])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(timer)
  }, [toast])

  const log = (message, deviceId = 'SYSTEM') => {
    setData(prev => ({
      ...prev,
      logs: [{
        id: Date.now(),
        time: new Date().toISOString(),
        message,
        deviceId
      }, ...prev.logs]
    }))
  }

  const total = data.compartments.length
  const occupied = data.compartments.filter(c => c.status === 'Occupied').length
  const available = data.compartments.filter(c => c.status === 'Available').length
  const disinfecting = data.compartments.filter(c => c.status === 'Disinfecting').length

  const alerts = useMemo(() => {
    const result = []

    data.devices.forEach(device => {
      if (device.status === 'Offline') {
        result.push({
          id: `offline-${device.id}`,
          title: 'Device Offline',
          message: `${device.name} is offline.`,
          severity: 'Critical',
          deviceId: device.id
        })
      }

      const used = data.compartments.filter(
        c => c.deviceId === device.id && c.status === 'Occupied'
      ).length

      const usage = device.total ? used / device.total * 100 : 0

      if (usage >= data.settings.usageThreshold) {
        result.push({
          id: `usage-${device.id}`,
          title: 'High Compartment Usage',
          message: `${device.name} has reached ${Math.round(usage)}% usage.`,
          severity: 'Warning',
          deviceId: device.id
        })
      }
    })

    return result
  }, [data])

  const addDevice = event => {
    event.preventDefault()

    const id = form.id.trim().toUpperCase()
    const count = Math.max(1, Math.min(100, Number(form.total)))

    if (!id || !form.name.trim() || !form.location.trim()) {
      setToast('Please complete all fields.')
      return
    }

    if (data.devices.some(d => d.id === id)) {
      setToast('Device ID already exists.')
      return
    }

    const device = {
      id,
      name: form.name.trim(),
      location: form.location.trim(),
      status: 'Online',
      total: count,
      temperature: 24,
      humidity: 45,
      uptime: 100
    }

    setData(prev => ({
      ...prev,
      devices: [...prev.devices, device],
      compartments: [
        ...prev.compartments,
        ...Array.from({ length: count }, (_, index) => ({
          id: String(index + 1).padStart(2, '0'),
          deviceId: id,
          status: 'Available'
        }))
      ]
    }))

    log(`Device ${id} added`, id)
    setShowForm(false)
    setForm({ id: '', name: '', location: '', total: 10 })
    setToast('Device added successfully.')
  }

  const deleteDevice = id => {
    if (!window.confirm(`Delete ${id}?`)) return

    setData(prev => ({
      ...prev,
      devices: prev.devices.filter(d => d.id !== id),
      compartments: prev.compartments.filter(c => c.deviceId !== id)
    }))

    log(`Device ${id} deleted`, id)
    setToast('Device deleted.')
  }

  const toggleDevice = device => {
    const next = device.status === 'Online' ? 'Offline' : 'Online'

    setData(prev => ({
      ...prev,
      devices: prev.devices.map(d =>
        d.id === device.id ? { ...d, status: next } : d
      )
    }))

    log(`${device.id} changed to ${next}`, device.id)
  }

  const cycleCompartment = compartment => {
    const next = {
      Available: 'Occupied',
      Occupied: 'Disinfecting',
      Disinfecting: 'Available'
    }[compartment.status]

    setData(prev => ({
      ...prev,
      compartments: prev.compartments.map(c =>
        c.deviceId === compartment.deviceId && c.id === compartment.id
          ? { ...c, status: next }
          : c
      )
    }))

    log(`Compartment ${compartment.id} changed to ${next}`, compartment.deviceId)
  }

  const startDisinfection = () => {
    const device = data.devices.find(d => d.id === data.disinfection.deviceId)

    if (!device || device.status !== 'Online') {
      setToast('The selected device must be online.')
      return
    }

    if (!data.disinfection.uv || !data.disinfection.fan) {
      setToast('Safety check failed.')
      return
    }

    if (data.disinfection.running) return

    setData(prev => ({
      ...prev,
      disinfection: {
        ...prev.disinfection,
        running: true,
        startedAt: Date.now()
      },
      compartments: prev.compartments.map(c =>
        c.deviceId === prev.disinfection.deviceId && c.status === 'Available'
          ? { ...c, status: 'Disinfecting' }
          : c
      )
    }))

    log('Disinfection cycle started', device.id)
    setToast('Disinfection started.')
  }

  const stopDisinfection = () => {
    setData(prev => ({
      ...prev,
      disinfection: {
        ...prev.disinfection,
        running: false,
        startedAt: null
      },
      compartments: prev.compartments.map(c =>
        c.deviceId === prev.disinfection.deviceId && c.status === 'Disinfecting'
          ? { ...c, status: 'Available' }
          : c
      )
    }))

    log('Disinfection cycle stopped')
    setToast('Disinfection stopped.')
  }

  const acknowledge = id => {
    setData(prev => ({
      ...prev,
      acknowledged: [...prev.acknowledged, id]
    }))
  }

  const filteredCompartments = data.compartments.filter(c =>
    (deviceFilter === 'All' || c.deviceId === deviceFilter) &&
    (statusFilter === 'All' || c.status === statusFilter)
  )

  const navItems = [
    'Dashboard',
    'Devices',
    'Compartments',
    'Monitoring',
    'Disinfection',
    'Alerts Center',
    'Activity Logs',
    'Settings'
  ]

  const reset = () => {
    if (!window.confirm('Restore original demo data?')) return
    setData(initialData())
    setPage('Dashboard')
    setToast('Demo data restored.')
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">SL</div>
          <div>
            <strong>SMARTLOCKER</strong>
            <small>MANAGEMENT SYSTEM</small>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <nav>
          {navItems.map(item => (
            <button
              key={item}
              className={`nav-item ${page === item ? 'active' : ''}`}
              onClick={() => setPage(item)}
            >
              <span>{{
                Dashboard: '▦',
                Devices: '▤',
                Compartments: '▥',
                Monitoring: '⌁',
                Disinfection: '◇',
                'Alerts Center': '♧',
                'Activity Logs': '☷',
                Settings: '⚙'
              }[item]}</span>
              {item}
              {item === 'Alerts Center' && alerts.filter(a => !data.acknowledged.includes(a.id)).length > 0 &&
                <b className="nav-badge">{alerts.filter(a => !data.acknowledged.includes(a.id)).length}</b>
              }
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="online-dot"/> System operational
          <small>SMARTLOCKER v1.0</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <span>Workspace / <b>{page}</b></span>
          <span>{new Date().toLocaleDateString()}</span>
        </header>

        <div className="content">

          {page === 'Dashboard' && <>
            <PageTitle title="Dashboard" subtitle="Monitor your locker network at a glance."/>
            <div className="stats">
              <Stat label="Total Devices" value={data.devices.length}/>
              <Stat label="Total Compartments" value={total}/>
              <Stat label="Occupied" value={occupied}/>
              <Stat label="Active Alerts" value={alerts.filter(a => !data.acknowledged.includes(a.id)).length}/>
            </div>

            <section className="panel">
              <PanelTitle>Device Overview</PanelTitle>
              {data.devices.map(device => (
                <div className="device-row" key={device.id}>
                  <div><b>{device.name}</b><small>{device.id} · {device.location}</small></div>
                  <Status status={device.status}/>
                  <button className="small-button" onClick={() => setPage('Devices')}>Manage</button>
                </div>
              ))}
            </section>

            <section className="panel">
              <PanelTitle>Compartment Overview</PanelTitle>
              <div className="stats">
                <Stat label="Available" value={available}/>
                <Stat label="Occupied" value={occupied}/>
                <Stat label="Disinfecting" value={disinfecting}/>
              </div>
            </section>

            <section className="panel">
              <PanelTitle>Recent Activity</PanelTitle>
              <LogList logs={data.logs.slice(0, 5)}/>
            </section>
          </>}

          {page === 'Devices' && <>
            <PageTitle title="Devices" subtitle="Manage all registered locker units."/>
            <button className="primary-button" onClick={() => setShowForm(true)}>＋ Add Device</button>
            <div className="device-grid">
              {data.devices.map(device => (
                <section className="panel" key={device.id}>
                  <Status status={device.status}/>
                  <h3>{device.name}</h3>
                  <p>{device.id} · {device.location}</p>
                  <p>{device.total} compartments</p>
                  <p>Uptime: {device.uptime}%</p>
                  <button className="secondary-button" onClick={() => toggleDevice(device)}>
                    Set {device.status === 'Online' ? 'Offline' : 'Online'}
                  </button>
                  <button className="danger-button" onClick={() => deleteDevice(device.id)}>Delete</button>
                </section>
              ))}
            </div>
          </>}

          {page === 'Compartments' && <>
            <PageTitle title="Compartments" subtitle="Manage individual locker compartments."/>
            <div className="filter-bar">
              <label>Device
                <select value={deviceFilter} onChange={e => setDeviceFilter(e.target.value)}>
                  <option>All</option>
                  {data.devices.map(d => <option key={d.id}>{d.id}</option>)}
                </select>
              </label>
              <label>Status
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                  {['All', 'Available', 'Occupied', 'Disinfecting'].map(s => <option key={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <div className="compartment-grid">
              {filteredCompartments.map(c => (
                <button key={`${c.deviceId}-${c.id}`} className={`compartment ${c.status.toLowerCase()}`} onClick={() => cycleCompartment(c)}>
                  <b>{c.id}</b><small>{c.deviceId}</small><span>{c.status}</span>
                </button>
              ))}
            </div>
            <p className="hint">Click a compartment to cycle: Available → Occupied → Disinfecting → Available.</p>
          </>}

          {page === 'Monitoring' && <>
            <PageTitle title="Monitoring" subtitle="Simulated telemetry from your locker network."/>
            <div className="device-grid">
              {data.devices.map(d => (
                <section className="panel" key={d.id}>
                  <h3>{d.name}</h3><Status status={d.status}/>
                  <div className="metric-grid">
                    <Stat label="Temperature" value={`${d.temperature}°C`}/>
                    <Stat label="Humidity" value={`${d.humidity}%`}/>
                    <Stat label="Uptime" value={`${d.uptime}%`}/>
                    <Stat label="Usage" value={`${Math.round(data.compartments.filter(c => c.deviceId === d.id && c.status === 'Occupied').length / d.total * 100)}%`}/>
                  </div>
                </section>
              ))}
            </div>
            <p className="hint">These are prototype values, not live hardware readings.</p>
          </>}

          {page === 'Disinfection' && <>
            <PageTitle title="Disinfection" subtitle="Control the simulated disinfection process."/>
            <section className="panel">
              <label>Target Device
                <select value={data.disinfection.deviceId} disabled={data.disinfection.running} onChange={e => setData(p => ({...p, disinfection: {...p.disinfection, deviceId: e.target.value}}))}>
                  {data.devices.map(d => <option key={d.id} value={d.id}>{d.id} — {d.name} ({d.status})</option>)}
                </select>
              </label>
              <Toggle label="UV-C Lamp" checked={data.disinfection.uv} onChange={v => setData(p => ({...p, disinfection: {...p.disinfection, uv: v}}))}/>
              <Toggle label="Mist / Spray Module" checked={data.disinfection.mist} onChange={v => setData(p => ({...p, disinfection: {...p.disinfection, mist: v}}))}/>
              <Toggle label="Ventilation Fan" checked={data.disinfection.fan} onChange={v => setData(p => ({...p, disinfection: {...p.disinfection, fan: v}}))}/>
              {data.disinfection.running
                ? <button className="danger-button" onClick={stopDisinfection}>Stop Disinfection</button>
                : <button className="primary-button" onClick={startDisinfection}>Start Disinfection</button>}
              <p className="hint">Prototype simulation only. UV-C requires physical shielding, interlocks, and independent safety validation.</p>
            </section>
          </>}

          {page === 'Alerts Center' && <>
            <PageTitle title="Alerts Center" subtitle="Review and acknowledge system alerts."/>
            {alerts.length === 0
              ? <section className="panel empty">✓<h3>All clear</h3><p>No active alerts.</p></section>
              : alerts.map(a => (
                <section className="panel alert-row" key={a.id}>
                  <div><b>{a.title}</b><p>{a.message}</p><Status status={a.severity === 'Critical' ? 'Offline' : 'Online'}/></div>
                  {data.acknowledged.includes(a.id)
                    ? <span className="acknowledged">Acknowledged</span>
                    : <button className="secondary-button" onClick={() => acknowledge(a.id)}>Acknowledge</button>}
                </section>
              ))}
          </>}

          {page === 'Activity Logs' && <>
            <PageTitle title="Activity Logs" subtitle="Review system operation history."/>
            <section className="panel"><LogList logs={data.logs}/></section>
          </>}

          {page === 'Settings' && <>
            <PageTitle title="Settings" subtitle="Configure system thresholds and data."/>
            <section className="panel">
              <label>High Usage Alert Threshold: {data.settings.usageThreshold}%
                <input type="range" min="50" max="100" step="5" value={data.settings.usageThreshold} onChange={e => setData(p => ({...p, settings: {...p.settings, usageThreshold: Number(e.target.value)}}))}/>
              </label>
              <label>Disinfection Duration: {data.settings.disinfectionDuration} minutes
                <input type="range" min="1" max="90" value={data.settings.disinfectionDuration} onChange={e => setData(p => ({...p, settings: {...p.settings, disinfectionDuration: Number(e.target.value)}}))}/>
              </label>
              <button className="danger-button" onClick={reset}>Restore Demo Data</button>
            </section>
          </>}

        </div>

        <footer>SMARTLOCKER · Prototype Management Console · v1.0</footer>
      </main>

      {showForm && <div className="modal-backdrop">
        <form className="modal" onSubmit={addDevice}>
          <h2>Add New Device</h2>
          {['id', 'name', 'location', 'total'].map(field => (
            <label key={field}>{{
              id: 'Device ID',
              name: 'Device Name',
              location: 'Location',
              total: 'Total Compartments'
            }[field]}
              <input
                required
                type={field === 'total' ? 'number' : 'text'}
                min={field === 'total' ? 1 : undefined}
                max={field === 'total' ? 100 : undefined}
                value={form[field]}
                onChange={e => setForm(p => ({...p, [field]: e.target.value}))}
              />
            </label>
          ))}
          <button className="primary-button" type="submit">Create Device</button>
          <button className="secondary-button" type="button" onClick={() => setShowForm(false)}>Cancel</button>
        </form>
      </div>}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function PageTitle({ title, subtitle }) {
  return <div className="page-title"><h1>{title}</h1><p>{subtitle}</p></div>
}
function PanelTitle({ children }) {
  return <h2 className="panel-title">{children}</h2>
}
function Stat({ label, value }) {
  return <div className="stat"><span>{label}</span><b>{value}</b></div>
}
function Status({ status }) {
  return <span className={`status ${status.toLowerCase()}`}>{status}</span>
}
function Toggle({ label, checked, onChange }) {
  return <div className="toggle-row"><b>{label}</b><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)}/></div>
}
function LogList({ logs }) {
  return logs.length === 0
    ? <p className="hint">No activity recorded yet.</p>
    : logs.map(item => (
      <div className="log-row" key={item.id}>
        <div><b>{item.message}</b><small>{item.deviceId}</small></div>
        <time>{new Date(item.time).toLocaleString()}</time>
      </div>
    ))
}
