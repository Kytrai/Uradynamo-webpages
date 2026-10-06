# UraDynamo – tuotantoon vienti

Järjestys: **Supabase → Resend → Cloudflare Workers → smoke test → domain**.
Älä tulosta salaisuuksia lokeihin tai commitoi niitä. Kaikki avaimet kuuluvat
Cloudflare Workersin salaisuuksiin tai ympäristömuuttujiin.

---

## 1. Supabase (tietokanta, kirjautuminen, kuvat)

1. Luo projekti osoitteessa <https://supabase.com/dashboard> (Free).
   - **Region: EU** (esim. *North EU (Stockholm)* tai *Central EU (Frankfurt)*); tietosuojaseloste olettaa EU-alueen.
   - Tallenna tietokannan salasana salasanamanageriin.
2. **Authentication → Sign In / Providers**:
   - *Allow new users to sign up*: **pois päältä** (ei julkista rekisteröitymistä).
   - *Email* provider: päällä (ylläpitäjät kirjautuvat sähköpostilla ja salasanalla).
   - *Site URL*: `https://uradynamo.fi`.
3. Aja migraatiot (tietokanta, RLS, Storage-bucket `media`) ja perusdata:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push            # supabase/migrations/*
   psql "<session pooler url>" -f supabase/seed.sql
   ```
   tai ilman CLI:tä: `DATABASE_URL='<session pooler, portti 5432>' npm run db:migrate -- --seed`.
4. Luo ylläpitäjä (ainoa tapa saada pääsy /adminiin):
   ```bash
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=… DATABASE_URL=… \
   ADMIN_EMAIL=<osoite> ADMIN_PASSWORD='<vähintään 12 merkkiä>' npm run admin:create
   ```
   Pääsyn poisto: `delete from public.admin_users where email = '<osoite>';`
5. Tarkista **Table Editorista**, että jokaisessa taulussa on **RLS enabled**, ja **Storage**-näkymästä
   bucket `media` (public, sallitut tyypit JPEG/PNG/WebP sekä MP4/WebM/MOV, max 50 Mt).
   Tarkista myös *Storage → Settings → Upload file size limit* ≥ 50 Mt (videot ladataan selaimesta
   suoraan Storageen kertakäyttöisellä allekirjoitetulla osoitteella).
   Videot kuluttavat tallennustilaa ja siirtokapasiteettia; Free-paketissa molemmat ovat rajallisia.
   Pitkät tai paljon katsotut videot kannattaa julkaista YouTubessa/Vimeossa ja lisätä linkkinä.
6. Sovelluksen `DATABASE_URL` on Supabasen **Transaction pooler** (portti **6543**).
7. (Suositus) Sähköpostien uudelleenyritys 5 min välein pg_cronilla, ks. `docs/BOOKING.md`.

Varausten ja sisällön hallinta tapahtuu ylläpitopaneelissa (/admin, ks. `docs/ADMIN.md`).
Supabase-dashboard on varalla teknisiin tarpeisiin.

## 2. Resend (sähköposti)

1. Luo tili <https://resend.com> ja API-avain (*Sending access*).
2. **Domainin verifiointi** (vaaditaan, jotta vahvistukset lähtevät asiakkaille):
   Resend → Domains → Add domain → `uradynamo.fi` (region EU, esim. `eu-west-1`).
   Resend näyttää tarkat tietueet; tyypillisesti:

   | Tyyppi | Nimi | Arvo |
   | --- | --- | --- |
   | MX | `send` | `feedback-smtp.eu-west-1.amazonses.com` (prioriteetti 10) |
   | TXT | `send` | `v=spf1 include:amazonses.com ~all` |
   | TXT | `resend._domainkey` | (Resendin antama DKIM-avain) |
   | TXT | `_dmarc` | `v=DMARC1; p=none;` *(vain jos DMARC-tietuetta ei vielä ole)* |

   Nämä ovat **alidomainien** (`send.`, `resend._domainkey.`) tietueita eivätkä koske
   nykyisiä juuren MX-, SPF-, DKIM- tai DMARC-tietueita. Jos `_dmarc` on jo olemassa, älä muuta sitä.
3. Ennen verifiointia: `EMAIL_FROM` voi olla `UraDynamo <onboarding@resend.dev>`,
   mutta Resend toimittaa testilähettäjältä viestejä **vain tilin omaan osoitteeseen**.
   Asiakasvahvistukset vaativat verifioidun domainin.

---

## 3. Cloudflare Workers

1. Luo Cloudflareen Workers-projekti ja yhdistä GitHub-repo `arcticpearl-tech/uradynamo-webpages`.
2. Aseta tuotantoympäristöön ympäristömuuttujat:

   | Muuttuja | Arvo |
   | --- | --- |
   | `DATABASE_URL` | Supabase transaction pooler (6543) |
   | `RESEND_API_KEY` | Resend API key |
   | `EMAIL_FROM` | `UraDynamo <ajanvaraus@uradynamo.fi>` (verifioinnin jälkeen) |
   | `EMAIL_NOTIFY_TO` | UraDynamon sisäinen osoite (ei näy sivustolla) |
   | `EMAIL_REPLY_TO` | valinnainen |
   | `RATE_LIMIT_SECRET` | `openssl rand -hex 32` |
   | `SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `SUPABASE_ANON_KEY` | Supabase publishable/anon key (ylläpidon kirjautuminen) |
   | `SUPABASE_SERVICE_ROLE_KEY` | service role key (vain palvelimella: kuvien tallennus) |
   | `CRON_SECRET` | `openssl rand -hex 32` (sähköpostien uudelleenyritys) |
   | `NEXT_PUBLIC_SITE_URL` | `https://uradynamo.fi` |

3. Julkaise projekti ja liitä siihen `uradynamo.fi` sekä `www.uradynamo.fi`.
4. **Tuotantovarmistus** (pakollinen): oikea testivaraus, idempotenssi, tuplavarauksen esto,
   admin, sähköposti ja peruutus automaattisesti:
   ```bash
   BASE_URL=https://uradynamo.fi ADMIN_EMAIL=… ADMIN_PASSWORD=… TEST_EMAIL=<luettava osoite> \
     npm run verify:production
   ```
   Tarkista lisäksi selaimella: etusivu, palvelusivut, ajanvaraus mobiilissa, yhteydenotto,
   ylläpidon kirjautuminen, tekstin muutos + julkaisu, kuvan vaihto ja ajan estäminen (docs/ADMIN.md).
5. Valvonta: aseta Cloudflaren lokeihin hälytykset tapahtumille `booking.db_unavailable`, `booking.error`,
   `email.failed`, `server.exception` (ks. docs/BOOKING.md).

---

## 4. Cloudflare-domain (uradynamo.fi)

**Ennen muutoksia:** vie nykyinen zone (Cloudflare → DNS → Records → Export) ja
tallenna se. Älä poista tai muuta MX-, SPF-, DKIM-, DMARC- tai muita TXT-tietueita.

1. Liitä `uradynamo.fi` ja `www.uradynamo.fi` Workers-projektiin. Korvaa vain nykyiset
   web-tietueet (`@` A/AAAA/CNAME ja `www`), älä sähköpostitietueita.
2. Luo Cloudflaren Redirect Rule, joka ohjaa `www.uradynamo.fi` osoitteeseen `https://uradynamo.fi`.
3. Tarkista:
   ```bash
   curl -sI https://uradynamo.fi | head -1            # 200
   curl -sI https://www.uradynamo.fi | grep -i location  # → https://uradynamo.fi/
   curl -sI http://uradynamo.fi | grep -i location       # → https://
   dig MX uradynamo.fi +short                           # ennallaan
   ```

Sovelluksessa on lisäksi varmistuksena `www → apex` -redirect (`next.config.ts`).

### Myöhemmin: lsts.fi → uradynamo.fi

Kun uusi sivusto on todettu toimivaksi, luo `lsts.fi`-zonelle Cloudflaressa
Redirect Rule, joka ohjaa kaikki pyynnöt 301-tilakoodilla osoitteeseen
`https://uradynamo.fi`. Säilytä lsts.fi:n sähköpostitietueet.
