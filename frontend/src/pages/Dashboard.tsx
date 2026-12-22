import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Field from '../components/Field'
import Toast from '../components/Toast'
import {
  createProject,
  deleteProject,
  getMe,
  getProjects,
  getToken,
  logout,
  type Project,
  type ProjectStatus,
  type User,
} from '../services/api'

/* ------------------------------------------------------------------ */
/*  Statuts                                                             */
/* ------------------------------------------------------------------ */

type Filter = 'all' | ProjectStatus

const statusInfo: Record<ProjectStatus, { label: string; dot: string; pill: string }> = {
  pending: { label: 'En attente', dot: 'bg-muted', pill: 'border-line bg-surface-2 text-muted' },
  online: { label: 'En ligne', dot: 'bg-ok', pill: 'border-ok/30 bg-ok/10 text-ok' },
  building: { label: 'Build en cours', dot: 'bg-amber-400 animate-pulse', pill: 'border-amber-400/30 bg-amber-400/10 text-amber-300' },
  failed: { label: 'Échec', dot: 'bg-red-400', pill: 'border-red-400/30 bg-red-400/10 text-red-300' },
}

const NAME_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/
const GITHUB_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(\.git)?\/?$/

// "https://github.com/sara/mon-site.git" -> "sara/mon-site"
function repoLabel(url: string): string {
  return url.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '')
}

// Compte les projets créés chacun des 7 derniers jours (jour local)
function lastSevenDays(projects: Project[]) {
  const days = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - i)
    const next = new Date(d)
    next.setDate(next.getDate() + 1)
    const count = projects.filter((p) => {
      const t = new Date(p.created_at).getTime()
      return t >= d.getTime() && t < next.getTime()
    }).length
    days.push({
      label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''),
      name: d.toLocaleDateString('fr-FR', { weekday: 'long' }),
      count,
    })
  }
  return days
}

const logLines: { time: string; tag: string; text: string; tone: 'muted' | 'accent' | 'ok' }[] = [
  { time: '14:02:11', tag: 'git', text: 'Clonage de github.com/demo/api-python', tone: 'muted' },
  { time: '14:02:13', tag: 'git', text: 'Dernier commit : a3f9c21 « ajout route /health »', tone: 'muted' },
  { time: '14:02:14', tag: 'build', text: 'Détection du projet : Python 3.12', tone: 'accent' },
  { time: '14:02:16', tag: 'build', text: 'Étape 1/4  FROM python:3.12-slim', tone: 'muted' },
  { time: '14:02:21', tag: 'build', text: 'Étape 2/4  pip install -r requirements.txt', tone: 'muted' },
  { time: '14:02:49', tag: 'build', text: 'Étape 3/4  COPY app ./app', tone: 'muted' },
  { time: '14:02:50', tag: 'scan', text: 'Analyse de sécurité de l’image : aucune faille critique', tone: 'ok' },
  { time: '14:02:55', tag: 'k8s', text: 'Démarrage de 2 réplicas', tone: 'accent' },
  { time: '14:03:02', tag: 'k8s', text: 'Contrôle de santé réussi', tone: 'ok' },
  { time: '14:03:03', tag: 'url', text: 'Publié sur https://api-python.shipyard.app', tone: 'ok' },
]

const toneClass = { muted: 'text-muted', accent: 'text-accent-2', ok: 'text-ok' }

/* ------------------------------------------------------------------ */
/*  Icônes                                                              */
/* ------------------------------------------------------------------ */

const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z',
  cube: 'M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
  sliders: 'M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M14 4v4 M8 10v4 M16 16v4',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16z M21 21l-4.3-4.3',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4 M16 17l5-5-5-5 M21 12H9',
  x: 'M6 6l12 12 M18 6L6 18',
  plus: 'M12 5v14 M5 12h14',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
}

function Icon({ name, className = 'h-[18px] w-[18px]' }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/*  Petits graphiques                                                   */
/* ------------------------------------------------------------------ */

type DayPoint = { label: string; name: string; count: number }

function ActivityChart({ days }: { days: DayPoint[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const active = hover ?? days.length - 1
  const W = 600
  const H = 190
  const padX = 20
  const padTop = 16
  const padBottom = 10
  const biggest = Math.max(...days.map((d) => d.count))
  const max = Math.max(4, biggest % 2 === 0 ? biggest : biggest + 1)
  const step = (W - padX * 2) / (days.length - 1)
  const x = (i: number) => padX + i * step
  const y = (v: number) => H - padBottom - (v / max) * (H - padTop - padBottom)
  const line = days.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d.count)}`).join(' ')
  const area = `${line} L${x(days.length - 1)},${H - padBottom} L${x(0)},${H - padBottom} Z`
  const total = days.reduce((s, d) => s + d.count, 0)

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 lg:col-span-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold">Projets créés ces 7 derniers jours</h2>
          <p className="mt-1 text-sm text-muted">{total === 0 ? 'Aucun projet cette semaine' : `${total} au total cette semaine`}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-semibold tabular-nums leading-none">{days[active].count}</p>
          <p className="mt-1 text-sm text-muted">{days[active].name}</p>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-4 h-auto w-full"
        role="img"
        aria-label={`Projets créés par jour : ${days.map((d) => `${d.name} ${d.count}`).join(', ')}`}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, max / 2, max].map((g) => (
          <line key={g} x1={padX} x2={W - padX} y1={y(g)} y2={y(g)} stroke="var(--color-line)" strokeDasharray={g === 0 ? undefined : '3 5'} />
        ))}
        <path d={area} fill="url(#area-fill)" />
        <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <line x1={x(active)} x2={x(active)} y1={padTop} y2={H - padBottom} stroke="var(--color-accent)" strokeOpacity="0.35" />
        <circle cx={x(active)} cy={y(days[active].count)} r="5.5" fill="var(--color-bg)" stroke="var(--color-accent-2)" strokeWidth="2.5" />
        {days.map((_, i) => (
          <rect key={i} x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>

      <div className="relative mt-2 h-5 text-xs">
        {days.map((d, i) => (
          <span
            key={i}
            className={`absolute -translate-x-1/2 transition-colors ${i === active ? 'text-ink' : 'text-muted'}`}
            style={{ left: `${(x(i) / W) * 100}%` }}
          >
            {d.label}
          </span>
        ))}
      </div>
    </section>
  )
}

function LiveLogs() {
  const [reduce] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [n, setN] = useState(reduce ? logLines.length : 0)

  useEffect(() => {
    if (reduce) return
    const finished = n >= logLines.length
    const id = setTimeout(() => setN(finished ? 0 : n + 1), finished ? 4000 : 700)
    return () => clearTimeout(id)
  }, [n, reduce])

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-bg lg:col-span-2">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
          <h2 className="text-sm font-semibold">Exemple de build</h2>
        </div>
        <span className="text-xs text-muted">Démonstration</span>
      </div>
      <div className="flex h-[17.5rem] flex-col justify-end gap-1.5 overflow-hidden p-5 font-mono text-[12.5px] leading-relaxed" aria-live="off">
        {logLines.slice(0, n).map((l) => (
          <p key={l.time + l.tag} className="whitespace-nowrap">
            <span className="hidden text-muted/60 sm:inline">{l.time} </span>
            <span className={`inline-block w-11 ${toneClass[l.tone]}`}>{l.tag}</span>{' '}
            <span className={l.tone === 'ok' ? 'text-ok' : 'text-ink/80'}>{l.text}</span>
          </p>
        ))}
        <p className="text-muted/60">
          <span className="inline-block h-3.5 w-1.5 translate-y-0.5 animate-blink bg-accent-2" />
        </p>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/*  Barre latérale                                                      */
/* ------------------------------------------------------------------ */

const nav: { label: string; icon: keyof typeof paths; active?: boolean }[] = [
  { label: 'Aperçu', icon: 'grid', active: true },
  { label: 'Projets', icon: 'cube' },
  { label: 'Données', icon: 'database' },
  { label: 'Journaux', icon: 'activity' },
  { label: 'Paramètres', icon: 'sliders' },
]

function SidebarContent({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <Link to="/" className="flex h-16 items-center gap-2.5 px-5 font-semibold tracking-tight">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-accent to-accent-2 text-sm font-bold text-bg">S</span>
        Shipyard
      </Link>

      <nav className="mt-2 flex-1 space-y-1 px-3" aria-label="Navigation principale">
        {nav.map((item) =>
          item.active ? (
            <a key={item.label} href="#apercu" aria-current="page" className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2.5 text-sm font-medium text-ink">
              <Icon name={item.icon} />
              {item.label}
            </a>
          ) : (
            <span key={item.label} title="Bientôt disponible" className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted/70">
              <Icon name={item.icon} />
              {item.label}
              <span className="ml-auto rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">bientôt</span>
            </span>
          ),
        )}
        {user.role === 'admin' && (
          <Link to="/admin" className="mt-3 flex items-center gap-3 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2.5 text-sm font-medium text-ink transition hover:border-accent/60">
            <Icon name="shield" />
            Administration
          </Link>
        )}
      </nav>

      <div className="m-3 flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent/80 to-accent-2/80 text-sm font-semibold text-bg">
          {user.name.trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
        <button onClick={onLogout} title="Se déconnecter" aria-label="Se déconnecter" className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink">
          <Icon name="logout" />
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Fenêtre « Nouveau déploiement »                                     */
/* ------------------------------------------------------------------ */

function NewProjectModal({ onClose, onCreated }: { onClose: () => void; onCreated: (p: Project) => void }) {
  const [values, setValues] = useState({ name: '', repo_url: '' })
  const [errors, setErrors] = useState<Partial<Record<'name' | 'repo_url', string>>>({})
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !loading && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, loading])

  const update = (key: 'name' | 'repo_url') => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }))
    if (errors[key]) setErrors((er) => ({ ...er, [key]: undefined }))
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = values.name.trim().toLowerCase()
    const repo = values.repo_url.trim()
    const found: typeof errors = {}
    if (name.length < 2 || name.length > 40 || !NAME_RE.test(name)) {
      found.name = '2 à 40 caractères : minuscules, chiffres et tirets (pas au début ni à la fin).'
    }
    if (!GITHUB_RE.test(repo)) {
      found.repo_url = 'Entrez un lien GitHub valide : https://github.com/utilisateur/depot'
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setLoading(true)
    setServerError('')
    try {
      const project = await createProject({ name, repo_url: repo })
      onCreated(project)
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Une erreur est survenue.')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center px-4">
      <button aria-label="Fermer" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !loading && onClose()} />
      <div role="dialog" aria-modal="true" aria-labelledby="new-title" className="relative w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="new-title" className="text-xl font-semibold tracking-tight">
              Nouveau déploiement
            </h2>
            <p className="mt-1 text-sm text-muted">Donnez un nom à votre site et collez le lien de son dépôt GitHub.</p>
          </div>
          <button onClick={onClose} disabled={loading} aria-label="Fermer" className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink">
            <Icon name="x" />
          </button>
        </div>

        <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
          <Field
            id="project-name"
            label="Nom du projet"
            placeholder="mon-site"
            autoComplete="off"
            autoFocus
            value={values.name}
            onChange={update('name')}
            error={errors.name}
          />
          <Field
            id="project-repo"
            label="Lien du dépôt GitHub"
            placeholder="https://github.com/utilisateur/depot"
            autoComplete="off"
            inputMode="url"
            value={values.repo_url}
            onChange={update('repo_url')}
            error={errors.repo_url}
          />
          {values.name.trim() && !errors.name && (
            <p className="-mt-2 text-xs text-muted">
              Adresse prévue : <span className="font-mono text-ink/80">{values.name.trim().toLowerCase()}.shipyard.app</span>
            </p>
          )}

          {serverError && (
            <p role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
              {serverError}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} disabled={loading} className="rounded-xl border border-line px-4 py-2.5 text-sm transition hover:border-accent">
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-shimmer flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-bg disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-bg/30 border-t-bg" />}
              {loading ? 'Création…' : 'Créer le projet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Page                                                                */
/* ------------------------------------------------------------------ */

export default function Dashboard() {
  const navigate = useNavigate()
  const [user, setUser] = useState<User | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [projectsError, setProjectsError] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [toast, setToast] = useState('')
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  useEffect(() => {
    let cancelled = false
    setError('')
    setProjectsError('')
    getMe()
      .then((u) => {
        if (!cancelled) setUser(u)
      })
      .catch((err) => {
        if (cancelled) return
        // Pas de badge (ou badge expiré) : retour à la connexion
        if (!getToken()) navigate('/login', { replace: true })
        else setError(err instanceof Error ? err.message : 'Une erreur est survenue.')
      })
    getProjects()
      .then((list) => {
        if (!cancelled) setProjects(list)
      })
      .catch((err) => {
        if (!cancelled && getToken()) setProjectsError(err instanceof Error ? err.message : 'Impossible de charger vos projets.')
      })
    return () => {
      cancelled = true
    }
  }, [navigate, attempt])

  // Tant qu'un projet est en attente ou en build, on rafraîchit la liste toutes les 3 secondes
  const hasActive = projects?.some((p) => p.status === 'pending' || p.status === 'building') ?? false
  useEffect(() => {
    if (!hasActive) return
    const id = window.setInterval(() => {
      getProjects()
        .then(setProjects)
        .catch(() => {
          // erreur passagère : on réessaiera au prochain tour
        })
    }, 3000)
    return () => window.clearInterval(id)
  }, [hasActive])

  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer])

  function onLogout() {
    logout()
    navigate('/', { replace: true })
  }

  function showToast(text: string) {
    setToast(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3500)
  }

  function onCreated(p: Project) {
    setProjects((list) => [p, ...(list ?? [])])
    setShowNew(false)
    setQuery('')
    setFilter('all')
    showToast(`« ${p.name} » a été ajouté à vos projets.`)
  }

  async function onDelete(id: number) {
    setDeleting(true)
    setActionError('')
    try {
      await deleteProject(id)
      setProjects((list) => (list ?? []).filter((p) => p.id !== id))
      setConfirmId(null)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Suppression impossible.')
    } finally {
      setDeleting(false)
    }
  }

  if (error) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-6 text-center">
        <div>
          <p className="text-red-300">{error}</p>
          <button onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-line px-4 py-2 text-sm transition hover:border-accent">
            Réessayer
          </button>
        </div>
      </main>
    )
  }

  if (!user) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-accent" aria-label="Chargement" />
      </main>
    )
  }

  const list = projects ?? []
  const firstName = user.name.trim().split(/\s+/)[0]
  const q = query.trim().toLowerCase()
  const visible = list.filter(
    (p) => (filter === 'all' || p.status === filter) && `${p.name} ${p.repo_url}`.toLowerCase().includes(q),
  )
  const count = (s: Filter) => (s === 'all' ? list.length : list.filter((p) => p.status === s).length)
  const days = lastSevenDays(list)

  const stats = [
    { label: 'Projets', value: count('all'), note: count('all') === 0 ? 'Aucun pour le moment' : 'au total' },
    { label: 'En ligne', value: count('online'), note: `sur ${count('all')} projet${count('all') > 1 ? 's' : ''}` },
    { label: 'En attente ou en build', value: count('pending') + count('building'), note: 'en cours de traitement' },
    { label: 'En échec', value: count('failed'), note: count('failed') === 0 ? 'rien à corriger' : 'à examiner' },
  ]

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'online', label: 'En ligne' },
    { id: 'pending', label: 'En attente' },
    { id: 'building', label: 'En build' },
    { id: 'failed', label: 'En échec' },
  ]

  const subtitle =
    projects === null
      ? 'Chargement de vos projets…'
      : list.length === 0
        ? 'Vous n’avez pas encore de projet. Créez le premier en quelques secondes.'
        : `Vous avez ${list.length} projet${list.length > 1 ? 's' : ''}, dont ${count('online')} en ligne.`

  return (
    <div className="min-h-screen bg-bg text-ink">
      {toast && <Toast title="Projet créé" message={toast} />}
      {showNew && <NewProjectModal onClose={() => setShowNew(false)} onCreated={onCreated} />}

      {/* Barre latérale (ordinateur) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-bg lg:block">
        <SidebarContent user={user} onLogout={onLogout} />
      </aside>

      {/* Barre latérale (téléphone) */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="Fermer le menu" className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <div className="relative h-full w-72 max-w-[85%] border-r border-line bg-bg shadow-2xl">
            <button onClick={() => setDrawer(false)} aria-label="Fermer le menu" className="absolute right-3 top-4 rounded-lg p-2 text-muted hover:text-ink">
              <Icon name="x" />
            </button>
            <SidebarContent user={user} onLogout={onLogout} />
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        {/* Barre du haut */}
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line/70 bg-bg/80 px-4 backdrop-blur-xl sm:px-8">
          <button onClick={() => setDrawer(true)} aria-label="Ouvrir le menu" className="rounded-lg p-2 text-muted hover:bg-surface hover:text-ink lg:hidden">
            <Icon name="menu" className="h-5 w-5" />
          </button>

          <label className="relative max-w-md flex-1">
            <span className="sr-only">Rechercher un projet</span>
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted">
              <Icon name="search" className="h-4 w-4" />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un projet"
              className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-4 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15"
            />
          </label>

          <button
            onClick={() => setShowNew(true)}
            className="btn-shimmer ml-auto flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-bg transition hover:-translate-y-0.5"
          >
            <Icon name="plus" className="h-4 w-4" />
            <span className="hidden sm:inline">Nouveau déploiement</span>
          </button>
        </header>

        <main
          id="apercu"
          className="px-4 pb-16 pt-8 sm:px-8"
          style={{ backgroundImage: 'radial-gradient(48rem 16rem at 65% -4%, color-mix(in oklab, var(--color-accent) 13%, transparent), transparent)' }}
        >
          <div className="mx-auto max-w-6xl">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">Bonjour {firstName}</h1>
              <p className="mt-2 text-muted">{subtitle}</p>
            </div>

            {projectsError && (
              <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
                <span>{projectsError}</span>
                <button onClick={() => setAttempt((n) => n + 1)} className="rounded-lg border border-red-400/40 px-3 py-1.5 transition hover:bg-red-400/10">
                  Réessayer
                </button>
              </div>
            )}

            {/* Chiffres clés : un seul bandeau, pas quatre cartes identiques */}
            <dl className="mt-8 grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-4">
              {stats.map((s, i) => (
                <div key={s.label} className={`p-5 ${i % 2 === 1 ? 'border-l border-line' : ''} ${i > 1 ? 'border-t border-line lg:border-t-0' : ''} ${i > 0 ? 'lg:border-l' : ''}`}>
                  <dt className="text-sm text-muted">{s.label}</dt>
                  <dd className="mt-2 text-3xl font-semibold tabular-nums leading-none">{s.value}</dd>
                  <p className="mt-2 text-xs text-muted">{s.note}</p>
                </div>
              ))}
            </dl>

            <div className="mt-6 grid gap-6 lg:grid-cols-5">
              <ActivityChart days={days} />
              <LiveLogs />
            </div>

            {/* Projets */}
            <section className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                <h2 className="font-semibold">Vos projets</h2>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par statut">
                  {filters.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setFilter(f.id)}
                      aria-pressed={filter === f.id}
                      className={`rounded-full border px-3 py-1 text-sm transition ${
                        filter === f.id ? 'border-accent/60 bg-accent/15 text-ink' : 'border-line text-muted hover:text-ink'
                      }`}
                    >
                      {f.label} <span className="tabular-nums text-muted">{count(f.id)}</span>
                    </button>
                  ))}
                </div>
              </div>

              {actionError && (
                <p role="alert" className="border-b border-line bg-red-400/10 px-5 py-3 text-sm text-red-300">
                  {actionError}
                </p>
              )}

              {projects === null && !projectsError ? (
                <div className="grid place-items-center px-5 py-14">
                  <span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-accent" aria-label="Chargement des projets" />
                </div>
              ) : list.length === 0 ? (
                <div className="px-5 py-14 text-center">
                  <p className="font-medium">Aucun projet pour le moment</p>
                  <p className="mt-1 text-sm text-muted">Collez le lien d’un dépôt GitHub pour créer votre premier déploiement.</p>
                  <button onClick={() => setShowNew(true)} className="btn-shimmer mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-bg">
                    <Icon name="plus" className="h-4 w-4" />
                    Nouveau déploiement
                  </button>
                </div>
              ) : visible.length === 0 ? (
                <div className="px-5 py-14 text-center">
                  <p className="font-medium">Aucun projet ne correspond à votre recherche</p>
                  <p className="mt-1 text-sm text-muted">Modifiez les mots saisis ou changez de filtre pour retrouver vos projets.</p>
                  <button
                    onClick={() => {
                      setQuery('')
                      setFilter('all')
                    }}
                    className="mt-4 rounded-lg border border-line px-4 py-2 text-sm transition hover:border-accent"
                  >
                    Afficher tous les projets
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-muted">
                      <tr className="border-b border-line">
                        <th className="px-5 py-3 font-normal">Projet</th>
                        <th className="px-5 py-3 font-normal">Statut</th>
                        <th className="hidden px-5 py-3 font-normal md:table-cell">Adresse prévue</th>
                        <th className="hidden px-5 py-3 font-normal lg:table-cell">Créé le</th>
                        <th className="px-5 py-3 text-right font-normal">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {visible.map((p) => {
                        const s = statusInfo[p.status] ?? statusInfo.pending
                        return (
                          <tr key={p.id} className="transition hover:bg-surface-2/50">
                            <td className="px-5 py-4">
                              <p className="font-medium">{p.name}</p>
                              <a href={p.repo_url} target="_blank" rel="noreferrer noopener" className="mt-0.5 block text-xs text-muted underline-offset-4 hover:text-ink hover:underline">
                                {repoLabel(p.repo_url)}
                              </a>
                            </td>
                            <td className="px-5 py-4">
                              <span className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs ${s.pill}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                                {s.label}
                              </span>
                            </td>
                            <td className="hidden px-5 py-4 font-mono text-[13px] text-muted md:table-cell">{p.name}.shipyard.app</td>
                            <td className="hidden whitespace-nowrap px-5 py-4 text-muted lg:table-cell">
                              {new Date(p.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </td>
                            <td className="px-5 py-4 text-right">
                              {confirmId === p.id ? (
                                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                                  <button
                                    onClick={() => onDelete(p.id)}
                                    disabled={deleting}
                                    className="rounded-lg border border-red-400/50 bg-red-400/10 px-3 py-1.5 text-xs text-red-300 transition hover:bg-red-400/20 disabled:opacity-60"
                                  >
                                    {deleting ? 'Suppression…' : 'Confirmer'}
                                  </button>
                                  <button onClick={() => setConfirmId(null)} disabled={deleting} className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted transition hover:text-ink">
                                    Annuler
                                  </button>
                                </span>
                              ) : (
                                <button
                                  onClick={() => {
                                    setActionError('')
                                    setConfirmId(p.id)
                                  }}
                                  className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted transition hover:border-red-400/50 hover:text-red-300"
                                  aria-label={`Supprimer le projet ${p.name}`}
                                >
                                  Supprimer
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  )
}