# 🎁 Amic Invisible

A small Secret Santa web app. The organiser creates a draw, adds the participants, runs the draw and sends everyone their link. Each person then sees who they're gifting and both people's wishlists.

The interface is in Catalan (default) and English.

**Live app:** https://alvitbabi.github.io/amic-invisible-ababi/

## How it works

### For the organiser

1. Open the app and **create a draw**: give it a name, choose an organiser PIN (4–8 digits) and optionally an event date and a budget. The budget is free text, so you can write things like “20-30 €, ideally something handmade”. The name is shown at the top of every page and in the WhatsApp message, and can be changed later in Settings.
2. **Add the participants**, one at a time or by pasting a list. Each person gets a random 4-digit PIN. Use the pencil next to a name to rename someone.
3. Optionally, set **exclusions**: under each name, choose who that person must not gift to (for example, couples). Exclusions only work one way, so if two people shouldn't gift each other, add the exclusion on both of their rows.
4. **Run the draw** (3 people minimum). Everyone is placed in one random chain, so nobody gets themselves, no two people get each other, and every exclusion is respected. If the exclusions make a draw impossible, the app says so.
5. **Send each person their link.** There are a few ways to do it:
   - **WhatsApp:** add a phone number to each participant, then use the WhatsApp button on their row or **"Send links via WhatsApp"** to go through everyone. WhatsApp opens with the message already written; you just press send.
   - **Share / copy:** share a ready-made message, or copy someone's personal link.
   - **General link:** share the draw's link with everyone. Each person enters their own PIN.

Once the draw has been run you can still add people late (only one existing assignment changes), remove people (the chain is relinked automatically), generate a new PIN for someone, or **reset** it. Resetting clears every assignment but keeps participants, PINs, wishlists and exclusions; you can then change the participants or exclusions and run the draw again. Exclusions can only be changed while the draw is not run.

Wishlists are on by default. You can turn them off in **Settings**: participants then no longer see their own wishlist or the one of the person they're gifting, and can't change them. Suggestions already added are kept, and show up again if you turn wishlists back on.

Keep the **organiser emergency link** somewhere safe. It opens the organiser panel without the PIN.

### For participants

- **Personal link** (`…?draw=<draw>&pin=<pin>`): click it and you're in.
- **General link** (`…?draw=<draw>`): enter your PIN.

Once in, you can see who you're gifting and their wishlist, and add ideas to your own list (if the organiser hasn't turned wishlists off). Only the person gifting you can see your list.

## Privacy and security

- The database can only be reached through specific server-side functions. The browser never gets direct access to the tables.
- PINs and phone numbers are stored encrypted. Only the organiser can read them, and participants never receive anyone else's PIN, phone number or assignment.
- After 10 failed logins in 15 minutes, logins to that draw are paused.
- Anyone with someone's personal link can open their view, so send it only to that person. Generating a new PIN for someone stops their old link from working.

## Tech stack

- [React 19](https://react.dev) + [Vite 6](https://vite.dev)
- [Tailwind CSS v4](https://tailwindcss.com) (via `@tailwindcss/vite`)
- [Supabase](https://supabase.com) (Postgres) for the data
- GitHub Pages for hosting

## Development

```bash
npm install
npm run dev       # dev server
npm run build     # production build to dist/
npm run preview   # serve the production build
```

### Project layout

```
src/
  App.jsx              # view switching (login, participant, admin…) and URL handling
  api.js               # every Supabase call (RPC only)
  i18n.js              # Catalan + English strings
  components/
    LoginScreen.jsx
    ParticipantView.jsx
    AdminPanel.jsx     # organiser panel + create-draw form
    ui.jsx             # toasts, confirm dialog, shared styles
supabase/migrations/   # database schema and functions
```

### Database

Every schema change is a SQL file in `supabase/migrations/`. The tables have row-level security enabled with no policies, and the app talks to the database only through `SECURITY DEFINER` functions (`get_draw`, `participant_login`, `add_wish`, `admin_*`, …).

## Deployment

Every push to `main` builds the app and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). The Vite `base` in `vite.config.js` must match the repository name.

---

Made with love by Alvit. Bon Nadal! 🎄
