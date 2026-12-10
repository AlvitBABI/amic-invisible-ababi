import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const translations = {
  ca: {
    appTitle: 'Amic Invisible',
    langToggle: 'EN',
    langToggleLabel: 'Switch to English',
    loading: 'Carregant...',
    footer: "Creat amb amor per l'Alvit. Bon Nadal 🎄",
    logout: 'Tancar sessió',
    cancel: 'Cancel·lar',
    confirm: 'Confirmar',
    close: 'Tancar',
    copy: 'Copiar',
    copied: 'Copiat!',
    save: 'Guardar',
    add: 'Afegir',
    remove: 'Eliminar',
    show: 'Mostrar',
    hide: 'Amagar',
    budget: 'Pressupost',
    date: 'Data',

    // Draw not found / landing
    noDrawTitle: 'Cap sorteig seleccionat',
    noDrawDesc: "Fes servir l'enllaç que t'ha enviat l'organitzador, o crea un sorteig nou.",
    drawNotFoundTitle: 'Sorteig no trobat',
    drawNotFoundDesc: "No existeix cap sorteig amb aquest enllaç. Revisa'l amb l'organitzador.",
    createNewDraw: 'Crear un sorteig nou',
    organizeAnother: 'Vols organitzar un altre sorteig?',

    // Login
    loginTitle: 'Identificació',
    loginDesc: 'Introdueix el teu PIN',
    pinPlaceholder: 'PIN',
    pinLabel: 'Codi PIN',
    enter: 'Entrar',

    // Participant
    connectedAs: 'Connectat com a {name}',
    privateAssignment: 'Assignació privada',
    hello: 'Hola, {name}! 🎁',
    revealBtn: 'Prem per descobrir a qui has de regalar',
    yourRecipient: 'El teu amic invisible és:',
    hideForSafety: 'Amagar per seguretat',
    notDrawnYet: "L'organitzador encara no ha fet el sorteig. Torna-ho a mirar més tard!",
    recipientWishes: 'Suggeriments de {name}',
    noRecipientWishes: 'Encara no ha afegit cap suggeriment.',
    myWishlist: 'La meva llista de desitjos',
    myWishlistDesc: 'La veurà només qui et faci el regal.',
    wishPlaceholder: 'Ex: un llibre, mitjons calents...',
    noMyWishes: 'Encara no has afegit cap suggeriment.',
    wishAdded: 'Suggeriment afegit',
    wishRemoved: 'Suggeriment eliminat',
    charsLeft: '{n} caràcters restants',

    // Create draw
    createTitle: 'Crea el teu sorteig',
    createDesc: "Dona-li un nom i tria el teu PIN d'organitzador. L'enllaç tindrà un sufix aleatori.",
    drawName: 'Nom del sorteig',
    drawNamePlaceholder: 'Família 2026',
    adminPin: "PIN d'organitzador",
    adminPinHint: '4 a 8 dígits. Diferent dels PINs dels participants.',
    eventDate: "Data de l'esdeveniment",
    budgetPlaceholder: 'Ex: 20-30 €, millor alguna cosa feta a mà',
    createBtn: 'Crear sorteig',
    creating: 'Creant...',
    drawCreated: 'Sorteig creat!',

    // Admin
    organizerPanel: "Panell d'organitzador",
    tabParticipants: 'Participants',
    tabSettings: 'Configuració',
    participantLink: 'Enllaç per als participants',
    participantLinkDesc: 'Enllaç general: cada persona entra amb el seu PIN. També pots enviar a cadascú el seu enllaç personal (entra directament) des de la taula.',
    adminLink: "Enllaç d'emergència de l'organitzador",
    adminLinkDesc: "Dona accés complet sense PIN. Guarda'l en un lloc segur i no el comparteixis.",
    addParticipants: 'Afegir participants',
    namePlaceholder: 'Nom del participant',
    bulkToggle: 'Enganxar una llista',
    bulkPlaceholder: 'Un nom per línia o separats per comes',
    addAll: 'Afegir tots',
    participantsAdded: '{n} participant(s) afegit(s)',
    participantsCount: '{n} participants',
    noParticipants: 'Encara no hi ha participants. Afegeix-ne almenys 3.',
    runDraw: 'Fer el sorteig',
    resetDraw: 'Reiniciar el sorteig',
    resetHint: 'Per canviar les exclusions o els participants, reinicia el sorteig i torna a fer-lo.',
    resetConfirmTitle: 'Reiniciar el sorteig?',
    resetConfirmBody: "S'esborraran totes les assignacions. Es mantenen els participants, els PINs, les llistes de desitjos i les exclusions. Després podràs fer canvis i tornar a sortejar.",
    drawResetDoneToast: 'Sorteig reiniciat. Ja pots fer canvis i tornar a sortejar.',
    min3Hint: 'Calen almenys 3 participants per fer el sorteig.',
    drawDone: 'Sorteig fet el {date}',
    drawRunToast: 'Sorteig fet!',
    lateJoin: 'Afegir participant tard',
    lateJoinDesc: 'Entra al sorteig sense canviar les assignacions de la resta (excepte una persona).',
    lateJoinToast: '{name} afegit al sorteig',
    colName: 'Nom',
    colPin: 'PIN',
    colRecipient: 'Regala a',
    colWishes: 'Desitjos',
    colActions: 'Accions',
    sharePin: 'Compartir missatge',
    shareMessage: "Hola {name}! 🎁 Entra a l'amic invisible «{draw}» amb el teu enllaç personal:\n{url}\n\nSi et demana el PIN, és el {pin}. No el comparteixis!",
    rename: 'Canviar el nom',
    renameLabel: 'Canviar el nom de {name}',
    renamedToast: 'Nom canviat a {name}',
    copyPersonalLink: 'Copiar enllaç personal',
    personalLinkCopied: 'Enllaç personal de {name} copiat',
    phone: 'Telèfon',
    addPhone: 'Afegir telèfon',
    editPhone: 'Editar telèfon',
    phonePlaceholder: '+34 600 000 000',
    phoneHint: 'Sense prefix, es posa +34.',
    phoneSaved: 'Telèfon guardat',
    sendWhatsApp: 'Enviar per WhatsApp',
    addPhoneFirst: 'Afegeix-li un telèfon primer',
    sentMark: 'Enviat',
    sendAllBtn: 'Enviar enllaços per WhatsApp',
    sendAllTitle: 'Enviar enllaços per WhatsApp',
    sendAllDesc: "Prem cada persona: s'obrirà WhatsApp amb el missatge preparat, només cal enviar-lo.",
    sendAllProgress: '{sent} de {total} enviats',
    noPhoneList: 'Sense telèfon: {names}',
    loggedIn: 'Ja ha entrat',
    loggedInList: 'Ja han entrat: {names}',
    loggedInNoPhone: "Ja ha entrat: el telèfon s'ha esborrat",
    phoneAutoDelete: "Per privacitat, el telèfon de cada persona s'esborra quan entra per primer cop, o l'endemà de l'intercanvi.",
    addExclusions: 'Afegir exclusions',
    editExclusions: 'Editar a qui no pot regalar',
    notTo: 'No pot regalar a: {names}',
    exclusionsTitle: 'A qui no pot regalar {name}?',
    exclusionsDesc: "El sorteig no assignarà a {name} cap de les persones marcades. Només funciona en un sentit: si tampoc han de regalar a {name}, marca-ho també a la seva fila.",
    exclusionsSaved: 'Exclusions guardades',
    exclusionsLocked: 'Reinicia el sorteig per canviar les exclusions',
    shareCopied: 'Missatge copiat al porta-retalls',
    resetPin: 'Nou PIN',
    resetPinConfirmTitle: 'Generar un nou PIN per a {name}?',
    resetPinConfirmBody: "L'antic PIN deixarà de funcionar.",
    resetPinToast: 'Nou PIN de {name}: {pin}',
    removeConfirmTitle: 'Eliminar {name}?',
    removeConfirmBody: 'Es perdran la seva llista de desitjos i el seu PIN.',
    removeConfirmBodyDrawn: 'Qui li regalava passarà a regalar a la persona que li tocava a {name}. Si no és possible, caldrà tornar a fer el sorteig.',
    removedToast: '{name} eliminat',
    drawResetToast: "S'ha hagut de reiniciar el sorteig. Torna'l a fer.",
    showPin: 'Mostrar PIN',
    hidePin: 'Amagar PIN',
    showRecipient: 'Mostrar destinatari',
    hideRecipient: 'Amagar destinatari',
    settingsTitle: 'Configuració del sorteig',
    settingsDesc: "L'enllaç del sorteig no es pot canviar.",
    newAdminPin: "Nou PIN d'organitzador (opcional)",
    newAdminPinHint: 'Deixa-ho buit per mantenir el PIN actual.',
    wishlistEnabled: 'Llistes de desitjos',
    wishlistEnabledHint: "Si les desactives, ningú les veurà ni les podrà modificar. Els suggeriments ja afegits es guarden i tornaran a aparèixer si les reactives.",
    settingsSaved: 'Canvis guardats',
    adminLoggedIn: 'Benvingut, organitzador',

    // Errors
    err_unauthorized: 'Accés no autoritzat. Torna a entrar.',
    err_not_found: "No s'ha trobat.",
    err_rate_limited: 'Massa intents fallits. Espera 15 minuts i torna-ho a provar.',
    err_invalid_pin: 'PIN incorrecte.',
    err_invalid_pin_format: 'El PIN ha de tenir entre 4 i 8 dígits.',
    err_invalid_name: 'El nom ha de tenir entre 1 i 60 caràcters.',
    err_duplicate_name: 'Ja hi ha un participant que es diu "{detail}".',
    err_too_many_participants: "S'ha arribat al màxim de participants.",
    err_already_drawn: "El sorteig ja està fet. Fes servir 'Afegir participant tard'.",
    err_not_drawn: 'Encara no s\'ha fet el sorteig.',
    err_min_3: 'Calen almenys 3 participants.',
    err_invalid_text: 'El suggeriment ha de tenir entre 1 i 200 caràcters.',
    err_too_many_items: 'Has arribat al màxim de 50 suggeriments.',
    err_invalid_budget: 'El pressupost pot tenir com a màxim 200 caràcters.',
    err_pin_in_use: 'Aquest PIN ja el fa servir un participant.',
    err_reset_first: 'Primer reinicia el sorteig.',
    err_wishlist_disabled: "L'organitzador ha desactivat les llistes de desitjos.",
    err_no_valid_draw: "No hi ha cap sorteig possible amb aquestes exclusions. Treu-ne alguna i torna-ho a provar.",
    err_invalid_phone: 'Telèfon no vàlid. Fes servir el format +34 600 000 000.',
    err_generic: "Alguna cosa ha fallat. Torna-ho a provar.",
  },
  en: {
    appTitle: 'Secret Santa',
    langToggle: 'CA',
    langToggleLabel: 'Canviar a català',
    loading: 'Loading...',
    footer: 'Made with love by Alvit. Merry Christmas 🎄',
    logout: 'Log out',
    cancel: 'Cancel',
    confirm: 'Confirm',
    close: 'Close',
    copy: 'Copy',
    copied: 'Copied!',
    save: 'Save',
    add: 'Add',
    remove: 'Remove',
    show: 'Show',
    hide: 'Hide',
    budget: 'Budget',
    date: 'Date',

    noDrawTitle: 'No draw selected',
    noDrawDesc: 'Use the link the organiser sent you, or create a new draw.',
    drawNotFoundTitle: 'Draw not found',
    drawNotFoundDesc: 'There is no draw at this link. Check it with the organiser.',
    createNewDraw: 'Create a new draw',
    organizeAnother: 'Want to organise another draw?',

    loginTitle: 'Sign in',
    loginDesc: 'Enter your PIN',
    pinPlaceholder: 'PIN',
    pinLabel: 'PIN code',
    enter: 'Enter',

    connectedAs: 'Signed in as {name}',
    privateAssignment: 'Private assignment',
    hello: 'Hi, {name}! 🎁',
    revealBtn: "Tap to reveal who you're gifting",
    yourRecipient: 'Your Secret Santa recipient is:',
    hideForSafety: 'Hide for privacy',
    notDrawnYet: "The organiser hasn't run the draw yet. Check back later!",
    recipientWishes: "{name}'s wishlist",
    noRecipientWishes: "They haven't added any suggestions yet.",
    myWishlist: 'My wishlist',
    myWishlistDesc: 'Only the person gifting you will see it.',
    wishPlaceholder: 'E.g. a book, warm socks...',
    noMyWishes: "You haven't added any suggestions yet.",
    wishAdded: 'Suggestion added',
    wishRemoved: 'Suggestion removed',
    charsLeft: '{n} characters left',

    createTitle: 'Create your draw',
    createDesc: 'Give it a name and choose your organiser PIN. The link gets a random suffix.',
    drawName: 'Draw name',
    drawNamePlaceholder: 'Family 2026',
    adminPin: 'Organiser PIN',
    adminPinHint: "4 to 8 digits. Must differ from participants' PINs.",
    eventDate: 'Event date',
    budgetPlaceholder: 'E.g. €20-30, ideally something handmade',
    createBtn: 'Create draw',
    creating: 'Creating...',
    drawCreated: 'Draw created!',

    organizerPanel: 'Organiser panel',
    tabParticipants: 'Participants',
    tabSettings: 'Settings',
    participantLink: 'Participant link',
    participantLinkDesc: 'General link: everyone signs in with their own PIN. You can also send each person their personal link (signs them in directly) from the table.',
    adminLink: 'Organiser emergency link',
    adminLinkDesc: "Gives full access without a PIN. Keep it somewhere safe and don't share it.",
    addParticipants: 'Add participants',
    namePlaceholder: 'Participant name',
    bulkToggle: 'Paste a list',
    bulkPlaceholder: 'One name per line or comma-separated',
    addAll: 'Add all',
    participantsAdded: '{n} participant(s) added',
    participantsCount: '{n} participants',
    noParticipants: 'No participants yet. Add at least 3.',
    runDraw: 'Run the draw',
    resetDraw: 'Reset the draw',
    resetHint: 'To change exclusions or participants, reset the draw and run it again.',
    resetConfirmTitle: 'Reset the draw?',
    resetConfirmBody: 'Every assignment will be deleted. Participants, PINs, wishlists and exclusions are kept. You can then make changes and run the draw again.',
    drawResetDoneToast: 'Draw reset. You can now make changes and run it again.',
    min3Hint: 'You need at least 3 participants to run the draw.',
    drawDone: 'Draw run on {date}',
    drawRunToast: 'Draw done!',
    lateJoin: 'Add a late participant',
    lateJoinDesc: "Joins the draw without changing anyone else's assignment (except one person).",
    lateJoinToast: '{name} added to the draw',
    colName: 'Name',
    colPin: 'PIN',
    colRecipient: 'Gifts to',
    colWishes: 'Wishes',
    colActions: 'Actions',
    sharePin: 'Share message',
    shareMessage: "Hi {name}! 🎁 Open the Secret Santa “{draw}” with your personal link:\n{url}\n\nIf it asks for a PIN, yours is {pin}. Don't share it!",
    rename: 'Rename',
    renameLabel: 'Rename {name}',
    renamedToast: 'Renamed to {name}',
    copyPersonalLink: 'Copy personal link',
    personalLinkCopied: "{name}'s personal link copied",
    phone: 'Phone',
    addPhone: 'Add phone',
    editPhone: 'Edit phone',
    phonePlaceholder: '+34 600 000 000',
    phoneHint: 'Without a prefix, +34 is assumed.',
    phoneSaved: 'Phone saved',
    sendWhatsApp: 'Send via WhatsApp',
    addPhoneFirst: 'Add a phone number first',
    sentMark: 'Sent',
    sendAllBtn: 'Send links via WhatsApp',
    sendAllTitle: 'Send links via WhatsApp',
    sendAllDesc: 'Tap each person: WhatsApp opens with the message ready, you just hit send.',
    sendAllProgress: '{sent} of {total} sent',
    noPhoneList: 'No phone: {names}',
    loggedIn: 'Logged in',
    loggedInList: 'Already logged in: {names}',
    loggedInNoPhone: 'Already logged in: phone deleted',
    phoneAutoDelete: "For privacy, each person's phone number is deleted when they first log in, or the day after the gift exchange.",
    addExclusions: 'Add exclusions',
    editExclusions: "Edit who they can't gift to",
    notTo: "Can't gift to: {names}",
    exclusionsTitle: 'Who can {name} not gift to?',
    exclusionsDesc: "The draw won't give {name} any of the people ticked. It only works one way: if they also shouldn't gift {name}, tick it in their row too.",
    exclusionsSaved: 'Exclusions saved',
    exclusionsLocked: 'Reset the draw to change exclusions',
    shareCopied: 'Message copied to clipboard',
    resetPin: 'New PIN',
    resetPinConfirmTitle: 'Generate a new PIN for {name}?',
    resetPinConfirmBody: 'The old PIN will stop working.',
    resetPinToast: "{name}'s new PIN: {pin}",
    removeConfirmTitle: 'Remove {name}?',
    removeConfirmBody: 'Their wishlist and PIN will be lost.',
    removeConfirmBodyDrawn: "Whoever was gifting them will gift {name}'s recipient instead. If that's not possible, you'll need to re-run the draw.",
    removedToast: '{name} removed',
    drawResetToast: 'The draw had to be reset. Please run it again.',
    showPin: 'Show PIN',
    hidePin: 'Hide PIN',
    showRecipient: 'Show recipient',
    hideRecipient: 'Hide recipient',
    settingsTitle: 'Draw settings',
    settingsDesc: "The draw link can't be changed.",
    newAdminPin: 'New organiser PIN (optional)',
    newAdminPinHint: 'Leave empty to keep the current PIN.',
    wishlistEnabled: 'Wishlists',
    wishlistEnabledHint: "When off, nobody can see or change them. Suggestions already added are kept and come back if you turn wishlists on again.",
    settingsSaved: 'Changes saved',
    adminLoggedIn: 'Welcome, organiser',

    err_unauthorized: 'Not authorised. Please sign in again.',
    err_not_found: 'Not found.',
    err_rate_limited: 'Too many failed attempts. Wait 15 minutes and try again.',
    err_invalid_pin: 'Wrong PIN.',
    err_invalid_pin_format: 'The PIN must be 4 to 8 digits.',
    err_invalid_name: 'Names must be 1 to 60 characters.',
    err_duplicate_name: 'There is already a participant called "{detail}".',
    err_too_many_participants: 'Participant limit reached.',
    err_already_drawn: "The draw is done. Use 'Add a late participant'.",
    err_not_drawn: "The draw hasn't been run yet.",
    err_min_3: 'At least 3 participants are required.',
    err_invalid_text: 'Suggestions must be 1 to 200 characters.',
    err_too_many_items: "You've reached the limit of 50 suggestions.",
    err_invalid_budget: 'The budget can be at most 200 characters.',
    err_pin_in_use: 'A participant already uses this PIN.',
    err_reset_first: 'Reset the draw first.',
    err_wishlist_disabled: 'The organiser has turned wishlists off.',
    err_no_valid_draw: 'No draw is possible with these exclusions. Remove some and try again.',
    err_invalid_phone: 'Invalid phone number. Use the format +34 600 000 000.',
    err_generic: 'Something went wrong. Please try again.',
  },
};

const STORAGE_KEY = 'amic-invisible:lang';
const SUPPORTED = Object.keys(translations);

// A shared link can carry ?lang=ca|en. It wins over the saved choice and is
// saved like a manual switch, so the browser keeps that language afterwards.
function urlLang() {
  try {
    const v = new URLSearchParams(window.location.search).get('lang');
    const code = v?.slice(0, 2).toLowerCase();
    return SUPPORTED.includes(code) ? code : null;
  } catch { return null; }
}

function initialLang() {
  const fromUrl = urlLang();
  if (fromUrl) return fromUrl;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (SUPPORTED.includes(saved)) return saved;
  } catch { /* storage unavailable */ }
  return 'ca';
}

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLang] = useState(initialLang);

  // Drop ?lang from the address bar once applied, so a later manual switch
  // isn't undone by a refresh.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('lang')) return;
    url.searchParams.delete('lang');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
  }, [lang]);

  const t = useCallback((key, vars) => {
    const str = translations[lang][key] ?? translations.ca[key] ?? key;
    if (!vars) return str;
    return str.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
  }, [lang]);

  // Translates an ApiError (or anything thrown) into a user-facing message.
  const tError = useCallback((err) => {
    const code = err?.code && translations[lang][`err_${err.code}`] ? err.code : 'generic';
    return t(`err_${code}`, { detail: err?.detail ?? '' });
  }, [lang, t]);

  const formatDate = useCallback((iso) => {
    if (!iso) return '';
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date(y, m - 1, d));
  }, [lang]);

  const value = useMemo(() => ({
    lang, setLang, t, tError, formatDate,
    toggleLang: () => setLang((l) => (l === 'ca' ? 'en' : 'ca')),
  }), [lang, t, tError, formatDate]);

  return createElement(I18nContext.Provider, { value }, children);
}

export function useI18n() {
  return useContext(I18nContext);
}
