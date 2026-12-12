# Car Parking Bozor

Telegram bot (@car_parking_savdo_bot) and Mini App. Buyers see listings and prices and write to the admin. Only the Telegram account in `ADMIN_ID` can manage listings.

## Local preview

`npm install`, then `npm run dev`:

- Buyer: http://localhost:4173/dev/buyer
- Admin: http://localhost:4173/dev/admin

Local data is kept in `.data/`. Nothing is sent to Telegram. Tests: `npm test`.

## Deploy (Netlify)

Use the Netlify account that owns `sunny-figolla-649781`, so the address the bot already uses stays the same.

1. Open the site in Netlify and link it to this GitHub repository (Project configuration > Build & deploy > Link repository), branch `main`. Leave the build command empty; `netlify.toml` sets the rest.
2. Add the variables from `.env.example` under Environment variables. `BOT_TOKEN` is only entered there. Never commit it.
3. Deploy. After that, every push to `main` deploys by itself.
4. Once, on a computer with a filled-in `.env`: `npm run setup-bot`.

`setup-bot` moves the bot from MenuBuilder to this code and sets its commands. It refuses to run until the new site answers. Also disconnect the bot in MenuBuilder, otherwise it may take the bot back.

## Where things are

- `src/shop.mjs`: listings, categories, buyer requests
- `src/bot.mjs`: bot commands and replies
- `src/app.mjs`: API and the admin check
- `public/`: Mini App (`js/shop.js` buyer, `js/admin.js` admin)
