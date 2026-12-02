import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, ChevronRight, Heart, Share2, ShieldCheck } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from './lib/supabase'
import './index.css'

type Need = { id: number; name: string; description: string; target: number; collected: number; icon: string }
type Room = { owners: string; title: string; event: string; upi: string }
type Contribution = { id: number; needId: number; name: string; wish: string; amount: number; status: 'pending' | 'confirmed' }

const initialNeeds: Need[] = [
  { id: 1, name: 'Dream refrigerator', description: 'A reliable start for our new kitchen.', target: 25000, collected: 14250, icon: '❄️' },
  { id: 2, name: 'Living room sofa', description: 'For slow Sundays and everyone we love.', target: 32000, collected: 8000, icon: '🛋️' },
  { id: 3, name: 'Home essentials', description: 'The small things that make a house home.', target: 12000, collected: 6500, icon: '🏠' },
]
const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)

function App() {
  const [needs, setNeeds] = useState(initialNeeds)
  const [room, setRoom] = useState<Room>({ owners: 'Priya & Arjun', title: 'Priya & Arjun’s new beginning', event: 'New home celebration', upi: '' })
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<Need | null>(null)
  const [amount, setAmount] = useState(500)
  const [showQr, setShowQr] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [ended, setEnded] = useState(false)
  const [roomLink, setRoomLink] = useState('')
  const [shareMessage, setShareMessage] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [loadingSharedRoom, setLoadingSharedRoom] = useState(false)
  const [contributions, setContributions] = useState<Contribution[]>([])
  const total = useMemo(() => needs.reduce((sum, n) => sum + n.collected, 0), [needs])
  const target = useMemo(() => needs.reduce((sum, n) => sum + n.target, 0), [needs])
  const openContribution = (need: Need) => { setSelected(need); setAmount(Math.min(500, need.target - need.collected)); setSubmitted(false); setShowQr(false) }
  const confirmContribution = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!selected || amount < 1 || amount > selected.target - selected.collected) return; const data = new FormData(event.currentTarget); setContributions(current => [...current, { id: Date.now(), needId: selected.id, name: String(data.get('contributor') || 'Anonymous'), wish: String(data.get('wish') || ''), amount, status: 'pending' }]); setSubmitted(true) }
  const approveContribution = (id: number) => setContributions(current => current.map(contribution => { if (contribution.id !== id || contribution.status === 'confirmed') return contribution; setNeeds(needs => needs.map(need => need.id === contribution.needId ? { ...need, collected: Math.min(need.target, need.collected + contribution.amount) } : need)); return { ...contribution, status: 'confirmed' } }))
  const sendOwnerLogin = async () => { const { error } = await supabase.auth.signInWithOtp({ email: ownerEmail, options: { emailRedirectTo: window.location.origin } }); setAuthMessage(error ? error.message : 'Check your email and open the login link, then create your room.') }
  useEffect(() => {
    const slug = window.location.hash.match(/^#room\/([a-z0-9-]+)$/)?.[1]
    if (!slug) return
    setLoadingSharedRoom(true)
    supabase.rpc('public_room', { p_slug: slug }).then(({ data, error }) => {
      if (error || !data?.room) { setAuthMessage('This room link is unavailable or the event has ended.'); setLoadingSharedRoom(false); return }
      setRoom({ owners: data.room.owner_name, title: data.room.title, event: 'Gift room', upi: data.room.upi_id || '' })
      setNeeds((data.needs || []).map((need: { id: string; name: string; target_paise: number; collected_paise: number }) => ({ id: need.id as unknown as number, name: need.name, description: 'A gift chosen by the room owner.', target: need.target_paise / 100, collected: need.collected_paise / 100, icon: '🎁' })))
      setRoomLink(`${window.location.origin}${window.location.pathname}#room/${slug}`)
      setLoadingSharedRoom(false)
    })
  }, [])
  const createRoom = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const owners = String(data.get('owners') || '').trim()
    const upi = String(data.get('upi') || '').trim()
    const needName = String(data.get('needName') || '').trim()
    const targetAmount = Number(data.get('targetAmount'))
    if (!owners || !/^[\w.-]{2,}@[\w.-]{2,}$/.test(upi) || !needName || !Number.isFinite(targetAmount) || targetAmount < 1) return
    const slug = owners.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'gift-room'
    setRoom({ owners, title: `${owners}’s celebration`, event: String(data.get('event') || 'Celebration'), upi })
    setNeeds([{ id: Date.now(), name: needName, description: 'A thoughtful gift chosen by the room owner.', target: Math.round(targetAmount), collected: 0, icon: '🎁' }])
    setCreating(false)
    const { data: session } = await supabase.auth.getSession()
    if (!session.session) { setAuthMessage('Please sign in with your email before creating a room.'); return }
    const roomSlug = `${slug}-${Date.now().toString().slice(-5)}`
    const { error } = await supabase.rpc('create_owner_room', { p_slug: roomSlug, p_owner_name: owners, p_title: `${owners}’s celebration`, p_upi_id: upi, p_need_name: needName, p_target_paise: Math.round(targetAmount * 100) })
    if (error) { setAuthMessage(error.message); return }
    const link = `${window.location.origin}${window.location.pathname}#room/${roomSlug}`
    setRoomLink(link)
    window.location.hash = 'room'
  }
  const shareRoom = async () => {
    const link = roomLink || `${window.location.origin}${window.location.pathname}#room`
    try { await navigator.clipboard.writeText(link); setShareMessage('Room link copied — send it to your relatives.') }
    catch { window.prompt('Copy this room link:', link); setShareMessage('Copy the link shown above and send it to your relatives.') }
  }

  return (
    <main>
    <nav className="nav shell"><a className="brand" href="#top"><span>✦</span> GiftTogether</a><div className="nav-links"><a href="#how">How it works</a><input aria-label="Owner email" value={ownerEmail} onChange={e => setOwnerEmail(e.target.value)} placeholder="Owner email"/><button className="ghost" onClick={sendOwnerLogin}>Email sign in</button><button className="ghost" onClick={() => setCreating(true)}>Create a room</button></div></nav>{authMessage && <p className="notice shell">{authMessage}</p>}
    <section className="hero" id="top"><div className="shell hero-grid"><div><p className="eyebrow">GROUP GIFTING, MADE THOUGHTFUL</p><h1>Give what they <em>need,</em><br />not what they don’t.</h1><p className="lead">Bring people together for gifts that make a real difference. Simple, personal, and always direct to the family.</p><div className="hero-actions"><a className="button primary" href="#room">Explore a gift room <ChevronRight size={18}/></a><button className="button soft" onClick={() => setCreating(true)}>Create a room</button></div><div className="trust-row"><span><Check size={16}/> Direct UPI payments</span><span><Check size={16}/> No platform holds funds</span><span><Check size={16}/> Owner-confirmed</span></div></div><aside className="hero-card"><div className="tiny-heart">♥</div><p className="muted">Together, for</p><h2>{room.owners}</h2><p>{room.event}</p><div className="portrait">🏡</div><div className="mini-progress"><div style={{ width: `${Math.round(total / target * 100)}%` }} /></div><div className="mini-total"><strong>{money(total)}</strong><span>raised of {money(target)}</span></div></aside></div></section>
    <section className="room shell" id="room">{loadingSharedRoom ? <p className="notice">Loading shared gift room…</p> : <><div className="room-heading"><div><p className="eyebrow">{ended ? 'EVENT ENDED' : room.event.toUpperCase()}</p><h2>{room.title}</h2><p className="muted">Help us build a home full of warmth, laughter and beautiful memories.</p></div><button className="share" onClick={shareRoom}><Share2 size={17}/> Copy room link</button></div>{shareMessage && <p className="notice">{shareMessage}</p>}<div className="overall"><div><span>Collectively gifted</span><strong>{money(total)} <small>of {money(target)}</small></strong></div><div className="overall-progress"><div style={{ width: `${Math.round(total / target * 100)}%` }} /></div><b>{Math.round(total / target * 100)}%</b></div><p className="notice"><ShieldCheck size={18}/> {ended ? 'This event has ended. New contributions are disabled.' : `Payments go directly to ${room.owners}’s UPI. Contributions count only after owner confirmation.`}</p>{roomLink && <p className="muted">Share link ready: {roomLink}</p>}<button className="ghost" onClick={() => setEnded(true)} disabled={ended}>{ended ? 'Event ended' : 'End event'}</button><div className="need-grid">{needs.map(n => <article className="need-card" key={n.id}><div className="need-icon">{n.icon}</div><span className="category">HOME</span><h3>{n.name}</h3><p>{n.description}</p><div className="progress"><div style={{ width: `${n.collected / n.target * 100}%` }} /></div><div className="need-total"><span>{money(n.collected)} gifted</span><span>{money(n.target - n.collected)} left</span></div><button className="button primary full" disabled={ended || n.collected === n.target} onClick={() => openContribution(n)}>{ended ? 'Event ended' : n.collected === n.target ? 'Fully gifted' : 'Contribute'} <ChevronRight size={17}/></button></article>)}</div></>}</section>
    <section className="how" id="how"><div className="shell"><p className="eyebrow center">OWNER LIVE REPORT</p><h2 className="center">Pending payment reports</h2>{contributions.length === 0 ? <p className="center muted">No payment reports yet.</p> : <div className="steps">{contributions.map(c => <div key={c.id}><span>{c.status.toUpperCase()}</span><h3>{c.name} · {money(c.amount)}</h3><p>{c.wish || 'No wish added.'}</p>{c.status === 'pending' && <button className="button primary" onClick={() => approveContribution(c.id)}>Confirm received</button>}</div>)}</div>}<p className="eyebrow center">IT’S A LITTLE THING. IT MEANS A LOT.</p><h2 className="center">How GiftTogether works</h2><div className="steps"><div><span>01</span><h3>Choose a real need</h3><p>See exactly what will make their day, and give any amount that feels right.</p></div><div><span>02</span><h3>Pay directly by UPI</h3><p>Use your favourite UPI app. GiftTogether never holds your money.</p></div><div><span>03</span><h3>Send your love</h3><p>Add a wish and see your gift become part of something meaningful.</p></div></div></div></section>
    <footer className="footer shell"><a className="brand" href="#top"><span>✦</span> GiftTogether</a><p>Give what they need, not what they don’t.</p><small>Direct UPI payments are owner-confirmed, not bank-verified. Not a tax-deductible donation.</small></footer>
    {creating && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="create-room-title"><button className="close" onClick={() => setCreating(false)} aria-label="Close">×</button><form onSubmit={createRoom}><p className="eyebrow">CREATE YOUR GIFT ROOM</p><h2 id="create-room-title">Start a room</h2><p className="muted">Payments go straight to your own UPI ID.</p><label>Your name or names</label><input required name="owners" placeholder="e.g. Rohith & family"/><label>Event</label><input required name="event" placeholder="e.g. Housewarming"/><label>Your UPI ID</label><input required name="upi" placeholder="e.g. rohith@okaxis"/><label>First gift need</label><input required name="needName" placeholder="e.g. New refrigerator"/><label>Target amount (₹)</label><input required name="targetAmount" type="number" min="1" placeholder="25000"/><button className="button primary full" type="submit">Create room <ChevronRight size={17}/></button><small className="form-note">This preview saves the room only in this browser until Supabase is connected.</small></form></section></div>}
    {selected && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="contribution-title"><button className="close" onClick={() => setSelected(null)} aria-label="Close">×</button>{!submitted ? <form onSubmit={confirmContribution}><p className="eyebrow">A GIFT FOR {room.owners.toUpperCase()}</p><h2 id="contribution-title">Contribute to {selected.name}</h2><p className="muted">You can give up to {money(selected.target - selected.collected)}.</p><label>Choose an amount</label><div className="amounts">{[100,250,500,1000,2000,5000].filter(x => x <= selected.target - selected.collected).map(x => <button type="button" className={amount === x ? 'selected' : ''} onClick={() => setAmount(x)} key={x}>{money(x)}</button>)}</div><input aria-label="Custom amount" type="number" min="1" max={selected.target - selected.collected} value={amount} onChange={e => setAmount(Number(e.target.value))}/><label>Your name</label><input required name="contributor" placeholder="How should they know you?"/><label>Your wish</label><textarea name="wish" placeholder="Wishing you both a wonderful new beginning…" rows={3}/><button className="button primary full" type="submit">Create payment report <ChevronRight size={17}/></button></form> : <div className="success"><div className="success-icon"><Heart fill="currentColor"/></div><h2>Payment report sent</h2>{room.upi ? <><p>Pay {money(amount)} in your UPI app. The owner will confirm receipt, then the remaining balance updates.</p><button className="button primary full" onClick={() => setShowQr(!showQr)}>{showQr ? 'Hide UPI QR' : 'Show UPI QR'}</button>{showQr && <div className="qr"><QRCodeSVG value={`upi://pay?pa=${room.upi}&pn=${encodeURIComponent(room.owners)}&am=${amount}&cu=INR`} size={170}/></div>}<a className="button soft full" href={`upi://pay?pa=${room.upi}&pn=${encodeURIComponent(room.owners)}&am=${amount}&cu=INR`}>Open UPI app</a></> : <p className="muted">This is a demo room. The owner must create a room with their real UPI ID before payments can be made.</p>}<button className="button soft full" onClick={() => setSelected(null)}>Done</button></div>}</section></div>}
    </main>
  )
}
export default App
