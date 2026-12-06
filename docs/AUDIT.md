# Audit ORASI — site orasi.fr et dépôt `yukojuni/orasi`

*Date : 6 décembre 2026 · Périmètre : dépôt GitHub complet (13 commits, historique inclus) et mesures de laboratoire sur orasi.fr en production.*

## 0. Comment lire ce document

Chaque constat porte une étiquette :

- **CONSTATÉ** : vérifié dans le code, la config ou `npm audit`, avec le fichier et la ligne.
- **SUPPOSÉ** : déduit du code, mais dépend d'un élément absent du dépôt (règles RLS Supabase, Edge Functions, réglages Vercel).
- **À VÉRIFIER** : impossible à contrôler d'ici. La commande ou l'URL à utiliser est fournie.

**Mesures en production.** Faites le 6 déc. 2026 avec curl et Chromium (Playwright). Profil mobile : Moto G4, 4G simulée (150 ms, 1,6 Mbit/s), CPU ralenti ×4. Profil desktop : sans bridage. Ce sont des mesures de **laboratoire**, une seule passe : elles ne remplacent pas les données terrain CrUX (§10). Non faits : TLS (SSL Labs), test des règles RLS avec la clé publique (refusé dans l'environnement d'audit), axe et lecteur d'écran, scan ZAP. Les images de couverture hébergées sur des domaines tiers n'ont pas pu se charger, donc le LCP réel peut être **plus élevé** que mesuré.

### Résultats mesurés en production

| Page | Profil | TTFB | FCP | **LCP** | **CLS** | Poids transféré |
|---|---|---|---|---|---|---|
| `/` | mobile 4G | 417 ms | 0,9 s | **5,3 s** ❌ | **0,15** ❌ | 920 Ko (dont 549 Ko d'images) |
| `/articles` | mobile 4G | 491 ms | 1,0 s | **10,7 s** ❌ | **0,11** ❌ | 1,05 Mo (dont **938 Ko de JSON**) |
| `/` | desktop | 498 ms | 0,8 s | 2,1 s ✅ | 0,06 ✅ | — |
| `/articles` | desktop | 368 ms | 0,6 s | 2,1 s ✅ | **0,46** ❌ | — |

Cibles : LCP < 2,5 s, CLS < 0,1. L'INP n'a pas été mesuré (il faut des interactions réelles).

Constats HTTP (CONSTATÉ, `curl -sI`) :
- Hébergeur **Vercel**, région `iad1` (Washington, États-Unis).
- HTML pré-rendu et servi depuis le cache (`x-vercel-cache: HIT`). Assets JS immuables, compressés en Brotli, environ 200 Ko en transfert (760 Ko décompressés). Source maps absentes (404) ✅.
- `strict-transport-security: max-age=63072000` présent (valeur par défaut de Vercel) ✅. **Absents** : CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, frame-ancestors. `access-control-allow-origin: *` sur le HTML.
- `/.env`, `/.git/HEAD` → 404 ✅. **`/robots.txt`, `/sitemap.xml`, `/mentions-legales` → 404.** `/admin` → 200.
- **`www.orasi.fr` sert la même page en 200 au lieu de rediriger** vers `orasi.fr` : contenu dupliqué.
- HTML initial de `/` et `/articles` : on y lit « Chargement des articles... », « Aucun événement à venir ». **Aucun article dans le HTML** (SEO1 confirmé).

Gravité : 🔴 Critique · 🟠 Élevée · 🟡 Moyenne · 🔵 Faible

---

## 1. Synthèse

| Domaine | Note /10 | Ce qu'il faut retenir |
|---|---|---|
| Sécurité | **2** | Next.js 15.2.4 touché par une RCE critique (React2Shell). Back-office `/admin` sans aucun contrôle d'accès côté application. Sécurité des données entièrement confiée à des règles RLS absentes du dépôt. XSS possible dans les articles. |
| Performance | **3** | **Mesuré sur mobile 4G : LCP de 5,3 s (accueil) et 10,7 s (`/articles`).** `/articles` télécharge 938 Ko de JSON. Deux icônes PNG pèsent 484 Ko pour un affichage en 24 px. CLS de 0,46 sur `/articles` en desktop. |
| Accessibilité | **4** | `lang="fr"` présent. En revanche : contrôles non focalisables, boutons-icônes sans nom, aucun lien d'évitement, titres mal hiérarchisés. |
| UX | **5** | La navigation est claire. Mais la réinitialisation du mot de passe est cassée, l'adhésion passe par HelloAsso et il n'y a pas de page 404. |
| SEO | **2** | Contenu absent du HTML initial. Un seul `<title>` pour tout le site. Ni sitemap, ni robots.txt, ni Open Graph. |
| Qualité du code | **3** | Erreurs TypeScript et ESLint ignorées au build. Aucun test. Doublons, ~25 dépendances inutilisées, README faux. |
| DevOps | **2** | Ni CI, ni Dependabot. Schéma de base non versionné. Aucune sauvegarde ni supervision documentée. |
| Conformité légale | **1** | Aucune mention légale, aucune politique de confidentialité. Numéro de téléphone demandé puis jeté. |

**Verdict (détail en §9) : ne pas réécrire tout de suite.** Il faut d'abord corriger en une semaine les 6 points critiques (P0), car le site est exposé aujourd'hui. Ensuite, migrer vers un site statique (Astro ou Next en export statique) alimenté par Supabase ou un CMS, au rythme du bureau. Le site actuel fait surtout de la publication de contenu : il n'a pas besoin d'un serveur applicatif.

---

## 2. Cartographie

| Élément | Constat |
|---|---|
| Framework | Next.js **15.2.4** (App Router), React **19.1.0**, TypeScript, Tailwind 3. Généré au départ avec v0.dev (`package.json` : `"name": "my-v0-project"`, `layout.tsx` : `generator: 'v0.dev'`). |
| Données / auth | Supabase (Postgres, Auth, 3 Edge Functions : `delete-user`, `set-user-role`, `remove-user-admin`, 2 RPC : `update_user_pseudo`, `toggle_comment_reaction`). **Leur code n'est pas dans le dépôt.** |
| Tables utilisées | `articles`, `evenements`, `videos`, `commentaires`, `commentaire_reactions`, `users`. `scripts/create-tables.sql` ne crée **pas** `evenements` ni `videos`, et indexe une table `reactions` qui n'existe pas. Le script est donc faux et inutilisable. |
| Hébergement | SUPPOSÉ Vercel (README, `.gitignore`). À VÉRIFIER : compte propriétaire. |
| Services tiers | HelloAsso (adhésion, dons), YouTube (iframes `/interviews`), Instagram (lien), Google Fonts via `next/font` (auto-hébergé au build, ✅), Gmail (`orasi.contact@gmail.com`). |
| Pages | `/`, `/articles`, `/articles/[id]`, `/events`, `/events/[id]`, `/interviews`, `/about`, `/login`, `/register`, `/profile`, `/forgot-password`, `/forgot-password/reset-password`, `/admin`. |
| Flux de données | Le navigateur interroge Supabase directement avec la clé `anon`. Il n'y a **aucune** couche serveur : ni `middleware.ts`, ni route API, ni Server Component qui lise des données. |
| Historique git | 13 commits (juil. 2025 → janv. 2026), 3 identités d'auteur pour une seule personne. **Aucun secret trouvé** dans l'historique (recherche `eyJ…`, `service_role`, `supabase.co`, `.env`, `secret`). Fichiers supprimés : `public/hero.png`, `app/evenements/page.tsx`, `scripts/seed-data.sql`. |

---

## 3. Sécurité

### S1 🔴 Next.js 15.2.4 : RCE critique et 38 avis de sécurité — CONSTATÉ
- **Preuve** : `package-lock.json` → `next@15.2.4`. `npm audit` signale 27 paquets vulnérables (2 critiques, 21 élevés). Pour `next` : **GHSA-9qr9-h5gf-34mp « RCE in React flight protocol »** (React2Shell, CVE-2025-55182 / CVE-2025-66478, exploité publiquement depuis déc. 2025), plus des contournements de middleware, des SSRF et des DoS.
- **Impact** : exécution de code à distance sur le serveur Next.js, sans authentification. L'App Router expose le protocole RSC même quand toutes les pages sont en `"use client"`. Sur Vercel, cela donne accès aux variables d'environnement du projet.
- **Correction** (aujourd'hui) :
  ```bash
  npm install next@15 react@19 react-dom@19   # dernière 15.x corrigée
  npm audit
  ```
  Ensuite, si le site est resté vulnérable en ligne après déc. 2025, **faire tourner** toutes les variables d'environnement Vercel. Le correctif seul ne suffit pas.

### S2 🔴 `/admin` accessible à tout le monde, et le « rôle admin » est modifiable par l'utilisateur — CONSTATÉ / SUPPOSÉ
- **Preuve** : `app/admin/page.tsx` ne contient **aucune** vérification d'utilisateur ni de rôle, et aucun `middleware.ts` n'existe. Le bouton Admin s'affiche selon `user.user_metadata?.role` (`components/Header.tsx:68`). Or `user_metadata` est **modifiable par l'utilisateur lui-même** via `supabase.auth.updateUser({ data: { role: "admin" } })`.
- **Impact** : n'importe quel visiteur charge l'interface d'administration. Ce qu'il peut *faire* (lire tous les `users`, supprimer des articles et des commentaires) dépend uniquement des politiques RLS et des Edge Functions, **absentes du dépôt** (SUPPOSÉ). Si une politique RLS ou une Edge Function s'appuie sur `user_metadata.role` au lieu de `public.users.role` ou de `app_metadata`, **tout inscrit peut devenir admin**.
- **Correction** :
  1. Côté base, la seule protection qui compte : RLS activée sur **toutes** les tables, écriture réservée à `exists(select 1 from users where id = auth.uid() and role = 'admin')`. Interdire à un utilisateur de modifier sa propre colonne `role`.
  2. Les Edge Functions doivent vérifier l'appelant via `auth.getUser(jwt)` puis `public.users.role`, **jamais** via `user_metadata`.
  3. Côté app, ajouter une garde dans `/admin` (redirection si pas admin), pour l'UX et non pour la sécurité.
  4. Test : créer un compte jetable et exécuter dans la console du navigateur `await supabase.from('articles').delete().neq('id','00000000-0000-0000-0000-000000000000')` **sur un projet de test**. Le résultat doit être une erreur RLS.

### S3 🔴 RLS non versionnée, donc impossible à auditer — CONSTATÉ
- **Preuve** : `scripts/create-tables.sql` ne contient aucun `ENABLE ROW LEVEL SECURITY` ni `CREATE POLICY`. Le client utilise la clé `anon` partout (`lib/supabase.ts`).
- **Impact** : si RLS est désactivée sur une table, Internet entier peut la lire et l'écrire avec la clé publique visible dans le JS. C'est le risque n°1 des projets Supabase.
- **Correction** : dans Supabase → *Advisors → Security Advisor*, corriger toutes les alertes « RLS disabled » et « policy uses user_metadata ». Puis exporter le schéma réel et le versionner :
  ```bash
  npx supabase db dump --schema public -f supabase/schema.sql
  ```
  Versionner aussi `supabase/functions/*` (les 3 Edge Functions).

### S4 🟠 XSS stockée dans les articles — CONSTATÉ
- **Preuve** : `app/articles/[id]/page.tsx:32-36`. Si `contenu` n'est pas du JSON Draft.js, il est injecté tel quel (`<p>${line}</p>`) dans `dangerouslySetInnerHTML` (l.124). `stateToHTML` rend aussi les liens et images sans filtrer `javascript:`. `react-draft-wysiwyg` a lui-même un avis XSS (bouton *Embedded*).
- **Impact** : tout compte capable d'écrire dans `articles` (un admin, ou n'importe qui si S2/S3 sont avérés) exécute du JS chez chaque lecteur et peut voler les sessions, stockées dans `localStorage` par supabase-js.
- **Correction** : `npm i isomorphic-dompurify`, puis `__html: DOMPurify.sanitize(contenuHTML)`. Échapper le texte brut. À terme, remplacer Draft.js (abandonné par Meta) par Markdown ou TipTap.

### S5 🟠 IDOR possible sur `update_user_pseudo` — SUPPOSÉ
- **Preuve** : `app/profile/page.tsx` appelle `rpc("update_user_pseudo", { uid: user.id, … })`. L'UID est **fourni par le client**.
- **Impact** : si la fonction SQL utilise `uid` au lieu de `auth.uid()`, n'importe qui renomme n'importe qui.
- **Correction** : dans la fonction, ignorer le paramètre et faire `where id = auth.uid()`. Même vérification pour `toggle_comment_reaction`.

### S6 🟠 Dépendances vulnérables et abandonnées — CONSTATÉ
`draft-js` (archivé), `react-draft-wysiwyg` (XSS, non maintenu), `react-quill`/`quill 1.3.7` (XSS, **et inutilisé**), `@supabase/auth-helpers-*` (déprécié, **inutilisé**), `@supabase/supabase-js: "latest"` (version non figée, builds non reproductibles). Les lockfiles npm et pnpm coexistent, et `pnpm-lock.yaml` est vide.
**Correction** : supprimer les paquets inutilisés (§6 Q4), figer supabase-js, supprimer `pnpm-lock.yaml`, activer Dependabot (§7).

### S7 🟡 En-têtes de sécurité absents de la config — CONSTATÉ (code) / À VÉRIFIER (prod)
`next.config.mjs` ne définit aucun en-tête. Ajouter :
```js
async headers() { return [{ source: "/(.*)", headers: [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
]}]}
```
CSP complète dans un second temps (Supabase, YouTube, HelloAsso à autoriser).

### S8 🟡 Pas de protection anti-abus sur inscription, commentaires et mot de passe oublié — CONSTATÉ
Aucun captcha, aucune limite de longueur sur les commentaires (`CommentSection.tsx`). Le mot de passe n'a aucune contrainte côté app.
**Correction** : activer Cloudflare Turnstile (gratuit) dans Supabase *Auth → Bot protection*. Imposer un mot de passe de 10 caractères minimum dans *Auth → Policies*. Ajouter une contrainte `check (char_length(contenu) <= 2000)` sur `commentaires`.

### S9 🟡 Réglages Supabase Auth à contrôler — À VÉRIFIER
Confirmation d'e-mail activée. *Leaked password protection* activée. URL de redirection limitée à `https://orasi.fr/**`. 2FA **obligatoire** sur le compte Supabase, Vercel et GitHub de chaque membre du bureau.

### S10 🔵 Erreurs techniques affichées telles quelles — CONSTATÉ
`setError(error.message)` (login, register), `alert(error.message)` (admin). Les messages bruts de Supabase s'affichent. Login : risque d'énumération des comptes faible, car Supabase renvoie un message générique. Remplacer par des messages en français.

---

## 4. Performance

> Les mesures de production sont en §0. Sur mobile, le LCP vaut 5,3 s sur l'accueil et 10,7 s sur la liste d'articles ; le CLS dépasse 0,1 partout sauf sur l'accueil desktop.

### P0 🔴 `/articles` télécharge le texte intégral de tous les articles (938 Ko) — CONSTATÉ (code + prod)
- **Preuve** : `app/articles/page.tsx:31-42` sélectionne `contenu` (JSON Draft.js complet) pour **tous** les articles, sans `.limit()`. Le texte ne sert qu'à fabriquer un extrait de 120 caractères. En production, la réponse `rest/v1/articles` pèse **937 627 octets**. L'accueil fait la même chose, en plus petit (96 Ko pour 8 articles).
- **Impact** : LCP mobile de 10,7 s sur `/articles`, et forfait data des étudiants consommé. Le poids augmente à chaque article publié.
- **Correction** (30 min) : ajouter une colonne `extrait text`, remplie à l'enregistrement dans l'admin. Sélectionner `id, titre, extrait, theme, date_publication, image_couverture, auteur`, avec une pagination `.range(0, 11)`. Gain attendu : 938 Ko → moins de 10 Ko.

### P1 🟠 Rendu 100 % client : le contenu arrive après le JS et après un aller-retour Supabase — CONSTATÉ
Les 15 pages commencent par `"use client"` et chargent leurs données dans `useEffect`. Sur mobile 4G, la chaîne devient HTML vide → JS (React + Next + Radix + Draft.js) → requête Supabase → rendu. **Impact attendu (SUPPOSÉ)** : LCP > 3 s sur mobile, aucun contenu pour les robots (§SEO1).
**Correction** : passer les pages publiques (`/`, `/articles`, `/articles/[id]`, `/events`, `/interviews`, `/about`) en Server Components avec `export const revalidate = 300` (ISR). Seuls `CommentSection`, `Header` (auth) et l'admin restent clients.

### P2 🟠 Images non optimisées — CONSTATÉ
`images.unoptimized: true` (`next.config.mjs`). 10 balises `<img>` brutes, sans `width`/`height`, sans `loading="lazy"` (risque de CLS). `public/Instagram.png` pèse **310 Ko** (image de 2500×1806 px, CONSTATÉ en prod) et `email.png` **173 Ko** (1024×1024), affichés en **24×24 px** dans le footer de toutes les pages : **484 Ko sur les 549 Ko d'images de l'accueil**. Le logo de 500×281 px est affiché en 85×48. `Instagram.svg` pèse 142 Ko (bitmap embarqué). Les images de couverture sont des URL libres saisies par les admins, sans contrainte de taille.
**Correction** : remplacer les icônes par `lucide-react` (`Instagram`, `Mail`, déjà installé) pour un gain d'environ 480 Ko. Utiliser `next/image` avec `width`/`height` et `sizes`, ou au minimum `loading="lazy" decoding="async" width height`. Stocker les couvertures dans Supabase Storage avec transformation d'image.

### P3 🟡 Bundle alourdi — CONSTATÉ / À VÉRIFIER
Draft.js et `react-draft-wysiwyg` (et Immutable.js) sont importés sur la page publique d'un article (`stateToHTML`), pas seulement dans l'admin. FullCalendar est chargé sur `/events`. Mesure :
```bash
npm i -D @next/bundle-analyzer   # puis ANALYZE=true npm run build
```
Pré-calculer le HTML à l'enregistrement de l'article (ou en Server Component) pour sortir Draft.js du bundle public.

### P4 🟡 Requêtes N+1 et requêtes non bornées — CONSTATÉ
`CommentSection` télécharge **toutes** les réactions de tous les commentaires, puis **toutes** les réactions de l'utilisateur sur tout le site (`.eq("utilisateur_id", user.id)` sans filtre d'article), et compte côté client. Même chose dans `profile`.
**Correction** : une vue SQL `commentaires_avec_compteurs` (count filtré par type), et un filtre `.in("commentaire_id", ids)` sur les réactions de l'utilisateur. Index manquants : `commentaire_reactions(commentaire_id)`, `evenements(date)`.

### P5 🔵 Iframes YouTube chargées d'emblée — CONSTATÉ
`/interviews` crée une iframe par vidéo (≈ 500 Ko à 1 Mo de JS tiers chacune) et dépose des cookies YouTube. Utiliser une façade (miniature `i.ytimg.com` + clic) et `youtube-nocookie.com`.

---

## 5. Accessibilité (RGAA 4.1 / WCAG 2.2 AA)

| # | Grav. | Constat (CONSTATÉ dans le code) | Critère | Correction |
|---|---|---|---|---|
| A1 | 🟠 | Tri des commentaires : `<span onClick>` non focalisable (`CommentSection.tsx`). Thèmes d'articles probablement de même nature (`articles/page.tsx`). | 2.1.1 Clavier | `<button type="button">` |
| A2 | 🟠 | Boutons-icônes sans nom accessible : menu mobile (`Header.tsx`), menu « ⋮ » des commentaires, actions admin (poubelle, bouclier), 👍/👎 sans `aria-pressed`. | 4.1.2 | `aria-label="Ouvrir le menu"`, `aria-expanded`, `aria-pressed` |
| A3 | 🟡 | « ORASI » en `<h1>` sur **toutes** les pages dans le Header, donc 2 `<h1>` par page (Header et contenu). Le logo `alt="Logo ORASI"` doit dire la destination (« ORASI – Accueil »). | 1.3.1 / 2.4.6 | Header en `<p>` ou `<div>`, un seul `h1` par page |
| A4 | 🟡 | Aucun lien d'évitement, pas de `<main>` sur plusieurs pages (`profile`, `admin`). | 2.4.1 | `<a href="#contenu" class="sr-only focus:not-sr-only">` |
| A5 | 🟡 | Formulaires « Mot de passe oublié » et reset : champs sans `<label>` (placeholder seul), messages non annoncés. | 3.3.2 / 4.1.3 | `<Label>` + `role="status"` |
| A6 | 🟡 | Contrastes douteux : texte blanc sur `#A8C6FF` (profil, ratio ≈ 1,8:1), badges blancs sur jaune `#f8ec24` (admin). | 1.4.3 | Texte foncé sur fonds clairs |
| A7 | 🟡 | Menu mobile plein écran sans piège ni retour de focus, et non fermable avec Échap. | 2.4.3 | Utiliser le composant `Sheet` (Radix) déjà présent |
| A8 | 🔵 | Iframes YouTube : vérifier un `title`. Liens `target="_blank"` sans indication. | 4.1.2 / 3.2.5 | `title="Interview : …"`, mention « (nouvel onglet) » |
| A9 | 🔵 | `/profile` : `<Link>` qui englobe un bloc entier, sans `key` sur l'élément racine de la boucle (bug React). | — | Déplacer `key` sur `<Link>` |

**À VÉRIFIER** : axe DevTools sur les 5 pages publiques. Clavier seul sur « trouver un article → le lire → commenter ». NVDA ou VoiceOver sur « s'inscrire » et « adhérer ». Zoom à 200 % et reflow à 320 px (le Header en `grid-cols-3` risque de déborder).

---

## 6. UX, SEO, qualité du code

### UX
| # | Grav. | Constat | Correction |
|---|---|---|---|
| U1 | 🔴 | **Réinitialisation du mot de passe cassée** — CONSTATÉ. `forgot-password/page.tsx` redirige vers `/reset-password`, mais la page est à `/forgot-password/reset-password`. Le lien de l'e-mail mène donc à une 404. | `redirectTo: \`${location.origin}/forgot-password/reset-password\`` et ajouter cette URL dans Supabase *Auth → URL configuration* |
| U2 | 🟠 | Après inscription, redirection vers `/profile` alors que l'e-mail n'est peut-être pas confirmé : l'utilisateur est renvoyé vers `/login` sans explication. | Message « Vérifie ta boîte mail » |
| U3 | 🟠 | Champ « Numéro » demandé à l'inscription mais **jamais enregistré** (`Providers.tsx`, `signUp` ignore `phone`). Collecte trompeuse (§8). | Supprimer le champ |
| U4 | 🟡 | Aucune page 404 personnalisée (`app/not-found.tsx` absent), aucun `error.tsx`. `articles/loading.tsx` renvoie `null` (écran blanc). | Ajouter ces fichiers et des squelettes |
| U5 | 🟡 | Erreurs Supabase en anglais, `alert()` et `confirm()` natifs dans l'admin. Aucun retour en cas d'échec de sauvegarde d'un article (`try/catch` sans vérifier `error`). | `sonner` (déjà installé) pour les toasts |
| U6 | 🟡 | « Adhérer » renvoie vers HelloAsso sans prévenir (changement de site). | Libellé « Adhérer (HelloAsso) ↗ » |
| U7 | 🔵 | `© 2025` codé en dur. Libellé « Evénements » sans accent dans le menu. Footer : « Newsletter » annoncé sans formulaire (README idem). | Corriger |

Heuristiques de Nielsen : *visibilité de l'état du système* (U2, U4) ; *prévention des erreurs* (suppression d'utilisateur par simple `confirm`) ; *aide à la récupération* (U1, U5) ; *cohérence* (deux pages « Événements » côté admin, `Events copy.tsx`).

### SEO
| # | Grav. | Constat | Correction |
|---|---|---|---|
| SEO1 | 🔴 | Contenu (articles, événements) **absent du HTML** : rendu client uniquement (P1). | Server Components + ISR |
| SEO1b | 🟡 | `www.orasi.fr` répond en 200 avec le même contenu au lieu de rediriger (CONSTATÉ). | Vercel → *Domains* : régler `www` sur « Redirect to orasi.fr » (308) |
| SEO2 | 🟠 | Un seul `<title>` et une seule description pour tout le site. Aucun `generateMetadata` pour les articles. Ni Open Graph ni Twitter cards : les partages Instagram ou WhatsApp n'affichent pas d'aperçu. | `generateMetadata` par article et événement, `openGraph.images` = couverture |
| SEO3 | 🟠 | Ni `sitemap.xml`, ni `robots.txt` dans le code. | `app/sitemap.ts`, `app/robots.ts` |
| SEO4 | 🟡 | URLs d'article = UUID (`/articles/3f2a…`). | Ajouter une colonne `slug` |
| SEO5 | 🔵 | Favicon en JPEG, pas de `manifest`, pas de données structurées `Organization` ou `Event`. | `app/icon.png`, JSON-LD |

### Qualité du code
| # | Grav. | Constat | Correction |
|---|---|---|---|
| Q1 | 🟠 | `typescript.ignoreBuildErrors: true` et `eslint.ignoreDuringBuilds: true` : le build passe même cassé. Aucune config ESLint, et `next lint` est déprécié. | Retirer les deux options et corriger les erreurs |
| Q2 | 🟠 | Aucun test. | Minimum : 1 test Playwright « la home affiche un article », « login », « /admin refuse un non-admin » |
| Q3 | 🟡 | Doublon exact `components/admin/Events.tsx` = `Events copy.tsx` (diff vide). `Videos.tsx` est un copier-coller du même gabarit. 46 composants `components/ui/*` dont la plupart sont inutilisés. `hooks/` et `components/ui/use-*` en double. | Supprimer et factoriser un `AdminCrudTable` |
| Q4 | 🟡 | Dépendances inutilisées : `recharts`, `react-quill`, `@supabase/auth-helpers-*`, `cmdk`, `vaul`, `input-otp`, `react-day-picker`, `react-resizable-panels`, `embla`, `sonner`… | `npx depcheck` puis désinstaller |
| Q5 | 🟡 | `any` partout dans l'admin, `params` synchrone (Next 15 attend une `Promise`), noms de colonnes mixtes FR/EN, couleurs codées en dur (`#4E3AC4` ×40) au lieu des tokens Tailwind. | Générer les types : `npx supabase gen types typescript` |
| Q6 | 🟡 | README faux : annonce Next 14, une newsletter, des favoris, un historique, des notifications et un fichier `LICENSE`, tous absents. Il pointe vers `github.com/orasi/issues`. | README de passation (§7) |
| Q7 | 🔵 | Pas de `.env.example`, pas de champ `engines` (Node), `package.json` nommé `my-v0-project`. | Ajouter |

---

## 7. DevOps, fiabilité, gouvernance

| # | Grav. | Constat | Correction |
|---|---|---|---|
| D1 | 🔴 | **Dépendance à une seule personne** : dépôt sous un compte personnel, commits d'un seul auteur. À VÉRIFIER : le propriétaire du projet Supabase, de Vercel, du domaine `orasi.fr` (registrar, date d'expiration) et de `orasi.contact@gmail.com`. | Créer une **organisation GitHub « orasi »** et y transférer le dépôt. Rattacher Vercel, Supabase et le registrar à une adresse de l'asso. Au moins 2 propriétaires par service. Gestionnaire de mots de passe partagé (Bitwarden Organizations gratuit pour 2 personnes, ou coffre KeePassXC). |
| D2 | 🟠 | Aucune CI (`.github/` absent), aucun Dependabot, aucune protection de branche. | Workflow ci-dessous et `.github/dependabot.yml` |
| D3 | 🟠 | Schéma, RLS et Edge Functions hors du dépôt : si le projet Supabase est supprimé ou mis en pause, **rien n'est reconstructible**. Le plan gratuit met en pause après 7 jours d'inactivité et ne fait pas de sauvegarde téléchargeable. | `supabase db dump` versionné (§S3) et export mensuel des données (`supabase db dump --data-only`) vers le Drive de l'asso. **Tester une restauration.** |
| D4 | 🟡 | Aucune supervision. | UptimeRobot gratuit sur `https://orasi.fr` avec alertes sur l'adresse de l'asso |
| D5 | 🟡 | E-mails de Supabase Auth envoyés par le SMTP par défaut (limité à quelques e-mails par heure, souvent en spam). À VÉRIFIER : SPF, DKIM et DMARC d'`orasi.fr`. | SMTP Brevo ou Resend (gratuit) en domaine `orasi.fr` |

CI minimale (`.github/workflows/ci.yml`) :
```yaml
on: [push, pull_request]
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npx tsc --noEmit
      - run: npm run build
      - run: npm audit --audit-level=high
```

---

## 8. Conformité légale (France / UE)

| # | Grav. | Constat | Correction |
|---|---|---|---|
| L1 | 🔴 | **Aucune mention légale** (LCEN art. 6-III). Le footer ne contient que réseaux, navigation et contact. | Page `/mentions-legales` : nom de l'association, siège, n° RNA, directeur·rice de publication (président·e en exercice), **hébergeur** (Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA), contact |
| L2 | 🔴 | **Aucune politique de confidentialité**, alors que le site crée des comptes (e-mail, pseudo, commentaires, adresse IP via Supabase). | Page `/confidentialite` : responsable de traitement, finalités, base légale (exécution du service), durée de conservation, droits (accès, rectification, effacement, portabilité), contact, droit de réclamation auprès de la CNIL. Case d'information à l'inscription. |
| L3 | 🟠 | Collecte du **numéro de téléphone** sans finalité, puis abandon (U3) : contraire au principe de minimisation (art. 5.1.c). | Supprimer le champ |
| L4 | 🟠 | **Pas de suppression de compte en libre-service** (seul un admin peut supprimer). Aucune durée de conservation : comptes et commentaires sont gardés indéfiniment. | Bouton « Supprimer mon compte » appelant une Edge Function sécurisée. Purge des comptes inactifs depuis 3 ans. |
| L5 | 🟡 | Sous-traitants hors UE ou à vérifier : Vercel (USA), YouTube (USA). À VÉRIFIER : la région du projet Supabase (choisir `eu-west`/`eu-central`). | Les lister dans la politique de confidentialité (DPF / clauses contractuelles types). Région Supabase dans l'UE. |
| L6 | 🟡 | Cookies : aucun traceur de mesure d'audience dans le code (✅). En revanche, les iframes YouTube déposent des cookies **avant tout consentement**. | `youtube-nocookie.com` et façade au clic (P5). Ainsi, pas de bandeau nécessaire. |
| L7 | 🔵 | Registre des traitements : obligatoire même pour une association. | Modèle simplifié de la CNIL (1 page) |

---

## 9. Recommandation : corriger ou refaire ?

**Les deux, dans cet ordre.**

1. **Corriger tout de suite (P0)** : le site en ligne présente aujourd'hui une RCE connue et exploitée (S1) et un back-office ouvert (S2/S3). Une refonte prendra des semaines. Ces correctifs prennent environ une journée.
2. **Puis refaire de façon plus simple**, car le stack actuel ne convient pas à des bénévoles qui changent chaque année :
   - Next.js App Router, React 19, Supabase avec RLS et Edge Functions, Draft.js : c'est beaucoup de concepts pour publier quelques articles par mois. Le moindre oubli de RLS expose toutes les données.
   - L'essentiel de la valeur (articles, événements, interviews) est du **contenu public**. Les comptes ne servent qu'aux commentaires, peu probablement utilisés (à vérifier dans la base).

**Cible recommandée** (coût : 0 €) :
- **Astro** (ou Next en export statique) hébergé sur Netlify, Vercel ou Cloudflare Pages. Le HTML est généré au build : rapide, bien référencé, sans serveur à patcher.
- Contenu édité via **Decap CMS** ou **Keystatic** (articles en Markdown dans le dépôt, interface d'édition web, pas de base de données), ou via Supabase limité à la lecture, avec écriture réservée à l'admin.
- **Abandonner les comptes et commentaires**, ou les confier à Giscus (GitHub) si le besoin est réel. On supprime ainsi l'auth, le RGPD des comptes et toute la surface d'attaque.
- Adhésions et dons : rester sur HelloAsso (déjà en place, conforme, gratuit).

Ce choix est à valider par le bureau selon un seul critère : **les commentaires et comptes membres sont-ils réellement utilisés ?** Requête Supabase : `select count(*), max(date_commentaire) from commentaires;`

---

## 10. Plan d'action priorisé

### P0 — cette semaine (≈ 1 jour)
| Action | Réf. | Effort |
|---|---|---|
| Ne plus charger `contenu` dans les listes d'articles (938 Ko → < 10 Ko), remplacer les deux icônes PNG (484 Ko) | P0 P2 | 1 h |
| Mettre à jour `next`, `react`, `react-dom` vers la dernière version corrigée. Redéployer. Faire tourner les secrets Vercel. | S1 | 1 h |
| Supabase Security Advisor : RLS activée partout. Écriture et lecture de `users` réservées à l'admin via `public.users.role`. Vérifier les 3 Edge Functions et les 2 RPC (S5). | S2 S3 S5 | 3 h |
| Garde de rôle sur `/admin`. Bouton admin basé sur `public.users.role`. | S2 | 30 min |
| `DOMPurify` sur le rendu d'article | S4 | 30 min |
| Corriger l'URL de réinitialisation du mot de passe | U1 | 10 min |
| Activer la 2FA sur GitHub, Vercel, Supabase et le registrar. Lister qui a accès. | D1 | 1 h |

### P1 — ce mois-ci
Mentions légales et politique de confidentialité (L1, L2). Suppression du champ téléphone (L3). En-têtes HTTP (S7). Turnstile et longueur maximale des commentaires (S8). Dépôt transféré à une organisation GitHub (D1). Schéma et fonctions versionnés, sauvegarde testée (S3, D3). CI et Dependabot (D2). Retrait des dépendances inutiles et de Draft.js côté public (S6, P3, Q4). Icônes remplacées (P2). README de passation (Q6).

### P2 — ce trimestre
Décision « refonte statique ou non » (§9). Sinon : Server Components et ISR (P1, SEO1), métadonnées et Open Graph (SEO2/3), accessibilité A1–A7, page 404, toasts, suppression de compte en libre-service (L4), monitoring (D4), SMTP (D5).

### À VÉRIFIER en production (impossible depuis l'environnement d'audit)
| Vérification | Commande / URL | Ce qu'il faut regarder |
|---|---|---|
| Core Web Vitals | https://pagespeed.web.dev/analysis?url=https://orasi.fr (mobile **et** desktop), puis `/articles/<id>` | LCP < 2,5 s, INP < 200 ms, CLS < 0,1 ; données terrain CrUX (probablement absentes, faute de trafic) |
| Waterfall 4G | https://www.webpagetest.org (Moto G4, 4G) | Moment où le texte de l'article apparaît, poids JS total |
| En-têtes | `curl -sI https://orasi.fr` · https://securityheaders.com/?q=orasi.fr · https://observatory.mozilla.org | HSTS, CSP, X-Content-Type-Options, `x-powered-by` |
| TLS | https://www.ssllabs.com/ssltest/analyze.html?d=orasi.fr | Note A minimum, redirection HTTP→HTTPS, `www` → apex |
| Fichiers exposés | `for p in .env .git/HEAD _next/static/chunks/main.js.map; do curl -s -o /dev/null -w "$p %{http_code}\n" https://orasi.fr/$p; done` | 404 attendu partout |
| Contenu sans JS | `curl -s https://orasi.fr/articles \| grep -c "<article\|<h2"` | > 0 attendu (probablement 0 aujourd'hui) |
| RLS réelle | Console du navigateur, connecté avec un compte **non admin** : `await supabase.from('users').select('*')` puis tenter un `update` sur `articles` | Lecture des autres profils **et** écriture : refusées |
| Accessibilité | axe DevTools / WAVE sur 5 pages, NVDA | Aucune erreur « critical » ou « serious » |
| Scan passif | `docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://orasi.fr` | Alertes « Medium » et plus |
| Domaine | `whois orasi.fr` · `dig TXT orasi.fr` · `dig TXT _dmarc.orasi.fr` | Titulaire (asso ou particulier), date d'expiration, SPF et DMARC |
| Liens cassés | `npx linkinator https://orasi.fr --recurse` | 404, redirections en chaîne |
| Contenu à jour | Lecture manuelle de `/events` et `/about` | Événements passés en tête, bureau de l'an dernier |

Déjà faits le 6 déc. 2026 (voir §0) : en-têtes, fichiers exposés, contenu sans JS, poids des pages, LCP et CLS de laboratoire. Ils restent à refaire avec PageSpeed Insights pour obtenir les données terrain.
