// ============================================================================
// Plan -> Artboards (équivalent « plan Word -> diapositives » de PowerPoint)
// ----------------------------------------------------------------------------
// 1. Une boîte de dialogue permet de coller un plan (le SDK n'a pas d'accès au
//    presse-papiers), de choisir comment repérer les titres et la taille des
//    artboards (préremplie avec celle du document).
// 2. Chaque titre crée un artboard, nommé d'après le titre.
// 3. Le titre est placé en haut de l'artboard ; le texte qui suit (jusqu'au
//    titre suivant) va dans une zone de texte du même artboard.
// 4. La syntaxe Markdown courante est convertie en mise en forme Affinity.
// ============================================================================

// --- Modules du SDK Affinity -------------------------------------------------
const { Document } = require('/document.js');                 // document courant
const { DocumentCommand, AddChildNodesCommandBuilder } = require('/commands.js'); // commandes
const { ShapeNodeDefinition, FrameTextNodeDefinition, NodeChildType } = require('/nodes.js'); // nœuds
const { Rectangle } = require('/geometry.js');                // rectangles
const { ShapeRectangle } = require('/shapes.js');             // forme rectangle (base de l'artboard)
const { StoryBuilder } = require('/storybuilder.js');         // construction du texte
const {
  StoryDelta, ParagraphAttStringType, ParagraphAttDoubleType,
  GlyphAttDoubleType, GlyphAttStringType, TypographicLineType,
} = require('/storydelta.js');                                // attributs de texte
const { FontWeight } = require('/fonts.js');                  // graisses de police
const { RGB8 } = require('/colours.js');                      // couleurs
const { makeFillDescriptor } = require('/fills.js');          // couleur -> remplissage
const { Dialog, DialogResult } = require('/dialog.js');       // boîtes de dialogue
const { UnitType } = require('/units.js');                    // unités

// --- Messages ---------------------------------------------------------------
const afficher = (msg) => alert(msg);

// --- Exemples affichés dans la zone de collage (effacés dès la première saisie) ---
const EXEMPLES = [
  "Examples (they disappear as soon as you paste or type your plan):", "",
  "— Markdown mode —", "# Slide title", "Text with **bold**, *italics*, ~~strikethrough~~, 'code' and [a link](https://exemple.com)", "- A chip", "",
  "— Numbering mode —", "1. Slide title", "1.1 Subtitle", "",
  "— Short Lines Mode —", "Short title without a period", "A sentence of text ending with a period.",
].join("\n");

// --- Réglages (modifiables) -------------------------------------------------
// Les valeurs ci-dessous sont définies pour un artboard de 1920 x 1080 ; elles
// sont mises à l'échelle automatiquement pour une autre taille.
const REF_LARGEUR = 1920, REF_HAUTEUR = 1080;
const ECART_ARTBOARDS = 200;               // espace entre deux artboards
const MARGE_X = 120, MARGE_HAUT = 100, MARGE_BAS = 100;
const HAUTEUR_TITRE = 200, ECART_TITRE_CORPS = 40;
const RETRAIT_NIVEAU = 40;                 // retrait par niveau de liste / citation

// Styles par défaut d'Affinity : nom du style + attributs visuels équivalents.
// (Le SDK ne permet d'assigner que le NOM du style : taille et graisse sont
// donc appliquées en plus.)
const STYLE_TITRE = { nom: "Heading 1", taille: 72, graisse: FontWeight.Bold,   espaceAvant: 0 };
const STYLE_CORPS = { nom: "Body",      taille: 36, graisse: FontWeight.Normal, espaceAvant: 10 };
const TAILLE_CORPS_MIN = 18;               // taille minimale quand le corps est long
const LONGUEUR_TITRE_COURT = 60;           // mode « lignes courtes »
const LONGUEUR_NOM_MAX = 40;               // longueur max du nom d'un artboard

// Apparence des éléments Markdown
const NOM_STYLE_LIEN = "Hyperlink";        // style de caractères d'Affinity pour les liens
const COULEUR_LIEN = RGB8(0, 102, 204);    // bleu des liens
const POLICE_CODE = "Courier New";         // police du code inline
const COULEUR_FOND_CODE = RGB8(235, 235, 235); // fond gris du code inline
// Le SDK ne peut pas créer de vrai lien cliquable : seule l'apparence est appliquée.
// true = on garde l'URL visible après le texte du lien : « texte (https://...) ».
const AFFICHER_URL_DES_LIENS = true;

// Modes de détection des titres (dans l'ordre de la liste déroulante)
const MODES = [
  "Markdown: lines starting with # (##, ###...)",
  "Numbering: 1. / 1.1 / I. / A. at the beginning of line",
  "Short lines (60 car. max) without final punctuation",
];

// --- Expressions régulières -------------------------------------------------
// Numérotation de titre : « 1.2 », « 1. », « 1) », « II. », « A) » suivis de texte
const RE_NUMEROTATION = /^\s*(?:\d+(?:\.\d+)+[.)]?|\d+[.)]|[IVXLC]+[.)]|[A-Z][.)])\s+\S/;
const RE_NUMERO_DEBUT = /^\s*(?:\d+(?:\.\d+)*[.)]?|[IVXLC]+[.)]|[A-Z][.)])\s+/;
// Markdown en ligne (drapeau « y » : correspondance à une position précise)
const RE_CODE = /`([^`\n]+)`/y;                                        // `code`
const RE_LIEN = /!?\[([^\]\n]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/y; // [texte](url)
const RE_AUTO = /https?:\/\/[^\s<>()\[\]]+/y;                          // URL nue
const RE_GRAS_ITAL = /(\*\*\*|___)(?=\S)([\s\S]*?\S)\1/y;             // ***x***
const RE_GRAS = /(\*\*|__)(?=\S)([\s\S]*?\S)\1/y;                      // **x**
const RE_ITAL = /(\*|_)(?=\S)([\s\S]*?\S)\1/y;                         // *x*
const RE_BARRE = /~~(?=\S)([\s\S]*?\S)~~/y;                            // ~~x~~

function essayer(re, texte, i) { re.lastIndex = i; return re.exec(texte); }
const estMot = (c) => c !== undefined && /[A-Za-z0-9À-ÿ]/.test(c);    // lettre ou chiffre

// --- Analyse du Markdown en ligne -------------------------------------------
// Transforme un texte en « runs » : { texte, gras, italique, barre, code, lien }.
function analyserInline(texte, etat = {}) {
  const runs = [];
  let tampon = "";                                      // texte brut en cours
  const vider = () => { if (tampon) { runs.push({ ...etat, texte: tampon }); tampon = ""; } };
  let i = 0;
  while (i < texte.length) {
    const c = texte[i];
    let m;
    // Caractère échappé : \*  ->  *
    if (c === "\\" && i + 1 < texte.length && /[\\`*_{}\[\]()#+\-.!~>|]/.test(texte[i + 1])) {
      tampon += texte[i + 1]; i += 2; continue;
    }
    // Code : `x`
    if (c === "`" && (m = essayer(RE_CODE, texte, i))) {
      vider(); runs.push({ ...etat, texte: m[1], code: true }); i += m[0].length; continue;
    }
    // Lien : [texte](url) (le « ! » d'une image est ignoré)
    if ((c === "[" || (c === "!" && texte[i + 1] === "[")) && (m = essayer(RE_LIEN, texte, i))) {
      vider();
      runs.push(...analyserInline(m[1] || m[2], { ...etat, lien: true }));   // texte du lien
      if (AFFICHER_URL_DES_LIENS && m[1] && m[1] !== m[2]) {
        runs.push({ ...etat, texte: " (" + m[2] + ")" });                    // URL en clair
      }
      i += m[0].length; continue;
    }
    // URL nue : https://...
    if (c === "h" && !estMot(texte[i - 1]) && (m = essayer(RE_AUTO, texte, i))) {
      const url = m[0].replace(/[.,;:!?]+$/, "");      // sans ponctuation finale
      vider(); runs.push({ ...etat, texte: url, lien: true }); i += url.length; continue;
    }
    // Gras / italique : ***x***, **x**, *x* (et variantes avec _)
    if (c === "*" || c === "_") {
      const avantMot = estMot(texte[i - 1]);
      let trouve = null;
      for (const [re, style] of [
        [RE_GRAS_ITAL, { gras: true, italique: true }],
        [RE_GRAS, { gras: true }],
        [RE_ITAL, { italique: true }],
      ]) {
        m = essayer(re, texte, i);
        if (!m) continue;
        // Un « _ » au milieu d'un mot (snake_case) n'est pas de l'italique
        if (m[1][0] === "_" && (avantMot || estMot(texte[i + m[0].length]))) continue;
        trouve = { m, style }; break;
      }
      if (trouve) {
        vider();
        runs.push(...analyserInline(trouve.m[2], { ...etat, ...trouve.style })); // imbrication
        i += trouve.m[0].length; continue;
      }
    }
    // Barré : ~~x~~
    if (c === "~" && (m = essayer(RE_BARRE, texte, i))) {
      vider(); runs.push(...analyserInline(m[1], { ...etat, barre: true })); i += m[0].length; continue;
    }
    tampon += c; i++;                                   // caractère ordinaire
  }
  vider();
  return runs;
}
const texteBrut = (runs) => runs.map(r => r.texte).join("");

// --- Analyse du plan --------------------------------------------------------

// Retourne le texte du titre si la ligne en est un (selon le mode), sinon null.
function extraireTitre(ligne, mode) {
  if (mode === 0) {                                     // Markdown : « # Titre »
    const m = ligne.match(/^\s{0,3}#{1,6}\s+(.*\S)\s*$/);
    return m ? m[1] : null;
  }
  if (mode === 1) {                                     // Numérotation
    return RE_NUMEROTATION.test(ligne) ? ligne.trim() : null;
  }
  const t = ligne.trim();                               // Lignes courtes sans ponctuation finale
  const ok = t.length > 0 && t.length <= LONGUEUR_TITRE_COURT
          && !/[.,;:!?…]$/.test(t) && !/^[-*•–+]\s/.test(t);
  return ok ? t : null;
}

// Analyse une ligne de corps : puce, citation ou paragraphe normal.
// Retourne { runs, niveau } (niveau = retrait en multiples de RETRAIT_NIVEAU).
function analyserLigneCorps(ligne) {
  let m;
  if ((m = ligne.match(/^(\s*)[-*+•–]\s+(.*)$/))) {     // puce (avec sous-niveaux)
    const niveau = Math.min(3, Math.floor(m[1].replace(/\t/g, "  ").length / 2));
    return { runs: [{ texte: niveau > 0 ? "– " : "• " }, ...analyserInline(m[2].trim())], niveau: niveau + 1 };
  }
  if ((m = ligne.match(/^\s*>\s?(.*)$/))) {             // citation : italique + retrait
    return { runs: analyserInline(m[1].trim(), { italique: true }), niveau: 1 };
  }
  return { runs: analyserInline(ligne.trim()), niveau: 0 };
}

// Découpe le plan en sections { titre (runs), corps (paragraphes) }.
function analyserPlan(texte, mode) {
  const sections = [];
  let courante = null, ignorees = 0, dansCode = false;
  for (const brut of texte.split(/\r\n|\r|\n/)) {
    const ligne = brut.replace(/\s+$/, "");
    if (/^\s*```/.test(ligne)) { dansCode = !dansCode; continue; }          // clôture de bloc de code
    if (!ligne.trim()) continue;                                            // lignes vides ignorées
    if (!dansCode && /^\s*([-*_])(\s*\1){2,}\s*$/.test(ligne)) continue;    // séparateur ---
    const titre = dansCode ? null : extraireTitre(ligne, mode);
    if (titre !== null) {                               // nouveau titre = nouvelle section
      courante = { titre: analyserInline(titre, { gras: true }), corps: [] };
      sections.push(courante);
    } else if (courante) {                              // texte rattaché au dernier titre
      courante.corps.push(dansCode
        ? { runs: [{ texte: ligne, code: true }], niveau: 0 }   // ligne de bloc de code
        : analyserLigneCorps(ligne));
    } else {
      ignorees++;                                       // texte avant le premier titre
    }
  }
  return { sections, ignorees };
}

// Nom d'artboard inspiré du titre : « 1 - Titre » (sans numérotation, 40 car. max).
function nomArtboard(runsTitre, index, total) {
  const titre = texteBrut(runsTitre);
  let nom = titre.replace(RE_NUMERO_DEBUT, "").replace(/\s+/g, " ").trim() || titre.trim();
  if (nom.length > LONGUEUR_NOM_MAX) {
    nom = nom.slice(0, LONGUEUR_NOM_MAX);
    const d = nom.lastIndexOf(" ");
    if (d > 15) nom = nom.slice(0, d);                  // coupe à un espace
    nom = nom.trim() + "…";
  }
  return String(index + 1).padStart(String(total).length, "0") + " - " + nom;
}

// --- Mise en forme du texte -------------------------------------------------

// Réduit la taille du corps jusqu'à ce que le texte tienne dans la zone.
// Estimation : largeur moyenne d'un caractère = 0,5 x la taille de police.
function ajusterTailleCorps(paragraphes, largeur, hauteur, k) {
  const base = STYLE_CORPS.taille * k, min = TAILLE_CORPS_MIN * k, pas = 2 * k;
  for (let t = base; t >= min - 0.001; t -= pas) {
    let h = 0;
    paragraphes.forEach((p, i) => {
      const larg = largeur - p.niveau * RETRAIT_NIVEAU * k;
      const car = Math.max(1, Math.floor(larg / (t * 0.5)));
      h += Math.max(1, Math.ceil(texteBrut(p.runs).length / car)) * t * 1.3
         + (i > 0 ? STYLE_CORPS.espaceAvant * k : 0);
    });
    if (h <= hauteur) return { taille: t, depasse: false };
  }
  return { taille: min, depasse: true };                // ne tient pas, même à la taille minimale
}

// Construit un texte (un paragraphe par ligne) avec le style et les runs Markdown.
// k = facteur d'échelle par rapport à 1920 x 1080.
function construireHistoire(doc, paragraphes, style, taille, k) {
  const sb = StoryBuilder.create();
  sb.setToFrameTextDefaultStyle(doc.dpi, doc.format);   // base : style de zone de texte par défaut
  const base = sb.glyphAtts;                            // attributs de base, restaurés avant chaque run
  paragraphes.forEach((p, i) => {
    if (i > 0) sb.addParagraphBreak();
    // Paragraphe : nom du style, espace avant, retrait
    sb.applyParagraphDelta(StoryDelta.createComposite([
      StoryDelta.createParagraphString(ParagraphAttStringType.StyleName, style.nom),
      StoryDelta.createParagraphDouble(ParagraphAttDoubleType.SpaceBefore, i === 0 ? 0 : style.espaceAvant * k),
      StoryDelta.createLeftIndent(p.niveau * RETRAIT_NIVEAU * k),
    ]));
    // Chaque run : on repart des attributs de base, puis on applique sa mise en forme
    for (const run of p.runs) {
      sb.setGlyphAtts(base);
      const d = [
        StoryDelta.createGlyphDouble(GlyphAttDoubleType.Height, taille),
        StoryDelta.createWeight(run.gras ? FontWeight.Bold : style.graisse),
        StoryDelta.createItalic(!!run.italique),
      ];
      if (run.barre) d.push(StoryDelta.createStrikeoutType(TypographicLineType.Single));
      if (run.lien) d.push(                              // apparence « lien » (sans cible cliquable)
        StoryDelta.createGlyphString(GlyphAttStringType.StyleName, NOM_STYLE_LIEN),
        StoryDelta.createBrushFill(makeFillDescriptor(COULEUR_LIEN)),
        StoryDelta.createUnderlineType(TypographicLineType.Single));
      if (run.code) d.push(                              // code : police à chasse fixe + fond gris
        StoryDelta.createFamilyName(POLICE_CODE),
        StoryDelta.createHighlightFill(makeFillDescriptor(COULEUR_FOND_CODE)));
      sb.applyGlyphDelta(StoryDelta.createComposite(d));
      sb.addText(run.texte);
    }
  });
  return sb;
}

// --- Boîte de dialogue ------------------------------------------------------

// Dimensions du document : premier artboard s'il y en a, sinon taille de la page.
function dimensionsDocument(doc) {
  const sp = doc.currentSpread;
  const ab = sp.artboards;
  const b = ab.length > 0 ? ab[0].spreadBaseBox : sp.getSpreadBaseBox();
  return { largeur: Math.round(b.width), hauteur: Math.round(b.height) };
}

// Demande le plan, le mode de détection et la taille des artboards.
// Retourne { texte, mode, largeur, hauteur } ou null si l'utilisateur annule.
function demanderParametres(doc) {
  const dims = dimensionsDocument(doc);
  const dlg = Dialog.create("Outline -> Artboards");
  dlg.initialWidth = 720;
  const groupe = dlg.addColumn().addGroup("Converting an outline into artboards"); // une seule colonne, un seul groupe

  const consigne = groupe.addStaticText("",
    "Paste your outline below (Ctrl+V / Cmd+V). Each title creates an artboard ; " +
    "The following text goes into a text box. The Markdown syntax (bold, italic, links...) is converted.");
  consigne.isFullWidth = true;

  // Zone de collage : pleine largeur, sans libellé, préremplie avec les exemples
  const zone = groupe.addTextBox("", EXEMPLES);
  zone.isMultiLine = true;
  zone.rowSpan = 16;
  zone.isFullWidth = true;

  // Disparition des exemples : le SDK n'a pas d'événement « clic ». On retire donc
  // les exemples à la première modification (collage ou saisie validée) et, à la
  // validation du dialogue, s'ils sont restés intacts dans le texte.
  let exemplesActifs = true, enCours = false;
  zone.onValueChangedHandler = (transitoire) => {
    if (!exemplesActifs || enCours) return;
    const nouveau = zone.text;
    if (nouveau === EXEMPLES) return;
    // Compare l'ancien et le nouveau texte pour retrouver ce qui a été inséré
    let p = 0;
    const max = Math.min(EXEMPLES.length, nouveau.length);
    while (p < max && EXEMPLES[p] === nouveau[p]) p++;
    let s = 0;
    while (s < max - p && EXEMPLES[EXEMPLES.length - 1 - s] === nouveau[nouveau.length - 1 - s]) s++;
    const insertion = (p + s === EXEMPLES.length) ? nouveau.slice(p, nouveau.length - s) : null;
    // Un seul caractère en cours de frappe : on attend (évite de déplacer le curseur)
    if (insertion !== null && transitoire && insertion.length < 2) return;
    exemplesActifs = false;
    enCours = true;                                     // évite de se rappeler soi-même
    if (nouveau.length < EXEMPLES.length) zone.text = "";            // exemples effacés par l'utilisateur
    else if (insertion !== null) zone.text = insertion;              // on ne garde que le texte collé/tapé
    enCours = false;
  };

  const combo = groupe.addComboBox("A title is...", MODES, 0);
  combo.isFullWidth = true;

  // Dimensions préremplies avec celles du document ouvert (affichées dans ses unités)
  const champL = groupe.addUnitValueEditor("Artboard width", UnitType.Pixel, doc.units, dims.largeur, 1, 100000);
  const champH = groupe.addUnitValueEditor("Artboard height", UnitType.Pixel, doc.units, dims.hauteur, 1, 100000);
  champL.isFullWidth = true;
  champH.isFullWidth = true;

  const r = dlg.runModal();
  if ((r?.value ?? r) != DialogResult.Ok.value) return null;       // annulé
  return {
    texte: zone.text.split(EXEMPLES).join(""),          // retire les exemples restés intacts
    mode: combo.selectedIndex,
    largeur: Math.round(champL.value),
    hauteur: Math.round(champH.value),
  };
}

// --- Création des artboards -------------------------------------------------

// Crée un artboard par section. Retourne le nombre de corps de texte qui débordent.
function creerArtboards(doc, sections, largeur, hauteur) {
  const sp = doc.currentSpread;
  const k = Math.min(largeur / REF_LARGEUR, hauteur / REF_HAUTEUR);  // échelle des marges et tailles

  // Position de départ : à droite des artboards existants (ou en 0,0 s'il n'y en a pas).
  let x0 = 0, y0 = 0;
  const existants = sp.artboards;
  if (existants.length > 0) {
    x0 = Math.max(...existants.map(a => a.spreadBaseBox.x + a.spreadBaseBox.width)) + ECART_ARTBOARDS;
    y0 = existants[0].spreadBaseBox.y;
  }

  // Géométrie des zones de texte (relative à l'artboard, mise à l'échelle).
  const mX = MARGE_X * k, mHaut = MARGE_HAUT * k, hTitre = HAUTEUR_TITRE * k;
  const largeurTexte = largeur - 2 * mX;
  const yCorps = mHaut + hTitre + ECART_TITRE_CORPS * k;
  const hauteurCorps = Math.max(20, hauteur - yCorps - MARGE_BAS * k);
  let debordements = 0;

  sections.forEach((s, i) => {
    const x = x0 + i * (largeur + ECART_ARTBOARDS);     // artboards côte à côte
    const y = y0;

    // 1) Création de l'artboard à partir d'un rectangle.
    const def = ShapeNodeDefinition.createDefault();
    def.shape = ShapeRectangle.create();
    def.setBoundingRectangle(new Rectangle(x, y, largeur, hauteur));
    doc.executeCommand(DocumentCommand.createAddArtboard(def), false);

    // 2) Retrouve l'artboard créé (par sa position) et le nomme d'après le titre.
    const ab = sp.artboards.find(a => Math.abs(a.spreadBaseBox.x - x) < 0.5 &&
                                      Math.abs(a.spreadBaseBox.y - y) < 0.5);
    if (!ab) throw new Error("Artboard not found after creation : " + texteBrut(s.titre));
    const noeud = ab.node;
    doc.setLayerDescription(nomArtboard(s.titre, i, sections.length), noeud);

    // 3) Ajoute le titre (et le corps s'il y en a) DANS l'artboard.
    //    Les coordonnées des zones de texte sont celles de la planche : on ajoute x et y.
    const builder = AddChildNodesCommandBuilder.create();
    builder.setInsertionTarget(noeud);                  // l'artboard devient le parent

    builder.addNode(FrameTextNodeDefinition.createFromStoryBuilder(
      { x: x + mX, y: y + mHaut, width: largeurTexte, height: hTitre },
      construireHistoire(doc, [{ runs: s.titre, niveau: 0 }], STYLE_TITRE, STYLE_TITRE.taille * k, k)));

    if (s.corps.length > 0) {                           // pas de zone vide s'il n'y a pas de texte
      const aj = ajusterTailleCorps(s.corps, largeurTexte, hauteurCorps, k);
      if (aj.depasse) debordements++;
      builder.addNode(FrameTextNodeDefinition.createFromStoryBuilder(
        { x: x + mX, y: y + yCorps, width: largeurTexte, height: hauteurCorps },
        construireHistoire(doc, s.corps, STYLE_CORPS, aj.taille, k)));
    }

    doc.executeCommand(builder.createCommand(false, NodeChildType.Main), false);
  });
  return debordements;
}

// --- Programme principal ----------------------------------------------------
const doc = Document.current;
if (!doc) {
  afficher("This script requires an open document.");
} else {
  const p = demanderParametres(doc);                    // 1) plan + options
  if (p) {
    if (!p.texte.trim()) {
      afficher("No pasted outline: paste it into the text box, then confirm.");
    } else {
      const { sections, ignorees } = analyserPlan(p.texte, p.mode);   // 2) analyse
      if (sections.length === 0) {
        afficher("No title detected with the chosen mode. Check the plan and detection mode.");
      } else {
        const deb = creerArtboards(doc, sections, p.largeur, p.hauteur); // 3) création
        let msg = sections.length + " Artboard(s) created.";
        if (ignorees > 0) msg += "\n" + ignorees + " line(s) before the first title ignored.";
        if (deb > 0) msg += "\n" + deb + "artboard(s) with text that is too long (it overflows its area).";
        afficher(msg);
      }
    }
  }
}
