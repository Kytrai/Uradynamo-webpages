# UraDynamo – tuotantoon vienti

Järjestys: **Supabase → Resend → Vercel → smoke test → Cloudflare DNS**.
Älä tulosta salaisuuksia lokeihin tai commitoi niitä. Kaikki avaimet kuuluvat
Vercelin Environment Variables -asetuksiin.

---

## 1. Supabase (tietokanta)

1. Luo projekti osoitteessa <https://supabase.com/dashboard> (Free).
   - **Region: EU** (esim. *North EU (Stockholm)* tai *Central EU (Frankfurt)*) – tietosuojaseloste olettaa EU-alueen.
   - Tallenna tietokannan salasana salasanamanageriin.
2. Aja migraatiot ja perusdata. Vaihtoehto A (ei vaadi Supabase CLI:tä):
   ```bash
   # Session pooler tai suora yhteys (portti 5432):
   # Project Settings → Database → Connection string → Session pooler
   DATABASE_URL='postgresql://postgres.<ref>:<salasana>@aws-0-<region>.pooler.supabase.com:5432/postgres' \
     npm run db:migrate -- --seed
   ```
   Vaihtoehto B: `supabase link --project-ref <ref>` → `supabase db push`, ja aja
   `supabase/seed.sql` SQL Editorissa.
3. Tarkista **Table Editorista**: taulut `services`, `availability_rules`,
   `availability_exceptions`, `bookings`, `rate_limit_events`; jokaisessa **RLS enabled**.
4. Tarkista **Authentication → Policies**: vain `services`-taululla on julkinen
   lukupolitiikka (aktiiviset palvelut). Muilla tauluilla ei ole politiikkoja → julkinen API ei näe niitä.
5. Sovelluksen yhteysosoite Verceliin (`DATABASE_URL`) on **Transaction pooler** (portti **6543**).

### Varausten hallinta (MVP)

Supabase-dashboard → Table Editor:

| Tehtävä | Miten |
| --- | --- |
| Näe varaukset | `bookings`, lajittele `booking_date` |
| Peru varaus | aseta `status` = `cancelled` (aika vapautuu heti) |
| Muuta aukioloaikoja | `availability_rules` (weekday 1 = ma … 7 = su) |
| Loma / estetty päivä | lisää rivi `availability_exceptions` (`date`, kellonajat tyhjiksi = koko päivä) |
| Palvelut | `services` (nimi, kuvaus, kesto minuutteina, `active`) |

Tuplavaraus on estetty tietokannassa (`bookings_no_overlap`-exclusion constraint):
päällekkäistä aktiivista varausta ei voi syntyä edes käsin lisättäessä.
Myöhempi `/admin`-näkymä voi käyttää samaa tietomallia (lisää RLS-politiikka admin-roolille).

---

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

## 3. Vercel

1. Vercel → Add New Project → tuo GitHub-repo `arcticpearl-tech/uradynamo-webpages`
   (Framework: Next.js, oletusasetukset).
2. Environment Variables (Production ja Preview):

   | Muuttuja | Arvo |
   | --- | --- |
   | `DATABASE_URL` | Supabase transaction pooler (6543) |
   | `RESEND_API_KEY` | Resend API key |
   | `EMAIL_FROM` | `UraDynamo <ajanvaraus@uradynamo.fi>` (verifioinnin jälkeen) |
   | `EMAIL_NOTIFY_TO` | UraDynamon sisäinen osoite (ei näy sivustolla) |
   | `EMAIL_REPLY_TO` | valinnainen |
   | `RATE_LIMIT_SECRET` | `openssl rand -hex 32` |
   | `NEXT_PUBLIC_SITE_URL` | aluksi `https://<projekti>.vercel.app`, DNS-vaihdon jälkeen `https://uradynamo.fi` |

3. Deploy. Production URL näkyy muodossa `https://<projekti>.vercel.app`.
4. Smoke test productionia vastaan (ei kirjoita dataa):
   ```bash
   E2E_BASE_URL=https://<projekti>.vercel.app npx playwright test --grep-invert @writes
   ```
   Tee lisäksi yksi oikea testivaraus ja yhteydenotto selaimella ja tarkista sähköpostit;
   peru testivaraus Supabasessa (`status = cancelled`).

---

## 4. Cloudflare DNS → Vercel (uradynamo.fi)

**Ennen muutoksia:** vie nykyinen zone (Cloudflare → DNS → Records → Export) ja
tallenna se. Älä poista tai muuta MX-, SPF-, DKIM-, DMARC- tai muita TXT-tietueita.

1. Vercel → Project → Settings → Domains → lisää `uradynamo.fi` ja `www.uradynamo.fi`.
   Valitse `www.uradynamo.fi` → **Redirect to `uradynamo.fi` (308)**.
2. Vercel näyttää tarvittavat tietueet. Tyypillisesti:

   | Tyyppi | Nimi | Arvo | Proxy |
   | --- | --- | --- | --- |
   | A | `@` (uradynamo.fi) | `76.76.21.21` | **DNS only** (harmaa pilvi) |
   | CNAME | `www` | `cname.vercel-dns.com` | **DNS only** |

   Käytä aina Vercelin näyttämiä arvoja, jos ne poikkeavat yllä olevista.
   Korvaa vain nykyiset web-tietueet (`@` A/AAAA/CNAME ja `www`), älä muita.
   Jos juuressa on vanhan sivuston AAAA-tietue, poista se (muuten osa liikenteestä menee vanhaan palvelimeen).
3. Odota, että Vercel näyttää domainit *Valid Configuration* ja on myöntänyt
   HTTPS-sertifikaatin (yleensä minuutteja).
4. Päivitä `NEXT_PUBLIC_SITE_URL=https://uradynamo.fi` ja tee redeploy (canonical, sitemap ja robots).
5. Tarkista:
   ```bash
   curl -sI https://uradynamo.fi | head -1            # 200
   curl -sI https://www.uradynamo.fi | grep -i location  # → https://uradynamo.fi/
   curl -sI http://uradynamo.fi | grep -i location       # → https://
   dig MX uradynamo.fi +short                           # ennallaan
   ```

Sovelluksessa on lisäksi varmistuksena `www → apex` -redirect (`next.config.ts`).

### Myöhemmin: lsts.fi → uradynamo.fi

Kun uusi sivusto on todettu toimivaksi: Cloudflaressa `lsts.fi`-zonelle
*Rules → Redirect Rules* → kaikki pyynnöt 301 → `https://uradynamo.fi`
(tai lisää `lsts.fi` Vercel-projektiin redirect-domainiksi). Säilytä lsts.fi:n sähköpostitietueet.
