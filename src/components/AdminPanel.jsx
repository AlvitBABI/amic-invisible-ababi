import { useCallback, useEffect, useState } from 'react';
import {
  Ban, Check, Eye, EyeOff, KeyRound, Link2, Loader2, LogOut, MessageCircle, Pencil, Phone, RotateCcw,
  Settings, Share2, ShieldAlert, ShieldCheck, Sparkles, Trash2, UserPlus, Users, X,
} from 'lucide-react';
import { api } from '../api.js';
import { useI18n } from '../i18n.js';
import { btn, card, CopyField, Footer, input, LanguageToggle, Modal, useConfirm, useToast } from './ui.jsx';

const baseUrl = () => `${window.location.origin}${window.location.pathname}`;
// Shared links carry the organizer's current language (?lang=), so whoever
// opens them sees the app in that language (see i18n.js).
export const participantUrl = (slug, lang) => `${baseUrl()}?draw=${encodeURIComponent(slug)}&lang=${lang}`;
// Personal link: signs the participant in directly (see App.jsx).
const personalUrl = (slug, lang, pin) => `${participantUrl(slug, lang)}&pin=${encodeURIComponent(pin)}`;
const adminUrl = (slug, lang, token) => `${participantUrl(slug, lang)}&admin=${encodeURIComponent(token)}`;

// Normalizes what the organizer types to E.164 (+34600111222). Numbers without
// an international prefix are assumed to be Spanish. Returns null if invalid.
export const normalizePhone = (raw) => {
  let v = (raw || '').replace(/[\s\-().]/g, '');
  if (!v) return '';
  if (v.startsWith('00')) v = `+${v.slice(2)}`;
  if (!v.startsWith('+')) v = `+34${v}`;
  return /^\+[1-9]\d{6,14}$/.test(v) ? v : null;
};
// Not wa.me: its redirect turns emoji into "?" (U+FFFD). api.whatsapp.com keeps them.
const whatsappUrl = (phone, text) =>
  `https://api.whatsapp.com/send?phone=${phone.replace('+', '')}&text=${encodeURIComponent(text)}`;

const parseNames = (raw) => raw.split(/[\n,;]+/).map((n) => n.trim()).filter(Boolean);

// ---------------------------------------------------------------------------
// Create a new draw
// ---------------------------------------------------------------------------
export function CreateDraw({ onCreated, onCancel }) {
  const { t, tError } = useI18n();
  const toast = useToast();
  const [name, setName] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [budget, setBudget] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.createDraw({ name: name.trim(), adminPin, budget, eventDate });
      await onCreated(res.slug, res.admin_token);
      toast(t('drawCreated'));
    } catch (err) {
      setError(tError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#071B14] text-[#F8F3E7] flex flex-col p-4">
      <div className="flex justify-between">
        {onCancel ? <button onClick={onCancel} className={btn.secondary}>{t('cancel')}</button> : <span />}
        <LanguageToggle />
      </div>
      <main className="flex-1 max-w-xl w-full mx-auto pt-6">
        <form onSubmit={submit} className={`${card} space-y-4`}>
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center p-3 bg-[#123D29] border border-[#4BAE72]/40 rounded-2xl text-[#5BC58A]">
              <Settings className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#FFF9EC]">{t('createTitle')}</h1>
            <p className="text-xs text-[#B6BDAF]">{t('createDesc')}</p>
          </div>

          <label className="block">
            <span className="block text-xs text-[#B6BDAF] mb-1">{t('drawName')}</span>
            <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('drawNamePlaceholder')} className={input} />
          </label>
          <label className="block">
            <span className="block text-xs text-[#B6BDAF] mb-1">{t('adminPin')}</span>
            <input
              required type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4,8}" minLength={4} maxLength={8}
              value={adminPin} onChange={(e) => setAdminPin(e.target.value.replace(/\D/g, ''))}
              className={`${input} font-mono tracking-widest text-[#E9BD65]`}
            />
            <span className="block text-[10px] text-[#87988A] mt-1">{t('adminPinHint')}</span>
          </label>
          <label className="block">
            <span className="block text-xs text-[#B6BDAF] mb-1">{t('budget')}</span>
            <textarea rows={2} maxLength={200} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder={t('budgetPlaceholder')} className={`${input} resize-y`} />
          </label>
          <label className="block">
            <span className="block text-xs text-[#B6BDAF] mb-1">{t('eventDate')}</span>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={`${input} [color-scheme:dark]`} />
          </label>

          {error && <p role="alert" className="text-xs text-[#E87575] bg-[#521E25]/60 border border-[#C95757]/40 p-2.5 rounded-xl">{error}</p>}

          <button type="submit" disabled={busy || !name.trim() || adminPin.length < 4} className={btn.hero}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[#F2D48B]" />}
            {busy ? t('creating') : t('createBtn')}
          </button>
        </form>
      </main>
      <Footer />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Admin panel
// ---------------------------------------------------------------------------
export default function AdminPanel({ slug, token, onLogout, onUnauthorized }) {
  const { t, tError, formatDate } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [state, setState] = useState(null); // { draw, participants }
  const [tab, setTab] = useState('participants');
  const [busy, setBusy] = useState(false);

  const handleError = useCallback((err) => {
    if (err?.code === 'unauthorized') onUnauthorized();
    else toast(tError(err), 'error');
  }, [onUnauthorized, toast, tError]);

  const reload = useCallback(async () => {
    try {
      setState(await api.adminGet(slug, token));
    } catch (err) {
      handleError(err);
    }
  }, [slug, token, handleError]);

  useEffect(() => { reload(); }, [reload]);

  // Keep the tab title in step when the organizer renames the draw.
  const drawName = state?.draw.name;
  useEffect(() => {
    if (drawName) document.title = `${drawName} · ${t('appTitle')}`;
  }, [drawName, t]);

  // Runs an admin action, then refreshes the data.
  const run = async (fn, onSuccess) => {
    setBusy(true);
    try {
      const res = await fn();
      await reload();
      onSuccess?.(res);
      return true;
    } catch (err) {
      handleError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return (
      <div className="min-h-screen bg-[#071B14] text-[#5BC58A] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin" />
        <span className="text-xs text-[#B6BDAF]">{t('loading')}</span>
      </div>
    );
  }

  const { draw, participants } = state;
  const drawn = Boolean(draw.drawn_at);

  return (
    <div className="min-h-screen bg-[#071B14] text-[#F8F3E7] flex flex-col">
      <header className="border-b border-[#294A38] bg-[#102B20]/90 backdrop-blur sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-gradient-to-tr from-[#E9BD65] to-[#B88935] p-2.5 rounded-2xl text-slate-950 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-[#FFF9EC] truncate">{draw.name || draw.slug}</h1>
              <p className="text-xs text-[#B6BDAF] truncate">{t('organizerPanel')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <button onClick={onLogout} className={btn.secondary}>
              <LogOut className="w-3.5 h-3.5 text-[#E87575]" /> <span className="hidden sm:inline">{t('logout')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl w-full mx-auto px-4 pt-6 space-y-6 flex-1">
        <nav className="flex border-b border-[#294A38] gap-4" role="tablist">
          {[['participants', t('tabParticipants'), Users], ['settings', t('tabSettings'), Settings]].map(([id, label, Icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`pb-3 text-sm font-semibold border-b-2 inline-flex items-center gap-1.5 ${tab === id ? 'border-emerald-500 text-[#5BC58A]' : 'border-transparent text-[#B6BDAF]'}`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </nav>

        {tab === 'participants' ? (
          <>
            <LinksCard slug={draw.slug} token={draw.admin_token} />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-6">
                {!drawn ? (
                  <AddParticipants
                    busy={busy}
                    onAdd={(names) => run(() => api.adminAddParticipants(slug, token, names), (res) => toast(t('participantsAdded', { n: res.length })))}
                  />
                ) : (
                  <LateJoin
                    busy={busy}
                    onAdd={(name) => run(() => api.adminAddLateParticipant(slug, token, name), (res) => toast(t('lateJoinToast', { name: res.name })))}
                  />
                )}

                <div className={`${card} space-y-3`}>
                  {drawn && (
                    <p className="text-xs text-[#83D9A5] flex items-center gap-1.5">
                      <Check className="w-4 h-4" /> {t('drawDone', { date: formatDate(draw.drawn_at) })}
                    </p>
                  )}
                  {drawn ? (
                    <>
                      <button
                        disabled={busy}
                        onClick={async () => {
                          if (!(await confirm({ title: t('resetConfirmTitle'), body: t('resetConfirmBody'), danger: true, confirmLabel: t('resetDraw') }))) return;
                          run(() => api.adminResetDraw(slug, token), () => toast(t('drawResetDoneToast')));
                        }}
                        className={`${btn.danger} w-full py-3`}
                      >
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} {t('resetDraw')}
                      </button>
                      <p className="text-[11px] text-[#87988A] text-center">{t('resetHint')}</p>
                    </>
                  ) : (
                    <>
                      <button
                        disabled={busy || participants.length < 3}
                        onClick={() => run(() => api.adminRunDraw(slug, token), () => toast(t('drawRunToast')))}
                        className={btn.hero}
                      >
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[#F2D48B]" />} {t('runDraw')}
                      </button>
                      {participants.length < 3 && <p className="text-[11px] text-[#87988A] text-center">{t('min3Hint')}</p>}
                    </>
                  )}
                </div>
              </div>

              <ParticipantTable
                className="md:col-span-2"
                slug={draw.slug}
                participants={participants}
                drawName={draw.name || draw.slug}
                drawn={drawn}
                wishlistEnabled={draw.wishlist_enabled !== false}
                busy={busy}
                onRename={(p, name) => run(() => api.adminRenameParticipant(slug, token, p.id, name), () => toast(t('renamedToast', { name })))}
                onSetExclusions={(p, ids) => run(() => api.adminSetExclusions(slug, token, p.id, ids), () => toast(t('exclusionsSaved')))}
                onSetPhone={(p, phone) => run(() => api.adminSetPhone(slug, token, p.id, phone), () => toast(t('phoneSaved')))}
                onResetPin={async (p) => {
                  if (!(await confirm({ title: t('resetPinConfirmTitle', { name: p.name }), body: t('resetPinConfirmBody') }))) return;
                  run(() => api.adminResetPin(slug, token, p.id), (res) => toast(t('resetPinToast', { name: p.name, pin: res.pin })));
                }}
                onRemove={async (p) => {
                  const ok = await confirm({
                    title: t('removeConfirmTitle', { name: p.name }),
                    body: drawn ? `${t('removeConfirmBody')} ${t('removeConfirmBodyDrawn', { name: p.name })}` : t('removeConfirmBody'),
                    danger: true,
                    confirmLabel: t('remove'),
                  });
                  if (!ok) return;
                  run(() => api.adminRemoveParticipant(slug, token, p.id), (res) => {
                    toast(t('removedToast', { name: p.name }));
                    if (res.draw_reset) toast(t('drawResetToast'), 'error');
                  });
                }}
              />
            </div>
          </>
        ) : (
          <SettingsForm
            draw={draw}
            busy={busy}
            onSave={(values) => run(() => api.adminUpdateSettings(slug, token, values), () => toast(t('settingsSaved')))}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}

function LinksCard({ slug, token }) {
  const { t, lang } = useI18n();
  return (
    <div className={`${card} space-y-4`}>
      <div className="space-y-2">
        <h2 className="text-sm font-bold text-[#FFF9EC]">{t('participantLink')}</h2>
        <p className="text-xs text-[#B6BDAF]">{t('participantLinkDesc')}</p>
        <CopyField value={participantUrl(slug, lang)} />
      </div>
      <div className="bg-[#4A3519]/40 border border-[#D6AA52]/40 p-4 rounded-2xl space-y-2">
        <div className="flex items-center gap-2 text-[#E9BD65] text-xs font-bold">
          <ShieldAlert className="w-4 h-4" /> {t('adminLink')}
        </div>
        <p className="text-[11px] text-[#D6C9A5]">{t('adminLinkDesc')}</p>
        <CopyField value={adminUrl(slug, lang, token)} tone="gold" />
      </div>
    </div>
  );
}

function AddParticipants({ onAdd, busy }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [bulk, setBulk] = useState('');
  const [bulkMode, setBulkMode] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const names = bulkMode ? parseNames(bulk) : [name.trim()].filter(Boolean);
    if (!names.length) return;
    if (await onAdd(names)) {
      setName('');
      setBulk('');
      setBulkMode(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-3`}>
      <h3 className="font-bold text-[#FFF9EC] text-sm flex items-center gap-2">
        <UserPlus className="w-4 h-4 text-[#5BC58A]" /> {t('addParticipants')}
      </h3>
      {bulkMode ? (
        <textarea rows={5} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={t('bulkPlaceholder')} className={input} />
      ) : (
        <input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('namePlaceholder')} className={input} />
      )}
      <button type="submit" disabled={busy || (bulkMode ? !bulk.trim() : !name.trim())} className={`${btn.primary} w-full`}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} {bulkMode ? t('addAll') : t('add')}
      </button>
      <button type="button" onClick={() => setBulkMode((b) => !b)} className="w-full text-xs text-[#B6BDAF] hover:text-[#E9E4D5] py-1">
        {bulkMode ? t('cancel') : t('bulkToggle')}
      </button>
    </form>
  );
}

function LateJoin({ onAdd, busy }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (await onAdd(name.trim())) setName('');
  };
  return (
    <form onSubmit={submit} className={`${card} space-y-3`}>
      <h3 className="font-bold text-[#FFF9EC] text-sm flex items-center gap-2">
        <UserPlus className="w-4 h-4 text-[#5BC58A]" /> {t('lateJoin')}
      </h3>
      <p className="text-[11px] text-[#B6BDAF]">{t('lateJoinDesc')}</p>
      <input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('namePlaceholder')} className={input} />
      <button type="submit" disabled={busy || !name.trim()} className={`${btn.primary} w-full`}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} {t('add')}
      </button>
    </form>
  );
}

function Hidden({ value, visible, onToggle, showLabel, hideLabel, mono }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`${mono ? 'font-mono tracking-widest' : 'font-semibold'} ${visible ? 'text-[#E9BD65]' : 'text-[#5E7363]'}`}>
        {visible ? value : '••••'}
      </span>
      <button onClick={onToggle} className={btn.icon} aria-label={visible ? hideLabel : showLabel} title={visible ? hideLabel : showLabel}>
        {visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

function NameEditor({ participant, busy, onSave }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    const name = value.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (name === participant.name || (await onSave(participant, name))) setEditing(false);
  };

  if (!editing) {
    return (
      <div className="group flex items-center gap-1">
        <span>{participant.name}</span>
        <button
          onClick={() => { setValue(participant.name); setEditing(true); }}
          className="text-[#5E7363] hover:text-[#5BC58A] p-0.5 rounded transition"
          aria-label={t('renameLabel', { name: participant.name })}
          title={t('rename')}
        >
          <Pencil className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-1">
      <input
        autoFocus
        maxLength={60}
        aria-label={t('colName')}
        onFocus={(e) => e.target.select()}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); }}
        className="w-36 bg-[#071B14] border border-[#365A45] rounded-lg px-2 py-1 text-xs font-bold text-[#FFF9EC] focus:outline-none focus:ring-2 focus:ring-emerald-500"
      />
      <button type="submit" disabled={busy || !value.trim()} className={btn.icon} aria-label={t('save')} title={t('save')}>
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
      </button>
      <button type="button" onClick={() => setEditing(false)} className={btn.icon} aria-label={t('cancel')} title={t('cancel')}>
        <X className="w-3.5 h-3.5" />
      </button>
    </form>
  );
}

function PhoneEditor({ participant, busy, onSave }) {
  const { t, tError } = useI18n();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');

  const start = () => {
    setValue(participant.phone || '');
    setEditing(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    const phone = normalizePhone(value);
    if (phone === null) {
      toast(tError({ code: 'invalid_phone' }), 'error');
      return;
    }
    if (phone === (participant.phone || '') || (await onSave(participant, phone))) setEditing(false);
  };

  if (!editing) {
    return (
      <button
        onClick={start}
        className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-normal text-[#87988A] hover:text-[#5BC58A] transition"
        title={participant.phone ? t('editPhone') : t('addPhone')}
      >
        {!participant.phone && participant.logged_in ? (
          <><Check className="w-3 h-3 text-[#5BC58A]" /> <span className="text-[#83D9A5]">{t('loggedIn')}</span></>
        ) : (
          <><Phone className="w-3 h-3" /> {participant.phone ? <span className="font-mono">{participant.phone}</span> : t('addPhone')}</>
        )}
        {participant.phone && <Pencil className="w-3 h-3 opacity-60" />}
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-1 space-y-1">
      <div className="flex items-center gap-1">
        <input
          autoFocus
          type="tel"
          inputMode="tel"
          autoComplete="off"
          maxLength={24}
          aria-label={t('phone')}
          placeholder={t('phonePlaceholder')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); }}
          className="w-36 bg-[#071B14] border border-[#365A45] rounded-lg px-2 py-1 text-[11px] font-mono font-normal text-[#FFF9EC] placeholder-[#5E7363] focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button type="submit" disabled={busy} className={btn.icon} aria-label={t('save')} title={t('save')}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
        </button>
        <button type="button" onClick={() => setEditing(false)} className={btn.icon} aria-label={t('cancel')} title={t('cancel')}>
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <span className="block text-[10px] font-normal text-[#87988A]">{t('phoneHint')}</span>
    </form>
  );
}

// A real link (not window.open) so popup blockers leave it alone.
function WhatsAppLink({ href, sent, onSent, label, className, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onSent} className={className} aria-label={label} title={label}>
      {children ?? (sent ? <Check className="w-3.5 h-3.5 text-[#5BC58A]" /> : <MessageCircle className="w-3.5 h-3.5" />)}
    </a>
  );
}

function SendAllDialog({ participants, sent, onSent, messageFor, onClose }) {
  const { t } = useI18n();
  const withPhone = participants.filter((p) => p.phone);
  const withoutPhone = participants.filter((p) => !p.phone && !p.logged_in);
  const loggedInNoPhone = participants.filter((p) => !p.phone && p.logged_in);
  const sentCount = withPhone.filter((p) => sent[p.id]).length;

  return (
    <Modal title={t('sendAllTitle')} onClose={onClose}>
      <p className="text-xs text-[#B6BDAF] leading-relaxed">{t('sendAllDesc')}</p>
      <p className="text-[11px] text-[#87988A] leading-relaxed">{t('phoneAutoDelete')}</p>
      <p className="text-xs text-[#5BC58A] font-semibold">{t('sendAllProgress', { sent: sentCount, total: withPhone.length })}</p>
      <ul className="space-y-2 overflow-y-auto">
        {withPhone.map((p) => (
          <li key={p.id}>
            <WhatsAppLink
              href={whatsappUrl(p.phone, messageFor(p))}
              sent={sent[p.id]}
              onSent={() => onSent(p.id)}
              label={`${t('sendWhatsApp')}: ${p.name}`}
              className={`${sent[p.id] ? btn.secondary : btn.primary} w-full !justify-between`}
            >
              <span className="font-semibold truncate">{p.name}</span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                {sent[p.id] ? <><Check className="w-3.5 h-3.5 text-[#5BC58A]" /> {t('sentMark')}</> : <MessageCircle className="w-3.5 h-3.5" />}
              </span>
            </WhatsAppLink>
          </li>
        ))}
      </ul>
      {withoutPhone.length > 0 && (
        <p className="text-[11px] text-[#E9BD65]">{t('noPhoneList', { names: withoutPhone.map((p) => p.name).join(', ') })}</p>
      )}
      {loggedInNoPhone.length > 0 && (
        <p className="text-[11px] text-[#83D9A5]">{t('loggedInList', { names: loggedInNoPhone.map((p) => p.name).join(', ') })}</p>
      )}
    </Modal>
  );
}

function ExclusionsDialog({ participant, participants, busy, onSave, onClose }) {
  const { t } = useI18n();
  const [selected, setSelected] = useState(() => new Set(participant.excluded_ids));
  const others = participants.filter((x) => x.id !== participant.id);
  const toggleId = (id) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const save = async () => {
    if (await onSave(participant, [...selected])) onClose();
  };

  return (
    <Modal title={t('exclusionsTitle', { name: participant.name })} onClose={onClose}>
      <p className="text-xs text-[#B6BDAF] leading-relaxed">{t('exclusionsDesc', { name: participant.name })}</p>
      <ul className="space-y-1 overflow-y-auto">
        {others.map((x) => (
          <li key={x.id}>
            <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#1B3B2D] cursor-pointer text-xs text-[#FFF9EC]">
              <input type="checkbox" checked={selected.has(x.id)} onChange={() => toggleId(x.id)} className="w-4 h-4 accent-[#C95757]" />
              <span className="font-semibold break-words">{x.name}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className={btn.secondary}>{t('cancel')}</button>
        <button onClick={save} disabled={busy} className={btn.primary}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} {t('save')}
        </button>
      </div>
    </Modal>
  );
}

function ParticipantTable({ className, slug, drawName, participants, drawn, wishlistEnabled, busy, onRename, onSetExclusions, onSetPhone, onResetPin, onRemove }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [shownPins, setShownPins] = useState({});
  const [shownRecipients, setShownRecipients] = useState({});
  const [sent, setSent] = useState({}); // WhatsApp opened this session, per participant id
  const [sendAllOpen, setSendAllOpen] = useState(false);
  const [exclusionsFor, setExclusionsFor] = useState(null); // participant id
  const nameById = Object.fromEntries(participants.map((x) => [x.id, x.name]));
  const closeExclusions = useCallback(() => setExclusionsFor(null), []);
  const toggle = (setter, id) => setter((s) => ({ ...s, [id]: !s[id] }));
  const markSent = (id) => setSent((s) => ({ ...s, [id]: true }));
  const closeSendAll = useCallback(() => setSendAllOpen(false), []);

  const messageFor = (p) => t('shareMessage', { name: p.name, draw: drawName, url: personalUrl(slug, lang, p.pin), pin: p.pin });

  const copy = async (text, okMessage) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMessage);
    } catch {
      toast(t('err_generic'), 'error');
    }
  };

  const share = async (p) => {
    const text = messageFor(p);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    copy(text, t('shareCopied'));
  };

  return (
    <div className={`${card} ${className} space-y-4`}>
      <div className="flex items-center justify-between gap-2 border-b border-[#294A38] pb-3 flex-wrap">
        <div className="flex items-baseline gap-3">
          <h3 className="font-bold text-[#FFF9EC]">{t('tabParticipants')}</h3>
          <span className="text-xs text-[#5BC58A]">{t('participantsCount', { n: participants.length })}</span>
        </div>
        {participants.length > 0 && (
          <button onClick={() => setSendAllOpen(true)} className={btn.secondary}>
            <MessageCircle className="w-3.5 h-3.5 text-[#5BC58A]" /> {t('sendAllBtn')}
          </button>
        )}
      </div>

      {participants.length === 0 ? (
        <div className="py-10 text-center text-[#87988A] text-xs border border-dashed border-[#294A38] rounded-2xl">{t('noParticipants')}</div>
      ) : (
        <div className="overflow-x-auto -mx-2">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#294A38] text-[#B6BDAF] uppercase text-[10px]">
                <th className="py-2 px-2">{t('colName')}</th>
                <th className="py-2 px-2">{t('colPin')}</th>
                {drawn && <th className="py-2 px-2">{t('colRecipient')}</th>}
                {wishlistEnabled && <th className="py-2 px-2 text-center">{t('colWishes')}</th>}
                <th className="py-2 px-2 text-right">{t('colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B3B2D]">
              {participants.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-2 font-bold text-[#FFF9EC] break-words align-top">
                    <NameEditor participant={p} busy={busy} onSave={onRename} />
                    <PhoneEditor participant={p} busy={busy} onSave={onSetPhone} />
                    {drawn ? (
                      p.excluded_ids.length > 0 && (
                        <div className="mt-0.5 flex items-start gap-1 text-[11px] font-normal text-[#B57A7A]" title={t('exclusionsLocked')}>
                          <Ban className="w-3 h-3 mt-0.5 shrink-0" />
                          <span>{t('notTo', { names: p.excluded_ids.map((id) => nameById[id]).filter(Boolean).join(', ') })}</span>
                        </div>
                      )
                    ) : participants.length > 1 && (
                      <button
                        onClick={() => setExclusionsFor(p.id)}
                        className={`mt-0.5 flex items-start gap-1 text-left text-[11px] font-normal transition ${p.excluded_ids.length ? 'text-[#E87575] hover:text-[#FF9C9C]' : 'text-[#87988A] hover:text-[#5BC58A]'}`}
                        title={t('editExclusions')}
                      >
                        <Ban className="w-3 h-3 mt-0.5 shrink-0" />
                        <span>
                          {p.excluded_ids.length
                            ? t('notTo', { names: p.excluded_ids.map((id) => nameById[id]).filter(Boolean).join(', ') })
                            : t('addExclusions')}
                        </span>
                      </button>
                    )}
                  </td>
                  <td className="py-2.5 px-2 align-top">
                    <Hidden mono value={p.pin} visible={shownPins[p.id]} onToggle={() => toggle(setShownPins, p.id)} showLabel={t('showPin')} hideLabel={t('hidePin')} />
                  </td>
                  {drawn && (
                    <td className="py-2.5 px-2 align-top">
                      <Hidden value={p.recipient_name} visible={shownRecipients[p.id]} onToggle={() => toggle(setShownRecipients, p.id)} showLabel={t('showRecipient')} hideLabel={t('hideRecipient')} />
                    </td>
                  )}
                  {wishlistEnabled && <td className="py-2.5 px-2 text-center text-[#B6BDAF] align-top">{p.wish_count}</td>}
                  <td className="py-2.5 px-2 align-top">
                    <div className="flex justify-end gap-0.5">
                      {p.phone ? (
                        <WhatsAppLink
                          href={whatsappUrl(p.phone, messageFor(p))}
                          sent={sent[p.id]}
                          onSent={() => markSent(p.id)}
                          label={t('sendWhatsApp')}
                          className={btn.icon}
                        />
                      ) : (
                        <button disabled className={`${btn.icon} opacity-30`} aria-label={p.logged_in ? t('loggedInNoPhone') : t('addPhoneFirst')} title={p.logged_in ? t('loggedInNoPhone') : t('addPhoneFirst')}><MessageCircle className="w-3.5 h-3.5" /></button>
                      )}
                      <button onClick={() => copy(personalUrl(slug, lang, p.pin), t('personalLinkCopied', { name: p.name }))} className={btn.icon} aria-label={t('copyPersonalLink')} title={t('copyPersonalLink')}><Link2 className="w-3.5 h-3.5" /></button>
                      <button onClick={() => share(p)} className={btn.icon} aria-label={t('sharePin')} title={t('sharePin')}><Share2 className="w-3.5 h-3.5" /></button>
                      <button disabled={busy} onClick={() => onResetPin(p)} className={btn.icon} aria-label={t('resetPin')} title={t('resetPin')}><KeyRound className="w-3.5 h-3.5" /></button>
                      <button disabled={busy} onClick={() => onRemove(p)} className={`${btn.icon} hover:text-[#E87575]`} aria-label={t('remove')} title={t('remove')}><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {exclusionsFor && participants.some((x) => x.id === exclusionsFor) && (
        <ExclusionsDialog
          participant={participants.find((x) => x.id === exclusionsFor)}
          participants={participants}
          busy={busy}
          onSave={onSetExclusions}
          onClose={closeExclusions}
        />
      )}

      {sendAllOpen && (
        <SendAllDialog participants={participants} sent={sent} onSent={markSent} messageFor={messageFor} onClose={closeSendAll} />
      )}
    </div>
  );
}

function SettingsForm({ draw, busy, onSave }) {
  const { t } = useI18n();
  const [name, setName] = useState(draw.name ?? '');
  const [budget, setBudget] = useState(draw.budget ?? '');
  const [eventDate, setEventDate] = useState(draw.event_date ?? '');
  const [newAdminPin, setNewAdminPin] = useState('');
  const [wishlistEnabled, setWishlistEnabled] = useState(draw.wishlist_enabled !== false);

  const submit = async (e) => {
    e.preventDefault();
    if (await onSave({ name: name.trim(), budget, eventDate, newAdminPin, wishlistEnabled })) setNewAdminPin('');
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-4 max-w-lg`}>
      <div>
        <h2 className="text-lg font-bold text-[#FFF9EC]">{t('settingsTitle')}</h2>
        <p className="text-xs text-[#B6BDAF] mt-1">{t('settingsDesc')}</p>
      </div>
      <label className="block">
        <span className="block text-xs text-[#B6BDAF] mb-1">{t('drawName')}</span>
        <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <label className="block">
          <span className="block text-xs text-[#B6BDAF] mb-1">{t('budget')}</span>
          <textarea rows={2} maxLength={200} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder={t('budgetPlaceholder')} className={`${input} resize-y`} />
        </label>
      <label className="block">
        <span className="block text-xs text-[#B6BDAF] mb-1">{t('eventDate')}</span>
        <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={`${input} [color-scheme:dark]`} />
      </label>
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox" checked={wishlistEnabled} onChange={(e) => setWishlistEnabled(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-[#4BAE72] shrink-0"
        />
        <span>
          <span className="block text-sm text-[#F8F3E7]">{t('wishlistEnabled')}</span>
          <span className="block text-[10px] text-[#87988A] mt-0.5">{t('wishlistEnabledHint')}</span>
        </span>
      </label>
      <label className="block">
        <span className="block text-xs text-[#B6BDAF] mb-1">{t('newAdminPin')}</span>
        <input
          type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4,8}" minLength={4} maxLength={8}
          value={newAdminPin} onChange={(e) => setNewAdminPin(e.target.value.replace(/\D/g, ''))}
          className={`${input} font-mono tracking-widest text-[#E9BD65]`}
        />
        <span className="block text-[10px] text-[#87988A] mt-1">{t('newAdminPinHint')}</span>
      </label>
      <button type="submit" disabled={busy || !name.trim()} className={btn.primary}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} {t('save')}
      </button>
    </form>
  );
}
