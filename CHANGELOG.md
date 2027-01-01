# Journal des versions de MetaMCP by Mktotoy

Ce que chaque version apporte, la plus récente en premier. Le projet part de la version 2.4.22 de MetaMCP telle que maintenue par Umbrella IT Group, reprise le 21 décembre 2026. Il s'est d'abord appelé MKT Relay.

Le détail technique de chaque changement est dans [FORK.md](FORK.md), et ce qu'une mise à jour demande dans [UPGRADING.md](UPGRADING.md).

Dans un numéro de version, le premier chiffre change quand tout le monde a quelque chose à faire pour mettre à jour, le deuxième quand il y a du nouveau, le troisième pour de simples corrections.

## 3.7.0 (2027-01-01)

- Nouvel interrupteur sur la page « Clients OAuth » : « Approuver automatiquement les applications locales ». Une fois activé, une application installée sur un ordinateur n'attend plus d'administrateur, quel que soit le compte. Il faut toujours se connecter et accepter. Il est désactivé par défaut et seul un administrateur peut le changer ([#38](https://github.com/Mktotoy/metamcp/pull/38)).
- Garde-fous de cet interrupteur : au plus 20 applications jamais utilisées approuvées à la fois (les suivantes attendent un administrateur), et suppression de celles que personne n'utilise dans les 24 heures. La liste les marque « Approuvé automatiquement ».
- Même sans l'interrupteur, un administrateur qui connecte une application installée sur son ordinateur (Claude Code, Hermes…) n'a plus à l'approuver à part sur la page « Clients OAuth ». Il se connecte, accepte sur l'écran d'autorisation, et c'est fini.
- L'écran d'autorisation le prévient que son accord vaut pour toute la passerelle : les autres personnes pourront ensuite utiliser cette application, chacune avec son propre accord.
- Interrupteur désactivé, rien ne change pour les autres comptes : une application inconnue attend toujours un administrateur. Une application en attente ou refusée le reste quand on active l'interrupteur.

## 3.5.0 (2026-12-31)

- Un serveur MCP peut être mis de côté : sa configuration, ses identifiants et sa place dans les espaces sont gardés, mais le relais ne s'y connecte plus et ses outils disparaissent de tous les points d'accès. Utile pour un abonnement non renouvelé, par exemple ([#36](https://github.com/Mktotoy/metamcp/pull/36)).
- Il sort de « À reconnecter » et de « En erreur », et se retrouve sous le nouveau filtre « De côté », en fin de liste.
- « Remettre en service » le rétablit tel qu'il était. Les deux actions sont dans le menu de la ligne et sur la page du serveur.

## 3.4.0 (2026-12-31)

- Page « URI autorisées » : 27 plateformes connues (Claude, ChatGPT, Mistral, Gemini, Copilot, Perplexity, Grok, Cursor, n8n et d'autres) sont déjà là, avec leur logo et leurs adresses. Un interrupteur suffit pour les autoriser ou les refuser ([#35](https://github.com/Mktotoy/metamcp/pull/35)).
- Vos propres adresses restent en dessous, et chacune peut être désactivée sans être supprimée.
- « À confirmer » signale les plateformes dont l'éditeur ne publie pas l'adresse de retour.
- Nouvelle page Catalogue : 51 services connus classés par catégorie, revérifiés toutes les heures dans le registre MCP officiel quand la page est utilisée, et une recherche dans tout le registre. Un choix préremplit le formulaire d'ajout.
- Page des serveurs MCP : le logo de chaque serveur s'affiche devant son nom. S'il n'est pas trouvé, un administrateur peut indiquer le site dont reprendre l'icône.
- [Démo en ligne](https://mktotoy.github.io/metamcp/) avec des données fictives ([#34](https://github.com/Mktotoy/metamcp/pull/34)).

## 3.3.0 (2026-12-30)

- Un seul programme au lieu de deux : le relais sert lui-même les pages, l'API et les routes MCP sur le port 12008. Next.js est retiré. Au repos, il occupe environ 140 Mo de mémoire au lieu de 260 ([#33](https://github.com/Mktotoy/metamcp/pull/33)).
- Une adresse qui n'est pas une page répond « introuvable » au lieu de mener à la connexion.
- Les textes des quatre langues arrivent avec la page : plus de libellé technique affiché pendant le chargement.
- L'arrêt du relais est propre et immédiat, et les connexions des clients inactifs sont gardées deux minutes.
- Le projet s'appelle désormais MetaMCP by Mktotoy. Ce nom et son logo s'affichent par défaut, et les réglages `BRANDING_*` permettent toujours d'en mettre d'autres.
- README réécrit, et liste des modifications du fork dans son propre fichier, [FORK.md](FORK.md).

## 3.2.0 (2026-12-30)

- Sur téléphone, les listes de serveurs, d'espaces et de points d'accès s'affichent en cartes, état compris, sans défilement sur le côté ([#32](https://github.com/Mktotoy/metamcp/pull/32)).
- Page des serveurs : ceux à reconnecter ou en erreur passent en premier, et les actions rares sont dans un menu.
- Menu de gauche regroupé (Passerelle, Sécurité, Diagnostic, Système), avec la page ouverte mise en évidence. Sur téléphone, il se ferme après un choix.
- Points d'accès : une seule adresse affichée, celle à coller dans un client MCP. Les autres restent dans le menu de la ligne.

## 3.1.0 (2026-12-29)

- Page d'administration « URI autorisées » : les adresses de retour que les applications en ligne peuvent utiliser se voient et se modifient dans l'interface, avec celles de Claude, ChatGPT et Codex, Mistral et Gemini en un clic ([#31](https://github.com/Mktotoy/metamcp/pull/31)).

## 3.0.0 (2026-12-25)

Première version numérotée du fork. Elle réunit tout ce qui a été livré depuis le 21 décembre.

### Connexion aux serveurs MCP

- Connexion OAuth gérée par le relais, avec renouvellement automatique des jetons et jetons chiffrés ([#1](https://github.com/Mktotoy/metamcp/pull/1)).
- Autorisation depuis un téléphone : le relais ne bascule plus sans raison vers une adresse locale ([#10](https://github.com/Mktotoy/metamcp/pull/10)).
- Une autorisation refaite réutilise l'inscription existante, et une limite de débit est expliquée ([#14](https://github.com/Mktotoy/metamcp/pull/14)).
- Repérage des serveurs dont l'autorisation a expiré ([#15](https://github.com/Mktotoy/metamcp/pull/15)).
- La page d'un serveur ne s'y connecte qu'au clic ([#12](https://github.com/Mktotoy/metamcp/pull/12)).
- Filtres rapides sur la page des serveurs : OK, à reconnecter, en erreur ([#30](https://github.com/Mktotoy/metamcp/pull/30)).

### Ajout de serveurs

- Création d'un serveur MCP à partir d'un document OpenAPI ou Swagger ([#3](https://github.com/Mktotoy/metamcp/pull/3)), avec taille bornée, identifiants protégés et modification possible ([#6](https://github.com/Mktotoy/metamcp/pull/6)).
- Catalogue de serveurs du registre MCP officiel, qui préremplit le formulaire d'ajout ([#5](https://github.com/Mktotoy/metamcp/pull/5)).

### Espaces de noms et outils

- Un espace peut en inclure d'autres et suit leurs changements ([#11](https://github.com/Mktotoy/metamcp/pull/11)).
- Espaces privés par défaut et sélection groupée des serveurs ([#13](https://github.com/Mktotoy/metamcp/pull/13)).
- Poids de chaque espace en tokens, accès en lecture ou en écriture et dernière apparition de chaque outil ([#16](https://github.com/Mktotoy/metamcp/pull/16)).
- Filtres et actions groupées sur les outils, avec réglages hérités des espaces inclus ([#17](https://github.com/Mktotoy/metamcp/pull/17)).
- Les caractères permis dans un nom sont indiqués avant l'enregistrement ([#23](https://github.com/Mktotoy/metamcp/pull/23)).

### Liste allégée

- Outils épinglés et outils les plus utilisés affichés directement, à côté des quatre outils de recherche et d'appel ([#24](https://github.com/Mktotoy/metamcp/pull/24)).
- Le choix de la liste allégée reste affiché à l'ouverture du panneau ([#26](https://github.com/Mktotoy/metamcp/pull/26)).
- La page des espaces montre le poids réellement chargé à la connexion ([#28](https://github.com/Mktotoy/metamcp/pull/28)).
- Un serveur qui coupe ne fait plus refuser les outils des autres ([#29](https://github.com/Mktotoy/metamcp/pull/29)).

### Skills

- Un endpoint peut servir un dossier de skills à l'adresse `/metamcp/<nom>/skills` ([#19](https://github.com/Mktotoy/metamcp/pull/19)).

### Administration depuis un client MCP

- `/admin-mcp` : lecture des serveurs, des espaces et des outils, activation et désactivation des outils ([#18](https://github.com/Mktotoy/metamcp/pull/18)).
- Connexion par OAuth, réservée aux administrateurs ([#20](https://github.com/Mktotoy/metamcp/pull/20)).
- Création et rangement des espaces et des endpoints ([#22](https://github.com/Mktotoy/metamcp/pull/22)).
- Réglage de la présentation d'un endpoint : titre, consignes, liste allégée, favoris ([#27](https://github.com/Mktotoy/metamcp/pull/27)).

### Interface

- Interface en français ([#4](https://github.com/Mktotoy/metamcp/pull/4)).
- Application installable sur téléphone et ordinateur, qui signale les nouvelles versions ([#8](https://github.com/Mktotoy/metamcp/pull/8)).
- Icônes et logo MKT Relay ([#9](https://github.com/Mktotoy/metamcp/pull/9)).
- La connexion par fournisseur d'identité utilise celui qui est configuré ([#2](https://github.com/Mktotoy/metamcp/pull/2)).
- La connexion fonctionne aussi depuis l'adresse publique du relais ([#21](https://github.com/Mktotoy/metamcp/pull/21)).
- Les erreurs de base de données donnent leur raison ([#25](https://github.com/Mktotoy/metamcp/pull/25)).
