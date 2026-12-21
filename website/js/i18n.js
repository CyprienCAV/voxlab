/**
 * VOXLAB — Full Bilingual FR / EN Localization Engine (Garry's Mod RP Focus)
 *
 * Detects browser language on first visit (defaults to FR) and switches
 * all DOM copy instantaneously without reloading.
 */

const STORAGE_KEY = 'voxlab_website_lang';

export const DICTIONARY = {
  fr: {
    meta: {
      title: 'VOXLAB — Modificateur de voix & Soundboard léger pour Garry’s Mod RP',
      description:
        'Modificateur de voix temps réel et Soundboard natif Rust pensé pour Garry’s Mod RP sur Windows 10/11. Léger face au moteur Source, gratuit, open-source MIT.',
    },
    nav: {
      voices: 'Voix',
      soundboard: 'Soundboard',
      guide: 'Guide GMod',
      voxcode: 'VoxCode',
      request: 'Proposer',
      requestLong: 'Demander une voix / un son',
      faq: 'FAQ',
      themeLabel: 'Thème',
      langLabel: 'Langue',
      githubLabel: 'Code source GitHub VOXLAB',
      menuOpen: 'Ouvrir le menu',
      menuClose: 'Fermer le menu',
    },
    hero: {
      eyebrow: 'Conçu pour Garry’s Mod RP · Windows 10 / 11',
      title: 'Ta voix et ton Soundboard, taillés pour Garry’s Mod RP.',
      subtitle:
        'Un modificateur de voix temps réel et un Soundboard intégrés dans une seule application native Rust. Le moteur Source sollicite déjà fortement le processeur sur les serveurs RP chargés — VOXLAB reste volontairement léger, clair et gratuit.',
      facts: {
        native: 'App native Rust · Légère avec Source',
        soundboard: 'Soundboard & raccourcis intégrés',
        license: 'Gratuit · Open-Source MIT · Sans compte',
      },
    },
    releases: {
      loadingBadge: 'Vérification de la version…',
      loadingDesc: 'Recherche du dernier installateur Windows disponible.',
      latestBadge: 'Dernière version',
      publishedOn: 'Publiée le',
      sizeUnit: 'Mo',
      ctaInstallExe: 'Installer VOXLAB (.exe)',
      ctaPortable: 'Version portable (.zip)',
      devBadge: 'v1.0 en préparation',
      devMeta: 'Windows 10 / 11 (64-bit)',
      devDesc:
        'L’installateur Windows v1.0 est en cours de finalisation. Aucun fichier bricolé ni lien factice : le bouton direct s’activera automatiquement dès la publication.',
      ctaSoon: 'Installateur .exe — v1.0 bientôt disponible',
      ctaPreviewGuide: 'Voir le guide GMod (3 étapes)',
      postDownloadTitle: 'Téléchargement lancé — les 2 étapes suivantes',
      postDownloadStep1: 'Lance l’installeur VOXLAB (clique sur « Informations complémentaires » → « Exécuter quand même » si SmartScreen s’affiche).',
      postDownloadStep2: 'Ouvre l’assistant VB-CABLE intégré dans VOXLAB puis choisis « VoxLab Microphone » dans Steam.',
      postDownloadGuide: 'Ouvrir le guide complet Garry’s Mod ↓',
      osBannerDesktop: 'VOXLAB est une application Windows 10/11. Ouvre cette page sur ton PC Windows pour l’installer.',
      osBannerMobile: 'Tu consultes cette page sur mobile : ouvre-la sur ton PC Windows 10/11 pour installer VOXLAB.',
      osCopyLink: 'Copier le lien',
      osCopied: 'Lien copié !',
    },
    smartscreen: {
      trigger: 'Windows SmartScreen & empreintes SHA-256',
      p1: 'VOXLAB est un logiciel libre et gratuit, compilé sans certificat commercial payant (signature EV). Lors du premier lancement, Windows SmartScreen peut donc afficher un écran bleu préventif — clique simplement sur « Informations complémentaires » puis « Exécuter quand même ».',
      p2: 'Chaque installateur officiel est généré automatiquement par des builds publics reproductibles : tu peux inspecter tout le code source, vérifier l’historique de compilation et contrôler les empreintes SHA-256 ci-dessous.',
      checksumTitle: 'Empreintes SHA-256 de la release (SHA256SUMS.txt)',
      checksumDownload: 'Télécharger SHA256SUMS.txt',
      checksumPending: 'Les empreintes SHA-256 (SHA256SUMS.txt) s’afficheront ici automatiquement dès la sortie de la v1.0.',
      linkSource: 'Inspecter le code source sur GitHub',
      linkActions: 'Voir les builds publics GitHub Actions',
    },
    catalog: {
      eyebrow: 'Voix RP',
      title: '5 voix vitrine pensées pour rester lisibles sur GMod.',
      subtitle:
        'La compression vocale du moteur Source écrase vite les effets trop chargés. Ces 5 voix sont équilibrées pour rester parfaitement compréhensibles en jeu, sans saturer les oreilles de ton escouade.',
      builtinBadge: 'Incluse',
      tryCurve: 'Voir la courbe',
      sampleSoon: 'Extrait Avant / Après bientôt disponible',
      sampleBefore: 'Avant',
      sampleAfter: 'Après',
      samplePlay: 'Écouter l’extrait',
      tiers: {
        'ultra-light': 'Ultra-léger',
        light: 'Léger',
        medium: 'Moyen',
        heavy: 'Intense',
      },
      moreCard: {
        title: '+ packs .voxpack à la demande dans l’app',
        desc: 'Géant, Caverne, Mégaphone, Narrateur, Spectre, Casque… Télécharge uniquement les voix dont tu as besoin en 1 clic dans VOXLAB, et supprime-les quand tu veux.',
        cta: 'Suggérer une voix →',
      },
    },
    studio: {
      eyebrow: 'Interface Studio',
      title: 'Ajuste ta voix au demi-ton près.',
      subtitle:
        'Teste l’ergonomie du Studio en direct : déplace Pitch et Formants, compare les modes Live et Studio, et essaie les 5 thèmes de l’application.',
      windowSub: 'Voice Lab · Custom Pitch & Formants',
      themeLabel: 'Thème',
      chain: {
        micLabel: 'Entrée',
        micValue: 'Ton micro (48 kHz)',
        cleanLabel: 'Clean Mic',
        cleanValue: 'Anti-bruit IA · Gate · Limiter',
        dspLabel: 'Pitch & Formants',
        dspLive: 'Mode Live (réactif en jeu)',
        dspStudio: 'Mode Studio (fidélité max)',
        outLabel: 'Sortie GMod',
        outValue: 'VoxLab Microphone',
      },
      vizTitle: 'Courbe harmonique & timbre vocal',
      vizRef: 'Voix d’origine',
      vizShifted: 'Voix sculptée',
      vizWindowLive: 'Mode Live · Jeu & RP',
      vizWindowStudio: 'Mode Studio · Haute précision',
      pitchLabel: 'Pitch (Hauteur)',
      formantLabel: 'Formants (Timbre vocal)',
      unitSt: 'st',
      latencyLabel: 'Mode de traitement',
      modeLiveTitle: 'Live',
      modeLiveMeta: 'Réactif · Idéal Garry’s Mod',
      modeStudioTitle: 'Studio',
      modeStudioMeta: 'Fidélité max · Dialogues posés',
      preserveFormants: 'Préserver le timbre (formants liés)',
      reset: 'Réinitialiser',
      disclaimer:
        'Aperçu visuel interactif — aucun son n’est traité dans le navigateur : le moteur audio natif Rust tourne localement dans l’application Windows.',
    },
    soundboard: {
      eyebrow: 'Soundboard intégré',
      title: 'Tes bruitages RP au bout des touches, sans logiciel en plus.',
      subtitle:
        'Déclenche une cloche de navire, une corne de brume ou un squelch radio en plein RP sans quitter Garry’s Mod et sans jamais saturer le vocal.',
      features: {
        hotkeys: {
          title: 'Raccourcis reconfigurables',
          desc: 'Choisis librement tes touches pour éviter tout conflit avec ton Push-to-Talk GMod ou tes binds de jeu.',
        },
        prelisten: {
          title: 'Pré-écoute casque seule',
          desc: 'Vérifie un son uniquement dans ton casque avant de le jouer sur le serveur.',
        },
        normalize: {
          title: 'Normalisation anti-saturation',
          desc: 'Ajuste automatiquement le niveau sonore des clips pour préserver les oreilles des autres joueurs.',
        },
        controls: {
          title: 'Hold-to-Voice & bouton Panique / HRP',
          desc: 'Ne joue un son que tant que la touche est maintenue, ou coupe tout net en une fraction de seconde pour parler HRP.',
        },
        import: {
          title: 'Glisser-déposer .mp3 / .wav / .ogg',
          desc: 'Ajoute tes propres bruitages locaux en un geste — aucun compte ni envoi sur un serveur.',
        },
      },
      includedTitle: 'Sons RP originaux & synthétisés inclus par défaut',
      includedNote: '100 % originaux et générés localement — prêts dès le premier lancement.',
      includedList: {
        s1: 'Sonnerie originale façon escargot',
        s2: 'Déclic mécanique',
        s3: 'Cloche de navire',
        s4: 'Corne de brume',
        s5: 'Tonnerre',
        s6: 'Squelch radio',
        s7: 'Bip censure 1 kHz',
      },
      previewTitle: 'Aperçu visuel des pads',
      previewBadge: 'Aperçu visuel',
      prelistenBtn: 'Pré-écoute casque',
      holdBtn: 'Hold-to-Voice',
      panicBtn: 'Panique / HRP',
      previewIdle: 'Clique sur un pad ci-dessus pour visualiser son déclenchement.',
      previewActive: 'Pad « {name} » ({key}) — {route}',
      previewRouteGmod: 'diffusé vers VoxLab Microphone (GMod).',
      previewRouteHeadphones: 'pré-écoute casque uniquement (non envoyé en jeu).',
      previewRouteHold: 'mode Hold-to-Voice actif tant que la touche est maintenue.',
      previewPanic: 'Panique / HRP : tous les sons coupés instantanément et voix claire active.',
      previewDisclaimer: 'Aperçu visuel interactif sans fichier audio externe — la lecture temps réel tourne dans l’app Windows.',
      pads: {
        snail: { name: 'Sonnerie Escargot', meta: 'Sonnerie RP originale' },
        bell: { name: 'Cloche de Navire', meta: 'Ambiance pont / port' },
        horn: { name: 'Corne de Brume', meta: 'Signal grave longue portée' },
        squelch: { name: 'Squelch Radio', meta: 'Fin de transmission' },
      },
    },
    guide: {
      eyebrow: 'Guide Garry’s Mod',
      title: 'Prêt à jouer en 3 étapes concrètes.',
      subtitle:
        'Comprends en un coup d’œil le trajet de ta voix, puis règle ton micro Steam une seule fois : Garry’s Mod le reprend automatiquement.',
      flow: {
        title: 'Trajet audio en temps réel',
        hint: 'Clique sur une étape pour voir son rôle',
        hrpBtn: 'Tester le contournement HRP',
        stepBadge: 'Étape {index} / {total}',
        bypassBadge: 'Mode HRP · Contournement actif',
        hrpHint: 'Astuce : le bouton Panique / HRP contourne instantanément le Rack DSP pour parler avec ta vraie voix.',
        hrpActiveNote: 'En mode HRP, ta voix passe directement de Clean Mic vers VoxLab Mic sans aucun effet ni bruitage.',
        nodes: {
          mic: 'Micro',
          clean: 'Clean Mic',
          dsp: 'Rack DSP / Soundboard',
          vbcable: 'VoxLab Mic',
          gmod: 'Steam / GMod',
        },
        stages: {
          mic: {
            title: '1. Ton micro physique',
            desc: 'VOXLAB capte directement ton casque ou micro USB via Windows (WASAPI 48 kHz), sans toucher aux réglages des autres logiciels.',
          },
          clean: {
            title: '2. Clean Mic intégré',
            desc: 'Filtre les bruits de clavier et de ventilateur (anti-bruit IA + Noise Gate + limiteur) avant les effets pour garder une voix propre et intelligible.',
          },
          dsp: {
            title: '3. Rack DSP & Soundboard',
            desc: 'Applique ta voix RP active (Escargophone, Radio QG, Entité…) et mixe tes pads Soundboard au bon niveau sonore.',
            hrpDesc: 'Contourné instantanément ! En mode Panique / HRP, tous les effets vocaux et sons en cours se coupent net pour parler normalement hors-RP.',
          },
          vbcable: {
            title: '4. VoxLab Microphone (VB-CABLE)',
            desc: 'Le signal propre est envoyé dans le câble virtuel VB-CABLE signé Microsoft, renommé « VoxLab Microphone » par l’assistant intégré.',
          },
          gmod: {
            title: '5. Steam & Garry’s Mod',
            desc: 'Garry’s Mod utilise directement le périphérique voix configuré dans Steam. Une fois sélectionné, ton RP vocal et ton Soundboard fonctionnent sur tous les serveurs.',
          },
        },
      },
      steps: {
        s1: {
          title: 'Installer VOXLAB',
          desc: 'Lance l’installateur Windows (.exe) ou décompresse la version portable (.zip) dans le dossier de ton choix.',
          code: 'VOXLAB-Setup.exe · ou Portable .zip',
        },
        s2: {
          title: 'Activer VB-CABLE via l’assistant',
          desc: 'Dans VOXLAB, suis l’assistant intégré pour activer le câble audio signé Microsoft — il apparaît ensuite proprement sous le nom « VoxLab Microphone ».',
          code: 'Assistant intégré → VoxLab Microphone',
        },
        s3: {
          title: 'Choisir VoxLab Microphone dans Steam',
          desc: 'Ouvre Steam → Amis & Chat → Paramètres → Voix et sélectionne « VoxLab Microphone » (et comme micro par défaut Windows si besoin). Garry’s Mod l’utilise aussitôt.',
          code: 'Steam → Voix → VoxLab Microphone',
        },
      },
    },
    voxcode: {
      eyebrow: 'Inspecteur VoxCode',
      title: 'Vérifie un code VOX1: avant de l’importer.',
      subtitle:
        'Un joueur partage une voix sur Discord sous forme de texte VOX1: ? Colle-le ici pour inspecter instantanément son nom, ses réglages et ses effets — 100 % localement dans ton navigateur.',
      inputLabel: 'Code VoxCode (VOX1:...)',
      placeholder: 'Colle ici un code commençant par VOX1:…',
      inspect: 'Inspecter',
      example: 'Tester un exemple',
      copy: 'Copier',
      copied: 'Copié !',
      clear: 'Effacer',
      privacyNote: 'Décodage local (Base64URL + Deflate) — rien n’est envoyé sur un serveur.',
      idleHint: 'Colle un code VOX1: ou clique sur « Tester un exemple » pour afficher les effets d’une voix.',
      errorTitle: 'Impossible de décoder ce VoxCode',
      by: 'Par',
      nodesCount: '{count} effets DSP',
      macrosTitle: 'Curseurs rapides (Macros)',
      effectsTitle: 'Chaîne d’effets DSP',
      noEffects: 'Aucun effet DSP actif (voix claire Clean Mic uniquement).',
      transitionCrossfade: 'Transition douce (Crossfade 80 ms)',
      transitionGlitch: 'Transition Glitch (80 ms)',
      errors: {
        EMPTY: 'Le champ est vide : colle un code commençant par VOX1:.',
        BAD_PREFIX: 'Ce texte ne commence pas par le préfixe attendu « VOX1: ».',
        TOO_LONG: 'Ce code dépasse la limite de sécurité de 32 Ko.',
        UNSUPPORTED_BROWSER: 'Ton navigateur ne supporte pas DecompressionStream pour décoder ce VoxCode localement. Importe-le directement dans l’application VOXLAB.',
        INVALID_B64: 'Format Base64URL invalide ou tronqué (vérifie que tu as copié le code en entier).',
        TOO_LARGE: 'Code rejeté : taille décompressée supérieure à la limite de 128 Ko.',
        INVALID_DEFLATE: 'Données compressées corrompues ou illisibles.',
        INVALID_JSON: 'Le contenu décompressé n’est pas un manifeste JSON valide.',
        BAD_SCHEMA: 'Schéma VoxCode non reconnu (seul le schéma VOXLAB v1 est pris en charge).',
        TOO_MANY_NODES: 'Code rejeté : plus de 12 effets DSP (limite de sécurité VOXLAB).',
      },
      nodeTypes: {
        pitch_formant: 'Pitch & Formants',
        harmonizer: 'Harmonizer',
        eq_bandpass: 'EQ Bandpass',
        saturation: 'Saturation',
        bitcrusher: 'Bitcrusher',
        ring_mod: 'Ring Modulator',
        vocoder: 'Vocoder 14 bandes',
        convolver: 'Convolver IR',
        reverb: 'Reverb',
        echo: 'Écho',
        modulation: 'Modulation',
        pitch_quantizer: 'Pitch Quantizer',
        vocal_trigger: 'Vocal Trigger',
      },
    },
    trust: {
      eyebrow: 'Sans piège',
      title: 'Ce que VOXLAB ne fait pas.',
      subtitle:
        'Pas de mauvaises surprises après l’installation : un outil sobre, local et transparent, pensé par et pour des joueurs RP.',
      items: {
        noAccount: {
          title: 'Sans compte',
          desc: 'Aucune inscription ni connexion obligatoire pour changer ta voix ou lancer le Soundboard.',
        },
        noSub: {
          title: 'Sans abonnement',
          desc: 'Gratuit et open-source sous licence MIT — pas de voix bloquées derrière un paywall.',
        },
        noAds: {
          title: 'Sans publicité',
          desc: 'Zéro bannière, zéro pop-up promotionnel et zéro logiciel tiers caché dans l’installeur.',
        },
        noTelemetry: {
          title: 'Sans télémétrie',
          desc: 'Tout le traitement audio reste sur ton PC. Aucun extrait vocal ni statistique n’est collecté.',
        },
        noKernel: {
          title: 'Sans pilote noyau non signé',
          desc: 'S’appuie sur VB-CABLE signé Microsoft et n’injecte aucune DLL — respectueux des anti-cheats.',
        },
      },
    },
    whatsNew: {
      title: 'Quoi de neuf ?',
      preReleaseBadge: 'Avant-première',
      preReleaseDesc: 'Aucune release v1.0 n’est encore publiée. Dès sa sortie, les nouveautés de chaque mise à jour apparaîtront automatiquement ici.',
      emptyNotes: 'Consulte la page des releases pour le détail complet des changements.',
    },
    roadmap: {
      title: 'Feuille de route',
      subtitle: 'Trois étapes claires, sans promesses floues.',
      v1: {
        tag: 'v1.0',
        status: 'En finalisation',
        title: 'Studio, Soundboard & GMod',
        desc: 'Voix temps réel, Clean Mic, Soundboard intégré, packs .voxpack, VoxCode et assistant VB-CABLE.',
      },
      v15: {
        tag: 'v1.5',
        status: 'Prévue',
        title: 'Auto-détection gmod.exe & overlay léger',
        desc: 'Activation automatique de ton profil au lancement de Garry’s Mod et indicateur discret en jeu sans injection DLL.',
      },
      v2: {
        tag: 'v2.0',
        status: 'Vision',
        title: 'Télécommande Wi-Fi & Stream Deck',
        desc: 'Pilote tes voix et tes pads depuis ton téléphone sur le réseau local ou depuis un Stream Deck.',
      },
    },
    contact: {
      eyebrow: 'Communauté & idées',
      title: 'Demander une voix ou un son',
      subtitle:
        'Il te manque une voix précise pour ton serveur RP ou un bruitage original pour le Soundboard ? Envoie ton idée directement sur Discord ou par email — sans passer par GitHub.',
      discord: {
        title: 'Via Discord',
        desc: 'Ajoute the_ulcram sur Discord pour m’envoyer ton idée de voix ou de son.',
        handleLabel: 'Pseudo Discord',
        copyBtn: 'Copier le pseudo Discord',
        copied: 'Copié !',
        joinServer: 'Rejoindre le serveur Discord',
        openProfile: 'Ouvrir le profil Discord',
      },
      form: {
        title: 'Par Email',
        desc: 'Décris brièvement ton idée : le bouton ouvre ton application mail pré-remplie, ou copie directement l’adresse et le message.',
        pseudoLabel: 'Ton pseudo (optionnel)',
        pseudoPlaceholder: 'Ex. Capitaine_M',
        typeLabel: 'Type de suggestion',
        typeVoice: 'Voix',
        typeSoundboard: 'Soundboard',
        descLabel: 'Ton idée de voix ou de son',
        descPlaceholder: 'Ex. Une voix radio de sous-marin avec un léger écho métallique, ou un bruitage de porte blindée…',
        submitBtn: 'Ouvrir mon client mail',
        copyEmail: 'Copier le mail',
        emailCopied: 'Mail copié !',
        copyMsg: 'Copier le message',
        msgCopied: 'Message copié !',
        emptyDesc: 'Décris brièvement la voix ou le son souhaité avant d’envoyer.',
        mailtoReady: 'Ton client mail devrait s’ouvrir avec le message pré-rempli. Sinon, utilise « Copier le mail » et « Copier le message ».',
        sentOk: 'Merci ! Ta suggestion a bien été envoyée.',
        anon: 'Anonyme',
        mailPseudo: 'Pseudo',
        mailType: 'Type',
        mailDesc: 'Description',
        mailDescPlaceholder: '(Décris ici ton idée de voix ou de son)',
      },
    },
    faq: {
      eyebrow: 'Questions rapides',
      title: 'L’essentiel avant d’installer.',
      subtitle: 'Des réponses courtes et franches sur la compatibilité Garry’s Mod, VB-CABLE et les performances.',
      items: {
        q1: {
          q: 'Pourquoi VOXLAB utilise VB-CABLE ?',
          a: 'Windows bloque les pilotes audio maison non signés par Microsoft. Utiliser VB-CABLE (déjà signé Microsoft et largement éprouvé) garde VOXLAB léger, gratuit et fiable. L’assistant intégré te guide et renomme la sortie en « VoxLab Microphone ».',
        },
        q2: {
          q: 'Est-ce sans risque avec les anti-cheats de Garry’s Mod et Steam ?',
          a: 'Oui. VOXLAB n’injecte aucune DLL dans Garry’s Mod et n’installe aucun pilote noyau non signé. Pour Steam et le jeu, « VoxLab Microphone » ressemble exactement à un micro USB classique.',
        },
        q3: {
          q: 'Quel est l’impact sur mes FPS dans Garry’s Mod ?',
          a: 'Le moteur Source est sensible à la charge processeur : c’est exactement pour cela que VOXLAB tourne en Rust natif sans Electron, met ses animations en pause en arrière-plan, propose un Mode Patate et un mode System Tray minimaliste.',
        },
        q4: {
          q: 'Comment reparler normalement en HRP rapidement ?',
          a: 'Un raccourci Panique / HRP (ou le clic sur le bouton dans l’app) coupe immédiatement les sons du Soundboard et contourne tous les effets vocaux pour retrouver ta voix claire en un instant.',
        },
      },
    },
    footer: {
      meta: 'Modificateur de voix & Soundboard open-source pour Garry’s Mod RP (Windows 10/11). Licence MIT · Zéro compte · Zéro télémétrie.',
      bug: 'Signaler un bug',
      source: 'Code source',
      license: 'Licence MIT',
      request: 'Demander une voix',
      shareKit: 'Kit de partage',
      animOn: 'Animations : ON',
      animOff: 'Animations : OFF',
      copyright: 'VOXLAB · Licence MIT · Conçu par CyprienCAV',
    },
    shareKit: {
      title: 'Kit de partage rapide',
      subtitle: 'Pour présenter VOXLAB sur un serveur RP, un forum ou une fiche communautaire.',
      copySvg: 'Copier le logo SVG',
      copyDesc: 'Copier la description (2 lignes)',
      copied: 'Copié !',
      descText:
        'VOXLAB — Modificateur de voix temps réel & Soundboard léger en Rust, conçu pour Garry’s Mod RP sur Windows 10/11.\nGratuit, open-source MIT, sans compte et sans télémétrie : https://cypriencav.github.io/voxlab/',
    },
  },

  en: {
    meta: {
      title: 'VOXLAB — Lightweight Voice Modifier & Soundboard for Garry’s Mod RP',
      description:
        'Real-time voice modifier and built-in Soundboard in native Rust crafted for Garry’s Mod RP on Windows 10/11. Light alongside Source engine, free, MIT open-source.',
    },
    nav: {
      voices: 'Voices',
      soundboard: 'Soundboard',
      guide: 'GMod Guide',
      voxcode: 'VoxCode',
      request: 'Suggest',
      requestLong: 'Request a voice / sound',
      faq: 'FAQ',
      themeLabel: 'Theme',
      langLabel: 'Language',
      githubLabel: 'VOXLAB GitHub Source',
      menuOpen: 'Open menu',
      menuClose: 'Close menu',
    },
    hero: {
      eyebrow: 'Built for Garry’s Mod RP · Windows 10 / 11',
      title: 'Your voice and Soundboard, built for Garry’s Mod RP.',
      subtitle:
        'A real-time voice modifier and Soundboard inside one lightweight native Rust app. Busy RP servers already push the Source engine CPU hard — VOXLAB stays lean, clear, and completely free.',
      facts: {
        native: 'Native Rust · Light alongside Source',
        soundboard: 'Built-in Soundboard & hotkeys',
        license: 'Free · MIT Open-Source · No account',
      },
    },
    releases: {
      loadingBadge: 'Checking release…',
      loadingDesc: 'Looking up the latest Windows installer.',
      latestBadge: 'Latest release',
      publishedOn: 'Released on',
      sizeUnit: 'MB',
      ctaInstallExe: 'Install VOXLAB (.exe)',
      ctaPortable: 'Portable version (.zip)',
      devBadge: 'v1.0 in preparation',
      devMeta: 'Windows 10 / 11 (64-bit)',
      devDesc:
        'The v1.0 Windows installer is currently being finalized. No fake links or workarounds: the direct installer button activates automatically once published.',
      ctaSoon: 'Installer .exe — v1.0 coming soon',
      ctaPreviewGuide: 'See the 3-step GMod guide',
      postDownloadTitle: 'Download started — next 2 steps',
      postDownloadStep1: 'Run the VOXLAB installer (click "More info" → "Run anyway" if Windows SmartScreen appears).',
      postDownloadStep2: 'Enable VB-CABLE via VOXLAB’s built-in assistant, then pick "VoxLab Microphone" in Steam.',
      postDownloadGuide: 'Jump to the Garry’s Mod guide ↓',
      osBannerDesktop: 'VOXLAB is a Windows 10/11 desktop app. Open this page on your Windows PC to install it.',
      osBannerMobile: 'Viewing on mobile: open this page on your Windows 10/11 PC to install VOXLAB.',
      osCopyLink: 'Copy link',
      osCopied: 'Link copied!',
    },
    smartscreen: {
      trigger: 'Windows SmartScreen & SHA-256 checksums',
      p1: 'VOXLAB is free open-source software built without an expensive commercial EV certificate. On first run, Windows SmartScreen may show a preventive prompt — simply click "More info" and then "Run anyway".',
      p2: 'Every official installer is compiled automatically by public GitHub Actions workflows: you can audit the full source code, inspect every build log, and verify the SHA-256 checksums below.',
      checksumTitle: 'Release SHA-256 checksums (SHA256SUMS.txt)',
      checksumDownload: 'Download SHA256SUMS.txt',
      checksumPending: 'SHA-256 checksums (SHA256SUMS.txt) will appear here automatically as soon as v1.0 is released.',
      linkSource: 'Inspect source code on GitHub',
      linkActions: 'View public GitHub Actions builds',
    },
    catalog: {
      eyebrow: 'RP Voices',
      title: '5 showcase voices tuned to stay clear in GMod.',
      subtitle:
        'Source engine voice compression quickly muddies heavy effects. These 5 voices are balanced to remain crystal-clear in game without clipping your squad’s ears.',
      builtinBadge: 'Built-in',
      tryCurve: 'Preview curve',
      sampleSoon: 'Before / After audio sample coming soon',
      sampleBefore: 'Before',
      sampleAfter: 'After',
      samplePlay: 'Play sample',
      tiers: {
        'ultra-light': 'Ultra-light',
        light: 'Light',
        medium: 'Medium',
        heavy: 'Heavy',
      },
      moreCard: {
        title: '+ on-demand .voxpack packs in the app',
        desc: 'Giant, Cavern, Megaphone, Narrator, Wraith, Helmet… Install only the voices you want in 1 click inside VOXLAB and remove them anytime.',
        cta: 'Suggest a voice →',
      },
    },
    studio: {
      eyebrow: 'Studio Interface',
      title: 'Fine-tune your voice down to the semitone.',
      subtitle:
        'Try the Studio ergonomics right here: adjust Pitch and Formants, switch Live vs Studio mode, and preview all 5 app themes.',
      windowSub: 'Voice Lab · Custom Pitch & Formants',
      themeLabel: 'Theme',
      chain: {
        micLabel: 'Input',
        micValue: 'Your Mic (48 kHz)',
        cleanLabel: 'Clean Mic',
        cleanValue: 'AI Denoise · Gate · Limiter',
        dspLabel: 'Pitch & Formants',
        dspLive: 'Live Mode (game-ready)',
        dspStudio: 'Studio Mode (max fidelity)',
        outLabel: 'GMod Output',
        outValue: 'VoxLab Microphone',
      },
      vizTitle: 'Harmonic curve & vocal timbre',
      vizRef: 'Original voice',
      vizShifted: 'Sculpted voice',
      vizWindowLive: 'Live Mode · Gaming & RP',
      vizWindowStudio: 'Studio Mode · High precision',
      pitchLabel: 'Pitch',
      formantLabel: 'Formants (Vocal Timbre)',
      unitSt: 'st',
      latencyLabel: 'Processing Mode',
      modeLiveTitle: 'Live',
      modeLiveMeta: 'Responsive · Ideal for GMod',
      modeStudioTitle: 'Studio',
      modeStudioMeta: 'Max fidelity · Calm dialogues',
      preserveFormants: 'Preserve timbre (linked formants)',
      reset: 'Reset',
      disclaimer:
        'Interactive visual preview — no audio is synthesized in the browser: the native Rust audio engine runs locally inside the Windows app.',
    },
    soundboard: {
      eyebrow: 'Built-In Soundboard',
      title: 'Instant RP sound effects, zero extra software.',
      subtitle:
        'Trigger a ship bell, foghorn, or radio squelch right in the middle of a scene without alt-tabbing out of Garry’s Mod or clipping voice chat.',
      features: {
        hotkeys: {
          title: 'Reconfigurable hotkeys',
          desc: 'Bind any keys you prefer so they never conflict with your Garry’s Mod Push-to-Talk or game binds.',
        },
        prelisten: {
          title: 'Headphone-only pre-listening',
          desc: 'Preview any clip privately in your headset before sending it live to the server.',
        },
        normalize: {
          title: 'Auto anti-clipping normalization',
          desc: 'Balances clip loudness automatically so your effects stay punchy without hurting anyone’s ears.',
        },
        controls: {
          title: 'Hold-to-Voice & Panic / OOC button',
          desc: 'Play clips only while holding a key, or cut all sounds and effects instantly to speak out-of-character.',
        },
        import: {
          title: 'Drag & drop .mp3 / .wav / .ogg',
          desc: 'Drop your own local sound clips straight onto a pad — no account and zero cloud uploads.',
        },
      },
      includedTitle: 'Original & synthesized RP sounds included by default',
      includedNote: '100% original and synthesized locally — ready on first launch.',
      includedList: {
        s1: 'Original snail-style ringtone',
        s2: 'Mechanical click',
        s3: 'Ship bell',
        s4: 'Foghorn',
        s5: 'Thunderclap',
        s6: 'Radio squelch',
        s7: '1 kHz censor beep',
      },
      previewTitle: 'Interactive pad preview',
      previewBadge: 'Visual preview',
      prelistenBtn: 'Headset monitor',
      holdBtn: 'Hold-to-Voice',
      panicBtn: 'Panic / OOC',
      previewIdle: 'Click any pad above to preview how playback behaves.',
      previewActive: 'Pad "{name}" ({key}) — {route}',
      previewRouteGmod: 'routed to VoxLab Microphone (GMod).',
      previewRouteHeadphones: 'headset pre-listen only (not sent in-game).',
      previewRouteHold: 'Hold-to-Voice mode active while held.',
      previewPanic: 'Panic / OOC: all clips stopped instantly and clean voice restored.',
      previewDisclaimer: 'Visual interactive preview with zero external audio — real-time playback runs in the Windows app.',
      pads: {
        snail: { name: 'Snail Ringtone', meta: 'Original RP ringtone' },
        bell: { name: 'Ship Bell', meta: 'Deck & harbor ambiance' },
        horn: { name: 'Foghorn', meta: 'Deep distant horn' },
        squelch: { name: 'Radio Squelch', meta: 'Transmission burst' },
      },
    },
    guide: {
      eyebrow: 'Garry’s Mod Guide',
      title: 'Ready for RP in 3 simple steps.',
      subtitle:
        'Click any block to see how your audio flows, then select your mic once in Steam — Garry’s Mod uses it automatically.',
      flow: {
        title: 'Real-time audio path',
        hint: 'Click any step to inspect what it does',
        hrpBtn: 'Preview OOC / HRP bypass',
        stepBadge: 'Step {index} / {total}',
        bypassBadge: 'OOC / HRP Mode · Bypass active',
        hrpHint: 'Tip: the Panic / OOC hotkey bypasses the DSP Rack instantly so you can speak naturally out-of-character.',
        hrpActiveNote: 'With OOC bypass active, your voice goes straight from Clean Mic to VoxLab Mic with all effects and clips muted.',
        nodes: {
          mic: 'Mic',
          clean: 'Clean Mic',
          dsp: 'DSP Rack / Soundboard',
          vbcable: 'VoxLab Mic',
          gmod: 'Steam / GMod',
        },
        stages: {
          mic: {
            title: '1. Your physical microphone',
            desc: 'VOXLAB captures your headset or USB mic directly through Windows (48 kHz WASAPI) without altering other apps.',
          },
          clean: {
            title: '2. Built-in Clean Mic',
            desc: 'Cleans up keyboard clicks, fan hum, and peaks (AI denoise + Noise Gate + limiter) before voice effects for clear GMod comms.',
          },
          dsp: {
            title: '3. DSP Rack & Soundboard',
            desc: 'Applies your active RP voice preset and mixes Soundboard pads cleanly at a balanced level.',
            hrpDesc: 'Bypassed immediately! Panic / OOC stops every active Soundboard clip and voice effect so you speak cleanly out-of-character.',
          },
          vbcable: {
            title: '4. VoxLab Microphone (VB-CABLE)',
            desc: 'Routes the processed output into Microsoft-signed VB-CABLE, renamed "VoxLab Microphone" by the built-in assistant.',
          },
          gmod: {
            title: '5. Steam & Garry’s Mod',
            desc: 'Garry’s Mod inherits your Steam Voice input device. Once selected, both your RP voice and Soundboard work on every server.',
          },
        },
      },
      steps: {
        s1: {
          title: 'Install VOXLAB',
          desc: 'Run the Windows installer (.exe) or extract the portable archive (.zip) wherever you want.',
          code: 'VOXLAB-Setup.exe · or Portable .zip',
        },
        s2: {
          title: 'Enable VB-CABLE with the assistant',
          desc: 'Open VOXLAB’s built-in setup assistant to enable Microsoft-signed VB-CABLE — it shows up cleanly as "VoxLab Microphone".',
          code: 'Built-in assistant → VoxLab Microphone',
        },
        s3: {
          title: 'Pick VoxLab Microphone in Steam',
          desc: 'Open Steam → Friends & Chat → Settings → Voice and select "VoxLab Microphone" (and Windows default mic if needed). Garry’s Mod picks it up automatically.',
          code: 'Steam → Voice → VoxLab Microphone',
        },
      },
    },
    voxcode: {
      eyebrow: 'VoxCode Inspector',
      title: 'Inspect a VOX1: code before importing it.',
      subtitle:
        'Someone shared a voice preset on Discord as a VOX1: text string? Paste it here to inspect its name, parameters, and DSP effects — 100% locally in your browser.',
      inputLabel: 'VoxCode string (VOX1:...)',
      placeholder: 'Paste a code starting with VOX1:…',
      inspect: 'Inspect',
      example: 'Try an example',
      copy: 'Copy',
      copied: 'Copied!',
      clear: 'Clear',
      privacyNote: 'Decoded locally (Base64URL + Deflate) — nothing is ever sent to a server.',
      idleHint: 'Paste a VOX1: code or click "Try an example" to preview a preset’s DSP chain.',
      errorTitle: 'Could not decode this VoxCode',
      by: 'By',
      nodesCount: '{count} DSP effects',
      macrosTitle: 'Quick Controls (Macros)',
      effectsTitle: 'DSP Effect Chain',
      noEffects: 'No active DSP effects (Clean Mic passthrough only).',
      transitionCrossfade: 'Smooth transition (80 ms Crossfade)',
      transitionGlitch: 'Glitch transition (80 ms)',
      errors: {
        EMPTY: 'Input is empty: paste a code starting with VOX1:.',
        BAD_PREFIX: 'This string does not start with the required "VOX1:" prefix.',
        TOO_LONG: 'This code exceeds the 32 KB safety limit.',
        UNSUPPORTED_BROWSER: 'Your browser does not support DecompressionStream to decode VoxCodes locally. You can still import it directly inside the VOXLAB Windows app.',
        INVALID_B64: 'Invalid or truncated Base64URL payload (make sure you copied the full code).',
        TOO_LARGE: 'Code rejected: uncompressed payload exceeds the 128 KB safety cap.',
        INVALID_DEFLATE: 'Corrupted or unreadable Deflate stream.',
        INVALID_JSON: 'Decoded payload is not valid JSON.',
        BAD_SCHEMA: 'Unsupported VoxCode schema (only VOXLAB schema v1 is supported).',
        TOO_MANY_NODES: 'Code rejected: more than 12 DSP nodes (VOXLAB real-time safety limit).',
      },
      nodeTypes: {
        pitch_formant: 'Pitch & Formants',
        harmonizer: 'Harmonizer',
        eq_bandpass: 'EQ Bandpass',
        saturation: 'Saturation',
        bitcrusher: 'Bitcrusher',
        ring_mod: 'Ring Modulator',
        vocoder: '14-Band Vocoder',
        convolver: 'Convolver IR',
        reverb: 'Reverb',
        echo: 'Echo',
        modulation: 'Modulation',
        pitch_quantizer: 'Pitch Quantizer',
        vocal_trigger: 'Vocal Trigger',
      },
    },
    trust: {
      eyebrow: 'No Catch',
      title: 'What VOXLAB does not do.',
      subtitle:
        'Zero surprises after install: a clean, local, transparent tool built for RP players.',
      items: {
        noAccount: {
          title: 'No account',
          desc: 'Zero sign-up or login required to change your voice or trigger Soundboard clips.',
        },
        noSub: {
          title: 'No subscription',
          desc: 'Free and open-source under the MIT License — no voices locked behind a paywall.',
        },
        noAds: {
          title: 'No ads',
          desc: 'Zero banners, zero promotional pop-ups, and zero bundled third-party bloatware.',
        },
        noTelemetry: {
          title: 'No telemetry',
          desc: 'All audio stays on your PC. Zero voice clips or usage stats are ever collected.',
        },
        noKernel: {
          title: 'No unsigned kernel driver',
          desc: 'Uses Microsoft-signed VB-CABLE and never injects DLLs — safe alongside anti-cheats.',
        },
      },
    },
    whatsNew: {
      title: 'What’s new?',
      preReleaseBadge: 'Pre-release',
      preReleaseDesc: 'No v1.0 release has been published yet. Release highlights will appear here automatically as soon as v1.0 ships.',
      emptyNotes: 'Check the releases page for full changelog details.',
    },
    roadmap: {
      title: 'Mini-Roadmap',
      subtitle: 'Three clear milestones, no vague hype.',
      v1: {
        tag: 'v1.0',
        status: 'Finalizing',
        title: 'Studio, Soundboard & GMod',
        desc: 'Real-time voices, Clean Mic, built-in Soundboard, .voxpack downloads, VoxCode, and VB-CABLE assistant.',
      },
      v15: {
        tag: 'v1.5',
        status: 'Planned',
        title: 'gmod.exe auto-detect & light overlay',
        desc: 'Auto-switch to your RP profile when Garry’s Mod launches plus a subtle DLL-free in-game indicator.',
      },
      v2: {
        tag: 'v2.0',
        status: 'Vision',
        title: 'Wi-Fi phone remote & Stream Deck',
        desc: 'Trigger voices and Soundboard pads from your phone over local Wi-Fi or a Stream Deck.',
      },
    },
    contact: {
      eyebrow: 'Community & Ideas',
      title: 'Request a voice or sound',
      subtitle:
        'Missing a specific RP character voice or an original Soundboard effect for your server? Send your idea straight via Discord or Email — no GitHub account needed.',
      discord: {
        title: 'Via Discord',
        desc: 'Add the_ulcram on Discord to send me your voice or sound effect idea.',
        handleLabel: 'Discord username',
        copyBtn: 'Copy Discord username',
        copied: 'Copied!',
        joinServer: 'Join the Discord server',
        openProfile: 'Open Discord profile',
      },
      form: {
        title: 'By Email',
        desc: 'Describe your idea briefly: clicking submit opens your mail app pre-filled, or use the quick copy buttons below.',
        pseudoLabel: 'Your nickname (optional)',
        pseudoPlaceholder: 'e.g. Captain_M',
        typeLabel: 'Suggestion type',
        typeVoice: 'Voice',
        typeSoundboard: 'Soundboard',
        descLabel: 'Your voice or sound idea',
        descPlaceholder: 'e.g. A submarine radio voice with subtle metallic resonance, or a heavy vault door clip…',
        submitBtn: 'Open my email client',
        copyEmail: 'Copy email',
        emailCopied: 'Email copied!',
        copyMsg: 'Copy message',
        msgCopied: 'Message copied!',
        emptyDesc: 'Please describe the voice or sound you have in mind first.',
        mailtoReady: 'Your email client should open pre-filled. If not, click "Copy email" and "Copy message".',
        sentOk: 'Thanks! Your suggestion has been sent.',
        anon: 'Anonymous',
        mailPseudo: 'Nickname',
        mailType: 'Type',
        mailDesc: 'Description',
        mailDescPlaceholder: '(Describe your voice or sound idea here)',
      },
    },
    faq: {
      eyebrow: 'Quick Answers',
      title: 'Essentials before installing.',
      subtitle: 'Short, honest answers about Garry’s Mod compatibility, VB-CABLE, and in-game performance.',
      items: {
        q1: {
          q: 'Why does VOXLAB rely on VB-CABLE?',
          a: 'Windows blocks custom unsigned audio drivers. Relying on Microsoft-signed VB-CABLE keeps VOXLAB free, lightweight, and reliable while our built-in assistant handles setup and renames it cleanly to "VoxLab Microphone".',
        },
        q2: {
          q: 'Is it safe with Garry’s Mod and Steam anti-cheats?',
          a: 'Yes. VOXLAB never injects DLLs into Garry’s Mod and installs no custom kernel driver. To Steam and the game, "VoxLab Microphone" looks just like a standard USB microphone.',
        },
        q3: {
          q: 'Will it hurt my FPS in Garry’s Mod?',
          a: 'The Source engine is CPU-sensitive — that is why VOXLAB is written in native Rust without Electron, pauses background animations automatically, and includes Potato Mode and a lightweight System Tray mode.',
        },
        q4: {
          q: 'How do I talk normally out-of-character (OOC)?',
          a: 'Press your Panic / OOC hotkey (or click the button in the app) to stop active Soundboard clips and bypass every voice effect instantaneously.',
        },
      },
    },
    footer: {
      meta: 'Open-source voice modifier & Soundboard for Garry’s Mod RP (Windows 10/11). MIT License · Zero accounts · Zero telemetry.',
      bug: 'Report a bug',
      source: 'Source code',
      license: 'MIT License',
      request: 'Request a voice',
      shareKit: 'Share kit',
      animOn: 'Animations: ON',
      animOff: 'Animations: OFF',
      copyright: 'VOXLAB · MIT License · Created by CyprienCAV',
    },
    shareKit: {
      title: 'Quick Share Kit',
      subtitle: 'Ready to paste on an RP server, forum, or community page.',
      copySvg: 'Copy SVG logo',
      copyDesc: 'Copy 2-line description',
      copied: 'Copied!',
      descText:
        'VOXLAB — Lightweight real-time voice modifier & Soundboard in Rust, built for Garry’s Mod RP on Windows 10/11.\nFree, MIT open-source, zero accounts, zero telemetry: https://cypriencav.github.io/voxlab/',
    },
  },
};

let currentLang = 'fr';

function detectInitialLang() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }

  const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language || 'fr'];

  const first = String(browserLangs[0] || 'fr').toLowerCase();
  if (first.startsWith('fr')) return 'fr';
  if (first.startsWith('en')) return 'en';
  return 'fr';
}

function resolveKey(dict, path) {
  return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), dict);
}

export function getLang() {
  return currentLang;
}

export function t(key, vars = null) {
  const value =
    resolveKey(DICTIONARY[currentLang], key) ??
    resolveKey(DICTIONARY.fr, key) ??
    key;

  if (typeof value !== 'string') return key;
  if (!vars) return value;

  return value.replace(/\{(\w+)\}/g, (_, name) =>
    vars[name] !== undefined ? String(vars[name]) : `{${name}}`,
  );
}

export function applyTranslations(root = document) {
  document.documentElement.lang = currentLang;
  document.title = t('meta.title');

  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta) descMeta.setAttribute('content', t('meta.description'));

  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });

  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (key) el.setAttribute('aria-label', t(key));
  });

  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key));
  });

  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key));
  });

  document.querySelectorAll('[data-lang-choice]').forEach((btn) => {
    const selected = btn.getAttribute('data-lang-choice') === currentLang;
    btn.setAttribute('aria-pressed', String(selected));
  });
}

export function setLang(lang, { persist = true } = {}) {
  const next = lang === 'en' ? 'en' : 'fr';
  currentLang = next;

  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }

  applyTranslations();
  window.dispatchEvent(new CustomEvent('voxlab:langchange', { detail: { lang: next } }));
}

export function initI18n() {
  const initial = detectInitialLang();

  document.querySelectorAll('[data-lang-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const choice = btn.getAttribute('data-lang-choice');
      if (choice && choice !== currentLang) {
        setLang(choice);
      }
    });
  });

  setLang(initial, { persist: false });
}
