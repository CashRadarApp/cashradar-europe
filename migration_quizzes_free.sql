-- Colonne tier sur les quiz (free / vip)
ALTER TABLE vip_quizzes ADD COLUMN tier TEXT NOT NULL DEFAULT 'vip';

-- Mettre les anciens quiz en VIP
UPDATE vip_quizzes SET tier = 'vip' WHERE tier IS NULL OR tier = '';

-- 15 quiz FREE (activités du jour pour les free)
INSERT INTO vip_quizzes (title, question, options_json, correct_answer, points, active, tier) VALUES
('Quiz free #1', 'Que faire en premier quand on veut mieux gérer son argent ?', '["Ignorer ses dépenses","Lister ses revenus et dépenses","Emprunter tout de suite","Supprimer son compte"]', 'Lister ses revenus et dépenses', 1, 1, 'free'),
('Quiz free #2', 'Un budget sert surtout à :', '["Dépenser sans limite","Savoir où va l''argent","Augmenter les impôts","Éviter d''épargner"]', 'Savoir où va l''argent', 1, 1, 'free'),
('Quiz free #3', 'La meilleure façon d''éviter les achats impulsifs :', '["Acheter la nuit","Attendre 24 h","Prendre 3 crédits","Fermer les yeux"]', 'Attendre 24 h', 1, 1, 'free'),
('Quiz free #4', 'Un fonds d''urgence sert à :', '["Payer les vacances de luxe","Gérer les imprévus","Acheter des actions risquées","Remplacer le salaire"]', 'Gérer les imprévus', 1, 1, 'free'),
('Quiz free #5', 'Combien de mois de dépenses vise-t-on souvent en épargne de précaution ?', '["1 jour","3 à 6 mois","10 ans","Aucune"]', '3 à 6 mois', 1, 1, 'free'),
('Quiz free #6', 'Comparer les prix avant un gros achat permet de :', '["Perdre du temps","Éviter de surpayer","Annuler le budget","Ignorer la qualité"]', 'Éviter de surpayer', 1, 1, 'free'),
('Quiz free #7', 'Un taux d''intérêt plus élevé sur un crédit signifie en général :', '["Crédit moins cher","Crédit plus cher","Aucun effet","Remboursement gratuit"]', 'Crédit plus cher', 1, 1, 'free'),
('Quiz free #8', 'Que ne faut-il jamais partager ?', '["Son pays","Son mot de passe bancaire","Sa langue","Son code parrainage public"]', 'Son mot de passe bancaire', 1, 1, 'free'),
('Quiz free #9', 'Dans CashRadar, 1 point affiché vaut environ :', '["0,01 €","2 €","100 €","Rien"]', '2 €', 1, 1, 'free'),
('Quiz free #10', 'Le bonus de parrainage est crédité :', '["En points uniquement","En euros de parrainage","Sur une carte bancaire auto","Nulle part"]', 'En euros de parrainage', 1, 1, 'free'),
('Quiz free #11', 'La limite free d''activités par 24 h est :', '["2","15","100","Illimitée"]', '15', 1, 1, 'free'),
('Quiz free #12', 'Les points de mission partenaire arrivent :', '["Au simple clic","Après confirmation du partenaire","Jamais","En cash immédiat"]', 'Après confirmation du partenaire', 1, 1, 'free'),
('Quiz free #13', 'Pour demander un retrait de points, le minimum est :', '["10 points","800 points","1 point","10 000 points"]', '800 points', 1, 1, 'free'),
('Quiz free #14', 'Le statut VIP est activé par :', '["N''importe qui","Un administrateur","Automatiquement au 1er clic","PayPal"]', 'Un administrateur', 1, 1, 'free'),
('Quiz free #15', 'Un budget équilibré signifie surtout :', '["Dépenser plus que l''on gagne","Dépenses ≤ revenus","Ne jamais épargner","Uniquement des crédits"]', 'Dépenses ≤ revenus', 1, 1, 'free');

-- 10 quiz VIP supplémentaires (en plus de ceux déjà présents)
INSERT INTO vip_quizzes (title, question, options_json, correct_answer, points, active, tier) VALUES
('Quiz VIP #A', 'Quelle règle simple aide à épargner chaque mois ?', '["Dépenser d''abord tout","Payer d''abord son épargne","Ignorer le budget","Multiplier les crédits"]', 'Payer d''abord son épargne', 2, 1, 'vip'),
('Quiz VIP #B', 'Un découvert bancaire fréquent indique souvent :', '["Une bonne gestion","Un déséquilibre budget","Plus d''épargne","Moins de risques"]', 'Un déséquilibre budget', 2, 1, 'vip'),
('Quiz VIP #C', 'Pourquoi diversifier ses placements (quand on investit) ?', '["Pour tout perdre plus vite","Pour réduire le risque global","Parce que c''est interdit","Pour payer plus de frais"]', 'Pour réduire le risque global', 2, 1, 'vip'),
('Quiz VIP #D', 'Avant de signer un crédit, il faut surtout regarder :', '["La couleur du contrat","Le coût total et le taux","Le logo de la banque","Le nombre de pages"]', 'Le coût total et le taux', 2, 1, 'vip'),
('Quiz VIP #E', 'Une dépense « besoin » vs « envie » : laquelle prioriser ?', '["Toujours l''envie","Le besoin d''abord","Ni l''un ni l''autre","Seulement les envies"]', 'Le besoin d''abord', 2, 1, 'vip'),
('Quiz VIP #F', 'Le suivi hebdomadaire des dépenses sert à :', '["Compliquer la vie","Repérer les fuites d''argent","Supprimer les revenus","Éviter d''épargner"]', 'Repérer les fuites d''argent', 2, 1, 'vip'),
('Quiz VIP #G', 'Un objectif SMART d''épargne doit être :', '["Vague","Spécifique et mesurable","Impossible","Secret et flou"]', 'Spécifique et mesurable', 2, 1, 'vip'),
('Quiz VIP #H', 'Pourquoi éviter de partager son IBAN en clair dans un chat public ?', '["Parce que c''est joli","Risque de fraude / usurpation","Pour faire plaisir à la banque","Aucune raison"]', 'Risque de fraude / usurpation', 2, 1, 'vip'),
('Quiz VIP #I', 'La limite VIP d''activités / 24 h dans CashRadar est :', '["5","15","41","Illimitée"]', '41', 2, 1, 'vip'),
('Quiz VIP #J', 'Si une offre semble « trop belle pour être vraie », on doit :', '["Cliquer sans lire","Vérifier et rester prudent","Donner son mot de passe","Envoyer de l''argent d''abord"]', 'Vérifier et rester prudent', 2, 1, 'vip');
