// Skin comprate al mercato: capelli e vestiti ricolorati al volo sugli sheet di partenza.
// assets/skins/zones_*.png (tools/make_skins.py) dice per ogni pixel la zona (rosso: 1 capelli,
// 2 vestito, 3 accento) e il tono (verde: posizione sulla scala di colori); le scale e i prezzi
// stanno in assets/skins/palettes.json. Cosi' capelli e vestiti si combinano senza un file per coppia.
import { SKINS } from "../config/skins.js";
import { getProfile } from "./profile.js";

const ZONES = ["hair", "cloth", "accent"];
export const SHEETS = ["player", "woman_idle", "woman_walk", "woman_death", "male_idle", "male_walk", "male_death"];

const frameH = (sheet) => (sheet === "player" ? 48 : 64);

export function preloadOutfits(scene) {
  scene.load.json("palettes", "assets/skins/palettes.json");
  for (const key of SHEETS) scene.load.image(`zones_${key}`, `assets/skins/zones_${key}.png`);
}

/** { hair: { biondo: { price, hair } }, cloth: {...}, special: {...} } */
export function palettes(scene) {
  return scene.cache.json.get("palettes");
}

/** scale di colore per zona; il completo speciale copre capelli e vestito. null = colori di sempre */
function rampsOf(scene, outfit) {
  const p = palettes(scene);
  const special = p.special[outfit.special];
  const ramps = special || { ...p.hair[outfit.hair], ...p.cloth[outfit.cloth] };
  return ZONES.some((z) => ramps[z]) ? ramps : null;
}

const suffix = (o) => (o.special ? `s.${o.special}` : `${o.hair || ""}.${o.cloth || ""}`);

/** 256 colori [r, g, b] di una scala "scuro ... chiaro" (stessi conti di ramp_color in Python) */
function gradient(ramp) {
  const stops = ramp.split(" ").map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));
  return Array.from({ length: 256 }, (_, tone) => {
    const p = (tone / 255) * (stops.length - 1);
    const i = Math.min(Math.floor(p), stops.length - 2);
    return stops[i].map((a, k) => Math.round(a + (stops[i + 1][k] - a) * (p - i)));
  });
}

/** disegno di partenza ricolorato, w x h pixel dall'angolo in alto a sinistra */
function paint(scene, sheet, ramps, w, h) {
  const pixels = (key) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(scene.textures.get(key).getSourceImage(), 0, 0);
    return { c, ctx, img: ctx.getImageData(0, 0, w, h) };
  };
  const out = pixels(sheet);
  const zones = pixels(`zones_${sheet}`).img.data;
  const colors = ZONES.map((z) => (ramps[z] ? gradient(ramps[z]) : null));
  const px = out.img.data;
  for (let i = 0; i < px.length; i += 4) {
    if (!zones[i + 3]) continue;
    const c = colors[zones[i] - 1]?.[zones[i + 1]];
    if (c) { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; }
  }
  out.ctx.putImageData(out.img, 0, 0);
  return out.c;
}

const cache = new Map(); // "personaggio#outfit" -> skin come in SKINS, con le texture ricolorate

/** personaggio (indice in SKINS) con addosso l'outfit; le texture si creano la prima volta */
export function dressed(scene, index, outfit) {
  const base = SKINS[index] || SKINS[0];
  const ramps = rampsOf(scene, outfit);
  if (!ramps) return base;
  const key = `${SKINS.indexOf(base)}#${suffix(outfit)}`;
  if (cache.has(key)) return cache.get(key);
  const anims = {};
  for (const [state, [sheet, ...rest]] of Object.entries(base.anims)) {
    const name = `${sheet}#${suffix(outfit)}`;
    if (!scene.textures.exists(name)) {
      const src = scene.textures.get(sheet).getSourceImage();
      scene.textures.addSpriteSheet(name, paint(scene, sheet, ramps, src.width, src.height),
        { frameWidth: 48, frameHeight: frameH(sheet) });
    }
    anims[state] = [name, ...rest];
  }
  const skin = { ...base, anims };
  cache.set(key, skin);
  return skin;
}

/** il personaggio del giocatore con quello che indossa. Gli altri online restano con i colori
 *  di sempre: il server conosce solo il numero del personaggio */
export function mySkin(scene, index = getProfile().skin) {
  return dressed(scene, index, getProfile().outfit);
}

/** solo il primo fotogramma (fermo, di fronte): figurina per le caselle del mercato */
export function outfitIcon(scene, index, outfit) {
  const sheet = (SKINS[index] || SKINS[0]).anims.idle_down[0];
  const name = `icon_${sheet}#${suffix(outfit)}`;
  if (!scene.textures.exists(name)) {
    scene.textures.addCanvas(name, paint(scene, sheet, rampsOf(scene, outfit) || {}, 48, frameH(sheet)));
  }
  return name;
}
