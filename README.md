# CashRadar Europe — version corrigée

Application Telegram Mini App basée sur Cloudflare Workers + D1.

## Changements principaux
- Première page = missions **FREE uniquement**.
- Compteur des démarrages de missions sur une fenêtre glissante de 24 heures : 15 en Free, 41 en VIP.
- Contrôle serveur du quota, avec trigger D1 pour éviter le dépassement lors de requêtes simultanées.
- Espace VIP séparé : missions VIP et quiz VIP.
- Les bonus et commissions de parrainage (10 % des récompenses éligibles) sont affichés dans le solde en euros du portefeuille ; plus de solde de parrainage séparé dans l'interface.
- Les récompenses de missions restent créditées uniquement par webhook partenaire HMAC.
- Les retraits restent des demandes manuelles : aucun paiement automatique n'est déclenché.

## Déploiement D1

### Nouvelle base
Exécuter dans cet ordre :
1. `schema.sql`
2. `seed_content.sql`
3. `migration_quizzes_free.sql`
4. `migration_cashradar_v3.sql`

### Base déjà existante
- Si `vip_quizzes.tier` n'existe pas encore : exécuter `migration_quizzes_free.sql` une fois.
- Si cette migration a déjà été exécutée : ne pas la relancer (elle contient un `ALTER TABLE` non répétable).
- Exécuter ensuite `migration_cashradar_v3.sql` une seule fois.
- Ne pas réexécuter `seed_content.sql` sur une base déjà peuplée : il insère de nouvelles lignes.

Exemple :
```bash
wrangler d1 execute cashradar-db --remote --file=./migration_cashradar_v3.sql
```

Pour une nouvelle base, répéter la commande avec chaque fichier dans l'ordre ci-dessus.

## Secrets Cloudflare
```bash
wrangler secret put TELEGRAM_BOT_TOKEN
wrangler secret put PARTNER_WEBHOOK_SECRET
wrangler secret put ADMIN_TELEGRAM_ID
```

L'ID administrateur configuré doit correspondre à celui prévu dans le Worker.

## Déploiement
```bash
wrangler deploy
```

## Important avant la mise en production
Les URLs `https://example.com/...` du fichier `seed_content.sql` sont des valeurs de démonstration et doivent être remplacées par les vraies URLs partenaires. Vérifier également les montants de récompense, les budgets, le taux de conversion des points (actuellement 1 point = 2 € affichés) et le bonus de bienvenue avant d'ouvrir l'application aux utilisateurs.
