# LadsaStats

Head-to-head CS2 stats for matches played on Xplay.com.

The stats live in a Supabase database. Anyone can view the site; log in as an admin to edit.

- `index.html` – the page layout
- `style.css` – all the styling
- `app.js` – the site's code
- `config.js` – the database address and public key
- `supabase.js` – the Supabase library (supabase-js 2.120.1, MIT licence)
- `parser.js` – the demo reader, only loaded when an admin imports demos
- `v/` – a copy of the css/js for each version (the page loads these, so a cached page always gets matching files; old ones are cleaned up after 3 days)
- `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` – the icons
