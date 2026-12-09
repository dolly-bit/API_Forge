import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowDownRight, ArrowUpRight, ArrowUpRightFromSquare, Bell, Boxes, Braces,
  Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Command, Copy, CreditCard,
  Database, Ellipsis, ExternalLink, Eye, EyeOff, FileCode2, Gauge, Globe2, KeyRound,
  LayoutDashboard, LifeBuoy, LogOut, Menu, Plus, Radio, Search, Send, Settings2,
  ShieldCheck, Sparkles, Terminal, Trash2, TrendingUp, Webhook, X, Zap
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts'
import {
  ApiError, ApiKey, ApiRoute, Application, AuthUser, formatDate, formatNumber,
  formatTime, request, Usage, UsageEvent, Upstream
} from './lib/api'

type Page = 'overview' | 'applications' | 'keys' | 'gateway' | 'usage' | 'playground'
type AuthMode = 'login' | 'register'
type Notice = { type: 'success' | 'error'; message: string }

const navItems: { id: Page; label: string; icon: typeof LayoutDashboard; group: string }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'WORKSPACE' },
  { id: 'applications', label: 'Applications', icon: Boxes, group: 'WORKSPACE' },
  { id: 'keys', label: 'API keys', icon: KeyRound, group: 'WORKSPACE' },
  { id: 'gateway', label: 'Gateway', icon: Globe2, group: 'PLATFORM' },
  { id: 'usage', label: 'Usage & analytics', icon: Activity, group: 'PLATFORM' },
  { id: 'playground', label: 'API playground', icon: Terminal, group: 'PLATFORM' }
]

const methodColors: Record<string, string> = {
  GET: 'method-get', POST: 'method-post', PUT: 'method-put', PATCH: 'method-patch', DELETE: 'method-delete'
}

function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('apiforge_token'))
  const [user, setUser] = useState<AuthUser | null>(() => {
    try { return JSON.parse(localStorage.getItem('apiforge_user') || 'null') as AuthUser | null } catch { return null }
  })
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [page, setPage] = useState<Page>('overview')
  const [applications, setApplications] = useState<Application[]>([])
  const [selectedAppId, setSelectedAppId] = useState('')
  const [usage, setUsage] = useState<Usage | null>(null)
  const [events, setEvents] = useState<UsageEvent[]>([])
  const [keys, setKeys] = useState<ApiKey[]>([])
  const [upstreams, setUpstreams] = useState<Upstream[]>([])
  const [routes, setRoutes] = useState<ApiRoute[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [loading, setLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [modal, setModal] = useState<'application' | 'key' | 'upstream' | 'route' | null>(null)
  const [newSecret, setNewSecret] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [authForm, setAuthForm] = useState({ email: '', password: '', displayName: '' })
  const [appForm, setAppForm] = useState({ name: '', description: '' })
  const [keyForm, setKeyForm] = useState({ name: '', expiresAt: '' })
  const [upstreamForm, setUpstreamForm] = useState({ name: '', baseUrl: '' })
  const [routeForm, setRouteForm] = useState({ upstreamId: '', routeKey: '', httpMethod: 'GET', upstreamPathPrefix: '' })
  const [playground, setPlayground] = useState({ key: '', routeKey: '', method: 'GET', path: '', body: '' })
  const [playResult, setPlayResult] = useState<{ status: number; duration: number; body: string; headers: [string, string][] } | null>(null)

  const selectedApp = applications.find(app => app.id === selectedAppId) || null
  const notify = (type: Notice['type'], message: string) => {
    setNotice({ type, message })
    window.setTimeout(() => setNotice(null), 4200)
  }

  const loadApplications = useCallback(async (activeToken: string) => {
    const rows = await request<Application[]>('/api/v1/applications', {}, activeToken)
    setApplications(rows)
    setSelectedAppId(current => rows.some(row => row.id === current) ? current : rows[0]?.id || '')
  }, [])

  const loadWorkspace = useCallback(async (activeToken: string, appId: string) => {
    if (!appId) { setUsage(null); setEvents([]); setKeys([]); setUpstreams([]); setRoutes([]); return }
    const [summary, eventPage, keyRows, upstreamRows] = await Promise.all([
      request<Usage>(`/api/v1/applications/${appId}/usage`, {}, activeToken),
      request<{ content: UsageEvent[] }>(`/api/v1/applications/${appId}/usage/events?page=0&size=50`, {}, activeToken),
      request<ApiKey[]>(`/api/v1/applications/${appId}/keys`, {}, activeToken),
      request<Upstream[]>(`/api/v1/applications/${appId}/upstreams`, {}, activeToken)
    ])
    setUsage(summary); setEvents(eventPage.content || []); setKeys(keyRows); setUpstreams(upstreamRows)
    const routeRows = await Promise.all(upstreamRows.map(upstream =>
      request<ApiRoute[]>(`/api/v1/applications/${appId}/upstreams/${upstream.id}/routes`, {}, activeToken)
        .catch(() => [] as ApiRoute[])
    ))
    setRoutes(routeRows.flat())
  }, [])

  const refresh = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      await loadApplications(token)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        localStorage.removeItem('apiforge_token'); localStorage.removeItem('apiforge_user')
        setToken(null); setUser(null)
      } else notify('error', error instanceof Error ? error.message : 'Could not load workspace')
    } finally { setLoading(false) }
  }, [token, loadApplications])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (token && selectedAppId) {
      void loadWorkspace(token, selectedAppId).catch(error =>
        notify('error', error instanceof Error ? error.message : 'Could not load application data'))
    }
  }, [token, selectedAppId, loadWorkspace])

  const authenticate = async (event: React.FormEvent) => {
    event.preventDefault(); setLoading(true)
    try {
      const endpoint = authMode === 'login' ? '/api/v1/auth/login' : '/api/v1/auth/register'
      const payload = authMode === 'login'
        ? { email: authForm.email, password: authForm.password }
        : { email: authForm.email, password: authForm.password, displayName: authForm.displayName }
      const result = await request<{ accessToken: string; user: AuthUser }>(endpoint, { method: 'POST', body: JSON.stringify(payload) })
      localStorage.setItem('apiforge_token', result.accessToken)
      localStorage.setItem('apiforge_user', JSON.stringify(result.user))
      setToken(result.accessToken); setUser(result.user); notify('success', `Welcome ${result.user.displayName || result.user.email}`)
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Authentication failed') }
    finally { setLoading(false) }
  }

  const logout = () => {
    localStorage.removeItem('apiforge_token'); localStorage.removeItem('apiforge_user')
    setToken(null); setUser(null); setApplications([]); setSelectedAppId(''); setPage('overview')
  }

  const createApplication = async (event: React.FormEvent) => {
    event.preventDefault(); if (!token) return
    try {
      await request('/api/v1/applications', { method: 'POST', body: JSON.stringify(appForm) }, token)
      setModal(null); setAppForm({ name: '', description: '' }); await loadApplications(token)
      notify('success', 'Application created')
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Could not create application') }
  }

  const createKey = async (event: React.FormEvent) => {
    event.preventDefault(); if (!token || !selectedAppId) return
    try {
      const result = await request<{ apiKey: string }>(`/api/v1/applications/${selectedAppId}/keys`, {
        method: 'POST', body: JSON.stringify({ name: keyForm.name, expiresAt: keyForm.expiresAt ? new Date(keyForm.expiresAt).toISOString() : null })
      }, token)
      setNewSecret(result.apiKey); setModal(null); setKeyForm({ name: '', expiresAt: '' })
      await loadWorkspace(token, selectedAppId); setShowSecret(true)
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Could not create key') }
  }

  const revokeKey = async (keyId: string) => {
    if (!token || !selectedAppId || !window.confirm('Revoke this key? Requests using it will stop working immediately.')) return
    try {
      await request(`/api/v1/applications/${selectedAppId}/keys/${keyId}`, { method: 'DELETE' }, token)
      await loadWorkspace(token, selectedAppId); notify('success', 'API key revoked')
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Could not revoke key') }
  }

  const createUpstream = async (event: React.FormEvent) => {
    event.preventDefault(); if (!token || !selectedAppId) return
    try {
      await request(`/api/v1/applications/${selectedAppId}/upstreams`, { method: 'POST', body: JSON.stringify(upstreamForm) }, token)
      setModal(null); setUpstreamForm({ name: '', baseUrl: '' }); await loadWorkspace(token, selectedAppId); notify('success', 'Upstream added')
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Could not add upstream') }
  }

  const createRoute = async (event: React.FormEvent) => {
    event.preventDefault(); if (!token || !selectedAppId || !routeForm.upstreamId) return
    try {
      await request(`/api/v1/applications/${selectedAppId}/upstreams/${routeForm.upstreamId}/routes`, {
        method: 'POST', body: JSON.stringify({ ...routeForm, routeKey: routeForm.routeKey.toLowerCase() })
      }, token)
      setModal(null); setRouteForm({ upstreamId: '', routeKey: '', httpMethod: 'GET', upstreamPathPrefix: '' })
      await loadWorkspace(token, selectedAppId); notify('success', 'Gateway route created')
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Could not create route') }
  }

  const updateStatus = async (kind: 'upstream' | 'route', id: string, current: string, upstreamId?: string) => {
    if (!token || !selectedAppId) return
    const status = current === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
    const path = kind === 'upstream'
      ? `/api/v1/applications/${selectedAppId}/upstreams/${id}/status`
      : `/api/v1/applications/${selectedAppId}/upstreams/${upstreamId}/routes/${id}/status`
    try {
      await request(path, { method: 'PATCH', body: JSON.stringify({ status }) }, token)
      await loadWorkspace(token, selectedAppId); notify('success', `${kind === 'route' ? 'Route' : 'Upstream'} ${status.toLowerCase()}`)
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Status update failed') }
  }

  const runPlayground = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!playground.key.trim() || !playground.routeKey.trim()) return notify('error', 'An API key and route key are required')
    const started = performance.now()
    try {
      const headers = new Headers({ 'X-API-Key': playground.key })
      if (playground.body.trim()) headers.set('Content-Type', 'application/json')
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL || ''}/gateway/${encodeURIComponent(playground.routeKey)}${playground.path.startsWith('/') ? playground.path : playground.path ? `/${playground.path}` : ''}`, {
        method: playground.method, headers,
        ...(playground.method !== 'GET' && playground.method !== 'HEAD' && playground.body.trim() ? { body: playground.body } : {})
      })
      const body = await response.text()
      setPlayResult({ status: response.status, duration: Math.round(performance.now() - started), body, headers: Array.from(response.headers.entries()).filter(([name]) => /ratelimit|quota|retry-after/i.test(name)) })
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Request failed') }
  }

  const chartData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(); date.setDate(date.getDate() - (6 - index)); date.setHours(0, 0, 0, 0)
      return { day: date.toLocaleDateString('en', { weekday: 'short' }), date: date.toDateString(), requests: 0 }
    })
    events.forEach(event => {
      const day = days.find(item => item.date === new Date(event.requestedAt).toDateString())
      if (day) day.requests += 1
    })
    return days
  }, [events])

  const successRate = events.length ? Math.round(events.filter(event => event.responseStatus && event.responseStatus < 400).length / events.length * 100) : null
  const avgLatency = events.filter(event => typeof event.durationMs === 'number')
  const latency = avgLatency.length ? Math.round(avgLatency.reduce((sum, event) => sum + (event.durationMs || 0), 0) / avgLatency.length) : null

  if (!token) return <AuthScreen mode={authMode} setMode={setAuthMode} form={authForm} setForm={setAuthForm} onSubmit={authenticate} loading={loading} notice={notice} />

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup"><div className="brand-mark"><Command size={19} strokeWidth={2.4} /></div><span>api<span className="brand-light">forge</span></span><span className="brand-version">CONSOLE</span></div>
        <div className="workspace-switch"><div className="workspace-avatar">A</div><div className="workspace-copy"><strong>Personal workspace</strong><span>Free workspace</span></div><ChevronDown size={15} /></div>
        <nav className="side-nav">
          {(['WORKSPACE', 'PLATFORM'] as const).map(group => <div className="nav-group" key={group}><div className="nav-label">{group}</div>
            {navItems.filter(item => item.group === group).map(item => {
              const Icon = item.icon
              return <button className={`nav-link ${page === item.id ? 'active' : ''}`} key={item.id} onClick={() => { setPage(item.id); setSidebarOpen(false) }}><Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.id === 'playground' && <span className="nav-new">TRY</span>}</button>
            })}
          </div>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="plan-card"><div className="plan-icon"><Zap size={15} /></div><div><strong>Free plan</strong><span>{usage ? `${formatNumber(usage.remaining)} requests left` : 'Usage overview'}</span></div><ArrowUpRight size={14} /></div>
          <button className="nav-link muted"><LifeBuoy size={17} /><span>Help & support</span><ArrowUpRightFromSquare size={13} /></button>
          <div className="profile-row"><div className="profile-avatar">{(user?.displayName || user?.email || 'D').slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{user?.displayName || 'Developer'}</strong><span>{user?.email}</span></div><button className="icon-button" title="Sign out" onClick={logout}><LogOut size={16} /></button></div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setSidebarOpen(!sidebarOpen)}><Menu size={19} /></button>
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{navItems.find(item => item.id === page)?.label}</strong></div>
          <div className="topbar-actions">
            <div className="env-pill"><span className="live-dot" /> DEVELOPMENT</div>
            <button className="icon-button" title="Help"><CircleHelp size={18} /></button>
            <button className="icon-button" title="Notifications"><Bell size={18} /></button>
            <div className="topbar-divider" />
            <button className="top-avatar">{(user?.displayName || user?.email || 'D').slice(0, 1).toUpperCase()}</button>
          </div>
        </header>

        <div className="content-wrap">
          {page === 'overview' && <OverviewPage user={user} app={selectedApp} applications={applications} usage={usage} events={events} chartData={chartData} successRate={successRate} latency={latency} onNewApp={() => setModal('application')} onNavigate={setPage} loading={loading} />}
          {page === 'applications' && <ApplicationsPage applications={applications} selectedId={selectedAppId} onSelect={setSelectedAppId} onCreate={() => setModal('application')} />}
          {page === 'keys' && <KeysPage keys={keys} onCreate={() => setModal('key')} onRevoke={revokeKey} newSecret={newSecret} showSecret={showSecret} setShowSecret={setShowSecret} onDismissSecret={() => setNewSecret('')} />}
          {page === 'gateway' && <GatewayPage upstreams={upstreams} routes={routes} onAddUpstream={() => setModal('upstream')} onAddRoute={() => setModal('route')} onToggle={updateStatus} />}
          {page === 'usage' && <UsagePage usage={usage} events={events} chartData={chartData} successRate={successRate} latency={latency} />}
          {page === 'playground' && <PlaygroundPage state={playground} setState={setPlayground} result={playResult} onSubmit={runPlayground} />}
          <footer className="app-footer"><span>APIForge <span className="footer-dot">·</span> Developer infrastructure, made observable.</span><span><span className="live-dot" /> All systems operational <span className="footer-dot">·</span> v0.2.0</span></footer>
        </div>
      </main>

      {modal && <Modal title={{ application: 'Create application', key: 'Generate API key', upstream: 'Add upstream service', route: 'Create gateway route' }[modal]} onClose={() => setModal(null)}>
        {modal === 'application' && <form className="form-stack" onSubmit={createApplication}><Field label="Application name"><input autoFocus required minLength={2} maxLength={120} placeholder="e.g. Customer portal" value={appForm.name} onChange={e => setAppForm({ ...appForm, name: e.target.value })} /></Field><Field label="Description" optional><textarea rows={3} maxLength={500} placeholder="What will this application power?" value={appForm.description} onChange={e => setAppForm({ ...appForm, description: e.target.value })} /></Field><ModalActions onCancel={() => setModal(null)} submit="Create application" /></form>}
        {modal === 'key' && <form className="form-stack" onSubmit={createKey}><Field label="Key name"><input autoFocus required minLength={2} maxLength={120} placeholder="e.g. Production server" value={keyForm.name} onChange={e => setKeyForm({ ...keyForm, name: e.target.value })} /></Field><Field label="Expiration" optional><input type="datetime-local" value={keyForm.expiresAt} onChange={e => setKeyForm({ ...keyForm, expiresAt: e.target.value })} /></Field><p className="form-hint"><ShieldCheck size={14} /> Your secret is shown once. APIForge stores only its SHA-256 hash.</p><ModalActions onCancel={() => setModal(null)} submit="Generate key" /></form>}
        {modal === 'upstream' && <form className="form-stack" onSubmit={createUpstream}><Field label="Service name"><input autoFocus required minLength={2} placeholder="e.g. Public catalog API" value={upstreamForm.name} onChange={e => setUpstreamForm({ ...upstreamForm, name: e.target.value })} /></Field><Field label="Base URL"><input required type="url" placeholder="https://api.example.com" value={upstreamForm.baseUrl} onChange={e => setUpstreamForm({ ...upstreamForm, baseUrl: e.target.value })} /></Field><p className="form-hint"><ShieldCheck size={14} /> HTTPS destinations must also be included in the server allowlist.</p><ModalActions onCancel={() => setModal(null)} submit="Add upstream" /></form>}
        {modal === 'route' && <form className="form-stack" onSubmit={createRoute}><Field label="Upstream service"><select required value={routeForm.upstreamId} onChange={e => setRouteForm({ ...routeForm, upstreamId: e.target.value })}><option value="">Choose an upstream</option>{upstreams.filter(row => row.status === 'ACTIVE').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field><div className="form-grid"><Field label="Route key"><input required pattern="[A-Za-z][A-Za-z0-9-]{1,62}" placeholder="catalog" value={routeForm.routeKey} onChange={e => setRouteForm({ ...routeForm, routeKey: e.target.value })} /></Field><Field label="HTTP method"><select value={routeForm.httpMethod} onChange={e => setRouteForm({ ...routeForm, httpMethod: e.target.value })}>{['GET','POST','PUT','PATCH','DELETE','OPTIONS','HEAD'].map(method => <option key={method}>{method}</option>)}</select></Field></div><Field label="Upstream path prefix" optional><input placeholder="/v1/items" value={routeForm.upstreamPathPrefix} onChange={e => setRouteForm({ ...routeForm, upstreamPathPrefix: e.target.value })} /></Field><ModalActions onCancel={() => setModal(null)} submit="Create route" /></form>}
      </Modal>}

      {newSecret && <div className="secret-overlay"><div className="secret-dialog"><div className="success-orb"><Check size={22} /></div><button className="modal-close" onClick={() => setNewSecret('')}><X size={18} /></button><span className="eyebrow">KEY GENERATED</span><h2>Copy your API key</h2><p>This is the only time the full secret will be visible. Store it somewhere secure.</p><div className="secret-value"><code>{showSecret ? newSecret : `${newSecret.slice(0, 12)}••••••••••••••••••••••••`}</code><button className="icon-button" onClick={() => setShowSecret(!showSecret)}>{showSecret ? <EyeOff size={16} /> : <Eye size={16} />}</button><button className="icon-button" onClick={() => { void navigator.clipboard.writeText(newSecret); notify('success', 'API key copied') }}><Copy size={16} /></button></div><button className="button button-primary button-full" onClick={() => setNewSecret('')}>I've saved my key <Check size={15} /></button></div></div>}

      {notice && <div className={`toast toast-${notice.type}`}><span className="toast-icon">{notice.type === 'success' ? <Check size={15} /> : <X size={15} />}</span>{notice.message}<button onClick={() => setNotice(null)}><X size={14} /></button></div>}
      {sidebarOpen && <button className="mobile-scrim" onClick={() => setSidebarOpen(false)} aria-label="Close menu" />}
    </div>
  )
}

function AuthScreen({ mode, setMode, form, setForm, onSubmit, loading, notice }: {
  mode: AuthMode; setMode: (mode: AuthMode) => void; form: { email: string; password: string; displayName: string };
  setForm: (form: { email: string; password: string; displayName: string }) => void;
  onSubmit: (event: React.FormEvent) => void; loading: boolean; notice: Notice | null
}) {
  return <div className="auth-shell">
    <div className="auth-brand"><div className="brand-mark"><Command size={19} /></div><span>api<span className="brand-light">forge</span></span></div>
    <div className="auth-layout">
      <section className="auth-story"><div className="story-kicker"><span className="live-dot" /> THE API CONTROL PLANE</div><h1>Build on your APIs.<br /><span>Not around them.</span></h1><p>One place to manage access, route traffic, enforce limits, and understand every request.</p><div className="story-metrics"><div><strong>01</strong><span>Secure access</span></div><div><strong>02</strong><span>Traffic control</span></div><div><strong>03</strong><span>Usage intelligence</span></div></div><div className="story-code"><div className="code-top"><span /><span /><span /><label>REQUEST · 200 OK</label></div><pre><span className="code-muted">curl</span> https://api.forge.dev/gateway/catalog \<br />  -H <span className="code-green">"X-API-Key: af_live_..."</span><br /><span className="code-comment"># rate limits. quotas. visibility.</span></pre></div></section>
      <section className="auth-card"><div className="auth-card-head"><span className="eyebrow">{mode === 'login' ? 'WELCOME BACK' : 'GET STARTED'}</span><h2>{mode === 'login' ? 'Sign in to APIForge' : 'Create your workspace'}</h2><p>{mode === 'login' ? 'Pick up where you left off.' : 'Your API operations, in one place.'}</p></div>
        <form className="form-stack" onSubmit={onSubmit}>
          {mode === 'register' && <Field label="Your name"><input required minLength={2} placeholder="Alex Morgan" value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })} /></Field>}
          <Field label="Email address"><input required type="email" autoComplete="email" placeholder="you@company.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password"><input required type="password" minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></Field>
          <button className="button button-primary button-full" disabled={loading}>{loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'} <ArrowUpRight size={16} /></button>
        </form>
        <div className="auth-switch">{mode === 'login' ? "Don't have an account?" : 'Already have an account?'} <button onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create one' : 'Sign in'}</button></div>
        <div className="auth-foot"><ShieldCheck size={14} /> Secured with stateless JWT authentication</div>
      </section>
    </div>
    <div className="auth-bottom"><span>© 2026 APIForge</span><span>Developer infrastructure, made observable.</span><span>Built for builders <Sparkles size={13} /></span></div>
    {notice && <div className={`toast toast-${notice.type}`}>{notice.message}</div>}
  </div>
}

function OverviewPage({ user, app, applications, usage, events, chartData, successRate, latency, onNewApp, onNavigate, loading }: {
  user: AuthUser | null; app: Application | null; applications: Application[]; usage: Usage | null; events: UsageEvent[];
  chartData: { day: string; requests: number }[]; successRate: number | null; latency: number | null;
  onNewApp: () => void; onNavigate: (page: Page) => void; loading: boolean
}) {
  const total = usage?.consumed || 0
  const percent = usage && usage.limit ? Math.min(100, Math.round(usage.consumed / usage.limit * 100)) : 0
  return <div className="page-stack">
    <div className="page-heading"><div><div className="eyebrow">YOUR CONTROL CENTER</div><h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, {(user?.displayName || 'developer').split(' ')[0]}<span className="heading-period">.</span></h1><p>Here's what's happening across your API workspace.</p></div><button className="button button-primary" onClick={onNewApp}><Plus size={16} /> New application</button></div>
    {!app && <div className="empty-state large-empty"><div className="empty-icon"><Boxes size={22} /></div><h3>Your workspace is ready</h3><p>Create your first application to start managing API keys, routes, quotas and traffic.</p><button className="button button-primary" onClick={onNewApp}><Plus size={16} /> Create your first application</button></div>}
    {app && <>
      <div className="context-strip"><div className="context-app"><span className="app-glyph"><Boxes size={15} /></span><div><span>ACTIVE APPLICATION</span><strong>{app.name}</strong></div><span className="status-chip status-active">● {app.status}</span></div><span className="context-id">ID <code>{app.id.slice(0, 8)}…</code></span></div>
      <div className="stats-grid">
        <StatCard label="Requests this month" value={formatNumber(total)} detail={`of ${formatNumber(usage?.limit || 0)} monthly quota`} icon={Activity} trend={usage ? `${percent}% used` : 'No usage yet'} />
        <StatCard label="Successful responses" value={successRate === null ? '—' : `${successRate}%`} detail="Based on latest 50 events" icon={ShieldCheck} trend={successRate === null ? 'Awaiting traffic' : successRate >= 95 ? 'Healthy' : 'Needs attention'} />
        <StatCard label="Average latency" value={latency === null ? '—' : `${latency} ms`} detail="Completed requests only" icon={Gauge} trend="Observed at gateway" />
        <StatCard label="Active applications" value={String(applications.filter(row => row.status === 'ACTIVE').length)} detail={`${applications.length} total in workspace`} icon={Boxes} trend="Workspace scope" />
      </div>
      <div className="overview-grid">
        <section className="panel chart-panel"><div className="panel-heading"><div><h3>Request activity</h3><p>Requests captured over the last 7 days</p></div><span className="range-select">LAST 7 DAYS <ChevronDown size={13} /></span></div>
          <div className="chart-legend"><span className="legend-dot" /> Gateway requests</div>
          <div className="chart-area">{events.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}><defs><linearGradient id="requestsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4263eb" stopOpacity={0.18} /><stop offset="95%" stopColor="#4263eb" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#9299a6', fontSize: 11 }} dy={10} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#9299a6', fontSize: 11 }} /><Tooltip contentStyle={{ border: '1px solid #e8ebf0', borderRadius: 10, boxShadow: '0 8px 24px #18213b12', fontSize: 12 }} /><Area type="monotone" dataKey="requests" stroke="#4263eb" strokeWidth={2.2} fill="url(#requestsFill)" activeDot={{ r: 4, strokeWidth: 0 }} /></AreaChart></ResponsiveContainer> : <div className="chart-empty"><div className="chart-empty-icon"><TrendingUp size={19} /></div><strong>No request activity yet</strong><span>Send a request through your API playground to see traffic here.</span><button className="text-button" onClick={() => onNavigate('playground')}>Open API playground <ArrowUpRight size={14} /></button></div>}</div>
        </section>
        <section className="panel quota-panel"><div className="panel-heading"><div><h3>Monthly quota</h3><p>Your current plan consumption</p></div><button className="icon-button"><Ellipsis size={18} /></button></div>
          <div className="quota-number"><strong>{formatNumber(usage?.remaining || 0)}</strong><span>requests remaining</span></div>
          <div className="quota-track"><div style={{ width: `${percent}%` }} /></div><div className="quota-meta"><span>{formatNumber(total)} used</span><strong>{percent}%</strong><span>{formatNumber(usage?.limit || 0)} total</span></div>
          <div className="quota-reset"><div className="reset-icon"><CreditCard size={15} /></div><div><strong>Free plan</strong><span>Resets {formatDate(usage?.resetsOn)}</span></div><button className="text-button" onClick={() => onNavigate('usage')}>Details <ChevronRight size={14} /></button></div>
        </section>
      </div>
      <section className="panel activity-panel"><div className="panel-heading"><div><h3>Recent requests</h3><p>The latest activity flowing through your gateway</p></div><button className="text-button" onClick={() => onNavigate('usage')}>View all activity <ArrowUpRight size={14} /></button></div><EventsTable events={events.slice(0, 5)} /></section>
    </>}
  </div>
}

function StatCard({ label, value, detail, icon: Icon, trend }: { label: string; value: string; detail: string; icon: typeof Activity; trend: string }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className="stat-icon"><Icon size={17} /></div></div><div className="stat-value">{value}</div><div className="stat-bottom"><span>{detail}</span><span className="stat-trend">{trend}</span></div></div>
}

function ApplicationsPage({ applications, selectedId, onSelect, onCreate }: { applications: Application[]; selectedId: string; onSelect: (id: string) => void; onCreate: () => void }) {
  return <div className="page-stack"><PageHeader eyebrow="WORKSPACE" title="Applications" subtitle="Organize API access and usage by application." action={<button className="button button-primary" onClick={onCreate}><Plus size={16} /> New application</button>} />
    {applications.length ? <div className="application-grid">{applications.map(app => <button className={`application-card ${selectedId === app.id ? 'selected' : ''}`} key={app.id} onClick={() => onSelect(app.id)}><div className="application-card-top"><div className="app-glyph large"><Boxes size={19} /></div><span className={`status-chip ${app.status === 'ACTIVE' ? 'status-active' : 'status-disabled'}`}>● {app.status}</span></div><h3>{app.name}</h3><p>{app.description || 'No description provided.'}</p><div className="application-card-foot"><span>Created {formatDate(app.createdAt)}</span><span className="card-arrow"><ArrowUpRight size={16} /></span></div><span className="application-id">{app.id}</span></button>)}</div> : <div className="empty-state"><div className="empty-icon"><Boxes size={22} /></div><h3>No applications yet</h3><p>Applications keep your API keys, upstreams and usage neatly scoped.</p><button className="button button-primary" onClick={onCreate}><Plus size={16} /> Create application</button></div>}
  </div>
}

function KeysPage({ keys, onCreate, onRevoke, newSecret, showSecret, setShowSecret, onDismissSecret }: {
  keys: ApiKey[]; onCreate: () => void; onRevoke: (id: string) => void; newSecret: string;
  showSecret: boolean; setShowSecret: (show: boolean) => void; onDismissSecret: () => void
}) {
  return <div className="page-stack"><PageHeader eyebrow="ACCESS MANAGEMENT" title="API keys" subtitle="Issue credentials for services that need to call your gateway." action={<button className="button button-primary" onClick={onCreate}><Plus size={16} /> Generate key</button>} />
    <div className="info-banner"><div className="info-banner-icon"><ShieldCheck size={18} /></div><div><strong>Secrets are only shown once</strong><span>APIForge stores a SHA-256 hash, never the original key. Create a replacement if you lose a secret.</span></div></div>
    <div className="panel table-panel"><div className="panel-heading"><div><h3>Credentials</h3><p>{keys.length} keys associated with the selected application</p></div><span className="table-count">{keys.filter(key => key.status === 'ACTIVE').length} ACTIVE</span></div>
      {keys.length ? <div className="data-table"><div className="table-row table-head key-row"><span>KEY NAME</span><span>KEY PREFIX</span><span>LAST USED</span><span>STATUS</span><span /></div>{keys.map(key => <div className="table-row key-row" key={key.id}><div className="key-name"><div className="key-icon"><KeyRound size={15} /></div><div><strong>{key.name}</strong><span>Created {formatDate(key.createdAt)}</span></div></div><code className="mono-chip">{key.keyPrefix}••••</code><span className="muted-cell">{formatDate(key.lastUsedAt)}</span><span className={`status-chip ${key.status === 'ACTIVE' ? 'status-active' : 'status-disabled'}`}>● {key.status}</span><button className="icon-button danger-hover" title="Revoke key" disabled={key.status !== 'ACTIVE'} onClick={() => onRevoke(key.id)}><Trash2 size={15} /></button></div>)}</div> : <div className="empty-inline"><KeyRound size={19} /><strong>No API keys created</strong><span>Generate a key to authenticate requests to your gateway.</span></div>}
    </div>
  </div>
}

function GatewayPage({ upstreams, routes, onAddUpstream, onAddRoute, onToggle }: {
  upstreams: Upstream[]; routes: ApiRoute[]; onAddUpstream: () => void; onAddRoute: () => void;
  onToggle: (kind: 'upstream' | 'route', id: string, status: string, upstreamId?: string) => void
}) {
  return <div className="page-stack"><PageHeader eyebrow="TRAFFIC CONTROL" title="Gateway" subtitle="Connect trusted upstreams and expose them through managed routes." action={<button className="button button-primary" onClick={onAddUpstream}><Plus size={16} /> Add upstream</button>} />
    <div className="gateway-summary"><div className="gateway-summary-icon"><Globe2 size={20} /></div><div><strong>Your gateway endpoint</strong><span>Clients call your routes through one authenticated entry point.</span></div><code>/gateway/{'{routeKey}'}/…</code></div>
    <div className="section-heading"><div><h2>Upstream services</h2><p>External services your gateway is allowed to reach.</p></div><span className="table-count">{upstreams.length} SERVICES</span></div>
    {upstreams.length ? <div className="upstream-list">{upstreams.map(upstream => <div className="upstream-card" key={upstream.id}><div className="upstream-main"><div className="upstream-icon"><Database size={18} /></div><div><strong>{upstream.name}</strong><span>{upstream.baseUrl}</span></div></div><div className="upstream-right"><span className={`status-chip ${upstream.status === 'ACTIVE' ? 'status-active' : 'status-disabled'}`}>● {upstream.status}</span><button className={`toggle ${upstream.status === 'ACTIVE' ? 'toggle-on' : ''}`} aria-label="Toggle upstream" onClick={() => onToggle('upstream', upstream.id, upstream.status)}><span /></button></div></div>)}</div> : <div className="empty-state compact"><div className="empty-icon"><Database size={21} /></div><h3>No upstreams configured</h3><p>Add an HTTPS service to start defining gateway routes.</p><button className="button button-secondary" onClick={onAddUpstream}><Plus size={15} /> Add upstream</button></div>}
    <div className="section-heading routes-heading"><div><h2>Routes</h2><p>Method-aware paths exposed to API key holders.</p></div><button className="button button-secondary" onClick={onAddRoute} disabled={!upstreams.some(row => row.status === 'ACTIVE')}><Plus size={15} /> New route</button></div>
    <div className="panel table-panel">{routes.length ? <div className="data-table"><div className="table-row table-head route-row"><span>ROUTE</span><span>METHOD</span><span>UPSTREAM PREFIX</span><span>STATUS</span><span /></div>{routes.map(route => <div className="table-row route-row" key={route.id}><div className="route-name"><code>/{route.routeKey}</code><span>{route.id.slice(0, 8)}</span></div><span className={`method-badge ${methodColors[route.httpMethod] || ''}`}>{route.httpMethod}</span><code className="muted-cell">{route.upstreamPathPrefix || '/'}</code><span className={`status-chip ${route.status === 'ACTIVE' ? 'status-active' : 'status-disabled'}`}>● {route.status}</span><button className="toggle-wrap" onClick={() => onToggle('route', route.id, route.status, route.upstreamId)}><span className={`toggle ${route.status === 'ACTIVE' ? 'toggle-on' : ''}`}><i /></span></button></div>)}</div> : <div className="empty-inline"><Webhook size={19} /><strong>No routes configured</strong><span>Create a route after adding an upstream service.</span></div>}</div>
  </div>
}

function UsagePage({ usage, events, chartData, successRate, latency }: { usage: Usage | null; events: UsageEvent[]; chartData: { day: string; requests: number }[]; successRate: number | null; latency: number | null }) {
  const percent = usage && usage.limit ? Math.min(100, Math.round(usage.consumed / usage.limit * 100)) : 0
  return <div className="page-stack"><PageHeader eyebrow="OBSERVABILITY" title="Usage & analytics" subtitle="Understand request volume, quota consumption and gateway performance." />
    <div className="stats-grid usage-stats"><StatCard label="Monthly requests" value={formatNumber(usage?.consumed || 0)} detail="UTC calendar month" icon={Activity} trend="Current period" /><StatCard label="Quota remaining" value={formatNumber(usage?.remaining || 0)} detail={`of ${formatNumber(usage?.limit || 0)} total`} icon={Gauge} trend={`${percent}% consumed`} /><StatCard label="Success rate" value={successRate === null ? '—' : `${successRate}%`} detail="Latest 50 recorded events" icon={ShieldCheck} trend="Observed responses" /><StatCard label="Average latency" value={latency === null ? '—' : `${latency} ms`} detail="Completed events" icon={Zap} trend="Gateway duration" /></div>
    <div className="usage-grid"><section className="panel chart-panel"><div className="panel-heading"><div><h3>Request volume</h3><p>Last 7 days · recorded gateway events</p></div></div><div className="chart-area usage-chart">{events.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}><defs><linearGradient id="usageFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4263eb" stopOpacity={0.18} /><stop offset="95%" stopColor="#4263eb" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#9299a6', fontSize: 11 }} dy={10} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#9299a6', fontSize: 11 }} /><Tooltip contentStyle={{ border: '1px solid #e8ebf0', borderRadius: 10, fontSize: 12 }} /><Area type="monotone" dataKey="requests" stroke="#4263eb" strokeWidth={2.2} fill="url(#usageFill)" /></AreaChart></ResponsiveContainer> : <div className="chart-empty"><Activity size={20} /><strong>Waiting for your first request</strong><span>Usage charts populate from persisted gateway events.</span></div>}</div></section>
      <section className="panel quota-detail"><div className="panel-heading"><div><h3>Quota breakdown</h3><p>Current billing period</p></div></div><div className="quota-big"><strong>{percent}%</strong><span>of monthly quota used</span></div><div className="quota-track"><div style={{ width: `${percent}%` }} /></div><div className="quota-line"><span>Consumed</span><strong>{formatNumber(usage?.consumed || 0)}</strong></div><div className="quota-line"><span>Available</span><strong>{formatNumber(usage?.remaining || 0)}</strong></div><div className="quota-line"><span>Monthly limit</span><strong>{formatNumber(usage?.limit || 0)}</strong></div><div className="quota-reset"><div className="reset-icon"><CreditCard size={15} /></div><div><strong>Free plan</strong><span>Resets {formatDate(usage?.resetsOn)}</span></div></div></section></div>
    <section className="panel activity-panel"><div className="panel-heading"><div><h3>Request log</h3><p>Most recent persisted gateway events</p></div><span className="table-count">{events.length} EVENTS LOADED</span></div><EventsTable events={events} /></section>
  </div>
}

function EventsTable({ events }: { events: UsageEvent[] }) {
  if (!events.length) return <div className="empty-inline"><Activity size={19} /><strong>No request events yet</strong><span>Gateway requests will appear here once traffic starts flowing.</span></div>
  return <div className="data-table"><div className="table-row table-head event-row"><span>REQUEST</span><span>STATUS</span><span>LATENCY</span><span>TIME</span></div>{events.map(event => <div className="table-row event-row" key={event.id}><div className="event-route"><span className={`method-badge ${methodColors[event.method] || ''}`}>{event.method}</span><strong>/{event.routeKey}</strong></div><span className={`response-code ${event.responseStatus && event.responseStatus < 400 ? 'response-good' : event.responseStatus ? 'response-bad' : 'response-pending'}`}>{event.responseStatus || event.state}</span><span className="muted-cell">{event.durationMs == null ? '—' : `${event.durationMs} ms`}</span><span className="muted-cell">{formatDate(event.requestedAt)} · {formatTime(event.requestedAt)}</span></div>)}</div>
}

function PlaygroundPage({ state, setState, result, onSubmit }: {
  state: { key: string; routeKey: string; method: string; path: string; body: string };
  setState: (state: { key: string; routeKey: string; method: string; path: string; body: string }) => void;
  result: { status: number; duration: number; body: string; headers: [string, string][] } | null;
  onSubmit: (event: React.FormEvent) => void
}) {
  const change = (field: keyof typeof state, value: string) => setState({ ...state, [field]: value })
  return <div className="page-stack"><PageHeader eyebrow="DEVELOPER TOOLS" title="API playground" subtitle="Make a real request through your configured gateway and inspect the response." />
    <div className="playground-grid"><section className="panel request-panel"><div className="panel-heading"><div><h3>Request builder</h3><p>Authenticated gateway request</p></div><span className="playground-live"><span className="live-dot" /> LIVE</span></div>
      <form onSubmit={onSubmit} className="form-stack"><Field label="API key"><input required type="password" placeholder="af_live_••••••••••••••••" value={state.key} onChange={e => change('key', e.target.value)} /></Field><Field label="Route key"><input required placeholder="catalog" value={state.routeKey} onChange={e => change('routeKey', e.target.value)} /></Field>
        <div className="form-grid"><Field label="HTTP method"><select value={state.method} onChange={e => change('method', e.target.value)}>{['GET','POST','PUT','PATCH','DELETE'].map(method => <option key={method}>{method}</option>)}</select></Field><Field label="Path suffix" optional><input placeholder="/items?limit=10" value={state.path} onChange={e => change('path', e.target.value)} /></Field></div>
        {state.method !== 'GET' && <Field label="Request body (JSON)" optional><textarea rows={6} className="code-input" placeholder={'{\n  "example": true\n}'} value={state.body} onChange={e => change('body', e.target.value)} /></Field>}
        <div className="request-preview"><span>REQUEST URL</span><code>/gateway/{state.routeKey || '{routeKey}'}{state.path}</code></div>
        <button className="button button-primary button-full"><Send size={15} /> Send request</button>
      </form><div className="playground-note"><ShieldCheck size={14} /> Your API key is sent directly to your configured APIForge backend. It is not stored by this page.</div>
    </section>
    <section className="panel response-panel"><div className="panel-heading"><div><h3>Response</h3><p>Live upstream response and gateway headers</p></div>{result && <span className={`response-pill ${result.status < 400 ? 'response-good' : 'response-bad'}`}>{result.status}</span>}</div>
      {result ? <><div className="response-meta"><span><Radio size={13} /> {result.duration} ms</span><span>{result.body.length} bytes</span></div><div className="response-codebox"><div className="codebox-head"><span>RESPONSE BODY</span><button className="icon-button" onClick={() => { void navigator.clipboard.writeText(result.body) }} title="Copy response"><Copy size={14} /></button></div><pre>{result.body || '(empty response)'}</pre></div>{result.headers.length > 0 && <div className="response-headers"><span className="eyebrow">RATE LIMIT & QUOTA HEADERS</span>{result.headers.map(([name, value]) => <div key={name}><code>{name}</code><strong>{value}</strong></div>)}</div>}</> : <div className="response-placeholder"><div className="response-placeholder-icon"><Braces size={23} /></div><strong>Response will appear here</strong><span>Configure a key and route, then send a request to inspect status, payload, and quota headers.</span><div className="response-sample"><span>HTTP/1.1</span><span>—</span><span>Waiting for request</span></div></div>}
    </section></div>
  </div>
}

function PageHeader({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}<span className="heading-period">.</span></h1><p>{subtitle}</p></div>{action}</div>
}
function Field({ label, optional, children }: { label: string; optional?: boolean; children: React.ReactNode }) {
  return <label className="field"><span>{label}{optional && <em>OPTIONAL</em>}</span>{children}</label>
}
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><section className="modal-card"><div className="modal-head"><div><span className="eyebrow">WORKSPACE ACTION</span><h2>{title}</h2></div><button className="icon-button" onClick={onClose}><X size={18} /></button></div>{children}</section></div>
}
function ModalActions({ onCancel, submit }: { onCancel: () => void; submit: string }) {
  return <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button><button className="button button-primary">{submit} <ArrowUpRight size={15} /></button></div>
}

export default App
