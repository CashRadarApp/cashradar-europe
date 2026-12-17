-- =========================================================
-- CASHRADAR EUROPE — CONTENU INITIAL
-- 15 missions free + 3 VIP + 10 quiz VIP
-- À exécuter UNE FOIS dans la Console D1
-- =========================================================

-- Nettoyage optionnel des anciennes démos (décommente si besoin)
-- DELETE FROM missions WHERE partner LIKE '%Demo%' OR partner LIKE '%VIP%';
-- DELETE FROM vip_quizzes;

-- ========== 15 MISSIONS FREE ==========
INSERT INTO missions (title, description, country, tier, points, partner, url, budget_points, verification, active) VALUES
('Offre bienvenue France', 'Inscris-toi via le lien et valide ton email. Les points arrivent après confirmation du partenaire.', 'FR', 'free', 3, 'Partenaire FR', 'https://example.com/mission-01', 300, 'partner_webhook', 1),
('Essai service mobile', 'Crée un compte et lance l''essai. Récompense uniquement après validation partenaire.', 'ALL', 'free', 4, 'Partenaire EU', 'https://example.com/mission-02', 400, 'partner_webhook', 1),
('Inscription newsletter pro', 'Inscris-toi à la newsletter et confirme le mail. Points après confirmation.', 'FR', 'free', 2, 'Partenaire Media', 'https://example.com/mission-03', 200, 'partner_webhook', 1),
('Compte démo banque en ligne', 'Ouvre un compte démo. Validation partenaire obligatoire pour les points.', 'BE', 'free', 5, 'Partenaire BE', 'https://example.com/mission-04', 500, 'partner_webhook', 1),
('Application budget gratuite', 'Télécharge et crée un profil. Points crédités après confirmation.', 'ALL', 'free', 3, 'Partenaire App', 'https://example.com/mission-05', 300, 'partner_webhook', 1),
('Sondage consommation 2 min', 'Réponds au sondage court. Validation partenaire requise.', 'FR', 'free', 2, 'Partenaire Survey', 'https://example.com/mission-06', 200, 'partner_webhook', 1),
('Inscription cashback test', 'Crée ton compte cashback test. Points après validation.', 'ES', 'free', 4, 'Partenaire ES', 'https://example.com/mission-07', 400, 'partner_webhook', 1),
('Essai outil productivité', 'Active l''essai 7 jours. Récompense après confirmation partenaire.', 'ALL', 'free', 5, 'Partenaire SaaS', 'https://example.com/mission-08', 500, 'partner_webhook', 1),
('Compte démo investissement', 'Ouvre un compte démo. Aucun dépôt réel demandé.', 'DE', 'free', 6, 'Partenaire DE', 'https://example.com/mission-09', 600, 'partner_webhook', 1),
('Inscription programme fidélité', 'Inscris-toi au programme. Points après confirmation email.', 'FR', 'free', 3, 'Partenaire Retail', 'https://example.com/mission-10', 300, 'partner_webhook', 1),
('Test comparateur assurance', 'Lance une simulation. Validation partenaire pour crédit.', 'ALL', 'free', 4, 'Partenaire Compare', 'https://example.com/mission-11', 400, 'partner_webhook', 1),
('Création profil freelancing', 'Crée un profil basique. Points après validation.', 'FR', 'free', 3, 'Partenaire Work', 'https://example.com/mission-12', 300, 'partner_webhook', 1),
('Essai app sport / santé', 'Inscris-toi et complète le profil. Confirmation partenaire.', 'BE', 'free', 3, 'Partenaire Health', 'https://example.com/mission-13', 300, 'partner_webhook', 1),
('Inscription formation courte', 'Inscris-toi à la session découverte. Points après confirmation.', 'ALL', 'free', 5, 'Partenaire Edu', 'https://example.com/mission-14', 500, 'partner_webhook', 1),
('Compte démo e-commerce', 'Crée un compte vendeur démo. Validation partenaire obligatoire.', 'ES', 'free', 4, 'Partenaire Shop', 'https://example.com/mission-15', 400, 'partner_webhook', 1);

-- ========== 3 MISSIONS VIP ==========
INSERT INTO missions (title, description, country, tier, points, partner, url, budget_points, verification, active) VALUES
('Offre VIP Premium A', 'Mission réservée VIP. Validation partenaire obligatoire.', 'FR', 'vip', 12, 'Partenaire VIP', 'https://example.com/vip-01', 1200, 'partner_webhook', 1),
('Offre VIP Premium B', 'Mission réservée VIP. Points après confirmation partenaire.', 'ALL', 'vip', 15, 'Partenaire VIP', 'https://example.com/vip-02', 1500, 'partner_webhook', 1),
('Offre VIP Premium C', 'Mission réservée VIP haut de gamme.', 'ALL', 'vip', 20, 'Partenaire VIP', 'https://example.com/vip-03', 2000, 'partner_webhook', 1);

-- ========== 10 QUIZ VIP ==========
INSERT INTO vip_quizzes (title, question, options_json, correct_answer, points, active) VALUES
('Quiz budget #1', 'Quel pourcentage de revenus est souvent conseillé pour l''épargne de précaution ?', '["5 %","10 à 20 %","50 %","90 %"]', '10 à 20 %', 2, 1),
('Quiz budget #2', 'Que signifie un budget équilibré ?', '["Dépenser plus que l''on gagne","Dépenses = revenus (ou moins)","Ne jamais épargner","Uniquement des crédits"]', 'Dépenses = revenus (ou moins)', 2, 1),
('Quiz épargne #1', 'À quoi sert principalement un fonds d''urgence ?', '["Acheter des actions","Couvrir des imprévus","Payer les vacances","Investir en crypto"]', 'Couvrir des imprévus', 2, 1),
('Quiz épargne #2', 'Combien de mois de dépenses courantes vise-t-on souvent en fonds d''urgence ?', '["1 semaine","1 mois","3 à 6 mois","2 ans"]', '3 à 6 mois', 2, 1),
('Quiz conso #1', 'Quelle habitude aide le plus à réduire les dépenses impulsives ?', '["Acheter la nuit","Attendre 24 h avant d''acheter","Ignorer son budget","Multiplier les cartes"]', 'Attendre 24 h avant d''acheter', 2, 1),
('Quiz conso #2', 'Pourquoi comparer les prix avant un achat important ?', '["Pour perdre du temps","Pour éviter de surpayer","Parce que c''est obligatoire","Pour annuler le budget"]', 'Pour éviter de surpayer', 2, 1),
('Quiz crédit #1', 'Que regarde surtout un prêteur avant d''accorder un crédit ?', '["La couleur du téléphone","La capacité de remboursement","Le nombre d''amis","Le signe astrologique"]', 'La capacité de remboursement', 2, 1),
('Quiz crédit #2', 'Un taux d''intérêt plus élevé signifie en général :', '["Un crédit moins cher","Un crédit plus cher","Aucun impact","Un remboursement plus court automatique"]', 'Un crédit plus cher', 2, 1),
('Quiz parrainage #1', 'Dans CashRadar, le bonus de parrainage est crédité :', '["En points uniquement","En euros de parrainage","En cash immédiat sur carte","Nulle part"]', 'En euros de parrainage', 2, 1),
('Quiz sécurité #1', 'Que ne faut-il jamais partager dans l''app ?', '["Son pays","Son vrai IBAN / mot de passe bancaire","Son code de parrainage","Sa langue"]', 'Son vrai IBAN / mot de passe bancaire', 2, 1);
