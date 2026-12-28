---
titre: Pourquoi MotionStudio
court: Pourquoi MotionStudio
description: L'idée de départ, les principes qui tranchent les décisions, et les cas où il vaut mieux prendre un autre outil.
---

Un petit produit a besoin d'un film à chaque lancement, à chaque grosse fonction, pour chaque réseau. Le faire à la main dans un logiciel de montage prend une journée. Le demander à une IA générative donne de belles images d'un produit qui n'est pas le tien.

Alexis Morain, freelance, avait ce problème pour ses propres sites. MotionStudio est né en décembre 2026 comme un outil personnel, puis est devenu un logiciel libre le même mois. Une seule personne le fait et le maintient.

## L'idée

Un film de lancement montre surtout des choses qui existent déjà : ton site, tes couleurs, tes chiffres, une phrase de client. Tout cela est sur ta page. Il manque un ordre, un rythme et une mise en scène.

MotionStudio partage donc le travail. Le modèle d'IA fait ce qu'il fait bien, choisir et écrire. Le moteur fait ce qu'une machine fait bien, mesurer et refuser. Toi, tu décides si le film est bon.

Le modèle ne dessine pas de pixels. Il écrit un [storyboard](/docs/storyboard/), un fichier de texte que des gabarits transforment en images. C'est pour cela que ton logo reste ton logo, qu'un titre se corrige sans tout refaire, et que le même film sort en quatre formats.

## Les principes

### Un film ne ment pas

Un chiffre affiché doit se trouver sur la page étudiée ou dans ton brief. Une citation est recopiée mot pour mot. Un nom propre posé sur une capture doit venir du site capturé. Si le modèle invente, le moteur refuse sa réponse et lui dit pourquoi. Le détail est dans [Contrôles](/docs/controles/).

### Le contrôle est du code

Demander poliment à un modèle de ne pas dépasser du cadre ne suffit pas. Chaque texte est mesuré dans un vrai navigateur, à l'image où il doit être lisible. Une consigne peut être oubliée, une mesure non.

### Ta machine, tes fichiers

Un film est un dossier : du JSON, des images, des sons, un MP4. Il se copie, se versionne, se modifie dans un éditeur de texte. Si MotionStudio disparaît demain, tes films et leurs sources restent chez toi.

### Ton modèle, ta facture

MotionStudio ne revend pas d'IA. Tu paies ton fournisseur, ou rien avec un modèle local. Un [plafond de dépense](/docs/donnees-et-couts/) de 2 $ par film protège des boucles qui dérapent quand la clé se paie à l'appel.

### Rien derrière un mur

Pas de compte, de filigrane, de crédits ni de version payante. Un don aide à payer le temps passé et n'ouvre aucune fonction.

### Dire ce qui ne marche pas

Un film plus long que demandé est signalé avec sa raison. Une voie non vérifiée est écrite comme telle dans l'interface. Cette doc suit la même règle.

## Ce que ça donne

Les six films de la galerie ont été faits en 49 secondes à 1 min 53 de calcul chacun, sur un Mac Apple Silicon aux caches chauds, temps de relecture exclu. Deux sont sortis bruts, quatre ont été retouchés. Les commandes, les essais ratés et les coûts sont dans [`docs/exemples.md`](https://github.com/alexis-morain/motionstudio/blob/main/docs/exemples.md).

## Quand prendre autre chose

- Tu veux des images réalistes ou des personnages : prends un générateur vidéo. MotionStudio peut intégrer un plan généré, ce n'est pas son métier.
- Tu montes des rushes, une interview ou un vlog : prends un logiciel de montage. La scène face caméra couvre une prise courte, pas un vrai montage.
- Tu veux tout régler à l'image près : écris directement en [Remotion](https://www.remotion.dev), le moteur de rendu dont MotionStudio se sert.
- Ton entreprise compte plus de trois personnes : il te faut une licence Remotion avant de t'en servir. Voir [Licences](/docs/licences/).
- Tu es sous Linux : la ligne de commande marchera peut-être. Personne ne l'a testée.

## Ce qui reste fragile

MotionStudio est réglé sur Claude. Les autres modèles en ligne passent par les mêmes contrôles, sans avoir été mesurés. Les petits modèles locaux écrivent un storyboard et ratent la plupart des scènes libres. L'app Windows n'est pas signée et n'a pas encore tourné sur un vrai PC. La ligne de commande ne parle que français.
